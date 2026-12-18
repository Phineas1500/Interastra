import { join, resolve } from 'node:path'
import { readdirSync, statSync } from 'node:fs'
import { exists, hosted, Problem, run, settings } from './process.ts'

export const maxBytes = Math.floor((settings.mediaMB || 320) * 1024 * 1024)
export function youtubeKey(id: string) {
  return /^[a-zA-Z0-9_-]{11}$/.test(id) && id !== 'sample-cone'
}

// Only a failed transport or a server-side human check qualifies for a second
// source. Private, restricted, oversized, live and rate-limited videos stop here.
export class SourceUnavailable extends Problem {}
export function canRetryDownload(log: string) {
  if (
    /private video|members.only|join this channel|age.restrict|confirm your age|not available in your country|geo.restrict|copyright|premium only|live event|not yet available|too many requests|http error 429|rate.limit|larger than max|not available in your region/i.test(
      log,
    )
  )
    return false
  return /confirm you.re not a bot|confirm you are not a bot|connection (?:reset|refused)|network is unreachable|temporary failure in name resolution|timed out|http error 50[234]/i.test(
    log,
  )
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
export function boundedFormat(bytes: number, httpsOnly = false) {
  const maximum = Math.floor(bytes * 0.85)
  const protocol = httpsOnly ? '[protocol=https]' : ''
  const video = 'bv[height<=1080][vcodec^=avc1]' + protocol
  return [
    video + '[filesize<' + maximum + ']+ba[ext=m4a]' + protocol,
    video + '[filesize_approx<' + maximum + ']+ba[ext=m4a]' + protocol,
    'b[ext=mp4][height<=720]' + protocol,
  ].join('/')
}

export async function fetchYouTube(
  id: string,
  cwd: string,
  signal: AbortSignal,
  range?: { start: number; end: number },
  httpsOnly = false,
) {
  if (!youtubeKey(id)) throw new Problem('Invalid YouTube lesson.')
  const url = 'https://www.youtube.com/watch?v=' + id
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
          ? boundedFormat(maxBytes, httpsOnly)
          : 'b[ext=mp4][height<=720]/bv[height<=720][vcodec^=avc1]+ba[ext=m4a]/b[height<=720]',
        '--max-filesize',
        String(maxBytes),
        '--match-filter',
        '!is_live & !is_upcoming & duration <= 86400',
        '--merge-output-format',
        'mp4',
        '--remux-video',
        'mp4',
        ...(range
          ? ['--download-sections', '*' + range.start + '-' + range.end, '--force-keyframes-at-cuts']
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

    signal.throwIfAborted()
    if (result.code || !exists(file) || statSync(file).size > maxBytes) {
      const message =
        'yt-dlp could not obtain an authorized, bounded video. Check for updates, availability or access restrictions, or use a video file.'
      if (result.code && canRetryDownload(result.err + '\n' + result.out))
        throw new SourceUnavailable(message)
      throw new Problem(message)
    }
    return file
  } finally {
    clearInterval(watch)
  }
}
