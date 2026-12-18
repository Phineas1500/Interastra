import { library } from '../hosted/library.ts'
import { join, resolve } from 'node:path'
import { statSync, readdirSync, renameSync } from 'node:fs'

import { clamp, taskTime, videoId, type Snapshot } from '../core/schema.ts'
import {
  cache,
  run,
  settings,
  temp,
  clean,
  read,
  save,
  Problem,
  exists,
  digest,
  hosted,
} from './process.ts'
import { directTarget } from './direct-target.ts'
import type { Meter } from './astra.ts'

export type Media = {
  playback?: boolean
  file: string
  offset: number
  duration: number
  audio: boolean
  signature: string
  total: number
  acquired?: boolean
}
export type Stage = (s: string) => void
export type Transcript = [number, number, string][]
export type Prepared = {
  images: string[]
  times: number[]
  transcript: Transcript
  start: number
  end: number
  audio: boolean
}
export interface VideoSource {
  resolve(req: Snapshot, stage: Stage, signal: AbortSignal): Promise<Media>
}
export const maxBytes = Math.floor((settings.mediaMB || 320) * 1024 * 1024)
export const model = settings.whisper || 'base.en'
export const localFormats = [
  '-protocol_whitelist',
  'file,pipe',
  '-format_whitelist',
  'mov,matroska,webm,avi,mpegvideo,mpegts,ogg,flv',
]
export function windowAt(at: number, offset: number, duration: number) {
  const end = offset + duration
  if (at < offset || at > end + 0.15)
    throw new Problem(
      'This excerpt covers ' +
        offset.toFixed(1) +
        ' to ' +
        end.toFixed(1) +
        ' seconds. Choose a time in that range.',
    )
  return [taskTime(Math.max(offset, at - 72)), taskTime(Math.min(end, Math.max(at + 0.6, offset + 6)))]
}
export function freshFile(file: string) {
  return exists(file) && Date.now() - statSync(file).mtimeMs < (settings.hours || 168) * 36e5
}
export function cached<T>(file: string) {
  return freshFile(file) ? read<T>(file) : undefined
}
export async function probe(file: string, signal?: AbortSignal) {
  const r = await run(
    'ffprobe',
    [
      '-v',
      'error',
      ...localFormats,
      '-show_entries',
      'stream=codec_type,width,height:format=duration',
      '-of',
      'json',
      file,
    ],
    { signal, ms: 10000 },
  )
  if (r.code) throw new Problem('Could not decode this media. Try an MP4 or WebM file.')
  const { streams, format } = JSON.parse(r.out)
  const duration = Number(format.duration)
  if (!(
    duration > 0 &&
    duration <= 86400 &&
    streams.some(
      (s: any) => s.codec_type === 'video' && s.width * s.height > 0 && s.width * s.height <= 33554432,
    )
  ))
    throw new Problem('This source needs video frames and a known duration under 24 hours.')
  return { duration, audio: streams.some((s: any) => s.codec_type === 'audio') }
}
function fingerprint(file: string, offset: number) {
  const st = statSync(file)
  return digest([file, offset, st.size, st.ino, st.mtimeMs, st.ctimeMs])
}
export async function localMedia(
  file: string,
  offset: number,
  total: number,
  signal?: AbortSignal,
): Promise<Media> {
  if (!exists(file) || !statSync(file).isFile())
    throw new Problem('Local source is missing. Select the file again.')
  if (!(offset >= 0 && offset < 86400)) throw new Problem('Invalid source offset')
  const signature = fingerprint(file, offset)
  const key = join(cache, 'info-' + signature + '.json')
  let info = cached<{ duration: number; audio: boolean }>(key)
  if (!info) {
    info = await probe(file, signal)
    save(key, info)
  }
  return { file, signature, offset, total: total || offset + info.duration, ...info }
}
const ytdlp = [
  '--ignore-config',
  '--no-plugin-dirs',
  '--no-playlist',
  '--no-cache-dir',
  '--no-update',
  '--no-progress',
  '--socket-timeout',
  '12',
  '--retries',
  '1',
  '--extractor-retries',
  '1',
  '--no-cookies',
  '--no-cookies-from-browser',
  '--no-remote-components',
]
// An adaptive video read can only recover as much detail as the original.
// Keep the legacy Mac cache independent from the private API library.
const detailed = hosted || process.env.INTERASTRA_STAGE === '1'
// Prefer a stream with a known size. A high-resolution HLS manifest can
// have no exact filesize and outrank an MP4 that actually fits the limit.
export function boundedFormat(bytes: number) {
  const maximum = Math.floor(bytes * 0.85)
  const video = 'bv[height<=1080][vcodec^=avc1]'
  return [
    video + '[filesize<' + maximum + ']+ba[ext=m4a]',
    video + '[filesize_approx<' + maximum + ']+ba[ext=m4a]',
    'b[ext=mp4][height<=720]',
  ].join('/')
}
async function download(id: string, req: Snapshot, signal: AbortSignal, stage: Stage): Promise<Media> {
  const url = 'https://www.youtube.com/watch?v=' + id
  const full = join(cache, 'yt-' + id + '.mp4')
  const start = Math.max(0, Math.floor(req.at - 74)),
    end = Math.ceil(Math.max(req.at + 2, 7))
  const partial = join(cache, 'yt-' + id + '-' + start + '-' + end + '.mp4')
  const section = req.scope === 'moment' && req.duration > 100 && end - start < req.duration * 0.83
  const target = section ? partial : full
  if (!req.fresh) {
    if (freshFile(full)) return localMedia(full, 0, req.duration, signal)
    if (freshFile(target)) return localMedia(target, section ? start : 0, req.duration, signal)
  }
  const cwd = temp()
  try {
    stage(section ? 'Preparing this clip' : 'Preparing the authorized video')
    const controller = new AbortController(),
      sig = AbortSignal.any([controller.signal, signal])
    const watch = setInterval(() => {
      try {
        if (readdirSync(cwd).reduce((a, n) => a + statSync(join(cwd, n)).size, 0) > maxBytes * 2)
          controller.abort()
      } catch {}
    }, 350)
    try {
      const result = await run(
        exists(resolve('.venv/bin/yt-dlp')) ? resolve('.venv/bin/yt-dlp') : 'yt-dlp',
        [
          ...ytdlp,
          ...(detailed ? ['--js-runtimes', 'node'] : []),
          '-f',
          detailed
            ? boundedFormat(maxBytes)
            : 'b[ext=mp4][height<=720]/bv[height<=720][vcodec^=avc1]+ba[ext=m4a]/b[height<=720]',
          '--max-filesize',
          String(maxBytes),
          '--match-filter',
          '!is_live & !is_upcoming & duration <= 86400',
          '--merge-output-format',
          'mp4',
          '--remux-video',
          'mp4',
          ...(section
            ? ['--download-sections', '*' + start + '-' + end, '--force-keyframes-at-cuts']
            : []),
          '-o',
          'lesson.%(ext)s',
          '--',
          url,
        ],
        // Only the operator's staging CLI can opt into a longer transfer.
        { cwd, signal: sig, ms: process.env.INTERASTRA_STAGE === '1' && !hosted ? 600000 : 160000 },
      )
      const file = join(cwd, 'lesson.mp4')
      if (result.code || !exists(file) || statSync(file).size > maxBytes)
        throw new Problem(
          'yt-dlp could not obtain an authorized, bounded video. Check for updates, availability or access restrictions, or use a video file.',
        )
      const meta = await probe(file, signal)
      if (section && meta.duration + start < req.at - 0.15)
        throw new Problem(
          'The downloaded excerpt does not reach the selected time. Prepare the full video or use a file.',
        )
      if (
        !section &&
        req.duration &&
        Math.abs(meta.duration - req.duration) > Math.max(5, req.duration * 0.03)
      )
        throw new Problem('Video duration changed. Wait for the lesson to load and retry.')
      renameSync(file, target)
    } finally {
      clearInterval(watch)
    }
  } finally {
    clean(cwd)
  }
  return { ...(await localMedia(target, section ? start : 0, req.duration, signal)), acquired: true }
}
export const source: VideoSource = {
  async resolve(req, stage, signal) {
    const id = videoId.parse(req.id)
    stage('Checking the source')
    if (/^sample-(cone|orbit|network)$/.test(id))
      return localMedia(resolve('samples', id.slice(7) + '.mp4'), 0, 0, signal)
    const stored = read<{ file: string; offset: number }>(join(cache, 'link-' + id + '.json'))
    if (stored && /^file-[a-f0-9]{32}$/.test(stored.file) && freshFile(join(cache, stored.file)))
      return localMedia(join(cache, stored.file), stored.offset, req.duration, signal)
    if (/^file-[a-f0-9]{32}$/.test(id)) return localMedia(join(cache, id), 0, 0, signal)
    const map = settings.sources?.[id]
    if (map?.path) return localMedia(resolve(map.path), map.offset, req.duration, signal)
    if (map?.url) {
      const { direct } = await import('./direct.ts')
      return localMedia(
        await direct(map.url, req.fresh || false, signal),
        map.offset,
        req.duration,
        signal,
      )
    }
    return download(id, req, signal, stage)
  },
}
export type Excerpt = { start: number; end: number; times: number[] }
export function decoder(m: Media, t: number) {
  return [
    '-v',
    'error',
    '-nostdin',
    '-threads',
    '2',
    ...localFormats,
    '-ss',
    String(Math.max(0, t - m.offset)),
    '-i',
    m.file,
  ]
}
// All media paths are generated inside private directories. The decoder
// accepts only local containers. No source metadata is interpolated in a command.
export async function stillFrame(m: Media, at: number, cwd: string, signal: AbortSignal, small = false) {
  const key = digest([m.signature, at, small ? 3 : 2])
  const file = join(cache, 'frame-' + key + '.jpg')
  if (freshFile(file)) return file
  const output = join(cwd, key + '.jpg')
  const r = await run(
    'ffmpeg',
    [
      ...decoder(m, at),
      '-frames:v',
      '1',
      '-vf',
      (small ? 'scale=640:400' : 'scale=960:600') + ':force_original_aspect_ratio=decrease',
      '-q:v',
      '3',
      output,
    ],
    { signal, ms: 18000 },
  )
  if (r.code || !exists(output)) throw new Problem('Could not extract a frame. Try a nearby time.')
  renameSync(output, file)
  return file
}
export async function soundClip(
  m: Media,
  segment: Excerpt,
  cwd: string,
  index: number,
  signal: AbortSignal,
) {
  const file = join(cwd, 'clip-' + index + '.wav')
  const seconds = segment.end - segment.start
  if (!(seconds > 0 && seconds <= 15)) throw new Problem('Invalid audio range.')
  const r = await run(
    'ffmpeg',
    [
      ...decoder(m, segment.start),
      '-t',
      String(seconds),
      '-vn',
      '-map',
      '0:a:0',
      '-map_metadata',
      '-1',
      '-ac',
      '1',
      '-ar',
      '16000',
      '-c:a',
      'pcm_s16le',
      file,
    ],
    { signal, ms: 18000 },
  )
  if (r.code || !exists(file) || statSync(file).size <= 80)
    throw new Problem('The audio track could not be decoded.')
  return file
}
export async function prepare(
  m: Media,
  range: number[],
  at: number,
  signal: AbortSignal,
  stage: Stage,
  metrics: Meter,
  wide = false,
  observations?: Transcript,
): Promise<Prepared> {
  const [start, end] = range
  const before = Date.now()
  const count = wide
    ? Math.min(20, Math.max(4, Math.ceil((end - start) / 10)))
    : Math.min(7, Math.max(2, Math.ceil((end - start) / 10)))
  const nearest = taskTime(clamp(at, start, Math.max(start, end - 0.09)))
  const times = Array.from(
    new Set([
      ...Array.from({ length: count }, (_, i) =>
        taskTime(start + ((end - start) * (i + 0.15)) / count),
      ).filter((t) => Math.abs(t - nearest) > 0.45 && t < end - 0.05),
      nearest,
    ]),
  ).sort((a, b) => a - b)
  const frames: string[] = []
  const file = join(cache, 'words-' + digest([m.signature, start, end, model, 1]) + '.json')
  let transcript = observations ?? cached<Transcript>(file)
  const cwd = temp()
  try {
    stage(observations ? 'Checking the selected example in detail' : 'Extracting frames and local audio')
    async function words() {
      if (transcript || !m.audio) return
      const pcm = join(cwd, 'speech.pcm')
      const r = await run(
        'ffmpeg',
        [
          ...decoder(m, start),
          '-t',
          String(end - start),
          '-vn',
          '-ac',
          '1',
          '-ar',
          '16000',
          '-f',
          's16le',
          pcm,
        ],
        { signal },
      )
      if (r.code) throw new Problem('Audio decoding failed. Check the source.')
      stage('Transcribing locally with Whisper')
      const t = Date.now()
      const speech = await run(
        resolve('.venv/bin/python'),
        ['-I', resolve('scripts/transcribe.py'), pcm, model],
        { signal, ms: 180000 },
      )
      if (speech.code)
        throw new Problem(
          'Local Whisper is unavailable. Check the environment and model with npm run preflight.',
        )
      transcript = (JSON.parse(speech.out) as Transcript).map(([a, b, s]) => [
        taskTime(Math.min(end, start + a)),
        taskTime(Math.min(end, start + b)),
        s.slice(0, 420),
      ])
      save(file, transcript)
      metrics.whisperMs = Date.now() - t
    }
    async function extract(offset: number) {
      for (let i = offset; i < times.length; i += 3) {
        frames[i] = await stillFrame(m, times[i], cwd, signal)
      }
    }
    const tasks = await Promise.allSettled([words(), extract(0), extract(1), extract(2)])
    for (const t of tasks) if (t.status === 'rejected') throw t.reason
    metrics.prepareMs = (metrics.prepareMs || 0) + Date.now() - before
    return { images: frames, times, transcript: transcript || [], start, end, audio: m.audio }
  } finally {
    clean(cwd)
  }
}

// Read-only lookup. No download, decoding, transcription or model invocation.
export function preparedMedia(req: Snapshot): Media | undefined {
  if (req.fresh) return
  const id = videoId.parse(req.id)
  let offset = 0,
    file: string
  const mapping = settings.sources?.[id],
    stored = read<{ file: string; offset: number }>(join(cache, 'link-' + id + '.json'))
  if (/^sample-(cone|orbit|network)$/.test(id)) file = resolve('samples', id.slice(7) + '.mp4')
  else if (stored && /^file-[a-f0-9]{32}$/.test(stored.file) && freshFile(join(cache, stored.file))) {
    file = join(cache, stored.file)
    offset = stored.offset
  } else if (/^file-[a-f0-9]{32}$/.test(id)) file = join(cache, id)
  else if (mapping?.path) {
    file = resolve(mapping.path)
    offset = mapping.offset
  } else if (mapping?.url) {
    file = directTarget(mapping.url)
    offset = mapping.offset
    if (!freshFile(file)) return
  } else {
    file = join(cache, 'yt-' + id + '.mp4')
    if (!freshFile(file)) {
      if (hosted) {
        const info = cached<{ duration: number; audio: boolean; signature: string }>(
          join(library(), 'player-' + id + '.json'),
        )
        if (
          info &&
          info.duration > 0 &&
          info.duration <= 86400 &&
          (!req.duration || Math.abs(info.duration - req.duration) < 1) &&
          info.signature === digest(['player', id, info.duration, info.audio])
        )
          return { ...info, offset: 0, file: '', total: info.duration, playback: true }
        return
      }
      const start = Math.max(0, Math.floor(req.at - 74)),
        end = Math.ceil(Math.max(req.at + 2, 7))
      file = join(cache, 'yt-' + id + '-' + start + '-' + end + '.mp4')
      offset = start
      if (!freshFile(file)) return
    }
  }
  if (!exists(file)) return
  const signature = fingerprint(file, offset)
  const meta = cached<{ duration: number; audio: boolean }>(join(cache, 'info-' + signature + '.json'))
  if (!meta) return
  return { signature, file, offset, ...meta, total: req.duration || offset + meta.duration }
}

// Time alone is insufficient for a cache hit. Compare the clicked image to a
// previously analyzed whole-second frame in the same source, using FFmpeg.
export async function similarFrame(media: Media, a: number, b: number, signal: AbortSignal) {
  if (
    Math.floor(a) !== Math.floor(b) ||
    Math.min(a, b) < media.offset ||
    Math.max(a, b) > media.offset + media.duration
  )
    return false
  const input = (time: number) => [
    '-threads',
    '1',
    ...localFormats,
    '-ss',
    String(time - media.offset),
    '-i',
    media.file,
  ]
  const filter =
    '[0:v]setpts=PTS-STARTPTS,scale=160:90,format=yuv420p[v];[1:v]setpts=PTS-STARTPTS,scale=160:90,format=yuv420p[w];[v][w]blend=all_mode=difference,signalstats,metadata=mode=print:file=-'
  const { code, out } = await run(
    'ffmpeg',
    [
      '-nostdin',
      '-loglevel',
      'error',
      ...input(a),
      ...input(b),
      '-filter_complex',
      filter,
      '-frames:v',
      '1',
      '-an',
      '-f',
      'null',
      '-',
    ],
    { signal, ms: 5000 },
  )
  const mean = Number(out.match(/signalstats\.YAVG=([.\d]+)/)?.[1]),
    high = Number(out.match(/signalstats\.YHIGH=([.\d]+)/)?.[1])
  return code === 0 && mean < 0.75 && high < 2
}
