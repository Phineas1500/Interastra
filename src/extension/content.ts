import type { Snapshot } from '../core/schema.ts'
import { fmt } from '../core/format.ts'
import { suggestionsAt, type Ideas } from '../core/suggestions.ts'
declare const __FIXTURE__: boolean
const marker = 'interastra-button'
let id = '',
  root: HTMLElement | undefined,
  shadow: ShadowRoot | undefined,
  menu: HTMLDivElement | undefined,
  primary: HTMLButtonElement,
  drop: HTMLButtonElement
let overlay: HTMLElement | undefined,
  focusMode = false,
  nonce = '',
  opening = false,
  prepared = '',
  warming = 0
let ideas: Ideas = [],
  preparation = '',
  generation = 0
function setPreparation(msg: string) {
  preparation = msg
  const note = menu?.querySelector('.preparation')
  if (note) note.textContent = msg
}
function stopProgress() {
  generation++
  clearTimeout(warming)
  prepared = ''
  setPreparation('')
}
let saved:
  | {
      video: HTMLVideoElement
      at: number
      rate: number
      playing: boolean
      id: string
      focus: HTMLElement
    }
  | undefined
function identity() {
  const u = new URL(location.href),
    v = u.searchParams.get('v')
  if (
    (u.origin === 'https://www.youtube.com' || (__FIXTURE__ && u.origin === 'http://127.0.0.1:47632')) &&
    u.pathname === '/watch' &&
    v &&
    /^[\w-]{11}$/.test(v)
  )
    return v
  return ''
}
const player = () => document.querySelector<HTMLElement>('#movie_player')
const video = () => player()?.querySelector<HTMLVideoElement>('video.html5-main-video')
function lesson() {
  const p = player(),
    v = video(),
    watch = document.querySelector('ytd-watch-flexy')?.getAttribute('video-id')
  if (
    !id ||
    identity() !== id ||
    (watch && watch !== id) ||
    !p ||
    !v ||
    p.matches('.ad-showing,.ad-interrupting,.ytp-live,.ytp-error') ||
    p.querySelector('.ytp-ad-player-overlay, .ytp-ad-preview-container:not(:empty)') ||
    v.readyState === 0 ||
    !(Number.isFinite(v.duration) && v.duration > 0 && v.duration < 86400)
  )
    return
  return v
}
const rpc = (op: string, data: unknown = {}) => chrome.runtime.sendMessage({ op, data })
function button(name: string, fn: () => void) {
  const b = document.createElement('button')
  b.type = 'button'
  b.textContent = name
  b.onclick = (e) => {
    e.stopPropagation()
    if (e.isTrusted) fn()
  }
  return b
}
function closeMenu(focus = false) {
  menu?.replaceChildren()
  drop?.setAttribute('aria-expanded', 'false')
  if (focus) drop.focus()
}
function pop() {
  if (menu?.childNodes.length) {
    closeMenu()
    return
  }
  const v = lesson()
  if (!v || !menu) return
  const at = v.currentTime
  const moment = button('Explore this moment   ' + fmt(at), () => start('moment'))
  const all = button('Explore entire video', () => start('whole'))
  const custom = button('Custom request', () => {
    const t = lesson()?.currentTime ?? at,
      field = document.createElement('textarea')
    field.rows = 2
    field.placeholder = 'What would you like to explore?'
    field.setAttribute('aria-label', field.placeholder)
    field.maxLength = 600
    const check = document.createElement('input')
    check.type = 'checkbox'
    const label = document.createElement('label')
    label.append(check, 'Entire video')
    const tips = document.createElement('div')
    tips.className = 'ideas'
    const suggest = () => {
      tips.replaceChildren()
      if (field.value) return
      for (const text of suggestionsAt(ideas, t, check.checked)) {
        tips.append(
          button(text, () => {
            field.value = text
            field.dispatchEvent(new Event('input'))
            field.focus()
          }),
        )
      }
    }
    check.onchange = suggest
    const submit = () => start(check.checked ? 'whole' : 'moment', t, field.value)
    field.onkeydown = (e) => {
      e.stopPropagation()
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault()
        submit()
      }
      if (e.key === 'Escape') closeMenu(true)
    }
    field.oninput = () => {
      field.style.height = 'auto'
      field.style.height = Math.min(field.scrollHeight, 120) + 'px'
      suggest()
    }
    suggest()
    menu!.replaceChildren(field, label, tips, button('Explore · ' + fmt(t), submit))
    field.focus()
  })
  const settings = button('Prepare while watching', async () => {
    const key = 'prep-' + id,
      current = (await chrome.storage.local.get(key))[key]
    if (key !== 'prep-' + id || !menu?.contains(settings)) return
    const note = document.createElement('p')
    const status = document.createElement('p')
    status.className = 'preparation'
    status.role = 'status'
    status.textContent = preparation
    note.textContent =
      'For this authorized video only. Media stays local. Indexing sends selected frames and a local transcript to Astra using your ChatGPT allowance.'
    const options = [
      ['off', 'Off'],
      ['prepare', 'Cache media locally'],
      ['index', 'Cache and find concepts'],
    ].map(([val, label]) =>
      button((val === (current || 'off') ? '✓ ' : '') + label, async () => {
        if (key !== 'prep-' + id) return
        await chrome.storage.local.set({ [key]: val })
        if (key !== 'prep-' + id) return
        closeMenu(true)
        stopProgress()
        await rpc('stop')
        void warm()
      }),
    )
    menu.replaceChildren(note, status, ...options)
    const active = current === 'prepare' ? 1 : current === 'index' ? 2 : 0
    options[active].focus({ preventScroll: true })
  })
  menu.append(moment, all, custom, settings)
  drop.setAttribute('aria-expanded', 'true')
  positionMenu()
  moment.focus({ preventScroll: true })
}
function positionMenu() {
  if (!menu?.childNodes.length || !root) return
  const r = root.getBoundingClientRect()
  menu.style.left = Math.max(8, Math.min(innerWidth - 302, r.right - 290)) + 'px'
  menu.style.top = r.top > 310 ? 'auto' : r.bottom + 8 + 'px'
  menu.style.bottom = r.top > 310 ? innerHeight - r.top + 8 + 'px' : 'auto'
}
function mount() {
  root = document.createElement('span')
  root.id = marker
  root.style.cssText =
    'display:inline-flex!important;vertical-align:middle;flex:0 0 auto;align-items:center;margin:0 8px;position:relative;'
  shadow = root.attachShadow({ mode: 'closed' })
  const style = document.createElement('style')
  style.textContent = `
 :host{--fg:#0f0f0f;--btn:rgba(0,0,0,.06);--hover:rgba(0,0,0,.11);--edge:rgba(0,0,0,.15);--panel:white;--accent:#076999;color-scheme:light;line-height:normal}
 :host([dark]){--fg:#f1f1f1;--btn:rgba(255,255,255,.1);--hover:rgba(255,255,255,.19);--edge:#ffffff32;--panel:#282828;--accent:#9de1ff;color-scheme:dark}
 button,textarea,p,label{font:500 14px/20px Roboto,Arial,sans-serif;color:var(--fg);box-sizing:border-box;letter-spacing:normal}
 button{background:var(--btn);border:none;cursor:pointer;white-space:nowrap;display:flex;align-items:center;justify-content:center;gap:8px;height:36px}
 button:hover{background:var(--hover)}button:focus-visible,textarea:focus-visible{outline:2px solid var(--accent);outline-offset:-2px}
 .primary{border-radius:19px 0 0 19px;padding:0 12px 0 14px}.drop{padding:0 11px 0 8px;border-left:1px solid var(--edge);border-radius:0 19px 19px 0}
 svg{width:18px;height:18px;stroke:currentColor;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round;fill:none}.primary svg{color:var(--accent)}
 .menu{position:fixed;display:flex;flex-direction:column;width:290px;padding:7px;gap:3px;z-index:2147483646;background:var(--panel);border-radius:14px;box-shadow:0 4px 30px #0004;border:1px solid var(--edge)}
 .menu:empty{display:none}.menu button{justify-content:flex-start;padding:0 12px;background:transparent;border-radius:8px}.menu button:hover{background:var(--btn)}p,label{font-weight:400;font-size:13px;margin:5px 10px}label{display:flex;align-items:center;gap:8px}textarea{width:100%;resize:none;background:var(--btn);border:0;border-radius:8px;padding:9px;font-weight:400}
 .preparation:empty,.ideas:empty{display:none}.preparation{color:var(--accent);font-weight:500}
 .ideas{overflow:auto;max-height:124px}.ideas button{color:var(--accent);font-size:13px;line-height:17px;white-space:normal;text-align:left;height:auto;width:100%;padding:6px 10px;overflow-wrap:anywhere}
 .menu{max-height:calc(100vh - 65px);overflow:auto}.menu>*{flex-shrink:0}
 `
  primary = button('Make interactive', () => start('moment'))
  primary.className = 'primary'
  drop = button('', pop)
  drop.className = 'drop'
  drop.setAttribute('aria-label', 'More ways to explore')
  drop.setAttribute('aria-haspopup', 'true')
  drop.setAttribute('aria-expanded', 'false')
  for (const [node, d] of [
    [primary, 'M12 2 21 7v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10'],
    [drop, 'M6 9l6 6 6-6'],
  ] as const) {
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
      p = document.createElementNS(svg.namespaceURI, 'path')
    svg.setAttribute('viewBox', '0 0 24 24')
    p.setAttribute('d', d)
    svg.append(p)
    node.prepend(svg)
  }
  menu = document.createElement('div')
  menu.className = 'menu'
  shadow.append(style, primary, drop, menu)
  for (const event of ['keypress', 'keyup']) shadow.addEventListener(event, (e) => e.stopPropagation())
  shadow.addEventListener('keydown', (e) => {
    const ev = e as KeyboardEvent
    ev.stopPropagation()
    if (ev.key === 'Escape') closeMenu(true)
    if (['ArrowDown', 'ArrowUp'].includes(ev.key)) {
      ev.preventDefault()
      if (!menu?.childNodes.length) {
        pop()
        return
      }
      const buttons = [...menu.querySelectorAll('button')]
      buttons[
        (buttons.indexOf(shadow!.activeElement as HTMLButtonElement) +
          (ev.key === 'ArrowDown' ? 1 : -1) +
          buttons.length) %
          buttons.length
      ].focus()
    }
  })
}
function place() {
  if (!overlay) return
  const rect = player()?.getBoundingClientRect()
  const big =
    focusMode ||
    !rect ||
    rect.width < 790 ||
    rect.height < 445 ||
    rect.top < 0 ||
    rect.bottom > innerHeight ||
    rect.right > innerWidth
  const gap = Math.min(22, innerWidth * 0.02)
  Object.assign(overlay.style, {
    top: (big ? gap : rect.top) + 'px',
    left: (big ? gap : rect.left) + 'px',
    width: (big ? innerWidth - 2 * gap : rect.width) + 'px',
    height: (big ? innerHeight - 2 * gap : rect.height) + 'px',
    boxShadow: big ? '0 0 0 200vmax #000b,0 12px 64px #0006' : 'none',
  })
}
function finish(restore = false, at?: number) {
  const old = saved
  overlay?.remove()
  overlay = undefined
  saved = undefined
  nonce = ''
  opening = false
  focusMode = false
  if (restore && old && identity() === old.id && old.video === lesson()) {
    const v = old.video
    v.currentTime = Math.min(at ?? old.at, v.duration)
    v.playbackRate = old.rate
    old.focus.focus({ preventScroll: true })
    if (old.playing) void v.play().catch(() => {})
    else v.pause()
  }
}
async function start(scope: 'moment' | 'whole', at?: number, intent = '') {
  const clickedAt = performance.timeOrigin + performance.now()
  const v = lesson()
  if (!v || opening || overlay) return
  const req: Snapshot = { id, at: at ?? v.currentTime, duration: v.duration, scope, intent }
  const capture = (saved = {
    video: v,
    at: req.at,
    rate: v.playbackRate,
    playing: !v.paused,
    id,
    focus: primary,
  })
  opening = true
  v.pause()
  closeMenu()
  overlay = document.createElement('div')
  overlay.id = 'interastra-view'
  overlay.style.cssText =
    'position:fixed;z-index:2147483645;background:#0c1420;border-radius:13px;overflow:hidden;'
  const inner = overlay.attachShadow({ mode: 'closed' })
  const wait = button('Interastra · Back to ' + fmt(req.at), () => finish(true))
  wait.style.cssText = 'color:white;border:0;background:none;font:14px Arial;margin:20px;cursor:pointer;'
  inner.append(wait)
  document.documentElement.append(overlay)
  place()
  try {
    const r = await chrome.runtime.sendMessage({ op: 'begin', data: req, clickedAt })
    if (capture !== saved) return
    if (!r.nonce) throw Error()
    nonce = r.nonce
    const frame = document.createElement('iframe')
    frame.title = 'Interastra'
    frame.src = chrome.runtime.getURL('index.html') + '#' + nonce
    frame.style.cssText = 'width:100%;height:100%;border:none;display:block;color-scheme:dark;'
    inner.replaceChildren(frame)
    frame.focus()
  } catch {
    wait.textContent = 'Refresh this page to reconnect · Back to ' + fmt(req.at)
  }
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !nonce || msg.nonce !== nonce) return
  if (msg.op === 'back') finish(true, msg.at)
  if (msg.op === 'ideas' && saved?.id === identity()) ideas = msg.items
  if (msg.op === 'expand') {
    focusMode = !focusMode
    place()
  }
  reply({})
})
async function warm() {
  const v = lesson(),
    key = id
  if (!v || prepared === id) return
  prepared = id
  const run = generation
  const valid = () => key === id && run === generation && identity() === key
  try {
    const pref = (await chrome.storage.local.get('prep-' + id))['prep-' + id]
    if (!valid() || (pref !== 'prepare' && pref !== 'index')) return
    if (!lesson()) {
      prepared = ''
      return
    }
    setPreparation('Checking the source…')
    const r = await rpc('prepare', { id, scope: pref, duration: v.duration, at: 0, intent: '' })
    if (!valid()) return
    if (!r.working) return setPreparation(r.error || 'Preparation stopped. Select an option to retry.')
    async function progress() {
      if (!valid()) return
      const p = await rpc('progress').catch(() => ({}))
      if (!valid()) return
      if (p.working) {
        setPreparation(p.stage || 'Preparing the video…')
        warming = window.setTimeout(progress, 3000)
      } else if (p.state === 'done') {
        if (p.ideas?.length) ideas = p.ideas
        setPreparation(
          pref === 'prepare'
            ? 'Media cached on this device'
            : p.more
              ? p.end
                ? 'Indexed through ' + fmt(p.end)
                : 'Media ready · indexing paused'
              : 'Media and concept index ready',
        )
      } else setPreparation(p.stage || 'Preparation stopped. Select an option to retry.')
    }
    warming = window.setTimeout(progress, 900)
  } catch {
    if (valid()) setPreparation('Companion unavailable. Start Interastra and retry.')
  }
}
let scheduled = 0
function update() {
  scheduled = 0
  const next = identity()
  if (id !== next) {
    if (id) void rpc('leave').catch(() => {})
    finish()
    root?.remove()
    root = undefined
    stopProgress()
    ideas = []
    id = next
  }
  if (!id) return
  if (!lesson()) {
    root?.remove()
    if (saved && saved.video !== video()) finish()
    return
  }
  if (!root) mount()
  root!.toggleAttribute('dark', document.documentElement.hasAttribute('dark'))
  const row = document.querySelector<HTMLElement>(
    '#above-the-fold #top-level-buttons-computed, #actions #top-level-buttons-computed, ytd-watch-metadata #top-level-buttons-computed',
  )
  const like = row?.querySelector(
    'segmented-like-dislike-button-view-model, ytd-segmented-like-dislike-button-renderer, like-button-view-model',
  )
  let anchor = like
  while (anchor?.parentElement && anchor.parentElement !== row) anchor = anchor.parentElement
  const meta = document.querySelector<HTMLElement>('ytd-watch-metadata, #above-the-fold, #below')
  if (row && row.getBoundingClientRect().width > 0 && innerWidth >= 1040) {
    if (anchor && root!.previousElementSibling !== anchor) anchor.after(root!)
    else if (!anchor && root!.parentNode !== row)
      row.insertBefore(root!, row.querySelector(':scope > yt-button-view-model') || row.firstChild)
  } else if (meta && root!.parentNode !== meta) meta.prepend(root!)
  root!.style.margin = root!.parentNode === meta ? '10px 0' : '0 8px'
  void warm()
  place()
}
const refresh = () => {
  if (!scheduled) scheduled = window.setTimeout(update, 75)
}
const observer = new MutationObserver(refresh)
const observe = () => {
  observer.disconnect()
  const target =
    document.querySelector('ytd-watch-flexy') || document.querySelector('ytd-app') || document.body
  observer.observe(target, {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ['video-id'],
  })
  if (player()) observer.observe(player()!, { attributes: true, attributeFilter: ['class'] })
  observer.observe(document.documentElement, { attributes: true, attributeFilter: ['dark'] })
  refresh()
}
for (const name of [
  'yt-navigate-finish',
  'yt-page-data-updated',
  'yt-player-updated',
  'popstate',
  'pageshow',
])
  window.addEventListener(name, observe)
document.addEventListener('loadedmetadata', observe, true)
document.addEventListener(
  'pointerdown',
  (e) => {
    if (!root?.contains(e.target as Node)) closeMenu()
  },
  true,
)
document.addEventListener(
  'keydown',
  (e) => {
    if (e.key === 'Escape' && overlay && e.isTrusted) {
      e.stopImmediatePropagation()
      finish(true)
      void rpc('leave')
    }
  },
  true,
)
window.addEventListener('resize', () => {
  refresh()
  positionMenu()
})
window.addEventListener(
  'scroll',
  () => {
    place()
    positionMenu()
  },
  { passive: true },
)
window.addEventListener('pagehide', () => {
  observer.disconnect()
  finish()
  stopProgress()
  ideas = []
  void rpc('leave').catch(() => {})
})
observe()
