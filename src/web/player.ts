// Kept on a separate origin with no app storage or session capability. The
// parent can pause or seek, and receives timing only. No player pixels.
type MediaPlayer = {
  getCurrentTime(): number
  getDuration(): number
  getPlayerState(): number
  pauseVideo(): void
  seekTo(seconds: number, allow: boolean): void
}
type Events = { onReady: () => void; onError: (e: { data: number }) => void; onStateChange: () => void }
declare global {
  interface Window {
    YT?: { Player: new (iframe: HTMLIFrameElement, options: { events: Events }) => MediaPlayer }
    onYouTubeIframeAPIReady?: () => void
  }
}
const app = 'https://interastra.dev'
const params = new URLSearchParams(location.search)
const id = params.get('v') ?? ''
const at = Number(params.get('t') ?? 0)
const restart = at === 0 && params.get('play') === '1'
if (parent !== window && /^[\w-]{11}$/.test(id) && Number.isFinite(at) && at >= 0 && at < 86400) {
  const frame = document.createElement('iframe')
  frame.title = 'YouTube lesson'
  frame.allow = (restart ? 'autoplay; ' : '') + 'encrypted-media; picture-in-picture; fullscreen'
  frame.allowFullscreen = true
  frame.referrerPolicy = 'strict-origin-when-cross-origin'
  frame.src =
    'https://www.youtube-nocookie.com/embed/' +
    id +
    '?' +
    new URLSearchParams({
      enablejsapi: '1',
      playsinline: '1',
      origin: location.origin,
      start: String(Math.floor(at)),
      ...(restart ? { autoplay: '1' } : {}),
      rel: '0',
    })
  document.body.append(frame)
  const post = (data: object) => parent.postMessage({ interastra: 1, id, ...data }, app)
  let player: MediaPlayer | undefined
  let ready = false
  const update = () => {
    if (!ready || !player) return
    post({
      time: player.getCurrentTime(),
      duration: player.getDuration(),
      state: player.getPlayerState(),
    })
  }
  window.onYouTubeIframeAPIReady = () => {
    player = new window.YT!.Player(frame, {
      events: {
        onReady: () => {
          ready = true
          update()
        },
        onStateChange: update,
        onError: (e) => {
          ready = false
          post({ error: e.data })
        },
      },
    })
  }
  addEventListener('message', (e) => {
    if (e.source !== parent || e.origin !== app || e.data?.id !== id || !ready || !player) return
    if (e.data.action === 'pause') player.pauseVideo()
    else if (
      e.data.action === 'seek' &&
      Number.isFinite(e.data.at) &&
      e.data.at >= 0 &&
      e.data.at < 86400
    )
      player.seekTo(e.data.at, true)
  })
  const clock = setInterval(() => {
    if (ready && player?.getPlayerState() === 1) update()
  }, 350)
  addEventListener('pagehide', () => clearInterval(clock), { once: true })
  const script = document.createElement('script')
  script.src = 'https://www.youtube.com/iframe_api'
  script.onerror = () => post({ error: 1 })
  document.head.append(script)
}
export {}
