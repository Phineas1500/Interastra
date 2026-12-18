// For a prepared opening, the host is the video_read client. Keep the full
// original available for frame-accurate follow-ups without first uploading a
// lecture. Only decoded samples enter a request. All paths are server-owned.
import { readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { decoder, localFormats, type Media, type Stage } from '../companion/media.ts'
import { clean, Problem, run, temp } from '../companion/process.ts'
import { sampleRate, validStep, type ReadStep, type VideoInfo } from '../core/playback.ts'
import { playback } from './playback.ts'

const failed = () => new Problem('Could not read the prepared lesson. Check the media and retry.')

export async function filePlayback(m: Media, signal: AbortSignal, stage: Stage) {
  if (!m.file || m.playback || m.offset || !(m.duration > 0 && m.duration <= 86400)) throw failed()
  const meta = await run(
    'ffprobe',
    [
      '-v',
      'error',
      ...localFormats,
      '-select_streams',
      'v:0',
      '-show_entries',
      'stream=width,height,avg_frame_rate',
      '-of',
      'json',
      m.file,
    ],
    { signal, ms: 8000 },
  )
  if (meta.code) throw failed()
  const { width, height, avg_frame_rate } = JSON.parse(meta.out).streams[0]
  const [num, den] = String(avg_frame_rate).split('/').map(Number)
  const source_fps = Math.round((num / den) * 1000) / 1000
  if (
    !Number.isInteger(width) ||
    !Number.isInteger(height) ||
    width < 1 ||
    height < 1 ||
    width > 8192 ||
    height > 8192 ||
    width * height > 33554432 ||
    !(source_fps > 0 && source_fps <= 241)
  )
    throw failed()
  const info: VideoInfo = { width, height, duration_seconds: m.duration, source_fps, has_audio: m.audio }

  async function sample(t: number, args: string[], name: string, cap: number) {
    const work = temp()
    try {
      const out = join(work, name)
      const result = await run(
        'ffmpeg',
        [...decoder(m, t), '-map_metadata', '-1', '-threads', '1', ...args, out],
        { signal, ms: 12000 },
      )
      const bytes = statSync(out, { throwIfNoEntry: false })?.size
      if (result.code || !bytes || bytes > cap) throw failed()
      return readFileSync(out)
    } finally {
      clean(work)
    }
  }

  async function read(_: AbortSignal, step: ReadStep) {
    signal.throwIfAborted()
    if (!validStep(step, m.duration)) throw failed()
    if (step.type === 'metadata') return info
    if (step.type === 'audio') {
      const samples = Math.round((step.end - step.start) * sampleRate)
      const pcm = await sample(
        step.start,
        [
          '-vn',
          '-map',
          '0:a:0',
          '-ac',
          '1',
          // Align the first decoded packet to the requested clock. In
          // particular, WebM/Opus may start a few ms after the video.
          // Never pad a missing tail to pass off a truncated clip as whole.
          '-af',
          'aresample=' + sampleRate + ':first_pts=0,atrim=end_sample=' + samples,
          '-t',
          String(samples / sampleRate),
          '-f',
          's16le',
          '-c:a',
          'pcm_s16le',
        ],
        'clip.pcm',
        samples * 2,
      )
      if (pcm.length !== samples * 2) return { interrupted: true }
      return { pcm: pcm.toString('base64') }
    }
    if (step.source.width !== width || step.source.height !== height) throw failed()
    const { size, crop } = step
    const filter =
      'crop=' +
      [crop.width, crop.height, crop.x, crop.y].join(':') +
      ':exact=1,scale=' +
      size.width +
      ':' +
      size.height
    const frame = async (t: number) => {
      const bytes = await sample(
        t,
        ['-an', '-map', '0:v:0', '-frames:v', '1', '-vf', filter, '-q:v', '3'],
        'frame.jpg',
        1124800,
      )
      return 'data:image/jpeg;base64,' + bytes.toString('base64')
    }
    const frames: string[] = []
    for (let i = 0; i < step.times.length; i += 2) {
      // Two decodes at a time on the two-core service. Wait for both to
      // clean up even if one hit the final partial frame of a lesson.
      const pair = await Promise.allSettled(step.times.slice(i, i + 2).map(frame))
      signal.throwIfAborted()
      for (const result of pair) {
        if (result.status !== 'fulfilled') return { frames, interrupted: true }
        frames.push(result.value)
      }
    }
    return { frames }
  }
  return playback(info, signal, stage, read, 'file')
}
