import './studio.css'
import { stage } from '../client/stage.ts'
import { icon, el, btn } from '../client/ui.ts'
import { applyChange } from '../core/validate.ts'
import { fmt } from '../core/format.ts'
import {
  type Experiment,
  type Position,
  example,
  examples,
  isLocal,
  parseLesson,
  referenceImage,
  seconds,
  validateExperiment,
  watchLink,
} from './model.ts'
import { api, connection, generate } from './session.ts'
import { attachSource, localSource, type LocalSource } from './source.ts'
import { matches, listItems, save, type Item } from './library.ts'
import {
  button,
  byId,
  input,
  toast,
  message,
  library,
  extension,
  upload,
  info,
  privacy,
  details,
  savedCount,
  share,
  dialog,
  close,
  itemButton,
  outbound,
} from './dialogs.ts'

type View = { entry: Experiment; label: string; clicked: number; key?: string; sample?: string }
const link = input('link'),
  source = byId('source'),
  work = byId('work'),
  pending = byId('pending')
const stageRoot = el('div', 'experiment')
let renderer: ReturnType<typeof stage> | undefined
let media: ReturnType<typeof attachSource> | undefined
let local: LocalSource | undefined
let selected = 0
let active: View | undefined
// Only the last few comparisons in this tab. Never sent to an edit, local
// storage or a shared link. A cold reopen still has the YouTube player.
const references = new Map<string, string>()
let preview = example(examples[selected])
let job: AbortController | undefined
let saving = 0
const show = (id: string, visible: boolean) => (byId(id).hidden = !visible)
function notify(id: string, s: string) {
  const element = byId(id)
  if (element.textContent !== s) element.textContent = s
  element.hidden = !s
}
function status() {
  void connection()
    .then((q) => {
      const left = Math.max(0, q.limit - q.calls)
      const reason =
        q.reason === 'daily'
          ? 'Daily allowance reached. Try again at midnight UTC.'
          : q.reason === 'shared'
            ? 'The shared allowance is paused for today.'
            : 'Live generation is paused.'
      const text = q.paused
        ? reason + ' Examples and saved scenes still work.'
        : left < 6
          ? left + ' Astra requests left today.'
          : ''
      notify('availability', text)
      button('send').title = text || left + ' of ' + q.limit + ' Astra requests left today'
    })
    .catch(() =>
      notify(
        'availability',
        'Live requests are offline. You can still try the examples and open saved experiments.',
      ),
    )
}
function route(hash = '') {
  const url = location.pathname + hash
  if (location.pathname + location.search + location.hash !== url) history.replaceState(null, '', url)
}
function stopJob() {
  job?.abort()
  job = undefined
  for (const b of [input('edit'), button('send'), button('moment')]) b.disabled = false
  stageRoot.inert = false
}
function persist(view: View) {
  try {
    view.key = save(view.entry, view.clicked, view.key)
    savedCount()
    if (active === view) saveLabel()
    return true
  } catch {
    toast('Couldn’t save in this browser. Check site storage.')
    return false
  }
}
function flush() {
  if (saving) {
    clearTimeout(saving)
    saving = 0
    if (active?.key) persist(active)
  }
}
function saveLabel() {
  const b = button('save')
  const yes = !!active?.key
  b.replaceChildren(icon(yes ? 'tick' : 'download'), document.createTextNode(yes ? 'Saved' : 'Save'))
  b.title = yes ? 'Open saved experiments' : 'Save in this browser'
}
function changed() {
  if (active?.key) {
    clearTimeout(saving)
    saving = window.setTimeout(flush, 130)
  }
}
function destroy() {
  flush()
  stopJob()
  renderer?.destroy()
  renderer = undefined
  stageRoot.remove()
  media?.destroy()
  media = undefined
}
function mount(target: string, e: Experiment) {
  byId(target).append(stageRoot)
  renderer = stage(stageRoot, e.base.scene, e.state, changed, e.base.at)
}
const subjectIcons = [
  'M10 12a2 2 0 1 0 4 0 2 2 0 1 0-4 0M15 5.7C8 7 1 15.2 3 18.1S14 19 18.5 13 21 4.5 18 5m-2.7-.1a1.4 1.4 0 1 0 2.8 0 1.4 1.4 0 1 0-2.8 0',
  'M4 19v-5M9 19V9m5 10V4m5 15v-7',
  'M2 12q3-13 6 0t6 0 6 0q1 4 2 4',
  'M10 12a4 4 0 1 0-8 0 4 4 0 1 0 8 0m12 0a4 4 0 1 0-8 0 4 4 0 1 0 8 0M6 4a8 8 0 0 1 0 16M18 4a8 8 0 0 0 0 16',
]
const tabs = examples.map((entry, i) => {
  const b = btn(entry.name, () => home(i), 'subject')
  const glyph = icon('circle')
  glyph.querySelector('path')!.setAttribute('d', subjectIcons[i])
  b.prepend(glyph)
  b.setAttribute('aria-controls', 'homeStage')
  byId('subjects').append(b)
  return b
})
function home(i = selected) {
  destroy()
  active = undefined
  local?.close()
  local = undefined
  selected = i
  const item = examples[i]
  preview = example(item)
  document.body.dataset.view = 'home'
  document.title = 'Interastra — Turn YouTube lessons into interactive experiments'
  route()
  work.hidden = true
  for (const [index, b] of tabs.entries()) b.setAttribute('aria-pressed', String(i === index))
  mount('homeStage', preview)
  const focus = stageRoot.querySelector('#adjust-' + item.focus)?.closest('.range')
  focus?.classList.add('sampleControl')
  byId('credit').replaceChildren(
    el('strong', '', 'Pre-generated with Astra'),
    el('span', '', item.publisher + ' · ' + fmt(item.base.at)),
  )
  renderer?.paint()
}
function compare(visible: boolean) {
  if (!active) return
  const { base } = active.entry
  work.classList.toggle('comparingVideo', visible)
  source.hidden = !visible
  button('compare').setAttribute('aria-pressed', String(visible))
  if (!visible) {
    media?.destroy()
    media = undefined
  } else {
    media?.destroy()
    media = attachSource(base, local, references.get(active.entry.proof))
  }
  renderer?.paint()
}
function restore(view: View, withSource = false) {
  destroy()
  active = view
  const { base } = view.entry
  document.body.dataset.view = 'lab'
  document.title = base.scene.title + ' · Interastra'
  work.hidden = false
  pending.hidden = true
  source.hidden = true
  work.classList.remove('building')
  const title = byId('sceneTitle')
  title.textContent = base.scene.title
  const meta = byId('originLine')
  const from = base.audio ? 'Frames + audio' : 'Frames only'
  const found =
    Math.abs(base.at - view.clicked) > 0.55
      ? 'Found at ' + fmt(base.at) + ' from ' + fmt(view.clicked)
      : fmt(base.at)
  meta.replaceChildren(el('span', '', view.label + ' · ' + found + ' · ' + from))
  if (!isLocal(base.id)) meta.append(outbound('YouTube', watchLink(base)))
  input('edit').value = ''
  notify('answer', '')
  saveLabel()
  show('share', !isLocal(base.id))
  show('compare', !isLocal(base.id) || local?.id === base.id)
  mount('fullStage', view.entry)
  compare(withSource)
  title.focus({ preventScroll: true })
  window.scrollTo(0, 0)
}
function reopen(item: Item) {
  route()
  restore({ entry: item.entry, key: item.key, label: 'Saved', clicked: item.clicked })
}
function previous(view?: View) {
  if (view) restore(view)
  else home()
}
function newOrSaved(pos: Position, exact = false) {
  if (job) return
  const items = matches(pos, listItems())
  if (!items.length) return void start(pos, exact, false)
  const box = dialog('You’ve explored this part')
  box.append(el('p', '', 'Reopen your settings without using a request, or create another experiment.'))
  for (const item of items.slice(0, 4)) box.append(itemButton(item, reopen))
  box.append(
    btn(
      'Make a new experiment',
      () => {
        close()
        void start(pos, exact, true)
      },
      'make',
    ),
  )
}
async function start(pos: Position, exact: boolean, fresh: boolean) {
  const before = active
  const together = work.classList.contains('comparingVideo') && active?.entry.base.id === pos.id
  destroy()
  route()
  active = undefined
  const running = (job = new AbortController())
  document.body.dataset.view = 'lab'
  work.hidden = false
  work.classList.remove('comparingVideo')
  work.classList.add('building')
  pending.hidden = source.hidden = false
  media = attachSource(pos, local)
  media.pause()
  if (media.video) media.video.controls = false
  pending.classList.remove('failed')
  const jobTitle = byId('jobTitle')
  jobTitle.textContent = pos.at === 0 && !exact ? 'Finding a highlight' : 'Exploring ' + fmt(pos.at)
  const statusText = (s: string) => notify('jobStatus', s)
  statusText('Checking this lesson…')
  const actions = byId('jobActions')
  actions.replaceChildren(btn('Cancel', () => previous(before), 'quiet'))
  window.scrollTo(0, 0)
  jobTitle.focus({ preventScroll: true })
  try {
    const result = await generate(
      { op: 'lesson', ...pos, exact, fresh, ...(isLocal(pos.id) ? { duration: local?.duration } : {}) },
      media.video,
      running.signal,
      statusText,
    )
    if (running.signal.aborted) return
    if (!result.entry) throw Error('No reliable experiment was found at this moment.')
    if (referenceImage(result.reference)) {
      references.set(result.entry.proof, result.reference)
      if (references.size > 5) references.delete(references.keys().next().value!)
    }
    const sample = result.samples
      ? result.samples +
        ' frames were inspected.' +
        (result.limited ? ' Part of the lesson was unavailable.' : '')
      : ''
    const view = {
      entry: result.entry,
      clicked: pos.at,
      label: result.fromCache ? 'Cached' : 'Generated with Astra',
      sample,
    }
    persist(view)
    restore(view, together)
  } catch (e) {
    if (running.signal.aborted) return
    pending.classList.add('failed')
    const msg = message(e)
    const blocked = msg.includes('usable copy')
    const paused = /paused|allowance|limit has been reached/i.test(msg)
    jobTitle.textContent = blocked
      ? 'This lesson needs another source'
      : paused
        ? 'Generation is paused'
        : 'Couldn’t build this experiment'
    statusText(
      blocked
        ? 'YouTube didn’t provide a copy to analyze. No model request was made. Try a prepared lesson here, or use the extension for this video.'
        : msg,
    )
    if (media.video) media.video.controls = true
    actions.replaceChildren()
    if (blocked) {
      actions.append(
        btn('Try a lesson', pickLesson, 'make'),
        btn('Open a video file', upload, 'quiet'),
        btn('Get the Chrome extension', extension, 'quiet'),
      )
    } else if (!paused) actions.append(btn('Try again', () => void start(pos, exact, fresh), 'make'))
    if (before || !blocked)
      actions.append(
        btn(before ? 'Return to the experiment' : 'Try an example', () => previous(before), 'quiet'),
      )
  } finally {
    if (job === running) job = undefined
    status()
  }
}
function enter() {
  if (!link.value.trim()) return pickLesson()
  try {
    const pos = parseLesson(link.value)
    notify('validation', '')
    newOrSaved(pos)
  } catch (e) {
    notify('validation', message(e))
    link.focus()
  }
}
function explore() {
  if (!active || job) return
  try {
    const at = seconds(input('when').value)
    if (at >= active.entry.base.duration) throw Error()
    media?.pause()
    newOrSaved({ id: active.entry.base.id, at }, true)
  } catch {
    input('when').focus()
    toast('Choose a time inside the lesson, such as 0:12.')
  }
}
async function edit() {
  const view = active
  const intent = input('edit').value.trim()
  if (!view || job || !intent || !renderer) return
  const current = renderer
  const running = (job = new AbortController())
  input('edit').disabled = button('send').disabled = true
  stageRoot.inert = true
  notify('answer', 'Considering your change…')
  try {
    const { patch } = await generate(
      { op: 'edit', entry: view.entry, elapsed: current.time(), intent },
      undefined,
      running.signal,
      (s) => notify('answer', s),
    )
    if (running.signal.aborted || active !== view) return
    if (!patch) throw Error('Astra returned no valid change.')
    current.update(applyChange(view.entry.state, patch))
    if (!view.key) persist(view)
    input('edit').value = ''
    notify('answer', patch.answer)
  } catch (e) {
    if (!running.signal.aborted) notify('answer', message(e))
  } finally {
    if (job === running) stopJob()
    status()
  }
}
function back() {
  home()
  input('link').focus({ preventScroll: true })
  input('link').select()
  window.scrollTo(0, 0)
}
function expandExample() {
  restore({ entry: preview, clicked: preview.base.at, label: 'Pre-generated example' })
  route('#example=' + examples[selected].slug)
}
async function init() {
  // Example links select bundled examples only. Never start a generation
  // or accept arbitrary lesson URLs from a link or page load.
  const index = examples.findIndex((item) => location.hash === '#example=' + item.slug)
  if (index >= 0) {
    home(index)
    expandExample()
    return
  }
  const match = /^#s=([A-Za-z0-9_-]{24})$/.exec(location.hash)
  if (!match) {
    home()
    return
  }
  const hash = location.hash
  home()
  route(hash)
  const running = (job = new AbortController())
  toast('Opening the shared experiment…')
  try {
    const data = await api<{ entry: Experiment }>('view', { code: match[1] }, running.signal)
    if (running.signal.aborted) return
    const entry = validateExperiment(data.entry)
    byId('notice').hidden = true
    restore({ entry, clicked: entry.base.at, label: 'Shared experiment' })
  } catch (e) {
    if (!running.signal.aborted) {
      route()
      byId('notice').hidden = true
      dialog('Couldn’t open this link').append(el('p', '', message(e)))
    }
  } finally {
    if (job === running) job = undefined
  }
}
byId('startForm').onsubmit = (e) => {
  e.preventDefault()
  enter()
}
link.oninput = () => notify('validation', '')
byId('editForm').onsubmit = (e) => {
  e.preventDefault()
  void edit()
}
byId('pen').append(icon('pencil'))
button('send').append(icon('send'))
button('details').prepend(icon('info'))
button('details').onclick = () => active && details(active.entry, active.sample)
button('moment').onclick = explore
input('when').onkeydown = (e) => {
  if (e.key === 'Enter') explore()
}
button('expand').append(icon('external'))
button('expand').onclick = expandExample
button('compare').prepend(icon('compare'))
button('compare').onclick = () => compare(source.hidden)
button('share').prepend(icon('external'))
button('share').onclick = () => active && share(active.entry)
button('save').onclick = () => {
  if (!active) return
  if (active.key) button('saved').click()
  else if (persist(active)) toast('Saved in this browser.')
}
button('saved').onclick = () => {
  flush()
  library(reopen, (key) => {
    if (active?.key === key) {
      active.key = undefined
      saveLabel()
    }
  })
}
button('privacy').onclick = privacy
button('help').onclick = info
function pickLesson() {
  const box = dialog('Try a lesson')
  box.append(
    el(
      'p',
      '',
      'Choose a source video from the examples. Some other YouTube links may need the Chrome extension.',
    ),
  )
  const list = el('div', 'saveList')
  for (const lesson of examples) {
    const item = btn(
      '',
      () => {
        const url = new URL(watchLink(lesson.base))
        url.searchParams.delete('t')
        if (!work.hidden) home()
        link.value = url.href
        notify('validation', '')
        close()
        link.focus()
        link.setSelectionRange?.(link.value.length, link.value.length)
      },
      'openItem',
    )
    item.append(
      el('span', '', lesson.name),
      el('small', '', lesson.publisher + ' · ' + fmt(lesson.base.duration)),
    )
    const row = el('div', 'saveRow')
    row.append(item)
    list.append(row)
  }
  box.append(
    list,
    el(
      'p',
      'fine',
      'Pick a link, then click Make interactive to let Astra find a highlight. The pre-generated examples work instantly without a request.',
    ),
  )
}
button('pickLesson').onclick = pickLesson
document.querySelector<HTMLButtonElement>('.chrome')!.onclick = extension
document.querySelector<HTMLButtonElement>('.fileAction')!.onclick = upload
const ret = document.querySelector<HTMLButtonElement>('.backHome')!
ret.prepend(icon('back'))
ret.onclick = back
document.querySelector<HTMLAnchorElement>('.wordmark')!.onclick = (e) => {
  if (!e.metaKey && !e.ctrlKey) {
    e.preventDefault()
    back()
  }
}
input('file').onchange = async () => {
  const f = input('file').files?.[0]
  input('file').value = ''
  if (!f) return
  try {
    const file = await localSource(f)
    local?.close()
    local = file
    await start({ id: file.id, at: 0 }, false, false)
  } catch (e) {
    toast(message(e))
  }
}
window.addEventListener('hashchange', () => void init())
window.addEventListener('pagehide', flush)
window.addEventListener('storage', savedCount)
savedCount()
void init()
status()
