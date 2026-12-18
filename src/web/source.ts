import { el } from '../client/ui.ts'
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
export function attachSource(pos: Position, local?: LocalSource) {
  const { id, at } = pos
  const mount = document.querySelector<HTMLElement>('#playerMount')!
  const note = document.querySelector<HTMLElement>('#embedNote')!
  const when = document.querySelector<HTMLInputElement>('#when')!
  const use = document.querySelector<HTMLButtonElement>('#useTime')!
  const go = document.querySelector<HTMLButtonElement>('#moment')!
  const video = local?.id === id ? local.video : undefined
  let current = at,
    player: HTMLIFrameElement | undefined
  when.value = fmt(at)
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
  use.onclick = () => {
    pause()
    when.value = fmt(video?.currentTime ?? current)
    when.focus()
  }
  const online = el('a', '', 'Watch on YouTube')
  const blocked = () =>
    note.replaceChildren('Playback unavailable here. You can still enter a time. ', online)
  const message = (e: MessageEvent) => {
    if (
      e.origin !== origin ||
      e.source !== player?.contentWindow ||
      e.data?.id !== id ||
      e.data?.interastra !== 1
    )
      return
    if (e.data.error) {
      blocked()
      return
    }
    if (Number.isFinite(e.data.time) && e.data.time >= 0 && e.data.time < 86400) {
      // YouTube reports zero before a cued start time is actually played.
      current = e.data.time || (e.data.state === -1 || e.data.state === 5 ? at : 0)
      update()
    }
  }
  if (video) {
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
    note.append(online)
    player = el('iframe')
    player.title = 'Original lesson'
    player.src = origin + '/?v=' + id + '&t=' + at
    player.allowFullscreen = true
    player.allow = 'encrypted-media; fullscreen; picture-in-picture'
    player.referrerPolicy = 'strict-origin-when-cross-origin'
    addEventListener('message', message)
    mount.append(player)
  }
  const timer = setTimeout(() => {
    if (player && use.disabled) blocked()
  }, 11000)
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
      pause()
      removeEventListener('message', message)
      video?.removeEventListener('timeupdate', update)
      mount.replaceChildren()
    },
  }
}
