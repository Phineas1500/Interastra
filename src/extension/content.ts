import sheet from './controls.css'
import { el, icon } from '../client/ui.ts'
import type { Snapshot } from '../core/schema.ts'
import { fmt } from '../core/format.ts'
import { suggestionsAt, type Ideas } from '../core/suggestions.ts'
import { PlaybackReader } from './playback.ts'
const playback = __HOSTED__ ? new PlaybackReader() : undefined
import { BrowserFrames } from '../standalone/capture.ts'
const browserFrames = __STANDALONE__ ? new BrowserFrames() : undefined
declare const __FIXTURE__: boolean
const marker = 'interastra-button'
let id = '',
  root: HTMLElement | undefined,
  shadow: ShadowRoot | undefined,
  menu: HTMLDivElement | undefined,
  primary: HTMLButtonElement,
  historyButton: HTMLButtonElement,
  drop: HTMLButtonElement
let overlay: HTMLElement | undefined,
  panelFrame: HTMLIFrameElement | undefined,
  pickerHeight = 0,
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
  browserFrames?.clear()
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
let countVersion = 0
async function refreshCount() {
  const key = id,
    version = ++countVersion
  if (!lesson() || !root) return
  const { count } = await rpc('count', { id: key }).catch(() => ({}))
  if (version !== countVersion || id !== key || !root || identity() !== key) return
  historyButton.replaceChildren(icon('history'))
  const present = Number.isInteger(count) && count > 0
  if (present) historyButton.append(el('span', '', count > 99 ? '99+' : String(count)))
  historyButton.title = present ? 'Saved scenes (' + count + ')' : 'Saved scenes'
  historyButton.setAttribute('aria-label', historyButton.title)
}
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
  if (menu?.matches(':popover-open')) menu.hidePopover()
  menu?.replaceChildren()
  if (menu) delete menu.dataset.page
  drop?.setAttribute('aria-expanded', 'false')
  if (focus) drop.focus({ preventScroll: true })
}
function nested(name: string, ...children: HTMLElement[]) {
  if (!menu) return
  const back = button(name, () => {
    closeMenu()
    pop()
  })
  back.className = 'heading'
  back.setAttribute('aria-label', 'Back to exploration options')
  back.prepend(icon('back'))
  menu.dataset.page = name
  menu.replaceChildren(back, ...children)
  positionMenu()
}
function pop() {
  if (menu?.childNodes.length) {
    closeMenu()
    return
  }
  const v = lesson()
  if (!v || !menu) return
  const at = saved?.at ?? v.currentTime
  const moment = button('Explore this moment', () => start('moment', undefined, '', false, 'exact'))
  moment.prepend(icon('scope'))
  moment.append(el('time', '', fmt(at)))
  const all = button('Explore entire video', () => start('whole'))
  const custom = button('Custom request', () => {
    const t = saved?.at ?? lesson()?.currentTime ?? at,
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
    const submit = button('Explore at ' + fmt(t), () =>
      start(check.checked ? 'whole' : 'moment', t, field.value),
    )
    submit.className = 'confirm'
    check.onchange = () => {
      submit.textContent = check.checked ? 'Explore entire video' : 'Explore at ' + fmt(t)
      suggest()
    }
    field.onkeydown = (e) => {
      e.stopPropagation()
      if (e.key === 'Enter' && !e.shiftKey && !e.isComposing) {
        e.preventDefault()
        start(check.checked ? 'whole' : 'moment', t, field.value)
      }
    }
    field.oninput = () => {
      field.style.height = 'auto'
      field.style.height = Math.min(field.scrollHeight, 120) + 'px'
      suggest()
    }
    suggest()
    nested('Custom request', field, label, tips, submit)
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
    note.textContent = __HOSTED__
      ? 'Only for this lesson. Finding concepts uploads the video to OpenAI and uses the server owner’s API credits.'
      : __STANDALONE__
        ? 'Keep up to 72 seconds of recent frames and visible captions for this video in memory. They stay here until you request an experiment.'
        : 'For this video only. Finding concepts sends frames and a local transcript to Astra using your ChatGPT allowance.'
    const options = (
      __STANDALONE__
        ? ([
            ['off', 'Off', 'Use the paused frame when you ask.', 'clock'],
            ['prepare', 'Include recent context', 'Collect as you watch. No model calls.', 'history'],
          ] as const)
        : ([
            ['off', 'Off', 'Prepare only when you ask.', 'clock'],
            [
              'prepare',
              __HOSTED__ ? 'Cache media on Oracle' : 'Cache media locally',
              __HOSTED__ ? 'Prepare video without model calls.' : 'Save the video on this Mac.',
              'download',
            ],
            ['index', 'Cache and find concepts', 'Prepare a list of moments to explore.', 'chapters'],
          ] as const)
    ).map(([val, label, description, glyph]) => {
      const option = button('', async () => {
        if (key !== 'prep-' + id) return
        await chrome.storage.local.set({ [key]: val })
        if (key !== 'prep-' + id) return
        closeMenu(true)
        stopProgress()
        if (!__STANDALONE__) await rpc('stop')
        void warm()
      })
      const selected = val === (current || 'off')
      option.className = 'option'
      option.setAttribute('aria-pressed', String(selected))
      option.setAttribute('aria-label', label)
      const text = el('span', '', label)
      text.append(el('small', '', description))
      option.append(icon(glyph), text)
      if (selected) option.append(icon('tick'))
      return option
    })
    nested('Prepare while watching', note, status, ...options)
    const active = current === 'prepare' ? 1 : !__STANDALONE__ && current === 'index' ? 2 : 0
    options[active].focus({ preventScroll: true })
  })
  all.prepend(icon('chapters'))
  custom.prepend(icon('pencil'))
  custom.append(icon('next'))
  settings.prepend(icon('download'))
  settings.append(icon('next'))
  const library = button('Saved scenes', () => start('moment', undefined, '', true))
  library.prepend(icon('history'))
  library.append(icon('next'))
  const account = button('', () => {
    closeMenu(true)
    void rpc('account')
  })
  const label = el(
    'span',
    '',
    __DEMO__ ? 'Demo access' : __HOSTED__ ? 'Private server' : 'ChatGPT account',
  )
  account.append(icon('account'), label, icon('external'))
  menu.append(moment, all, custom)
  if (!__COMPETITION__) {
    const native = button(__STANDALONE__ ? 'Analyze video and audio' : 'Import reviewed lesson', () =>
      start('moment', undefined, '', false, 'av'),
    )
    native.prepend(icon('volume'))
    native.append(icon('next'))
    menu.append(native)
  }
  menu.append(el('hr'), library, settings, el('hr'), account)
  void rpc('connection')
    .then(({ connection, paused }) => {
      if (!account.isConnected) return
      if (__HOSTED__)
        label.textContent = paused ? 'Astra API paused' : __DEMO__ ? 'Demo access' : 'Private server'
      else if (paused) label.textContent = 'ChatGPT usage paused'
      else if (connection === 'signed-out') label.textContent = 'Sign in with ChatGPT'
      else if (connection === 'locked') label.textContent = 'Resume session'
      else if (connection === 'permission') label.textContent = 'Enable ChatGPT plan'
    })
    .catch(() => {})
  drop.setAttribute('aria-expanded', 'true')
  menu.showPopover()
  positionMenu()
  moment.focus({ preventScroll: true })
}
function positionMenu() {
  if (!menu?.childNodes.length || !root) return
  // Reparenting the toolbar on a YouTube layout change dismisses native
  // popovers. Clear the old contents so the very next click opens it.
  if (!menu.matches(':popover-open')) return closeMenu()
  const r = root.getBoundingClientRect()
  const spaceAbove = r.top - 16
  const spaceBelow = innerHeight - r.bottom - 16
  const above = spaceAbove > Math.min(menu.scrollHeight, 352) || spaceAbove > spaceBelow
  menu.style.maxHeight = Math.max(100, Math.min(innerHeight - 16, above ? spaceAbove : spaceBelow)) + 'px'
  const w = menu.offsetWidth
  menu.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.right - w)) + 'px'
  menu.style.top = above ? 'auto' : Math.max(8, r.bottom + 8) + 'px'
  menu.style.bottom = above ? Math.max(8, innerHeight - r.top + 8) + 'px' : 'auto'
}
function mount() {
  root = document.createElement('span')
  root.id = marker
  root.style.cssText =
    'display:inline-flex!important;vertical-align:middle;flex:0 0 auto;align-items:center;margin:0 8px;position:relative;'
  shadow = root.attachShadow({ mode: 'closed' })
  const style = document.createElement('style')
  style.textContent = sheet
  primary = button('Make interactive', () => start('moment'))
  primary.className = 'primary'
  historyButton = button('', () => start('moment', undefined, '', true))
  historyButton.className = 'history'
  historyButton.setAttribute('aria-label', 'Saved scenes')
  historyButton.setAttribute('aria-haspopup', 'dialog')
  historyButton.title = 'Saved scenes'
  historyButton.append(icon('history'))
  drop = button('', pop)
  drop.className = 'drop'
  drop.setAttribute('aria-label', 'More ways to explore')
  drop.setAttribute('aria-haspopup', 'dialog')
  drop.setAttribute('aria-expanded', 'false')
  primary.prepend(icon('cube'))
  drop.prepend(icon('drop'))
  menu = el('div', 'menu')
  // YouTube's action row creates its own stacking context. A native popover
  // escapes it while keeping the menu inside our closed shadow root.
  menu.popover = 'manual'
  menu.setAttribute('role', 'dialog')
  menu.setAttribute('aria-label', 'More ways to explore')
  // During a Tab action the old control blurs before Chrome assigns the
  // next control. Never remove a suggestion while it is receiving focus.
  shadow.addEventListener('focusout', (event) => {
    const next = (event as FocusEvent).relatedTarget
    if (next instanceof Node && shadow?.contains(next)) return
    const current = shadow
    setTimeout(() => {
      if (current === shadow && !current?.activeElement && menu?.childNodes.length) closeMenu()
    }, 0)
  })
  shadow.append(style, primary, historyButton, drop, menu)
  void refreshCount()
  for (const event of ['keypress', 'keyup']) shadow.addEventListener(event, (e) => e.stopPropagation())
  shadow.addEventListener('keydown', (e) => {
    const ev = e as KeyboardEvent
    ev.stopPropagation()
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
  overlay.style.colorScheme = document.documentElement.hasAttribute('dark') ? 'dark' : 'light'
  if (pickerHeight) {
    const width = Math.min(384, innerWidth - 24)
    const height = Math.min(pickerHeight, innerHeight - 24)
    const action = root?.getBoundingClientRect()
    const bottom = Math.min(
      innerHeight - 12,
      (rect?.bottom ?? innerHeight) - 12,
      action && action.top > height + 20 ? action.top - 10 : innerHeight,
    )
    const below = action && bottom - height < 12 && action.bottom + height + 22 <= innerHeight
    const right = Math.min(innerWidth - 12, (rect?.right ?? innerWidth) - 12)
    Object.assign(overlay.style, {
      top: (below ? Math.max(12, action.bottom + 10) : Math.max(12, bottom - height)) + 'px',
      left: Math.max(12, right - width) + 'px',
      width: width + 'px',
      height: height + 'px',
      boxShadow: '0 10px 40px #0004, 0 1px 6px #0002',
    })
    return
  }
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
  playback?.cancel()
  browserFrames?.stop()
  const old = saved
  closeMenu()
  overlay?.remove()
  overlay = undefined
  panelFrame = undefined
  pickerHeight = 0
  old?.focus.removeAttribute('aria-busy')
  saved = undefined
  nonce = ''
  opening = false
  focusMode = false
  if (restore && old && identity() === old.id && old.video === lesson()) {
    const v = old.video
    const target = Math.min(at ?? old.at, v.duration)
    // A redundant seek can discard the decoded frame and race a subsequent
    // scrub on YouTube. In the common case the lesson is already parked here.
    if (Math.abs(v.currentTime - target) > 0.001) v.currentTime = target
    if (v.playbackRate !== old.rate) v.playbackRate = old.rate
    old.focus.focus({ preventScroll: true })
    if (old.playing) void v.play().catch(() => {})
    else v.pause()
    void refreshCount()
  }
}
async function start(
  scope: 'moment' | 'whole',
  at?: number,
  intent = '',
  browse = false,
  method?: 'exact' | 'av',
) {
  const clickedAt = performance.timeOrigin + performance.now()
  const v = lesson()
  if (!v || opening) return
  if (overlay) {
    if (pickerHeight || !nonce || saved?.video !== v) return
    closeMenu()
    panelFrame?.focus({ preventScroll: true })
    await rpc('toolbar', { nonce, scope, intent, browse, method }).catch(() => {})
    return
  }
  const req: Snapshot = { id, at: at ?? v.currentTime, duration: v.duration, scope, intent }
  if (method === 'exact') req.exact = true
  const capture = (saved = {
    video: v,
    at: req.at,
    rate: v.playbackRate,
    playing: !v.paused,
    id,
    focus: browse ? historyButton : primary,
  })
  opening = true
  capture.focus.setAttribute('aria-busy', 'true')
  v.pause()
  closeMenu()
  pickerHeight = browse || (scope === 'moment' && !intent.trim() && method !== 'av') ? 200 : 0
  overlay = document.createElement('div')
  overlay.id = 'interastra-view'
  overlay.style.cssText =
    'position:fixed;z-index:2147483645;background:#13171e;border-radius:13px;overflow:hidden;outline:1px solid #878e9b42;'
  const inner = overlay.attachShadow({ mode: 'closed' })
  const wait = button('Back to ' + fmt(req.at), () => finish(true))
  wait.style.cssText =
    'color:light-dark(#202632,#eef2ff);border:0;background:light-dark(#fff,#20242b);font:500 14px Roboto,Arial;text-align:left;padding:0 18px;height:48px;width:100%;cursor:pointer;'
  inner.append(wait)
  overlay.style.opacity = '0'
  overlay.style.pointerEvents = 'none'
  document.documentElement.append(overlay)
  place()
  try {
    const r = await chrome.runtime.sendMessage({
      op: 'begin',
      data: req,
      clickedAt,
      browse,
      av: method === 'av',
    })
    if (capture !== saved) return
    if (!r.nonce) throw Error()
    nonce = r.nonce
    const frame = (panelFrame = document.createElement('iframe'))
    frame.title = 'Interastra'
    frame.src = chrome.runtime.getURL('index.html') + '#' + nonce
    frame.style.cssText = 'width:100%;height:100%;border:none;display:block;color-scheme:inherit;'
    inner.replaceChildren(frame)
  } catch {
    if (capture !== saved || !overlay) return
    overlay.style.opacity = '1'
    overlay.style.pointerEvents = 'auto'
    capture.focus.removeAttribute('aria-busy')
    pickerHeight = 48
    place()
    wait.textContent = 'Refresh this page to reconnect · Back to ' + fmt(req.at)
    wait.focus({ preventScroll: true })
  }
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (sender.id !== chrome.runtime.id || !nonce || msg.nonce !== nonce) return
  if (playback && msg.op === 'stopRead') {
    playback.cancel()
    reply({})
    return
  }
  if (
    playback &&
    msg.op === 'readPlayer' &&
    msg.id === id &&
    saved?.id === id &&
    saved.video === lesson()
  ) {
    const captured = saved
    playback
      .request(msg.step, () =>
        saved === captured && captured.video === lesson() ? captured.video : undefined,
      )
      .then(reply, () => reply(null))
    return true
  }
  if (
    browserFrames &&
    msg.op === 'frames' &&
    msg.id === id &&
    saved?.id === id &&
    saved.video === lesson()
  ) {
    const original = saved
    browserFrames
      .capture(msg.job, msg.at, msg.whole, () =>
        saved === original && original.video === lesson() ? original.video : undefined,
      )
      .then(reply, () => reply(null))
    return true
  }
  if (browserFrames && msg.op === 'stopCapture') browserFrames.stop(msg.job)
  if (msg.op === 'layout' && overlay) {
    const expanding = pickerHeight > 0 && msg.height === 0
    pickerHeight = msg.height
    place()
    overlay.style.opacity = '1'
    overlay.style.pointerEvents = 'auto'
    if (opening) {
      opening = false
      saved?.focus.removeAttribute('aria-busy')
      panelFrame?.focus({ preventScroll: true })
    }
    if (expanding && panelFrame && !document.hidden) {
      // The player and extension live in separate renderer processes. Flush
      // the new frame geometry in the parent before acknowledging the move.
      panelFrame.getBoundingClientRect()
      requestAnimationFrame(() => reply({}))
      return true
    }
  }
  if (msg.op === 'back') finish(true, msg.at)
  if (msg.op === 'recount') void refreshCount()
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
    if (!valid() || (pref !== 'prepare' && (__STANDALONE__ || pref !== 'index'))) return
    if (!lesson()) {
      prepared = ''
      return
    }
    if (browserFrames) {
      browserFrames.watch(() => (valid() && v === lesson() ? v : undefined))
      setPreparation('Collecting frames as you watch')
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
            ? __HOSTED__
              ? 'Media cached on Oracle'
              : 'Media cached on this device'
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
    if (valid())
      setPreparation(
        __STANDALONE__
          ? 'Refresh this tab to restart preparation.'
          : __DEMO__
            ? 'Check your internet connection and retry.'
            : __HOSTED__
              ? 'Check your Tailscale connection.'
              : 'Companion unavailable. Start Interastra and retry.',
      )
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
    closeMenu()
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
  positionMenu()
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
    if (e.isTrusted && pickerHeight && overlay && !overlay.contains(e.target as Node)) {
      void rpc('dismiss', { nonce }).catch(() => {})
      finish(!player()?.contains(e.target as Node))
    }
  },
  true,
)
document.addEventListener(
  'keydown',
  (e) => {
    if (e.key !== 'Escape' || !e.isTrusted || e.isComposing || (!menu?.childNodes.length && !overlay))
      return
    e.preventDefault()
    e.stopImmediatePropagation()
    if (menu?.childNodes.length) closeMenu(true)
    else {
      void rpc('dismiss', { nonce }).catch(() => {})
      finish(true)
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
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && !overlay) void refreshCount()
})
observe()
