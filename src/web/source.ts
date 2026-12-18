import { el, btn } from '../client/ui.ts'
import { fmt } from '../core/format.ts'
import { isLocal, watchLink, type Position } from './model.ts'
const origin = 'https://player.interastra.dev'
export const localSupported = () =>
  typeof (HTMLVideoElement.prototype as any).captureStream === 'function'
export async function localSource(file: File) {
  if (!localSupported()) throw Error('For video files, open this page in desktop Chrome or Edge.')
  if (!file.type.startsWith('video/') || !file.size) throw Error('Choose a playable video.')
  const video = el('video')
  video.preload = 'metadata'
  video.playsInline = true
  video.controls = true
  video.setAttribute('aria-label', 'Your video')
  const url = URL.createObjectURL(file)
  try {
    await new Promise<void>((ok, fail) => {
      const timer = setTimeout(() => fail(Error('Video metadata took too long to load.')), 12000)
      video.onloadedmetadata = () => {
        clearTimeout(timer)
        ok()
      }
      video.onerror = () => {
        clearTimeout(timer)
        fail(Error('This browser could not play the file. Try an MP4 or WebM video.'))
      }
      video.src = url
    })
    const duration = video.duration
    if (!(duration > 0 && duration <= 86400) || !video.videoWidth || video.mediaKeys)
      throw Error('Choose an unprotected video under 24 hours.')
    // A random source handle has no connection to the local file name.
    const id = 'file-' + crypto.randomUUID().replaceAll('-', '')
    return {
      video,
      duration,
      id,
      close() {
        video.pause()
        video.removeAttribute('src')
        video.load()
        URL.revokeObjectURL(url)
      },
    }
  } catch (e) {
    URL.revokeObjectURL(url)
    throw e
  }
}
export type LocalSource = Awaited<ReturnType<typeof localSource>>
export function attachSource(pos: Position, local?: LocalSource, reference?: string) {
  const { id, at } = pos
  const mount = document.querySelector<HTMLElement>('#playerMount')!
  const modes = document.querySelector<HTMLElement>('#sourceModes')!
  const note = document.querySelector<HTMLElement>('#embedNote')!
  const when = document.querySelector<HTMLInputElement>('#when')!
  const use = document.querySelector<HTMLButtonElement>('#useTime')!
  const go = document.querySelector<HTMLButtonElement>('#moment')!
  const video = local?.id === id ? local.video : undefined
  let current = at,
    player: HTMLIFrameElement | undefined
  when.value = fmt(at)
  modes.hidden = true
  use.hidden = false
  when.disabled = go.disabled = false
  note.replaceChildren()
  mount.replaceChildren()
  const send = (action: string, t?: number) =>
    player?.contentWindow?.postMessage({ id, action, at: t }, origin)
  const pause = () => {
    video?.pause()
    send('pause')
  }
  const update = () => {
    use.disabled = false
    const t = video?.currentTime ?? current
    use.textContent = 'Use ' + fmt(t)
    use.ariaLabel = 'Use video time ' + fmt(t)
  }
  use.disabled = true
  use.textContent = 'Use video time'
  use.removeAttribute('aria-label')
  use.onclick = () => {
    pause()
    when.value = fmt(video?.currentTime ?? current)
    when.focus()
  }
  const online = el('a', '', at ? 'Watch at ' + fmt(at) + ' on YouTube' : 'Watch on YouTube')
  let restarted = false
  let timer = 0,
    buffer = 0
  const restart = btn(
    'Play from beginning',
    () => {
      restarted = true
      current = 0
      loadPlayer()
      player?.focus()
    },
    'textAction',
  )
  const normal = () => note.replaceChildren(online)
  const blocked = (waiting = false) => {
    clearTimeout(buffer)
    use.disabled = true
    use.textContent = 'Use video time'
    use.removeAttribute('aria-label')
    const retry = at > 0 && !restarted
    const text = waiting
      ? 'YouTube is still loading this moment.'
      : retry
        ? 'YouTube couldn’t play this moment.'
        : 'Playback unavailable here. You can still enter a time.'
    note.replaceChildren(el('span', '', text))
    if (retry) note.append(restart)
    note.append(online)
  }
  function loadPlayer() {
    clearTimeout(timer)
    clearTimeout(buffer)
    buffer = 0
    use.disabled = true
    normal()
    player = el('iframe')
    player.title = 'Original lesson'
    player.src = origin + '/?v=' + id + (restarted ? '&t=0&play=1' : '&t=' + at)
    player.allowFullscreen = true
    player.allow = (restarted ? 'autoplay; ' : '') + 'encrypted-media; fullscreen; picture-in-picture'
    player.referrerPolicy = 'strict-origin-when-cross-origin'
    mount.replaceChildren(player)
    timer = window.setTimeout(() => blocked(true), 11000)
  }
  const message = (e: MessageEvent) => {
    if (
      e.origin !== origin ||
      e.source !== player?.contentWindow ||
      e.data?.id !== id ||
      e.data?.interastra !== 1
    )
      return
    if (e.data.error) {
      clearTimeout(timer)
      blocked()
      return
    }
    if (Number.isFinite(e.data.time) && e.data.time >= 0 && e.data.time < 86400) {
      clearTimeout(timer)
      if (e.data.state === 3 && !buffer) {
        buffer = window.setTimeout(() => blocked(true), 6500)
      } else if ([0, 1, 2, 5].includes(e.data.state)) {
        clearTimeout(buffer)
        buffer = 0
      }
      // A cued or buffering player can transiently report zero as it starts.
      if (e.data.time || ![-1, 3, 5].includes(e.data.state)) current = e.data.time
      if (use.disabled) normal()
      update()
    }
  }
  if (video) {
    // The sampling view temporarily disables seeking. Restore the controls
    // when the same element is reattached to a comparison.
    video.controls = true
    mount.append(video)
    video.currentTime = at
    video.addEventListener('timeupdate', update)
    note.textContent = 'From this browser. Sampled frames and audio are sent only on request.'
    update()
  } else if (isLocal(id)) {
    mount.append(el('p', '', 'Reopen the file to view the original video.'))
    when.disabled = go.disabled = true
  } else {
    online.href = watchLink(pos)
    online.target = '_blank'
    online.rel = 'noreferrer'
    addEventListener('message', message)
    if (!reference) loadPlayer()
    else {
      const choose = (still: boolean) => {
        showStill.setAttribute('aria-pressed', String(still))
        showVideo.setAttribute('aria-pressed', String(!still))
        use.hidden = still
        if (!still) {
          if (!player) {
            current = at
            restarted = false
            loadPlayer()
          }
          return
        }
        pause()
        clearTimeout(timer)
        clearTimeout(buffer)
        player = undefined
        const frame = el('img')
        frame.alt = 'Lesson frame near ' + fmt(at)
        frame.draggable = false
        frame.onerror = () => {
          if (!mount.contains(frame)) return
          modes.hidden = true
          choose(false)
        }
        frame.src = reference
        normal()
        mount.replaceChildren(frame)
      }
      const showStill = btn('Lesson frame · ' + fmt(at), () => choose(true))
      const showVideo = btn('Video', () => choose(false))
      modes.replaceChildren(showStill, showVideo)
      modes.hidden = false
      choose(true)
    }
  }
  return {
    id,
    pause,
    video,
    seek(t: number) {
      if (video) video.currentTime = t
      send('seek', t)
      when.value = fmt(t)
    },
    destroy() {
      clearTimeout(timer)
      clearTimeout(buffer)
      pause()
      removeEventListener('message', message)
      video?.removeEventListener('timeupdate', update)
      modes.replaceChildren()
      modes.hidden = true
      mount.replaceChildren()
    },
  }
}
