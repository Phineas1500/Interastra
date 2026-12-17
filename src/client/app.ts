import './app.css'
import { fmt, type Snapshot } from '../core/schema.ts'
import { examples } from './examples.ts'
import { workspace } from './workspace.ts'
import { el, btn, action, icon, rpc, choose } from './ui.ts'
const app = document.querySelector<HTMLElement>('#app')!
function player() {
  const top = el('nav'),
    brand = el('strong', '', 'Interastra'),
    logo = el('img')
  logo.src = 'logo.svg'
  logo.alt = ''
  brand.prepend(logo)
  const input = btn('Use a video file', () => choose('video/*', upload), 'file')
  const clear = btn(
    'Clear data',
    async () => {
      if (confirm('Clear cached videos, analysis, scenes and file associations?')) {
        try {
          await rpc('clear')
          sessionStorage.clear()
          location.href = '/'
        } catch (e) {
          alert((e as Error).message)
        }
      }
    },
    'quiet',
  )
  top.append(brand, clear, input)
  const screen = el('div', 'screen'),
    video = el('video'),
    host = el('div', 'host'),
    actions = el('div', 'playerbar'),
    label = el('h1'),
    bar = el('div', 'split')
  video.controls = true
  video.playsInline = true
  video.preload = 'auto'
  const analyze = el('input'),
    mode = el('label', 'mode', 'Analyze with Astra')
  analyze.type = 'checkbox'
  mode.prepend(analyze)
  const params = new URLSearchParams(location.search)
  const menu = el('div', 'localMenu')
  const main = btn('Make interactive', () => open('moment'), 'main')
  main.prepend(icon('cube'))
  const drop = action(
    'drop',
    'More ways to explore',
    () => {
      if (menu.childElementCount) {
        menu.replaceChildren()
        return
      }
      const at = video.currentTime
      const request = el('textarea')
      request.placeholder = 'What would you like to explore?'
      const wide = el('input')
      wide.type = 'checkbox'
      const l = el('label', '', 'Entire video')
      l.prepend(wide)
      const send = () => {
        analyze.checked = true
        open(wide.checked ? 'whole' : 'moment', at, request.value)
      }
      request.onkeydown = (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
          e.preventDefault()
          send()
        }
        if (e.key === 'Escape') menu.replaceChildren()
      }
      menu.append(
        btn('Explore this moment · ' + fmt(at), () => open('moment', at)),
        btn('Explore entire video', () => {
          analyze.checked = true
          open('whole', at)
        }),
        btn('Custom request', () => {
          menu.replaceChildren(request, l, btn('Explore', send, 'primary'))
          request.focus()
        }),
      )
    },
    'drop',
  )
  bar.append(main, drop, menu)
  screen.append(video, host)
  actions.append(label, mode, bar)
  const lessons = el('div', 'lessons'),
    note = el(
      'p',
      'note',
      'Offline examples stay on this device. With Astra enabled, selected frames, a local transcript and your requests go to Codex using your ChatGPT allowance.',
    )
  app.append(top, screen, actions, lessons, note)
  let id = '',
    kind = '',
    close: (() => void) | undefined
  function select(next: string, name: string, at = 17) {
    if (close) return
    kind = next
    id = next.startsWith('file-') ? next : 'sample-' + next
    video.src = '/lesson/' + id
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(at, video.duration * 0.8)
    }
    analyze.disabled = id.startsWith('file-')
    analyze.checked = analyze.disabled || params.get('live') === '1'
    label.textContent = name
    for (const b of lessons.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.dataset.kind === next))
  }
  for (const [k, s] of Object.entries(examples)) {
    const b = btn(s.title, () => select(k, s.title))
    b.dataset.kind = k
    lessons.append(b)
  }
  function open(scope: Snapshot['scope'], at = video.currentTime, intent = '') {
    if (close || !Number.isFinite(video.duration)) return
    menu.replaceChildren()
    const playing = !video.paused,
      rate = video.playbackRate
    video.pause()
    host.classList.add('open')
    close = workspace(
      host,
      { id, at, duration: video.duration, scope, intent },
      (target) => {
        close?.()
        close = undefined
        host.className = 'host'
        video.currentTime = target ?? at
        video.playbackRate = rate
        if (playing) void video.play().catch(() => {})
        main.focus()
      },
      () => host.classList.toggle('focus'),
      !analyze.checked ? examples[kind] : undefined,
    )
  }
  async function upload(file: File) {
    input.disabled = true
    input.textContent = 'Checking file…'
    const link = params.get('remember'),
      headers: Record<string, string> = { 'X-Interastra': 'player' }
    if (link && confirm('Remember this file as the original for YouTube video ' + link + '?'))
      headers['X-Interastra-Remember'] = link
    try {
      const r = await (await fetch('/upload', { method: 'POST', headers, body: file })).json()
      if (r.error) throw Error(r.error)
      select(r.id, file.name, 0)
      if (headers['X-Interastra-Remember'])
        note.textContent = 'File connected. Return to YouTube and retry the moment.'
    } catch (e) {
      alert((e as Error).message)
    } finally {
      input.disabled = false
      input.textContent = 'Use a video file'
    }
  }
  document.ondragover = (e) => e.preventDefault()
  document.ondrop = (e) => {
    e.preventDefault()
    const file = e.dataTransfer?.files[0]
    if (file && !close) void upload(file)
  }
  select('cone', examples.cone.title)
}
player()
