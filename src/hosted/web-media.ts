// Only the public website needs an alternate download. Extensions can ask their
// own player for samples and must never wait behind the private worker.
import { join } from 'node:path'
import { z } from 'zod'
import type { Snapshot } from '../core/schema.ts'
import { clean, exists, read, root, save, temp } from '../companion/process.ts'
import {
  source,
  localMedia,
  probe,
  type Media,
  type Stage,
  type VideoSource,
} from '../companion/media.ts'
import { freshFile, fullSource, incoming, publishSource } from '../companion/source-cache.ts'
import { SourceUnavailable, youtubeKey } from '../companion/youtube.ts'
import { privateSource, receiveVideo, type Peer } from '../source/client.ts'
import { visitorOrigin } from './library.ts'
import { available } from './openai.ts'

const hour = 3600000
const record = z
  .array(z.strictObject({ time: z.int().nonnegative(), network: z.string().regex(/^[0-9a-f]{64}$/) }))
  .max(50)
// One web process writes this tiny rolling log. Charge an attempt before
// starting it, including failures and cancellations. No video IDs or raw IPs.
export function reserveDownload(
  network: string,
  path = join(root, 'source-attempts.json'),
  now = Date.now(),
) {
  const previous = record
    .parse(exists(path) ? read(path) : [])
    .filter((item) => item.time > now - 24 * hour)
  const recent = previous.filter((item) => item.time > now - hour)
  if (
    previous.length >= 50 ||
    recent.length >= 12 ||
    recent.filter((item) => item.network === network).length >= 6 ||
    previous.some((item) => item.time > now + 5000)
  )
    return false
  save(path, record.parse([...previous, { time: now, network }]))
  return true
}

type Job = {
  controller: AbortController
  calls: Set<Stage>
  stage: string
  work: Promise<Media>
}
function follow<T>(result: Promise<T>, signal: AbortSignal) {
  return new Promise<T>((resolve, reject) => {
    signal.throwIfAborted()
    const cancel = () => reject(signal.reason)
    signal.addEventListener('abort', cancel, { once: true })
    result.then(resolve, reject).finally(() => signal.removeEventListener('abort', cancel))
  })
}

export class WebSources {
  readonly jobs = new Map<string, Job>()
  readonly failed = new Map<string, number>()
  readonly primary: VideoSource
  readonly fallback: () => Peer | undefined
  #active?: Promise<void>
  constructor(primary: VideoSource, fallback: () => Peer | undefined) {
    this.primary = primary
    this.fallback = fallback
  }

  async acquire(req: Snapshot, stage: Stage, signal: AbortSignal) {
    signal.throwIfAborted()
    const id = req.id
    if (!youtubeKey(id)) throw Error('Invalid web source.')
    let job = this.jobs.get(id)
    if (!job) {
      const controller = new AbortController()
      // Only the canonical media goes through this shared job. No scenes,
      // playback frames, prompts or visitor settings cross sessions.
      const input: Snapshot = { id, at: 0, duration: 0, scope: 'prepare', intent: '', fresh: false }
      const calls = new Set<Stage>()
      const next: Job = {
        controller,
        calls,
        stage: 'Checking the source',
        work: Promise.resolve()
          .then(() =>
            this.load(input, controller.signal, (text) => {
              next.stage = text
              for (const update of calls) update(text)
            }),
          )
          .finally(() => {
            if (this.jobs.get(id) === next) this.jobs.delete(id)
          }),
      }
      this.jobs.set(id, next)
      job = next
    }
    const update: Stage = (text) => stage(text)
    job.calls.add(update)
    try {
      stage(job.stage)
      return await follow(job.work, signal)
    } finally {
      job.calls.delete(update)
      if (!job.calls.size && this.jobs.get(id) === job) {
        this.jobs.delete(id)
        job.controller.abort()
      }
    }
  }

  private async load(req: Snapshot, signal: AbortSignal, stage: Stage): Promise<Media> {
    signal.throwIfAborted()
    try {
      return await this.primary.resolve(req, stage, signal)
    } catch (error) {
      signal.throwIfAborted()
      if (!(error instanceof SourceUnavailable)) throw error
      const { id } = req
      if ((this.failed.get(id) ?? 0) > Date.now()) throw error
      const remaining = AbortSignal.any([signal, AbortSignal.timeout(210000)])
      while (this.#active) {
        stage('Waiting for another lesson to finish')
        await follow(this.#active, remaining)
      }
      remaining.throwIfAborted()
      const cached = fullSource(id)
      if (freshFile(cached)) return localMedia(cached, 0, 0, remaining)
      const peer = this.fallback()
      if (!peer) throw error
      let release!: () => void
      this.#active = new Promise<void>((resolve) => {
        release = resolve
      })
      try {
        return await this.transfer(id, peer, remaining, stage)
      } catch (e) {
        if (!signal.aborted) {
          for (const [key, end] of this.failed) if (end <= Date.now()) this.failed.delete(key)
          this.failed.set(id, Date.now() + 120000)
        }
        throw e
      } finally {
        this.#active = undefined
        release()
      }
    }
  }

  private async transfer(id: string, peer: Peer, signal: AbortSignal, stage: Stage) {
    const dir = temp()
    try {
      stage('Preparing the full lesson on a second connection')
      const file = await receiveVideo(peer, id, dir, signal, (percent) =>
        stage('Saving the lesson · ' + percent + '%'),
      )
      stage('Checking the downloaded video')
      await probe(file, signal)
      signal.throwIfAborted()
      // A staged file that arrived while the worker was busy wins.
      const current = fullSource(id)
      if (freshFile(current)) return localMedia(current, 0, 0, signal)
      const target = join(incoming, 'yt-' + id + '.mp4')
      publishSource(file, target)
      return { ...(await localMedia(target, 0, 0, signal)), acquired: true }
    } finally {
      clean(dir)
    }
  }
}

export const webSources = new WebSources(source, () => {
  const origin = visitorOrigin()
  if (!origin?.site) return
  const peer = privateSource()
  if (!peer) return
  available()
  if (reserveDownload(origin.network)) return peer
})
