import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import {
  analysis,
  change,
  fmt,
  mediaLabel,
  moment,
  MODEL,
  VERSION,
  type Analysis,
  type RequestData,
  type Result,
  type Snapshot,
} from '../core/schema.ts'
import { applyChange, validateAnalysis, validateScene } from '../core/validate.ts'
import { ask, type Meter } from './astra.ts'
import { cache, digest, save, settings } from './process.ts'
import {
  source,
  windowAt,
  prepare,
  model,
  cached,
  preparedMedia,
  similarFrame,
  type Stage,
  type Media,
} from './media.ts'
import { promptVersion, prompt, editPrompt } from './prompts.ts'
const version = [VERSION, MODEL, model, promptVersion, 1]
function sceneKey(m: Media, req: Snapshot, range: number[]) {
  return digest([...version, m.signature, req.id, range, req.at, req.intent, req.selected])
}
function timeIndex(req: Snapshot) {
  return join(cache, 'moments-' + digest([...version, req.id, Math.floor(req.at)]) + '.json')
}
function savedTimes(req: Snapshot) {
  const list = cached<number[]>(timeIndex(req))
  return Array.isArray(list)
    ? list.filter((t) => Number.isFinite(t) && Math.floor(t) === Math.floor(req.at)).slice(0, 4)
    : []
}
export function cacheMoment(m: Media, req: Snapshot, result: Result) {
  const key = sceneKey(m, req, windowAt(req.at, m.offset, m.duration))
  save(join(cache, 'scene-' + key + '.json'), { ...result, key })
  // Only times are indexed here. Every candidate must still pass the normal
  // version, source fingerprint, timestamp and frame checks before reuse.
  if (result.scene && req.scope === 'moment' && !req.intent && !req.selected)
    save(timeIndex(req), [req.at, ...savedTimes(req).filter((t) => t !== req.at)].slice(0, 4))
}
export const mode = (audio: boolean, speech: boolean) =>
  !audio ? 'FFmpeg frames · no audio track' : speech ? mediaLabel : 'FFmpeg frames · speech unavailable'
export function sceneHit(req: RequestData): Result | undefined {
  if (req.scope !== 'moment' || req.fresh) return
  const start = Date.now()
  try {
    const m = preparedMedia(req)
    if (!m) return
    const range = windowAt(req.at, m.offset, m.duration)
    const key = sceneKey(m, req, range)
    const r = cached<Result>(join(cache, 'scene-' + key + '.json'))
    if (!r || r.key !== key || r.at !== req.at) return
    if (r.scene) validateScene(r.scene)
    return { ...r, metrics: { calls: 0, totalMs: Date.now() - start }, source: 'cached' }
  } catch {
    return
  }
}
export async function nearbyHit(req: RequestData, signal: AbortSignal): Promise<Result | undefined> {
  if (req.scope !== 'moment' || req.intent || req.selected || req.fresh) return
  const start = Date.now()
  const times = [...new Set([Math.floor(req.at), ...savedTimes(req)])]
    .filter((t) => t !== req.at)
    .sort((a, b) => Math.abs(a - req.at) - Math.abs(b - req.at))
  for (const at of times) {
    const reference = { ...req, at }
    const previous = sceneHit(reference)
    if (!previous?.scene) continue
    const file = preparedMedia(reference)
    if (!file) continue
    // Compare at most one decoded pair per request. On a mismatch or decode
    // problem, fall through to normal analysis of the exact requested moment.
    if (await similarFrame(file, at, req.at, signal).catch(() => false)) {
      return {
        ...previous,
        warning:
          'Reused a visually matching frame from the same second. Playback returns to your exact click.',
        metrics: { calls: 0, totalMs: Date.now() - start },
      }
    }
    break
  }
}
export async function pipeline(
  req: RequestData,
  signal: AbortSignal,
  stage: Stage,
  urgent = () => false,
  checkedFrames = false,
): Promise<Result> {
  const started = Date.now(),
    metrics: Meter = { calls: 0 }
  if (req.scope === 'edit') {
    validateScene(req.scene)
    stage('Considering your change')
    const patch = await ask(
      change,
      editPrompt(req),
      [],
      signal,
      metrics,
      (p) => {
        applyChange(req.scene, p)
      },
      stage,
    )
    return { source: 'live', mode: 'Astra · current scene', at: req.at, patch, metrics }
  }
  if (req.scope === 'moment' && !req.fresh) {
    const hit = sceneHit(req) || (!checkedFrames && (await nearbyHit(req, signal)))
    if (hit) return hit
    signal.throwIfAborted()
  }
  const m = await source.resolve(req, stage, signal)
  metrics.sourceMs = Date.now() - started
  const base = [...version, m.signature, req.id]

  if (req.scope === 'prepare')
    return { at: req.at, source: 'prepared', mode: 'Local media only', metrics }
  if (req.scope !== 'moment') return indexVideo(m, req, base, signal, metrics, stage, urgent)
  const range = windowAt(req.at, m.offset, m.duration)
  const key = sceneKey(m, req, range)
  const file = join(cache, 'scene-' + key + '.json')
  const saved = !req.fresh && cached<Result>(file)
  if (saved) {
    if (saved.scene) validateScene(saved.scene)
    return { ...saved, metrics: { ...metrics, totalMs: Date.now() - started }, source: 'cached' }
  }
  const p = await prepare(m, range, req.at, signal, stage, metrics)
  stage('Finding the idea at ' + fmt(req.at) + ' and building the model')
  const data = await ask(
    moment,
    prompt(req, p, false),
    p.images,
    signal,
    metrics,
    (r) => {
      validateAnalysis(r.analysis, p.start, p.end, p.transcript.length > 0, p)
      if (r.scene) {
        validateScene(r.scene)
        if (!r.analysis.concepts.length) throw Error('Scene requires grounded evidence')
      }
    },
    stage,
  )
  const nearest = p.times.reduce(
    (i, t, j) => (Math.abs(t - req.at) < Math.abs(p.times[i] - req.at) ? j : i),
    0,
  )
  const frame = 'data:image/jpeg;base64,' + readFileSync(p.images[nearest]).toString('base64')
  metrics.totalMs = Date.now() - started
  const result: Result = {
    ...data,
    key,
    at: req.at,
    source: m.acquired ? 'live' : 'prepared',
    mode: mode(p.audio, !!p.transcript.length),
    frame,
    metrics,
    ranges: [range],
    total: m.total,
  }
  save(join(cache, 'analysis-' + key + '.json'), data.analysis)
  cacheMoment(m, req, result)
  return result
}
async function indexVideo(
  m: Media,
  req: Snapshot,
  base: unknown[],
  signal: AbortSignal,
  metrics: Meter,
  stage: Stage,
  urgent: () => boolean,
): Promise<Result> {
  const merged: Analysis = { topic: '', concepts: [] },
    ranges: number[][] = []
  let heard = false,
    processed = 0
  for (let start = m.offset; start < m.offset + m.duration; start += 174) {
    const end = Math.min(start + 180, m.duration + m.offset)
    const file = join(cache, 'index-' + digest([...base, start, end, req.intent]) + '.json')
    let a = req.fresh ? undefined : cached<Analysis>(file)
    if (!a) {
      if (
        processed >= (req.scope === 'index' ? (settings.chunkLimit ?? 2) : 8) ||
        (req.scope === 'index' && urgent())
      )
        break
      processed++
      const p = await prepare(m, [start, end], (start + end) / 2, signal, stage, metrics, true)
      stage('Finding concepts from ' + fmt(start) + ' to ' + fmt(end))
      a = await ask(
        analysis,
        prompt(req, p, true, merged),
        p.images,
        signal,
        metrics,
        (r) => {
          validateAnalysis(r, start, end, !!p.transcript.length, p)
        },
        stage,
      )
      save(file, a)
    }
    if (!merged.topic) merged.topic = a.topic
    for (const c of a.concepts) {
      if (c.audio) heard = true
      if (!merged.concepts.some((x) => Math.abs(x.anchor - c.anchor) < 5)) merged.concepts.push(c)
    }
    ranges.push([start, end])
    if (end >= m.offset + m.duration) break
  }
  merged.concepts.sort((a, b) => a.anchor - b.anchor)
  return {
    more: ranges.at(-1)?.[1] !== m.offset + m.duration,
    at: req.at,
    mode: mode(m.audio, heard),
    source: metrics.calls ? 'live' : 'cached',
    analysis: merged,
    ranges,
    total: m.total,
    metrics,
  }
}
