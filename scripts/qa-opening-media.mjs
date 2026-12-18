// Reproducible, local-only measurement of Chrome's capture clock. Generate a
// known signal so that silent, pitch-shifted or temporally wrong audio fails.
import { chromium } from 'playwright'
import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import assert from 'node:assert/strict'

const dir = mkdtempSync(join(tmpdir(), 'interastra-media-'))
process.env.INTERASTRA_HOME = dir
let browser
try {
  const input = join(dir, 'clock.webm')
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=red:s=256x144:d=12:r=24',
    '-f',
    'lavfi',
    '-i',
    'aevalsrc=0.4*sin(2*PI*if(lt(t\\,4)\\,440\\,if(lt(t\\,7)\\,880\\,1200))*t):d=12:s=48000',
    '-c:v',
    'libvpx-vp9',
    '-c:a',
    'libopus',
    input,
  ])
  const bundle = await build({
    entryPoints: ['src/extension/playback.ts'],
    bundle: true,
    format: 'iife',
    globalName: 'MediaReader',
    write: false,
  })
  browser = await chromium.launch({
    channel: 'chromium',
    headless: true,
    args: ['--mute-audio', '--autoplay-policy=no-user-gesture-required'],
  })
  const p = await browser.newPage()
  await p.route('**/*', (r) => {
    const url = r.request().url()
    if (url === 'http://127.0.0.1:47632/')
      return r.fulfill({
        contentType: 'text/html',
        body: '<video preload="auto" controls></video>',
      })
    return r.abort()
  })
  await p.goto('http://127.0.0.1:47632/')
  // Give Chrome a fully seekable file. Playwright's fulfilled responses do
  // not implement HTTP byte ranges, which can pin the player at zero.
  await p.evaluate((encoded) => {
    const bytes = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0))
    document.querySelector('video').src = URL.createObjectURL(new Blob([bytes], { type: 'video/webm' }))
  }, readFileSync(input).toString('base64'))
  await p.waitForFunction(() => document.querySelector('video').readyState > 2)
  await p.evaluate(
    bundle.outputFiles[0].text + '\nglobalThis.reader=new MediaReader.PlaybackReader();void 0',
  )
  const cases = await p.evaluate(async () => {
    const v = document.querySelector('video')
    v.playbackRate = 1.25
    v.currentTime = 0.5
    await new Promise((r) => (v.onseeked = r))
    const results = []
    for (const mode of ['survey', 'normal', 'cancel']) {
      const record = { type: 'audio', start: 1, end: 9, ...(mode !== 'normal' ? { survey: true } : {}) }
      const start = performance.now()
      const request = globalThis.reader.request(record, () => v)
      if (mode === 'cancel') setTimeout(() => globalThis.reader.cancel(), 250)
      try {
        const { pcm } = await request
        const samples = new Int16Array(Uint8Array.from(atob(pcm), (c) => c.charCodeAt(0)).buffer)
        const hz = Array.from({ length: 16 }, (_, i) => {
          const a = samples.slice(i * 8000, (i + 1) * 8000)
          return a.filter((s, k) => s > 0 && a[k - 1] <= 0).length * 2
        })
        results.push({ mode, hz, ms: Math.round(performance.now() - start), samples: samples.length })
      } catch (err) {
        if (mode !== 'cancel') throw err
        results.push({ mode, cancelled: true })
      }
      results.at(-1).restored =
        v.paused &&
        !v.muted &&
        v.preservesPitch &&
        v.playbackRate === 1.25 &&
        Math.abs(v.currentTime - 0.5) < 0.04
    }
    return results
  })
  assert.ok(cases.every((c) => c.restored))
  assert.ok(cases[2].cancelled)
  for (const { mode, hz, ms, samples } of cases.slice(0, 2)) {
    assert.equal(samples, 128000)
    for (const i of [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 13, 14, 15])
      assert.ok(Math.abs(hz[i] - (i < 6 ? 440 : i < 12 ? 880 : 1200)) <= 4)
    console.log(mode, ms, 'ms for 8 s at', hz[2], hz[8], hz[14], 'Hz')
  }
  assert.ok(cases[0].ms < cases[1].ms * 0.6)
  const { localMedia } = await import('../src/companion/media.ts')
  const { filePlayback, SampleCache } = await import('../src/hosted/file-reader.ts')
  const { digest } = await import('../src/companion/process.ts')
  const signal = new AbortController().signal
  const source = await localMedia(input, 0, 0, signal)
  let hits = 0,
    misses = 0
  const cache = new (class extends SampleCache {
    get(key) {
      const value = super.get(key)
      if (value) hits++
      else misses++
      return value
    }
  })()
  const prime = async (m) => {
    const file = await filePlayback(m, signal, () => {}, cache)
    const start = performance.now()
    await file.prime({ id: 'synthetic01', at: 0, scope: 'moment', duration: m.duration, intent: '' })
    return { file, ms: Math.round(performance.now() - start) }
  }
  const { file, ms } = await prime(source)
  assert.ok(file.evidence.times.length >= 8 && file.evidence.audio.length)
  assert.equal(hits, 0)
  const expected = misses
  assert.ok(expected > file.evidence.times.length)
  const second = await prime(source)
  assert.equal(hits, expected)
  assert.equal(misses, expected)
  assert.equal(digest(file.preview), digest(second.file.preview))
  assert.deepEqual(second.file.evidence, file.evidence)
  assert.notEqual(second.file.evidence, file.evidence)
  console.log('Identical frames and audio across two jobs.', ms, 'ms cold,', second.ms, 'ms reused')
  const replaced = await prime({ ...source, signature: 'replaced' })
  assert.equal(digest(replaced.file.preview), digest(file.preview))
  assert.equal(hits, expected)
  assert.equal(misses, expected * 2)
  const follow = await file.read({
    type: 'video_read_call',
    execution: 'client',
    status: 'completed',
    video_id: 'lesson',
    modalities: ['frames', 'audio'],
    start_seconds: 4,
    end_seconds: 6,
    frames: { fps: 1.5, crop: { x: 48, y: 24, width: 128, height: 96 }, size: { width: 96, height: 72 } },
  })
  assert.equal(follow.frames?.length, 3)
  assert.equal(follow.audio?.start_seconds, 4)
  assert.equal(Buffer.from(follow.audio.audio_url.split(',')[1], 'base64').length, 64044)
  assert.ok(!JSON.stringify(file.evidence).includes('base64'))
  assert.equal(second.file.evidence.reads.length, file.evidence.reads.length - 1)
  assert.equal(hits, expected)
  console.log(
    'Cancellation, state restoration, prepared survey and an independent cropped A/V read passed.',
  )
} finally {
  await browser?.close()
  rmSync(dir, { recursive: true, force: true })
}
