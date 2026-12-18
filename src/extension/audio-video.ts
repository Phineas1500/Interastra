import './audio-video.css'
import { fmt, type Snapshot, type Result } from '../core/schema.ts'
import { fromText, lessonRows, chooseCard, maxLessonBytes, type Lesson } from '../core/lesson.ts'
import { desktopLink, handoffPrompt } from '../core/handoff.ts'
import { el, btn, choice, rpc, icon } from '../client/ui.ts'
import { draw } from '../client/draw.ts'
import { Problem } from '../core/errors.ts'

export function audioVideo(
  host: HTMLElement,
  req: Snapshot,
  close: () => void,
  done: (result: Result, started: number) => void,
  inside = false,
) {
  let disposed = false,
    preparing = '',
    path: string | undefined,
    revision = 0
  const root = el('section', 'avLesson'),
    bar = el('header', 'bar'),
    content = el('div', 'avBody'),
    main = el('div', 'avMain')
  root.setAttribute('aria-label', 'Video and audio analysis')
  // Never forward a DOM event as a playback timestamp.
  const back = choice(
    'back',
    inside ? 'Back to experiment' : 'Back to ' + fmt(req.at),
    () => close(),
    'back',
  )
  bar.append(back, el('span', 'avDuration', fmt(req.at) + ' / ' + fmt(Math.ceil(req.duration))))
  root.append(bar, content)
  content.append(main)
  const ruler = el('div', 'avRuler')
  ruler.setAttribute('aria-label', 'Paused at ' + fmt(req.at) + ' of ' + fmt(req.duration))
  const line = el('div', 'avScale')
  line.style.setProperty('--progress', Math.min(100, (100 * req.at) / req.duration) + '%')
  const pointer = el('i', 'avPointer')
  line.append(pointer)
  ruler.append(line)
  const title = el('h2', '', 'Analyze video and audio')
  const intro = el(
    'p',
    'avLead',
    __STANDALONE__
      ? 'Open a draft in Codex, attach the authorized video and send it with GPT-6.3 Astra. For ChatGPT Work, copy the prompt and attach the video there.'
      : 'Prepare this video on your Mac, then review and send the draft in Codex with GPT-6.3 Astra. You can also attach your own file in ChatGPT Work.',
  )
  const actions = el('div', 'avActions')
  const draft = el('a', 'avLink', 'Open Codex')
  draft.rel = 'noopener noreferrer'
  draft.append(icon('external'))
  const details = el('details', 'avDetails')
  const raw = el('textarea', 'avPrompt')
  const portablePrompt = handoffPrompt(req)
  raw.setAttribute('aria-label', 'Astra instructions')
  raw.readOnly = true
  function update() {
    raw.value = handoffPrompt(req, path)
    draft.href = desktopLink(req, path)
  }
  details.append(el('summary', '', 'Review prompt'), raw)
  update()
  const copy = btn(
    'Copy prompt',
    async () => {
      // A generic Work prompt must never contain the user's local home path.
      // The prefilled desktop draft is separate and only targets the local app.
      const fallback = () => {
        if (disposed) return false
        raw.value = portablePrompt
        details.open = true
        raw.focus()
        raw.select()
        try {
          if (document.execCommand('copy')) {
            raw.value = handoffPrompt(req, path)
            details.open = false
            copy.focus({ preventScroll: true })
            return true
          }
        } catch {}
        return false
      }
      try {
        await navigator.clipboard.writeText(portablePrompt)
      } catch {
        if (!fallback()) {
          notice.textContent = 'The prompt is selected. Copy it with ⌘C or Ctrl+C.'
          return
        }
      }
      if (disposed) return
      copy.textContent = 'Copied'
      notice.textContent = 'Paste the prompt alongside the MP4 or WebM in ChatGPT Work or Codex.'
      setTimeout(() => {
        copy.textContent = 'Copy prompt'
      }, 2300)
    },
    'avSecondary',
  )
  details.ontoggle = () => {
    if (!details.open) raw.value = handoffPrompt(req, path)
  }
  const notice = el('p', 'avNote')
  notice.setAttribute('role', 'status')
  const prepare = choice(
    'download',
    'Prepare MP4',
    async () => {
      prepare.disabled = true
      copy.disabled = true
      try {
        notice.textContent = 'Checking the authorized video…'
        let status = await rpc('prepare-lesson')
        if (disposed) {
          if (status.job) void rpc('cancel', { job: status.job }).catch(() => {})
          return
        }
        preparing = status.job
        while (!disposed && status.state === 'working') {
          notice.textContent = status.stage + '…'
          await new Promise((ok) => setTimeout(ok, 550))
          if (disposed) return
          status = await rpc('poll', { job: preparing })
        }
        if (disposed) return
        if (status.state !== 'done') throw Error(status.stage)
        const file = await rpc('prepared-lesson')
        if (disposed) return
        desktopLink(req, file.path)
        path = file.path
        update()
        prepare.hidden = true
        draft.hidden = false
        notice.textContent =
          'MP4 ready. The Codex draft includes its local path. Sending the draft lets Video Understanding process this file.'
        draft.focus()
      } catch (e) {
        if (!disposed)
          notice.textContent = e instanceof Error ? e.message : 'Could not prepare this video.'
      } finally {
        if (preparing) void rpc('cancel', { job: preparing }).catch(() => {})
        preparing = ''
        prepare.disabled = false
        copy.disabled = false
      }
    },
    'primary',
  )
  if (!__STANDALONE__) {
    actions.append(prepare)
    draft.hidden = true
  }
  actions.append(draft, copy, details)
  const reply = el('section', 'avReply')
  const subtitle = el('h3', '', 'Bring the scenes back')
  const field = el('textarea', 'avInput')
  field.maxLength = maxLessonBytes
  field.setAttribute('aria-label', 'Astra response')
  field.placeholder = 'Paste the JSON response from Astra'
  field.spellcheck = false
  const input = el('input')
  input.type = 'file'
  input.accept = '.json,application/json'
  input.hidden = true
  const choose = choice('upload', 'Open JSON', () => input.click())
  const issue = el('p', 'avError')
  issue.setAttribute('role', 'alert')
  const review = btn('Review scenes', () => void validate(), 'primary')
  review.disabled = true
  field.oninput = () => {
    review.disabled = !field.value.trim()
    issue.textContent = ''
  }
  input.onchange = async () => {
    const file = input.files?.[0]
    input.value = ''
    if (!file) return
    if (file.size > maxLessonBytes) {
      issue.textContent = 'Choose a response under 48 KB.'
      return
    }
    try {
      field.value = await file.text()
      review.disabled = false
      await validate()
    } catch {
      issue.textContent = 'This file could not be opened. Try pasting the response instead.'
    }
  }
  const buttons = el('div', 'avActions')
  buttons.append(review, choose, input)
  reply.append(subtitle, field, issue, buttons)
  const privacy = el(
    'p',
    'avPrivacy',
    'Only share videos you have permission to analyze. Your ChatGPT plan limits apply. Opening a draft does not submit it.',
  )
  const prefer = el('label', 'avPrefer')
  const check = el('input')
  check.type = 'checkbox'
  check.disabled = true
  prefer.append(check, el('span', '', 'Use video and audio for new scenes with Make interactive'))
  void chrome.storage.local
    .get('preferAV')
    .then((prefs) => {
      check.checked = prefs.preferAV === true
      check.disabled = false
    })
    .catch(() => {
      prefer.hidden = true
    })
  check.onchange = async () => {
    check.disabled = true
    try {
      await chrome.storage.local.set({ preferAV: check.checked })
      notice.textContent = check.checked
        ? 'Saved scenes still open first. New requests will open this panel.'
        : 'New requests will use sampled frames and any available text.'
    } catch {
      check.checked = !check.checked
      notice.textContent = 'Chrome could not save this preference. Try again.'
    } finally {
      check.disabled = false
    }
  }
  function setup() {
    revision++
    reply.insertBefore(issue, buttons)
    line.querySelectorAll('.avAnchor').forEach((n) => n.remove())
    main.replaceChildren(
      title,
      ruler,
      intro,
      actions,
      ...(__STANDALONE__ ? [prefer] : []),
      notice,
      reply,
      privacy,
    )
    content.scrollTop = 0
  }
  async function validate() {
    const turn = ++revision
    try {
      const data = fromText(field.value, req)
      const rows = await lessonRows(data, req.id)
      if (disposed || turn !== revision) return
      const heading = el(
        'h2',
        '',
        rows.length === 1 ? 'Review one scene' : 'Review ' + rows.length + ' scenes',
      )
      const list = el('div', 'avScenes')
      const selected = chooseCard(data, req.at)?.at ?? data.highlight
      for (const { result } of rows.sort((a, b) => a.result.at - b.result.at)) {
        const card = el('div', 'avRow')
        const tick = el('i', 'avAnchor')
        tick.title = fmt(result.at)
        tick.style.left = (100 * result.at) / req.duration + '%'
        line.append(tick)
        const scene = result.scene!
        const canvas = el('canvas')
        canvas.setAttribute('aria-hidden', 'true')
        draw(canvas, scene, scene.camera)
        const info = el('div')
        info.append(el('strong', '', scene.title), el('p', '', scene.discover))
        const time = el('time', '', fmt(result.at))
        if (result.at === selected) time.append(el('small', '', 'Opens first'))
        card.append(canvas, info, time)
        list.append(card)
      }
      const save = btn('Save and open', () => void accept(data, save), 'primary')
      const actions = el('div', 'avActions')
      actions.append(
        save,
        btn('Edit response', () => {
          setup()
          field.focus()
        }),
      )
      issue.textContent = ''
      const note = el(
        'p',
        'avNote',
        'Check the evidence against the video. Saving updates any existing import at the same time on this device.',
      )
      main.replaceChildren(heading, ruler, list, note, issue, actions)
      content.scrollTop = 0
      save.focus({ preventScroll: true })
    } catch (e) {
      issue.textContent =
        e instanceof Problem ? e.message : 'The response is invalid. Ask Astra to check the scene format.'
    }
  }
  async function accept(data: Lesson, button: HTMLButtonElement) {
    const start = performance.timeOrigin + performance.now()
    button.disabled = true
    try {
      const { result } = await rpc('import-lesson', data)
      if (!result?.av || !result.scene) throw Error('The lesson could not be saved.')
      if (!disposed) done(result, start)
    } catch (e) {
      issue.textContent = e instanceof Error ? e.message : 'Could not save the scenes. Retry when ready.'
      button.disabled = false
    }
  }
  function escape(e: KeyboardEvent) {
    if (e.key !== 'Escape') return
    e.preventDefault()
    e.stopImmediatePropagation()
    close()
  }
  setup()
  host.append(root)
  back.focus({ preventScroll: true })
  window.addEventListener('keydown', escape, true)
  return () => {
    disposed = true
    if (preparing) void rpc('cancel', { job: preparing }).catch(() => {})
    window.removeEventListener('keydown', escape, true)
    root.remove()
  }
}
