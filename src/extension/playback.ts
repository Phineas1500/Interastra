import { sampleRate, validStep, type ReadStep, type VideoInfo } from '../core/playback.ts'

type Player = HTMLVideoElement & { captureStream: () => MediaStream }
function encode(samples: Int16Array) {
  const bytes = new Uint8Array(samples.buffer, 0, samples.byteLength)
  let s = ''
  for (let i = 0; i < bytes.length; i += 16384) s += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(s)
}
const wait = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms))
// Only a slow seek in the same, still-valid video can yield partial media.
// Cancellation, ads, a source change and a protected player always fail closed.
class BufferStall extends Error {}

// Only the same authorized, unprotected HTML video element may supply
// frames and sound. Never request a screen, tab or microphone stream.
export class PlaybackReader {
  private stop?: () => void
  cancel() {
    this.stop?.()
  }
  async request(step: ReadStep, get: () => HTMLVideoElement | undefined) {
    if (this.stop) throw Error()
    const v = get() as Player | undefined
    if (
      !v ||
      !v.paused ||
      v.mediaKeys ||
      !validStep(step, v.duration) ||
      typeof v.captureStream !== 'function'
    )
      throw Error()
    const video = v
    const original = { t: v.currentTime, rate: v.playbackRate, mute: v.muted, pitch: v.preservesPitch }
    let active = true,
      stream: MediaStream | undefined,
      context: AudioContext | undefined
    const deadline = performance.now() + 24000
    function current() {
      if (
        !active ||
        performance.now() > deadline ||
        video.mediaKeys ||
        get() !== video ||
        video.closest('.ad-showing,.ad-interrupting')
      )
        throw Error()
    }
    const restore = () => {
      if (!active) return
      active = false
      for (const track of stream?.getTracks() ?? []) track.stop()
      void context?.close().catch(() => {})
      if (get() === v) {
        v.pause()
        if (Math.abs(v.currentTime - original.t) > 0.001) v.currentTime = original.t
        if (v.playbackRate !== original.rate) v.playbackRate = original.rate
      }
      if (v.muted !== original.mute) v.muted = original.mute
      if (v.preservesPitch !== original.pitch) v.preservesPitch = original.pitch
      this.stop = undefined
    }
    this.stop = restore
    async function seek(t: number) {
      current()
      // A distant seek can leave the player buffering for 20 s and eventually
      // unload it. Return to the click well before that happens.
      const until = performance.now() + (step.type === 'frames' && step.survey ? 650 : 2400)
      if (Math.abs(video.currentTime - t) > 0.001) video.currentTime = t
      while (video.seeking || video.readyState < 2) {
        // Wake on a decoded seek instead of rounding every fast, buffered
        // seek up to the next polling interval. The timer covers stalls.
        if (video.seeking && video.addEventListener) {
          await new Promise<void>((resolve) => {
            const done = () => {
              clearTimeout(timer)
              video.removeEventListener('seeked', done)
              resolve()
            }
            const timer = setTimeout(done, 40)
            video.addEventListener('seeked', done, { once: true })
          })
        } else await wait(15)
        current()
        if (!video.paused) throw Error()
        if (performance.now() > until) throw new BufferStall()
      }
      if (Math.abs(video.currentTime - t) > 0.08 || !video.paused) throw Error()
    }
    async function play() {
      let started = false
      let failed = false
      const until = performance.now() + 3400
      void video.play().then(
        () => {
          started = true
        },
        () => {
          failed = true
        },
      )
      while (!started) {
        await wait(20)
        current()
        if (failed) throw Error()
        if (performance.now() > until) throw new BufferStall()
      }
    }
    try {
      if (step.type === 'frames') {
        const { times, crop, source, size } = step
        const canvas = document.createElement('canvas')
        canvas.width = size.width
        canvas.height = size.height
        const ctx = canvas.getContext('2d', { alpha: false })!
        const frames: string[] = []
        for (const t of times) {
          try {
            await seek(t)
          } catch (error) {
            if (!(error instanceof BufferStall)) throw error
            current()
            return { frames, interrupted: true }
          }
          current()
          const x = v.videoWidth / source.width,
            y = v.videoHeight / source.height
          ctx.drawImage(
            v,
            crop.x * x,
            crop.y * y,
            crop.width * x,
            crop.height * y,
            0,
            0,
            size.width,
            size.height,
          )
          const image = canvas.toDataURL('image/jpeg', 0.85)
          if (image.length > 1500000) throw Error()
          frames.push(image)
        }
        return { frames }
      }
      v.muted = true
      // In the opening survey, move the media clock and the recording clock
      // together. Three seconds of original sound produce 48,000 samples in
      // one second. Encoding as 16 kHz restores the original pitch and time.
      // Pitch correction (the default) would instead distort the recording.
      const speed = step.type === 'audio' && step.survey && typeof original.pitch === 'boolean' ? 3 : 1
      if (speed > 1) v.preservesPitch = false
      v.playbackRate = speed
      await seek(step.type === 'audio' ? step.start : Math.min(original.t, Math.max(0, v.duration - 0.7)))
      stream = v.captureStream()
      if (step.type === 'metadata') {
        const samples: number[] = []
        let last: { mediaTime: number; presentedFrames: number } | undefined
        const tick: VideoFrameRequestCallback = (_, info) => {
          if (!active) return
          if (last && info.mediaTime > last.mediaTime && info.presentedFrames > last.presentedFrames) {
            const fps = (info.presentedFrames - last.presentedFrames) / (info.mediaTime - last.mediaTime)
            if (fps > 0 && fps <= 241) samples.push(fps)
          }
          last = info
          if (samples.length < 4) v.requestVideoFrameCallback(tick)
        }
        v.requestVideoFrameCallback(tick)
        await play()
        while (samples.length < 3 && !v.ended) {
          current()
          await wait(25)
        }
        current()
        if (!samples.length) throw Error()
        const fps = samples.sort((a, b) => a - b)[Math.floor(samples.length / 2)]
        return {
          width: v.videoWidth,
          height: v.videoHeight,
          duration_seconds: v.duration,
          source_fps: Math.round(fps * 1000) / 1000,
          has_audio: stream.getAudioTracks().length > 0,
        } satisfies VideoInfo
      }
      if (!stream.getAudioTracks().length) throw Error()
      const length = Math.round((step.end - step.start) * sampleRate)
      const samples = new Int16Array(length)
      const ctx = (context = new AudioContext({ sampleRate: sampleRate * speed }))
      if (ctx.sampleRate !== sampleRate * speed) throw Error()
      const source = ctx.createMediaStreamSource(stream)
      const recorder = ctx.createScriptProcessor(1024, 1, 1)
      let n = 0
      recorder.onaudioprocess = (e) => {
        if (!active || v.paused || v.seeking || v.readyState < 2 || get() !== v) return
        const a = e.inputBuffer.getChannelData(0)
        for (let i = 0; i < a.length && n < length; i++)
          samples[n++] = Math.max(-32768, Math.min(32767, Math.round(a[i] * 32767)))
      }
      source.connect(recorder)
      // Output is left silent. Only downmixed samples from this player are read.
      recorder.connect(ctx.destination)
      await ctx.resume()
      current()
      await play()
      let last = performance.now(),
        count = 0
      while (n < length && !v.ended && v.currentTime < step.end + 0.14) {
        await wait(20)
        current()
        if (
          !v.muted ||
          v.playbackRate !== speed ||
          (speed > 1 && v.preservesPitch) ||
          v.currentTime < step.start - 0.1 ||
          v.paused
        )
          throw Error()
        if (count !== n) {
          count = n
          last = performance.now()
        } else if (performance.now() - last > 2600) throw new BufferStall()
      }
      current()
      recorder.disconnect()
      source.disconnect()
      if (n < Math.max(200, length - 0.16 * sampleRate)) throw Error()
      return { pcm: encode(samples) }
    } catch (error) {
      if (step.type === 'audio' && error instanceof BufferStall) {
        current()
        return { interrupted: true }
      }
      throw error
    } finally {
      restore()
    }
  }
}
