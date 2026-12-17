import {
  fmt,
  portable,
  type RequestData,
  type Result,
  type Scene,
  type Snapshot,
  type Status,
  type Concept,
} from '../core/schema.ts'
import { validateScene, applyChange } from '../core/validate.ts'

import { align } from './align.ts'
import { stage } from './stage.ts'
import { btn, action, el, rpc, ext, icon, choose } from './ui.ts'
export async function job(
  req: RequestData,
  signal: AbortSignal,
  update: (label: string) => void,
): Promise<Result> {
  let id = ''
  const cancel = () => {
    if (id) void rpc('cancel', { job: id }).catch(() => {})
  }
  signal.addEventListener('abort', cancel)
  try {
    let status: Status = await rpc('start', req)
    id = status.job
    let polls = 0
    while (status.state === 'working') {
      signal.throwIfAborted()
      update(status.stage)
      const early = req.scope === 'moment' && polls < 7
      await new Promise((r) => setTimeout(r, polls++ === 0 ? 8 : early ? 34 : 230))
      signal.throwIfAborted()
      status = await rpc('poll', { job: id })
    }
    if (status.state !== 'done' || !status.result) throw Error(status.stage)
    return status.result
  } finally {
    signal.removeEventListener('abort', cancel)
    cancel()
  }
}
export function workspace(
  host: HTMLElement,
  initial: Snapshot,
  back: (at?: number) => void,
  expand: () => void,
  offline?: Scene,
  openedAt = performance.timeOrigin + performance.now(),
) {
  const started = openedAt - performance.timeOrigin,
    box = el('section', 'workspace'),
    header = el('header', 'bar'),
    body = el('div', 'experiment'),
    foot = el('footer'),
    status = el('span', 'status'),
    title = el('button', 'title'),
    reply = el('div', 'reply'),
    form = el('form', 'change'),
    field = el('input'),
    more = action('more', 'More options', () => menu()),
    src = action('source', 'Lesson evidence', () => evidence()),
    cancelBack = btn('Back to ' + fmt(initial.at), () => back(), 'back')
  cancelBack.prepend(icon('back'))
  title.onclick = () => chooser()
  const expandBtn = action('expand', 'Toggle focus view', expand)
  header.append(cancelBack, title, status, src, expandBtn, more)
  field.placeholder = 'What would you like to change?'
  field.setAttribute('aria-label', field.placeholder)
  field.maxLength = 600
  const submit = action('send', 'Send change', () => form.requestSubmit(), 'send')
  form.append(field, submit)
  foot.append(reply, form)
  box.append(header, body, foot)
  host.replaceChildren(box)
  let panel: HTMLElement | undefined,
    view: ReturnType<typeof stage> | undefined,
    controller: AbortController | undefined,
    result: Result | undefined,
    current: Scene | undefined,
    selected = initial,
    concepts: Concept[] = [],
    timer = started,
    loading: HTMLElement | undefined
  function dismiss() {
    panel?.remove()
    panel = undefined
  }
  function drawer(heading: string) {
    dismiss()
    panel = el('div', 'drawer')
    const h = el('h3', '', heading)
    h.append(action('close', 'Close', dismiss))
    panel.append(h)
    box.append(panel)
    return panel
  }
  function evidence() {
    if (!result) return
    const p = drawer('From the lesson'),
      s = result.scene,
      c = result.analysis?.concepts[0]
    if (result.frame) {
      const im = el('img')
      im.src = result.frame
      im.alt = 'Source frame at ' + fmt(result.at)
      p.append(im)
    }
    p.append(el('small', '', result.mode))
    if (result.warning) p.append(el('small', '', result.warning))
    for (const [label, txt] of [
      ['On screen' + (c ? ' · ' + fmt(c.visual.at) : ''), c?.visual.detail || s?.seen],
      ['In the narration' + (c?.audio ? ' · ' + fmt(c.audio.at) : ''), c?.audio?.detail],
      ['Why it changes', s?.why],
      ['Model assumptions', s?.assumptions.join(' ')],
      ['Unknowns', c?.unknowns.join(' ')],
      ['Try this', s?.check],
    ]) {
      if (txt) p.append(el('strong', '', label), el('p', '', txt))
    }
    if (result.metrics) {
      const elapsed = Number(box.dataset.elapsed)
      p.append(
        el(
          'small',
          '',
          [
            ...(result.scene && Number.isFinite(elapsed)
              ? [
                  'Interactive in ' +
                    (elapsed < 1000 ? elapsed + ' ms' : (elapsed / 1000).toFixed(2) + ' s'),
                ]
              : []),
            result.metrics.totalMs !== undefined
              ? (result.metrics.totalMs < 1000
                  ? result.metrics.totalMs + ' ms'
                  : (result.metrics.totalMs / 1000).toFixed(2) + ' s') + ' in companion'
              : 'Local',
            result.metrics.calls + (result.metrics.calls === 1 ? ' model call' : ' model calls'),
          ].join(' · '),
        ),
      )
    }
    p.append(btn('Go to ' + fmt(result.at), () => back(result!.at), 'primary'))
  }
  function menu() {
    const p = drawer('Experiment')
    if (current) {
      const name = el('input')
      name.setAttribute('aria-label', 'Edit title')
      name.value = current.title
      name.maxLength = 80
      name.onchange = () => {
        if (current && name.value.trim()) {
          current.title = name.value.trim()
          renderTitle()
          save()
        }
      }
      p.append(name)
      p.append(
        btn('Export scene', () => {
          const obj = portable.parse({
            format: 'interastra/1',
            at: result!.at,
            scene: validateScene(current),
          })
          const a = el('a')
          a.href = URL.createObjectURL(new Blob([JSON.stringify(obj)], { type: 'application/json' }))
          a.download = 'interastra.json'
          a.click()
          setTimeout(() => URL.revokeObjectURL(a.href), 1000)
        }),
      )
    }
    p.append(
      btn('Import scene', () =>
        choose('.json', async (file) => {
          try {
            if (file.size > 64000) throw Error()
            const q = portable.parse(JSON.parse(await file.text()))
            validateScene(q.scene)
            show({ at: q.at, source: 'imported', mode: 'Imported · self-contained', scene: q.scene })
          } catch {
            p.append(el('p', '', 'This is not a valid Interastra scene.'))
          }
        }),
      ),
    )
    if (!offline)
      p.append(
        btn('Explore entire video', () => load({ ...initial, scope: 'whole', intent: '' })),
        btn('Rebuild from source', () => load({ ...selected, fresh: true })),
      )
    p.append(btn('Go to ' + fmt(result?.at ?? initial.at), () => back(result?.at)))
  }
  function chooseConcept(c: Concept) {
    load({ ...initial, scope: 'moment', selected: c, at: c.anchor })
  }
  function writeList(parent: HTMLElement, list: Concept[]) {
    for (const c of list) {
      const row = btn('', () => chooseConcept(c), 'concept')
      row.append(el('time', '', fmt(c.anchor)), el('strong', '', c.title), el('span', '', c.objective))
      parent.append(row)
    }
  }
  function chooser() {
    if (concepts.length < 2) {
      evidence()
      return
    }
    const p = drawer('Explore a concept')
    writeList(p, concepts)
  }
  function renderTitle() {
    title.textContent = current?.title || 'Explore the lesson'
    if (concepts.length > 1) title.append(icon('drop'))
  }
  function message(txt: string, actionBtn?: HTMLButtonElement) {
    reply.replaceChildren(el('span', '', txt))
    if (actionBtn) reply.append(actionBtn)
    reply.append(action('close', 'Dismiss', () => reply.replaceChildren()))
  }
  function save() {
    if (!current || !result?.key) return
    const key = 'scene-' + result.key
    try {
      sessionStorage.setItem(key, JSON.stringify(current))
    } catch {}
  }
  function show(r: Result) {
    dismiss()
    view?.destroy()
    loading?.remove()
    reply.replaceChildren()
    result = r
    if (r.analysis && (!selected.selected || !concepts.length)) concepts = r.analysis.concepts
    if (!r.scene) {
      current = undefined
      foot.hidden = true
      renderTitle()
      status.textContent = r.source
      const list = el('div', 'list')
      list.append(el('h2', '', r.analysis?.topic || 'Explore the lesson'))
      if (r.ranges?.length)
        list.append(
          el(
            'small',
            '',
            r.mode +
              ' · Indexed ' +
              r.ranges.map(([a, b]) => fmt(a) + '–' + fmt(b)).join(', ') +
              (r.total ? ' of ' + fmt(r.total) : ''),
          ),
        )
      writeList(list, r.analysis?.concepts || [])
      if (r.more)
        list.append(btn('Index next section', () => load({ ...selected, fresh: false }), 'primary'))
      if (!r.analysis?.concepts.length)
        list.append(
          el(
            'p',
            '',
            'There is too little evidence for a reliable model here. Try another point in the lesson.',
          ),
        )
      body.replaceChildren(list)
      return
    }
    const base = validateScene(r.scene)
    for (const oldTip of foot.querySelectorAll('.suggestions')) oldTip.remove()
    current = structuredClone(base)
    if (r.source === 'cached' && r.key) {
      try {
        const saved = sessionStorage.getItem('scene-' + r.key)
        if (saved) current = validateScene(JSON.parse(saved))
      } catch {}
    }
    foot.hidden = false
    field.disabled = false
    renderTitle()
    status.textContent =
      fmt(r.at) + ' · ' + (r.source === 'prepared' ? 'live · prepared media' : r.source)
    status.title = r.mode + (r.warning ? ' · ' + r.warning : '')
    const method = el(
      'span',
      'method',
      r.source === 'example' || r.source === 'imported'
        ? r.mode
        : r.mode.includes('Whisper')
          ? 'FFmpeg + Whisper · fallback'
          : r.mode,
    )
    status.append(method)
    view = stage(body, base, current, save)
    const alt = r.analysis?.concepts[0]?.suggestions || []
    const tips = el('div', 'suggestions')
    const details = btn('Evidence & assumptions', evidence, 'details')
    details.prepend(icon('source'))
    body.querySelector('.controls')?.append(details)
    for (const x of alt.slice(0, 3))
      tips.append(
        btn(x, () => {
          field.value = x
          field.focus()
        }),
      )
    field.onfocus = () => {
      if (tips.childNodes.length && !field.value) form.before(tips)
    }
    field.oninput = () => tips.remove()
    field.onblur = () => setTimeout(() => tips.remove(), 180)
    box.dataset.elapsed = String(Math.round(performance.now() - timer))
    box.dataset.ready = r.source
  }
  async function load(req: Snapshot, start = performance.now()) {
    selected = req
    dismiss()
    controller?.abort()
    timer = start
    const ac = (controller = new AbortController())
    loading?.remove()
    loading = el('div', 'loading')
    const h = el('h2', '', 'Preparing this clip'),
      sub = el('p', '', 'Astra reads FFmpeg frames and a timestamped local Whisper transcript.'),
      buttons = el('div', 'actions')
    if (!current) {
      body.replaceChildren()
      foot.hidden = true
      title.textContent = 'Explore · ' + fmt(req.at)
    }
    const stop = () => {
      ac.abort()
      loading?.remove()
      if (!current) back()
    }
    buttons.append(btn('Cancel', stop))
    loading.append(el('div', 'spinner'), h, sub, buttons)
    box.append(loading)
    try {
      const r = await job(req, ac.signal, (t) => {
        h.textContent = t
      })
      if (r.scene && r.frame) {
        const angle = await align(r.scene, r.frame).catch(() => undefined)
        if (angle) r.scene.camera = angle
      }
      if (!ac.signal.aborted) show(r)
    } catch (e) {
      if (ac.signal.aborted) return
      loading.querySelector('.spinner')?.remove()
      h.textContent = 'Experiment paused'
      sub.textContent = (e as Error).message
      buttons.replaceChildren(
        btn('Retry', () => load(req), 'primary'),
        btn(current ? 'Keep current scene' : 'Return to video', stop),
      )
      if (ext) buttons.append(btn('Use a video file', () => rpc('file')))
    }
  }
  form.onsubmit = async (e) => {
    e.preventDefault()
    const intent = field.value.trim()
    if (!intent || !current || !view || !result) return
    if (offline) {
      message('Offline example. Select Analyze with Astra in the player for natural-language edits.')
      return
    }
    const ac = (controller = new AbortController()),
      snapshot = structuredClone(current)
    field.disabled = true
    submit.disabled = true
    try {
      const r = await job(
        {
          id: initial.id,
          at: result.at,
          scope: 'edit',
          intent,
          elapsed: Math.min(view.time(), 86399),
          scene: snapshot,
        },
        ac.signal,
        (t) =>
          message(
            t,
            btn('Cancel', () => ac.abort()),
          ),
      )
      if (!r.patch || ac.signal.aborted) return
      const next = applyChange(current, r.patch)
      if (JSON.stringify(next) !== JSON.stringify(current)) view.update(next)
      field.value = ''
      message(r.patch.answer)
    } catch (e) {
      if (!ac.signal.aborted)
        message(
          (e as Error).message,
          btn('Retry', () => form.requestSubmit()),
        )
      else reply.replaceChildren()
    } finally {
      field.disabled = false
      submit.disabled = false
    }
  }
  function key(e: KeyboardEvent) {
    if (e.key === 'Escape') {
      e.stopPropagation()
      e.preventDefault()
      if (panel) dismiss()
      else if (document.activeElement === field) field.blur()
      else if (reply.childNodes.length) reply.replaceChildren()
      else if (loading?.isConnected && current) {
        controller?.abort()
        loading.remove()
      } else back()
    }
  }
  document.addEventListener('keydown', key)
  if (offline) show({ at: initial.at, scene: offline, source: 'example', mode: 'Offline example' })
  else void load(initial, started)
  cancelBack.focus({ preventScroll: true })
  return () => {
    controller?.abort()
    view?.destroy()
    document.removeEventListener('keydown', key)
    box.remove()
  }
}
