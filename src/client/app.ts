import './app.css'
import './player.css'
import { fmt, type Snapshot } from '../core/schema.ts'
import { examples } from './examples.ts'
import { workspace } from './workspace.ts'
import { deck, plate } from './media.ts'
import { el, btn, action, icon, rpc, choose, choice } from './ui.ts'
import { accountPage } from './account.ts'
import { openAccount, usageNote } from './connection.ts'

const app = document.querySelector<HTMLElement>('#app')!
function player() {
  const top = el('nav'),
    brand = el('strong', 'brand', 'Interastra'),
    mark = el('span', 'brandmark'),
    logo = el('img')
  logo.src = 'logo.svg'
  logo.alt = ''
  mark.append(logo)
  brand.prepend(mark)
  if (location.pathname === '/account') {
    top.append(brand)
    app.append(top)
    return accountPage(app, top)
  }
  const input = choice('upload', 'Use a video file', () => choose('video/*', upload), 'file')
  const preferences = el('div', 'preferences')
  const settings = action('settings', 'Player settings', () => {
    preferences.hidden = !preferences.hidden
    settings.setAttribute('aria-expanded', String(!preferences.hidden))
  })
  settings.setAttribute('aria-expanded', 'false')
  preferences.hidden = true
  const clear = choice(
    'bin',
    'Clear data',
    async () => {
      if (!confirm('Clear cached videos, analysis, scenes and file associations?')) return
      try {
        await rpc('clear')
        sessionStorage.clear()
        location.href = '/'
      } catch (e) {
        announce((e as Error).message)
      }
    },
    'quiet',
  )
  preferences.append(
    choice('account', 'ChatGPT account', openAccount, 'accountSetting'),
    el('h3', '', 'Local storage'),
    el(
      'p',
      '',
      'Cached videos, transcripts and experiments stay on this Mac until they expire or you clear them.',
    ),
    clear,
  )
  top.append(brand, input, settings, preferences)

  const studio = el('section', 'studio'),
    watch = el('div', 'watch'),
    video = el('video'),
    host = el('div', 'host'),
    actions = el('div', 'playerbar'),
    label = el('h1'),
    bar = el('div', 'split'),
    library = el('aside', 'library'),
    lessons = el('div', 'lessons'),
    note = el('p', 'note'),
    soundness = el('div', 'feedback')
  video.playsInline = true
  video.preload = 'auto'
  const analyze = el('input'),
    mode = el('label', 'mode', 'Analyze with Astra')
  analyze.type = 'checkbox'
  analyze.setAttribute('role', 'switch')
  note.id = 'analysis-note'
  analyze.setAttribute('aria-describedby', note.id)
  mode.append(analyze)
  const params = new URLSearchParams(location.search)
  const plan = usageNote()
  const connect = choice('account', 'Sign in with ChatGPT', openAccount, 'connect')
  plan.hidden = connect.hidden = true
  const updateConnection = () => {
    void rpc('connection')
      .then(({ connection, paused }) => {
        plan.hidden = connection !== 'plan' || !!paused
        connect.hidden = !paused && connection !== 'signed-out' && connection !== 'permission'
        connect.replaceChildren(
          icon('account'),
          paused
            ? 'ChatGPT usage paused'
            : connection === 'permission'
              ? 'Enable ChatGPT plan'
              : 'Sign in with ChatGPT',
        )
      })
      .catch(() => {})
  }
  updateConnection()
  window.addEventListener('focus', updateConnection)
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) updateConnection()
  })
  function explain() {
    note.textContent = analyze.checked
      ? 'Astra receives selected frames, your local transcript and requests using your ChatGPT allowance.'
      : 'Samples work offline. Turn on Astra to explore a specific moment using your ChatGPT allowance.'
  }
  analyze.onchange = explain
  const menu = el('div', 'localMenu')
  const main = choice('cube', 'Make interactive', () => open('moment'), 'main')
  function hideMenu(focus = false) {
    menu.replaceChildren()
    drop.setAttribute('aria-expanded', 'false')
    if (focus) drop.focus()
  }
  const drop = action(
    'drop',
    'More ways to explore',
    () => {
      if (menu.childElementCount) return hideMenu()
      const request = el('textarea')
      request.placeholder = 'What would you like to explore?'
      request.setAttribute('aria-label', request.placeholder)
      request.maxLength = 600
      const wide = el('input')
      wide.type = 'checkbox'
      const all = el('label')
      all.append(wide, 'Entire video')
      const live = (scope: Snapshot['scope'], at = video.currentTime, intent = '') => {
        analyze.checked = true
        explain()
        open(scope, at, intent)
      }
      const moment = choice('scope', 'Explore this moment', () => open('moment'))
      moment.append(el('time', '', fmt(video.currentTime)))
      menu.append(
        moment,
        choice('chapters', 'Explore entire video', () => live('whole')),
        choice('pencil', 'Custom request', () => {
          const at = video.currentTime
          const send = () => live(wide.checked ? 'whole' : 'moment', at, request.value)
          request.onkeydown = (e) => {
            if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
              e.preventDefault()
              send()
            }
          }
          request.oninput = () => {
            request.style.height = 'auto'
            request.style.height = Math.min(132, request.scrollHeight + 2) + 'px'
          }
          const submit = btn('Explore ' + fmt(at), send, 'primary')
          wide.onchange = () => {
            submit.textContent = wide.checked ? 'Explore entire video' : 'Explore ' + fmt(at)
          }
          menu.replaceChildren(request, all, el('small', '', 'Uses your ChatGPT allowance.'), submit)
          request.focus()
        }),
        el(
          'small',
          '',
          analyze.checked
            ? 'Analysis uses your ChatGPT allowance.'
            : 'Whole videos and custom requests use your ChatGPT allowance.',
        ),
      )
      drop.setAttribute('aria-expanded', 'true')
      moment.focus({ preventScroll: true })
    },
    'drop',
  )
  drop.setAttribute('aria-expanded', 'false')
  bar.append(main, drop, menu)
  bar.onkeydown = (e) => {
    if (e.target instanceof HTMLTextAreaElement || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
    e.preventDefault()
    if (!menu.childElementCount) {
      drop.click()
      return
    }
    const choices = [...menu.querySelectorAll('button')]
    const index = choices.indexOf(document.activeElement as HTMLButtonElement)
    choices[(index + (e.key === 'ArrowUp' ? -1 : 1) + choices.length) % choices.length]?.focus()
  }
  actions.append(label, bar)
  watch.append(deck(video), actions)
  library.append(el('h2', '', 'Sample lessons'), lessons, mode, note, connect, plan)
  studio.append(watch, library)
  app.append(top, studio, host, soundness)
  function announce(msg: string) {
    soundness.role = 'status'
    soundness.replaceChildren(
      el('span', '', msg),
      action('close', 'Dismiss', () => soundness.replaceChildren()),
    )
  }

  let id = '',
    kind = '',
    close: (() => void) | undefined
  function select(next: string, name: string, at = 17) {
    if (close) return
    kind = next
    id = next.startsWith('file-') ? next : 'sample-' + next
    main.disabled = drop.disabled = true
    video.src = '/lesson/' + id
    video.onloadedmetadata = () => {
      video.currentTime = Math.min(at, video.duration * 0.8)
    }
    video.onloadeddata = () => {
      main.disabled = drop.disabled = false
    }
    video.onerror = () => announce('This video could not be played. Try a supported MP4 or WebM file.')
    analyze.disabled = id.startsWith('file-')
    analyze.checked = analyze.disabled || params.get('live') === '1'
    explain()
    label.textContent = name
    video.setAttribute('aria-label', name)
    for (const b of lessons.querySelectorAll('button'))
      b.setAttribute('aria-pressed', String(b.dataset.kind === next))
  }
  const subjects: Record<string, string> = {
    cone: 'Geometry',
    orbit: 'Orbital mechanics',
    network: 'Neural networks',
  }
  for (const [k, s] of Object.entries(examples)) {
    const b = btn('', () => select(k, s.title))
    b.dataset.kind = k
    const text = el('span')
    text.append(el('strong', '', s.title), el('small', '', subjects[k]))
    b.append(plate(k), text)
    lessons.append(b)
  }
  function open(scope: Snapshot['scope'], at = video.currentTime, intent = '') {
    if (close || !Number.isFinite(video.duration)) return
    hideMenu()
    const playing = !video.paused,
      rate = video.playbackRate
    video.pause()
    studio.hidden = true
    top.inert = true
    host.classList.add('open')
    close = workspace(
      host,
      { id, at, duration: video.duration, scope, intent },
      (target) => {
        close?.()
        close = undefined
        host.className = 'host'
        studio.hidden = false
        top.inert = false
        video.currentTime = Math.min(video.duration, target ?? at)
        video.playbackRate = rate
        if (playing) void video.play().catch(() => {})
        main.focus({ preventScroll: true })
      },
      () => host.classList.toggle('focus'),
      !analyze.checked ? examples[kind] : undefined,
      undefined,
      video,
    ).dispose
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
        announce('File connected. Return to YouTube and retry the moment.')
    } catch (e) {
      announce((e as Error).message)
    } finally {
      input.disabled = false
      input.replaceChildren(icon('upload'), 'Use a video file')
    }
  }
  document.addEventListener('keydown', (e) => {
    if (close) return
    if (e.key === 'Escape') {
      if (menu.childElementCount) hideMenu(true)
      else if (!preferences.hidden) {
        settings.click()
        settings.focus()
      }
    }
    if (e.code === 'Space' && e.target === document.body) {
      e.preventDefault()
      video.click()
    }
  })
  function outside(e: Event) {
    const target = e.target as Node
    if (menu.childElementCount && !bar.contains(target)) hideMenu()
    if (!preferences.hidden && !preferences.contains(target) && !settings.contains(target))
      settings.click()
  }
  document.addEventListener('focusin', outside)
  document.addEventListener('pointerdown', outside)
  document.ondragover = (e) => e.preventDefault()
  document.ondrop = (e) => {
    e.preventDefault()
    const file = e.dataTransfer?.files[0]
    if (file && !close && !input.disabled) void upload(file)
  }
  select('cone', examples.cone.title)
}
player()
