// Runs in the isolated YouTube content script. Read only the lesson video
// and its captions. Never capture the surrounding tab, cookies or page HTML.
type Cue = [number, number, string]
type Frame = { at: number; image: string }
export type Sample = { frames: Frame[]; transcript: Cue[] }
const clean = (s: string) => s.replace(/\s+/g, ' ').trim().slice(0, 400)
function picture(v: HTMLVideoElement, width = 1080): Frame {
  if (v.seeking || v.readyState < 2 || !v.videoWidth || !v.videoHeight || v.mediaKeys) throw Error()
  const c = document.createElement('canvas')
  const ratio = Math.min(1, width / Math.max(v.videoWidth, v.videoHeight))
  c.width = Math.max(1, Math.round(v.videoWidth * ratio))
  c.height = Math.max(1, Math.round(v.videoHeight * ratio))
  c.getContext('2d', { alpha: false })!.drawImage(v, 0, 0, c.width, c.height)
  const image = c.toDataURL('image/jpeg', 0.82)
  if (image.length > 850000 || !image.startsWith('data:image/jpeg;base64,')) throw Error()
  return { at: v.currentTime, image }
}
function visibleCaption(v: HTMLVideoElement) {
  const spans = v.closest('#movie_player')?.querySelectorAll<HTMLElement>('.ytp-caption-segment')
  return clean(
    [...(spans ?? [])]
      .filter((s) => s.getClientRects().length)
      .map((s) => s.innerText)
      .join(' '),
  )
}
function cues(v: HTMLVideoElement, start: number, end: number) {
  const result: Cue[] = []
  for (const track of v.textTracks) {
    if (!['captions', 'subtitles'].includes(track.kind) || !track.cues || track.mode === 'disabled')
      continue
    for (const cue of track.cues) {
      if (cue.startTime > end) break
      if (!(cue instanceof VTTCue) || cue.endTime < start) continue
      const text = clean(cue.text)
      if (text) result.push([Math.max(start, cue.startTime), Math.min(end, cue.endTime), text])
      if (result.length >= 4000) break
    }
    if (result.length) break
  }
  return result
}

function seek(v: HTMLVideoElement, t: number, signal: AbortSignal) {
  if (signal.aborted) return Promise.reject(Error())
  if (!v.seeking && v.readyState >= 2 && Math.abs(v.currentTime - t) < 0.035) return Promise.resolve()
  return new Promise<void>((ok, fail) => {
    const stop = () => {
      clearTimeout(timeout)
      v.removeEventListener('seeked', ready)
      v.removeEventListener('loadeddata', ready)
      signal.removeEventListener('abort', cancel)
    }
    const cancel = () => {
      stop()
      fail(Error())
    }
    const ready = () => {
      if (!v.seeking && v.readyState >= 2 && Math.abs(v.currentTime - t) < 0.12) {
        stop()
        ok()
      }
    }
    const timeout = window.setTimeout(cancel, 4500)
    v.addEventListener('seeked', ready)
    v.addEventListener('loadeddata', ready)
    signal.addEventListener('abort', cancel, { once: true })
    try {
      v.currentTime = t
    } catch {
      cancel()
    }
  })
}

export class BrowserFrames {
  private watching = 0
  private history: Frame[] = []
  private captions: Cue[] = []
  private active?: { id: string; controller: AbortController }
  private wide: Frame[] = []
  stop(id?: string) {
    if (!id || id === this.active?.id) {
      this.active?.controller.abort()
      this.active = undefined
    }
  }
  clear() {
    clearInterval(this.watching)
    this.stop()
    this.history = []
    this.captions = []
    this.wide = []
  }
  watch(get: () => HTMLVideoElement | undefined) {
    this.clear()
    const tick = () => {
      const v = get()
      if (!v || v.paused || v.seeking || v.readyState < 2 || document.hidden || this.active) return
      const t = v.currentTime
      const text = visibleCaption(v)
      const last = this.captions.at(-1)
      if (text) {
        if (last && last[2] === text && t >= last[0] && t - last[1] < 2) last[1] = t
        else this.captions.push([t, t, text])
      }
      this.captions = this.captions.filter((c) => c[1] > t - 72 && c[0] <= t).slice(-80)
      const prev = this.history.at(-1)
      if (!prev || t - prev.at >= 6 || t < prev.at) {
        try {
          this.history.push(picture(v, 680))
        } catch {
          /* Protected or unready frames stay unread. */
        }
        this.history = this.history.filter((f) => f.at >= t - 72 && f.at <= t).slice(-12)
      }
    }
    this.watching = window.setInterval(tick, 750)
    tick()
  }
  async capture(
    job: string,
    at: number,
    whole: boolean,
    get: () => HTMLVideoElement | undefined,
  ): Promise<Sample> {
    this.stop()
    const v = get()
    if (
      !v ||
      !v.paused ||
      !Number.isFinite(v.duration) ||
      !Number.isFinite(at) ||
      at < 0 ||
      at > v.duration
    )
      throw Error()
    const controller = new AbortController()
    this.active = { id: job, controller }
    const { signal } = controller
    const original = v.currentTime
    const frames: Frame[] = []
    let moved = false
    const valid = () => !signal.aborted && get() === v && v.paused
    const restore = () => {
      if (moved && get() === v && v.paused) {
        moved = false
        try {
          v.currentTime = original
        } catch {
          /* Video may have unloaded while seeking. */
        }
      }
    }
    signal.addEventListener('abort', restore, { once: true })
    const spoken: Cue[] = []
    const sample = async (time: number, width: number) => {
      if (!valid()) throw Error()
      if (v.seeking || Math.abs(v.currentTime - time) > 0.035 || v.readyState < 2) {
        moved = true
        await seek(v, time, signal)
        // Give the player's caption layer a paint after a seek.
        await new Promise<void>((ok) => {
          const timeout = setTimeout(ok, 100)
          requestAnimationFrame(() => {
            clearTimeout(timeout)
            ok()
          })
        })
      }
      if (!valid()) throw Error()
      const frame = picture(v, width)
      frames.push(frame)
      const text = visibleCaption(v)
      if (text) spoken.push([frame.at, frame.at, text])
    }
    try {
      if (whole) {
        const n = Math.max(3, Math.min(10, Math.ceil(v.duration / 35) + 2))
        for (let i = 0; i < n; i++) {
          await sample((v.duration * (i + 0.5)) / n, 800)
        }
        this.wide = frames.slice()
      } else {
        const cached = this.wide.find((x) => Math.abs(x.at - at) < 0.03)
        if (cached && Math.abs(original - at) > 0.035) frames.push(cached)
        else await sample(at, 1080)
        frames.unshift(...this.history.filter((f) => f.at < at - 1 && f.at >= at - 72).slice(-8))
      }
      const start = whole ? 0 : Math.max(0, at - 72),
        end = whole ? v.duration : Math.min(v.duration, at + 0.25)
      const native = cues(v, start, end)
      const captions = native.length
        ? native
        : [...this.captions, ...spoken].filter(([t]) => t >= start && t <= end)
      captions.sort((a, b) => a[0] - b[0])
      const transcript =
        captions.length <= 90
          ? captions
          : Array.from({ length: 90 }, (_, i) => captions[Math.round((i * (captions.length - 1)) / 89)])
      return { frames, transcript }
    } finally {
      signal.removeEventListener('abort', restore)
      if (this.active?.id === job) {
        this.active = undefined
        restore()
      }
    }
  }
}
