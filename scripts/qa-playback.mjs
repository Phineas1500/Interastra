// Diagnose a player-only read in disposable Chrome. No extension identity,
// API service, model, host cookies, saved scene or media cache is involved.
import { chromium } from 'playwright'
import { build } from 'esbuild'
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { playback } from '../src/hosted/playback.ts'

const [id, atArg, offsetsArg] = process.argv.slice(2)
const at = Number(atArg)
const offsets = (offsetsArg || '0,2,6,16,25,36,46,54,61,82,116').split(',').map(Number)
assert.match(id ?? '', /^[A-Za-z0-9_-]{11}$/)
assert.ok(Number.isFinite(at) && at >= 0 && at < 86400)
assert.ok(
  offsets.length <= 28 &&
    offsets.every((t, i) => Number.isFinite(t) && t >= -60 && t < 86400 && (!i || t > offsets[i - 1])),
)
const inspect = process.argv.includes('--inspect')
const folder = join('docs/screenshots/playback', id, String(at))
if (inspect) mkdirSync(folder, { recursive: true })
const bundle = await build({
  entryPoints: ['src/extension/playback.ts'],
  bundle: true,
  format: 'iife',
  globalName: 'InterastraCapture',
  write: false,
})
const browser = await chromium.launch({
  channel: 'chromium',
  headless: true,
  args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'],
})
try {
  const page = await browser.newPage({ viewport: { width: 1360, height: 850 } })
  await page.goto('https://www.youtube.com/watch?v=' + id + '&t=' + Math.floor(at) + 's', {
    waitUntil: 'domcontentloaded',
  })
  const video = page.locator('#movie_player video.html5-main-video').first()
  await video.waitFor()
  await page.waitForFunction(
    (at) => {
      const v = document.querySelector('#movie_player video.html5-main-video')
      if (
        !v ||
        v.closest('.ad-showing,.ad-interrupting') ||
        v.seeking ||
        v.readyState < 2 ||
        v.mediaKeys ||
        !(v.duration > at && Number.isFinite(v.duration))
      )
        return false
      v.pause()
      if (Math.abs(v.currentTime - at) >= 0.03) {
        v.currentTime = at
        return false
      }
      return true
    },
    at,
    { timeout: 80000 },
  )
  await page.evaluate(
    bundle.outputFiles[0].text +
      '\n globalThis.interastraReader = new InterastraCapture.PlaybackReader(); void 0',
  )
  const state = () =>
    video.evaluate((v) => ({
      at: v.currentTime,
      rate: v.playbackRate,
      pitch: v.preservesPitch,
      muted: v.muted,
      paused: v.paused,
      buffered: Array.from({ length: v.buffered.length }, (_, i) => [
        v.buffered.start(i),
        v.buffered.end(i),
      ]),
      error: !!v.error || !!v.closest('.ytp-error'),
    }))
  const read = (step) =>
    video.evaluate(
      (v, s) =>
        globalThis.interastraReader.request(s, () =>
          document.querySelector('#movie_player video.html5-main-video') === v ? v : undefined,
        ),
      step,
    )
  const before = await state()
  const started = performance.now()
  const metadata = await read({ type: 'metadata' })
  const { width, height, duration_seconds: duration, has_audio: audio } = metadata
  const source = { width, height }
  const size = { width: 480, height: Math.round((height * 480) / width) }
  const times = offsets.map((t) => at + t).filter((t) => t >= 0 && t < duration)
  console.log('Before', JSON.stringify(before))
  if (process.argv.includes('--opening')) {
    const reader = playback(metadata, new AbortController().signal, console.log, async (_, step) => {
      const tick = performance.now()
      const data = await read(step)
      console.log(
        step.type,
        step.times ?? [step.start, step.end],
        Math.round(performance.now() - tick),
        'ms',
        data.interrupted ? 'partial' : 'complete',
      )
      return data
    })
    await reader.prime({ id, at, duration, scope: 'moment', intent: '' })
    console.log('Survey time', Math.round(performance.now() - started), 'ms', reader.evidence.times)
    let i = 0
    for (const clip of reader.preview.filter((x) => x.type === 'input_audio')) {
      const data = Buffer.from(clip.audio_url.split(',')[1], 'base64')
      const samples = new Int16Array(data.buffer, data.byteOffset + 44, (data.length - 44) / 2)
      console.log(
        'Audio seconds',
        samples.length / 16000,
        'RMS',
        Math.round(Math.sqrt(samples.reduce((s, x) => s + x * x, 0) / samples.length)),
      )
      if (inspect) writeFileSync(join(folder, 'sample-' + i++ + '.wav'), data)
    }
    if (inspect)
      for (const t of reader.evidence.times) {
        const url = await reader.thumbnail(t)
        writeFileSync(join(folder, t + '.jpg'), Buffer.from(url.split(',')[1], 'base64'))
      }
  } else {
    if (audio && duration - at > 5) {
      const clip = await read({ type: 'audio', start: at, end: at + 4.5 })
      assert.equal(Buffer.from(clip.pcm, 'base64').length, 144000)
      console.log('Buffer after 4.5 seconds of lesson audio', (await state()).buffered)
    }
    for (let i = 0; i < times.length; i += 4) {
      const batch = times.slice(i, i + 4)
      const started = performance.now()
      const result = await read({
        type: 'frames',
        source,
        size,
        crop: { x: 0, y: 0, ...source },
        times: batch,
      })
      console.log(
        'Frames',
        batch.slice(0, result.frames.length),
        'in',
        Math.round(performance.now() - started),
        'ms',
        result.interrupted ? 'stopped at ' + batch[result.frames.length] : 'complete',
      )
      assert.ok(
        result.interrupted ? result.frames.length < batch.length : result.frames.length === batch.length,
      )
      if (inspect)
        for (const [j, url] of result.frames.entries()) {
          assert.match(url, /^data:image\/jpeg;base64,\/9j\//)
          writeFileSync(join(folder, batch[j] + '.jpg'), Buffer.from(url.split(',')[1], 'base64'))
        }
      if (result.interrupted) break
    }
  }
  await page.waitForTimeout(550)
  const after = await state()
  console.log('After', JSON.stringify(after))
  assert.ok(
    !after.error &&
      after.paused &&
      before.rate === after.rate &&
      before.pitch === after.pitch &&
      before.muted === after.muted &&
      Math.abs(after.at - before.at) < 0.05,
  )
} finally {
  await browser.close()
}
