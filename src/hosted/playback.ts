import { randomUUID } from 'node:crypto'
import { z } from 'zod'
import type {
  ResponseVideoReadCall,
  ResponseVideoMediaInput,
  ResponseUserInputContent,
} from 'openai/resources/responses/responses'
import { taskTime, type Snapshot } from '../core/schema.ts'
import { allowChoice, isOpening } from './selection.ts'
import { preciseTime } from '../core/format.ts'
import { Problem } from '../core/errors.ts'
import {
  maxBatch,
  maxAudioSeconds,
  sampleRate,
  validStep,
  type ReadStep,
  type VideoInfo,
} from '../core/playback.ts'
import type { Stage } from '../companion/media.ts'
import type { Coverage } from './openai.ts'

const unavailable = () =>
  new Problem(
    'The video stopped responding. Return to YouTube, wait for the lesson to play, then try again.',
  )
type Pending = { ticket: string; step: ReadStep; finish: (result: unknown) => void; lease?: string }
const waiting = new WeakMap<AbortSignal, Pending>()
export function playbackRequest(signal: AbortSignal, lease: string) {
  const w = waiting.get(signal)
  if (!w || (w.lease && w.lease !== lease)) return
  w.lease = lease
  return { ticket: w.ticket, step: w.step }
}
export function playbackReply(signal: AbortSignal, lease: string, ticket: unknown, data: unknown) {
  const w = waiting.get(signal)
  if (!w || w.lease !== lease || ticket !== w.ticket || signal.aborted) return false
  w.finish(data)
  return true
}
export function releasePlayback(signal: AbortSignal, lease: string) {
  const w = waiting.get(signal)
  if (w?.lease === lease) delete w.lease
}
export function readPlayer(signal: AbortSignal, step: ReadStep) {
  signal.throwIfAborted()
  if (waiting.has(signal)) throw unavailable()
  return new Promise<unknown>((ok, no) => {
    const cancel = () => finish(null)
    const timer = setTimeout(cancel, 37000)
    function finish(data: unknown) {
      clearTimeout(timer)
      signal.removeEventListener('abort', cancel)
      waiting.delete(signal)
      if (!data) return no(unavailable())
      ok(data)
    }
    signal.addEventListener('abort', cancel, { once: true })
    waiting.set(signal, { ticket: randomUUID(), step, finish })
  })
}
const dims = { width: z.int().positive().max(8192), height: z.int().positive().max(8192) }
const metadata = z.strictObject({
  ...dims,
  source_fps: z.number().positive().max(241),
  duration_seconds: z.number().positive().max(86400),
  has_audio: z.boolean(),
})
export async function playerInfo(q: Snapshot, signal: AbortSignal) {
  const parsed = metadata.safeParse(await readPlayer(signal, { type: 'metadata' }))
  if (!parsed.success || !q.duration || Math.abs(parsed.data.duration_seconds - q.duration) > 1)
    throw unavailable()
  return parsed.data
}
const jpeg = z
  .string()
  .min(96)
  .max(1500000)
  .regex(/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/)
const answer = z.strictObject({
  frames: z.array(jpeg).max(maxBatch),
  interrupted: z.literal(true).optional(),
})
const interrupted = z.strictObject({ interrupted: z.literal(true) })
const samples = z.strictObject({
  pcm: z
    .string()
    .max(395000)
    .regex(/^[A-Za-z0-9+/]+=*$/),
})
export function wav(clips: Buffer[]) {
  const pcm = Buffer.concat(clips)
  const h = Buffer.alloc(44)
  h.write('RIFF')
  h.writeUInt32LE(pcm.length + 36, 4)
  h.write('WAVEfmt ', 8)
  h.writeUInt32LE(16, 16)
  h.writeUInt16LE(1, 20)
  h.writeUInt16LE(1, 22)
  h.writeUInt32LE(sampleRate, 24)
  h.writeUInt32LE(sampleRate * 2, 28)
  h.writeUInt16LE(2, 32)
  h.writeUInt16LE(16, 34)
  h.write('data', 36)
  h.writeUInt32LE(pcm.length, 40)
  return 'data:audio/wav;base64,' + Buffer.concat([h, pcm]).toString('base64')
}
export type Playback = {
  info: VideoInfo
  evidence: Coverage
  preview: ResponseUserInputContent[]
  prime: (q: Snapshot) => Promise<void>
  read: (call: ResponseVideoReadCall) => Promise<ResponseVideoMediaInput | string>
  thumbnail: (at: number) => Promise<string | undefined>
}
export function playback(
  info: VideoInfo,
  signal: AbortSignal,
  stage: Stage,
  reader = readPlayer,
  sourceType: 'player' | 'file' = 'player',
): Playback {
  const evidence: Coverage = { times: [], audio: [], reads: [] }
  const duration = info.duration_seconds
  const source = { width: info.width, height: info.height }
  const full = { x: 0, y: 0, ...source }
  // These remain local to one live job. Never persist player media or share
  // it with another lease, installation, video or prompt.
  const preview: ResponseUserInputContent[] = []
  const captures = new Map<number, { width: number; image: string }>()
  const unavailableTimes: number[] = []
  let bytes = 0,
    seconds = 0
  async function read(step: ReadStep) {
    signal.throwIfAborted()
    if (!validStep(step, duration)) throw unavailable()
    const data = await reader(signal, step)
    signal.throwIfAborted()
    return data
  }
  function stall(at: number) {
    evidence.limited = true
    unavailableTimes.push(at)
    stage('Using the parts that loaded')
  }
  function blocked(at: number) {
    return (
      unavailableTimes.some((t) => Math.abs(t - at) < 1) ||
      (unavailableTimes.length >= 2 && !evidence.times.some((t) => Math.abs(t - at) <= 4))
    )
  }
  async function pictures(times: number[], size = source, crop = full, survey = false) {
    const result: { image_url: string; timestamp_seconds: number }[] = []
    for (let i = 0; i < times.length; i += maxBatch) {
      const next = times.slice(i, i + maxBatch)
      const stop = next.findIndex(blocked)
      const batch = stop < 0 ? next : next.slice(0, stop)
      if (!batch.length) break
      const response = answer.safeParse(
        await read({ type: 'frames', times: batch, source, size, crop, ...(survey && { survey: true }) }),
      )
      if (!response.success) throw unavailable()
      const values = response.data.frames
      if (response.data.interrupted ? values.length >= batch.length : values.length !== batch.length)
        throw unavailable()
      for (const [k, image_url] of values.entries()) {
        if (bytes + image_url.length > 18 * 1024 * 1024) {
          stall(batch[k])
          return result
        }
        bytes += image_url.length
        result.push({ image_url, timestamp_seconds: batch[k] })
        if (
          !crop.x &&
          !crop.y &&
          crop.width === source.width &&
          crop.height === source.height &&
          (captures.get(batch[k])?.width ?? 0) < size.width
        )
          captures.set(batch[k], { width: size.width, image: image_url })
      }
      if (response.data.interrupted) stall(batch[values.length])
      if (response.data.interrupted || stop >= 0) break
    }
    return result
  }
  async function sound(start: number, end: number, survey = false) {
    if (blocked(start)) return
    const parts: Buffer[] = []
    for (let t = start; t < end;) {
      const next = Math.min(t + maxAudioSeconds, end)
      if (next - t < 0.0125) break
      const reply = await read({ type: 'audio', start: t, end: next, ...(survey && { survey: true }) })
      if (interrupted.safeParse(reply).success) {
        stall(t)
        return
      }
      const result = samples.safeParse(reply)
      if (!result.success) throw unavailable()
      const pcm = Buffer.from(result.data.pcm, 'base64')
      if (pcm.byteLength !== Math.round((next - t) * sampleRate) * 2) throw unavailable()
      parts.push(pcm)
      seconds += next - t
      t = next
    }
    if (!parts.length) throw unavailable()
    return { start_seconds: start, audio_url: wav(parts) }
  }
  const width = Math.min(960, info.width)
  const size = { width, height: Math.max(1, Math.round((width * info.height) / info.width)) }
  const retryHint = () =>
    'That part did not load. Use the previously supplied evidence or request a shorter read close to an available timestamp. Do not repeat the failed seek.'
  type Pictures = Awaited<ReturnType<typeof pictures>>
  function addFrames(frames: Pictures) {
    for (const f of frames) {
      preview.push(
        { type: 'input_text', text: 'Video frame at ' + taskTime(f.timestamp_seconds) + ' seconds.' },
        { type: 'input_image', image_url: f.image_url, detail: 'high' },
      )
      evidence.times.push(f.timestamp_seconds)
    }
  }
  function addAudio(audio: NonNullable<Awaited<ReturnType<typeof sound>>>, start: number, end: number) {
    preview.push(
      {
        type: 'input_text',
        text: 'Original audio from ' + taskTime(start) + ' to ' + taskTime(end) + ' seconds.',
      },
      { type: 'input_audio', audio_url: audio.audio_url },
    )
    evidence.audio.push([start, end])
  }
  async function survey(at: number) {
    const last = Math.max(0, Math.floor((duration - 0.2) * 1000) / 1000)
    at = Math.min(at, last)
    const file = sourceType === 'file'
    const span = last - at
    const point = (ratio: number) => taskTime(at + span * ratio)
    const near = (offset: number) => taskTime(at + Math.min(1, span / 58) * offset)
    const group = (times: number[]) =>
      [...new Set(times)].filter((t) => t < duration && !captures.has(t)).sort((a, b) => a - b)
    const sounds: { start: number; end: number; clip: NonNullable<Awaited<ReturnType<typeof sound>>> }[] =
      []
    async function listen(center: number, length = 6.5) {
      if (!info.has_audio || last < 0.25) return
      const start = taskTime(Math.max(0, Math.min(center - length / 2, last - length)))
      const end = Math.min(last, taskTime(start + length))
      if (sounds.some((s) => s.start < end && start < s.end)) return
      const clip = await sound(start, end, true)
      if (clip) sounds.push({ start, end, clip })
    }
    stage(info.has_audio ? 'Listening for the first worked example' : 'Reading the opening frames')
    // Read the opening before any distant seek. A prepared file has reliable
    // random access. For the player, gather a dense local survey first and
    // then try the wider timeline once. Only returned samples become evidence.
    const frames = await pictures(group([at, near(5), near(11), near(16)]), size)
    if (!frames.length) throw unavailable()
    // Sample speech near the end of the initial sequence, where an
    // introductory title is more likely to have given way to the example.
    const focus = frames.at(-1)!.timestamp_seconds
    await listen(focus, file || last < 16 ? 6.5 : 4.5)
    stage('Comparing examples from the lesson')
    if (!evidence.limited) {
      const nearby =
        file && span > 90
          ? [0.08, 0.16, 0.23, 0.31, 0.39, 0.47, 0.55, 0.63, 0.71, 0.79, 0.87, 0.94].map(point)
          : [21, 27, 32, 37, 42, 47, 53, 58].map(near)
      frames.push(...(await pictures(group(nearby), size)))
    }
    const recent = frames.at(-2) ?? frames[0]
    if (file && span > 90) {
      await listen(point(0.39))
      await listen(point(0.79))
    } else {
      await listen(recent.timestamp_seconds)
      if (!file && span > 66 && !evidence.limited) {
        const spread = [0.16, 0.39, 0.64, 0.85].map(point).filter((t) => t > near(58) + 3)
        frames.push(...(await pictures(group(spread), size, full, true)))
      }
    }
    // On a short prepared lesson some fractional samples precede the
    // initial 16-second frame. Present all observations in clock order.
    frames.sort((a, b) => a.timestamp_seconds - b.timestamp_seconds)
    const times = frames.map((f) => f.timestamp_seconds)
    addFrames(frames)
    evidence.reads.push({
      start: times[0],
      end: times.at(-1)!,
      times,
      ...size,
      preview: true,
      frames: frames.length,
      audio: false,
      partial: evidence.limited,
    })
    for (const { clip, start, end } of sounds) {
      addAudio(clip, start, end)
      evidence.reads.push({ start, end, frames: 0, audio: true, preview: true })
    }
    if (evidence.limited) preview.push({ type: 'input_text', text: retryHint() })
  }
  return {
    info,
    evidence,
    preview,
    async prime(q) {
      if (preview.length || q.scope !== 'moment') return
      if (isOpening(q)) return survey(q.at)
      // Give Astra real evidence before asking for a wide seek. Keep the
      // original clock for all frames, including the last second of a lesson.
      const last = Math.max(0, duration - 0.12)
      const at = Math.min(q.at, last)
      const start = Math.max(0, Math.min(at, last - 4.5))
      const end = Math.min(last, start + 4.5)
      const offsets = !allowChoice(q) ? [0, 1, 2, 4] : [0, 2, 6, 16]
      const times = [...new Set([start, ...offsets.map((delta) => Math.min(at + delta, last))])].sort(
        (a, b) => a - b,
      )
      stage(
        sourceType === 'file'
          ? 'Reading the current example from the prepared lesson'
          : 'Reading the current example from the player',
      )
      // Confirm the initial image before playing audio. Muted playback also
      // lets the buffer advance *before* the first forward seek. Starting
      // with the distant samples can stall a newly opened YouTube player.
      const frames = await pictures([times[0]], size)
      if (!frames.length) throw unavailable()
      const audio = info.has_audio && end - start >= 0.2 ? await sound(start, end) : undefined
      if (times.length > 1) frames.push(...(await pictures(times.slice(1), size)))
      if (audio) addAudio(audio, start, end)
      addFrames(frames)
      evidence.reads.push({
        start,
        end: Math.max(audio ? end : start, evidence.times.at(-1)!),
        ...size,
        preview: true,
        times: [...evidence.times],
        audio: !!audio,
        audioEnd: audio ? end : undefined,
        frames: frames.length,
        partial: evidence.limited,
      })
      if (evidence.limited) preview.push({ type: 'input_text', text: retryHint() })
    },
    async thumbnail(at) {
      signal.throwIfAborted()
      const time = [...captures.keys()].sort((a, b) => Math.abs(a - at) - Math.abs(b - at))[0]
      if (time !== undefined && Math.abs(time - at) <= 0.52) return captures.get(time)!.image
      // An optional comparison image must never discard a validated scene.
      if (evidence.limited) return
      try {
        return (await pictures([Math.max(0, Math.min(at, duration - 0.08))], size))[0]?.image_url
      } catch {
        signal.throwIfAborted()
        return
      }
    },
    async read(call) {
      if (call.execution !== 'client' || call.video_id !== 'lesson' || call.status !== 'completed')
        throw unavailable()
      const start = call.start_seconds ?? NaN,
        end = Math.min(duration, call.end_seconds ?? NaN)
      const audio = !!call.modalities?.includes('audio') && info.has_audio
      const frames = call.modalities?.includes('frames')
      if (!(start >= 0 && end > start) || (!audio && !frames))
        return 'This interval or modality is unavailable. Request a valid interval with frames.'
      if (audio && (end - start < 0.0125 || end - start > 15 || seconds + end - start > 36))
        return 'Use a shorter sound segment, at most 15 seconds each and 36 seconds total. You can ask for frames without audio.'
      const fps = call.frames?.fps ?? 0
      const crop = call.frames?.crop ?? full
      const size = call.frames?.size ?? { width: crop.width, height: crop.height }
      const times: number[] = []
      if (frames) {
        if (
          !(fps > 0 && fps <= info.source_fps + 1) ||
          !validStep({ type: 'frames', times: [start], source, size, crop }, duration)
        )
          return 'Use a valid frame rate, crop and output size up to 1920 by 1080.'
        // Decimal frame rates can produce repeating binary fractions. Seek
        // and report the same millisecond inside [start,end) on every replay.
        const firstMs = Math.ceil(start * 1000) / 1000
        for (let j = 0; start + j / fps < end - 1e-7; j++) {
          if (j >= 28 || j + evidence.times.length >= 58)
            return 'Request fewer frames. Use at most 28 per interval and 58 total.'
          const at = Math.max(firstMs, taskTime(start + j / fps))
          if (at >= end) break
          times.push(at)
        }
        if (!times.length) return 'Request a longer interval.'
      }
      stage(
        'Reading ' +
          preciseTime(start) +
          '–' +
          preciseTime(end) +
          (sourceType === 'file' ? ' from the prepared lesson' : ' from the player'),
      )
      const media: ResponseVideoMediaInput = {}
      if (audio) {
        media.audio = await sound(start, end)
        if (!media.audio) return retryHint()
      }
      if (frames) {
        media.frames = await pictures(times, size, crop)
        if (!media.frames.length) return retryHint()
      }
      const delivered = media.frames?.map((x) => x.timestamp_seconds) ?? []
      if (audio) evidence.audio.push([start, end])
      evidence.times.push(...delivered)
      evidence.reads.push({
        start,
        end,
        audio,
        frames: delivered.length,
        ...(delivered.length < times.length ? { partial: true, times: delivered } : {}),
        ...(frames ? { fps, width: size.width, height: size.height } : {}),
      })
      return media
    },
  }
}
