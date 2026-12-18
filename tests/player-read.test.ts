import test from 'node:test'
import assert from 'node:assert/strict'
import { PlaybackReader } from '../src/extension/playback.ts'
import type { ReadStep } from '../src/core/playback.ts'

const size = { width: 640, height: 360 }
const frames: ReadStep = {
  type: 'frames',
  times: [2, 4, 180],
  source: size,
  size,
  crop: { x: 0, y: 0, ...size },
}
const image = 'data:image/jpeg;base64,a'
// A stalled HTMLMediaElement leaves seeking=true until the next seek.
function player() {
  let time = 1
  const v = {
    get currentTime() {
      return time
    },
    set currentTime(t: number) {
      time = t
    },
    duration: 360,
    get seeking() {
      return time === 180
    },
    get readyState() {
      return time === 180 ? 1 : 4
    },
    paused: true,
    pause() {
      this.paused = true
    },
    playbackRate: 1.25,
    muted: false,
    videoWidth: 640,
    videoHeight: 360,
    captureStream() {
      throw Error('Frame reads should not request sound')
    },
    mediaKeys: null as object | null,
    ad: false,
    closest() {
      return this.ad ? {} : null
    },
  }
  return v
}
const canvas = { getContext: () => ({ drawImage: () => {} }), toDataURL: () => image }

test('foreground capture restores the click after an interrupted seek and never keeps a partial on cancellation', async (t) => {
  const old = Object.getOwnPropertyDescriptor(globalThis, 'document')
  Object.defineProperty(globalThis, 'document', {
    configurable: true,
    value: { createElement: () => canvas },
  })
  t.after(() => {
    if (old) Object.defineProperty(globalThis, 'document', old)
    else Reflect.deleteProperty(globalThis, 'document')
  })
  const reader = new PlaybackReader()
  for (const event of ['stall', 'cancel', 'navigation', 'ads', 'protected']) {
    const v = player()
    let active = true
    const get = () => (active ? (v as unknown as HTMLVideoElement) : undefined)
    // Advance only the per-seek clock while the last frame is pending.
    let now = 0
    const clock = t.mock.method(performance, 'now', () => now)
    const pending = reader.request(frames, get)
    await new Promise((ok) => setTimeout(ok, 5))
    assert.equal(v.currentTime, 180)
    now = 3000
    if (event === 'cancel') reader.cancel()
    if (event === 'navigation') active = false
    if (event === 'ads') v.ad = true
    if (event === 'protected') v.mediaKeys = {}
    if (event === 'stall') assert.deepEqual(await pending, { interrupted: true, frames: [image, image] })
    else await assert.rejects(pending)
    if (active) assert.equal(v.currentTime, 1)
    assert.equal(v.muted, false)
    assert.equal(v.paused, true)
    assert.equal(v.playbackRate, 1.25)
    clock.mock.restore()
  }
})
