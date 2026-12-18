import { preciseTime } from '../core/format.ts'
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

import { still } from './comparison.ts'
import { align } from './align.ts'
import { stage } from './stage.ts'
import { restoredScene } from './session.ts'
import { btn, action, el, rpc, ext, icon, choose, choice } from './ui.ts'
import { JobError, openAccount, recovery, usageNote } from './connection.ts'
import { accountChanges, type AccountSummary } from '../core/account.ts'
export async function job(
  req: RequestData,
  signal: AbortSignal,
  update: (label: string) => void,
): Promise<Result> {
  let id = ''
  const cancel = () => {
    if (id) {
      void rpc('cancel', { job: id }).catch(() => {})
      id = ''
    }
  }
  signal.addEventListener('abort', cancel)
  try {
    let status: Status = await rpc('start', req)
    id = status.job
    let polls = 0,
      previousStage = ''
    while (status.state === 'working') {
      signal.throwIfAborted()
      if (status.stage !== previousStage) update(status.stage)
      previousStage = status.stage
      const early = req.scope === 'moment' && polls < 7
      await new Promise((r) => setTimeout(r, polls++ === 0 ? 8 : early ? 34 : 230))
      signal.throwIfAborted()
      status = await rpc('poll', { job: id })
    }
    if (status.state !== 'done' || !status.result) throw new JobError(status.stage, status.action)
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
  lessonVideo?: HTMLVideoElement,
  cached?: { result: Result; request: Snapshot },
  requestConcept?: (req: Snapshot) => void,
  requestVideo?: () => void,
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
    src = action('source', 'Lesson evidence', () => evidence(), 'source'),
    cancelBack = btn('Back to ' + fmt(initial.at), () => back(), 'back')
  cancelBack.prepend(icon('back'))
  title.onclick = () => chooser()
  const expandBtn = action('expand', 'Toggle focus view', () => {
    const active = expandBtn.getAttribute('aria-pressed') !== 'true'
    expandBtn.setAttribute('aria-pressed', String(active))
    expandBtn.replaceChildren(icon(active ? 'shrink' : 'expand'))
    expand()
  })
  expandBtn.setAttribute('aria-pressed', 'false')
  header.append(cancelBack, title, src, expandBtn, more)
  src.hidden = true
  title.disabled = true
  src.append(status)
  box.setAttribute('aria-label', 'Interactive lesson')
  reply.setAttribute('aria-live', 'polite')
  field.placeholder = 'What would you like to change?'
  field.setAttribute('aria-label', field.placeholder)
  field.maxLength = 600
  const submit = action('send', 'Send change', () => form.requestSubmit(), 'send')
  field.autocomplete = 'off'
  field.setAttribute('enterkeyhint', 'send')
  form.append(icon('pencil'), field, submit)
  const usage = usageNote()
  usage.hidden = true
  let onReturn: (() => void) | undefined
  let connectionCheck = 0
  function watchRecovery(error: unknown, ready: () => void) {
    if (
      !(error instanceof JobError) ||
      !['signin', 'permission', 'usage', 'unlock'].includes(error.action || '')
    )
      return
    connectionCheck++
    usage.hidden = true
    onReturn = ready
  }
  const updateConnection = () => {
    if (__HOSTED__ || offline || (!onReturn && (document.hidden || !foot.isConnected || foot.hidden)))
      return
    const check = ++connectionCheck
    void rpc('connection')
      .then(({ connection, paused }: AccountSummary) => {
        if (check !== connectionCheck) return
        usage.hidden = connection !== 'plan' || paused
        if (onReturn && !paused && (connection === 'plan' || connection === 'codex')) {
          const ready = onReturn
          onReturn = undefined
          ready()
        }
      })
      .catch(() => {
        if (check === connectionCheck) usage.hidden = true
      })
  }
  foot.append(reply, form, usage)
  // An embedded lesson may never receive focus when the account tab closes.
  // A change notification refreshes the status only, never the experiment.
  const changes = __STANDALONE__ ? new BroadcastChannel(accountChanges) : null
  if (changes) changes.onmessage = updateConnection
  window.addEventListener('focus', updateConnection)
  document.addEventListener('visibilitychange', updateConnection)
  foot.addEventListener('focusout', (event) => {
    if (event.relatedTarget instanceof Node && foot.contains(event.relatedTarget)) return
    setTimeout(() => {
      if (!foot.contains(document.activeElement)) foot.querySelector('.suggestions')?.remove()
    }, 0)
  })
  box.append(header, body)
  host.replaceChildren(box)
  let panel: HTMLElement | undefined,
    view: ReturnType<typeof stage> | undefined,
    controller: AbortController | undefined,
    result: Result | undefined,
    current: Scene | undefined,
    selected = initial,
    concepts: Concept[] = [],
    timer = started,
    loading: HTMLElement | undefined,
    stopLoading: (() => void) | undefined,
    ticker: number | undefined
  let previous: HTMLElement | undefined
  const curtain = el('div', 'curtain')
  curtain.onclick = () => dismiss()
  function dismiss() {
    if (!panel) return
    panel.remove()
    curtain.remove()
    header.inert = body.inert = false
    panel = undefined
    previous?.focus({ preventScroll: true })
    previous = undefined
  }
  function drawer(heading: string) {
    dismiss()
    previous = document.activeElement instanceof HTMLElement ? document.activeElement : cancelBack
    panel = el('section', 'drawer')
    panel.setAttribute('role', 'dialog')
    panel.setAttribute('aria-modal', 'true')
    panel.setAttribute('aria-label', heading)
    const h = el('h3', '', heading)
    const close = action('close', 'Close', dismiss)
    h.append(close)
    panel.append(h)
    header.inert = body.inert = true
    box.append(curtain, panel)
    close.focus({ preventScroll: true })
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
    p.append(
      el(
        'small',
        'sourceMode',
        (result.source === 'example' ||
        result.source === 'imported' ||
        result.av ||
        result.nativeAudio ||
        result.videoReads
          ? ''
          : 'Fallback input — ') + result.mode,
      ),
    )
    if (result.warning) p.append(el('small', '', result.warning))
    if (result.limitedPlayback)
      p.append(
        el(
          'small',
          '',
          'YouTube could only load part of the requested video. This experiment uses the samples listed below.',
        ),
      )
    for (const [label, txt] of [
      ['On screen' + (c ? ' · ' + fmt(c.visual.at) : ''), c?.visual.detail || s?.seen],
      [
        (result.av || result.nativeAudio
          ? 'In the audio'
          : __STANDALONE__
            ? 'In the captions'
            : 'In the narration') +
          (result.heardRange
            ? ' · ' + result.heardRange.map(fmt).join('–')
            : c?.audio
              ? ' · ' + fmt(c.audio.at)
              : ''),
        c?.audio?.detail,
      ],
      ['Why it changes', s?.why],
      ['Model assumptions', s?.assumptions.join(' ')],
      ['Unknowns', c?.unknowns.join(' ')],
      ['Try this', s?.check],
    ]) {
      if (txt) p.append(el('strong', '', label), el('p', '', txt))
    }
    if (result.videoReads?.length) {
      const reads = el('details', 'readSummary')
      const n = result.videoReads.length
      const frames = result.videoReads.reduce((sum, x) => sum + x.frames, 0)
      reads.append(
        el('summary', '', n + ' video ' + (n === 1 ? 'read' : 'reads') + ' · ' + frames + ' frames'),
      )
      for (const x of result.videoReads) {
        const size = x.width && x.height ? x.width + '×' + x.height : ''
        if (x.preview || x.partial) {
          const times = x.times?.map((t) => preciseTime(t)).join(', ')
          if (times)
            reads.append(
              el(
                'small',
                '',
                (x.preview ? (result.playback ? 'Player frames' : 'Source frames') : 'Partial read') +
                  ' · ' +
                  times +
                  ' · ' +
                  size,
              ),
            )
          if (x.audio)
            reads.append(
              el('small', '', 'Audio · ' + preciseTime(x.start) + '–' + preciseTime(x.audioEnd ?? x.end)),
            )
          continue
        }
        const media = [
          x.frames && x.fps ? Number(x.fps.toPrecision(3)) + ' fps' : '',
          size,
          x.audio ? 'audio' : '',
        ]
          .filter(Boolean)
          .join(' · ')
        reads.append(el('small', '', preciseTime(x.start) + '–' + preciseTime(x.end) + '  ·  ' + media))
      }
      reads.append(
        el(
          'small',
          '',
          result.videoReads.some((x) => x.preview)
            ? (result.playback ? 'The player' : 'The prepared file') +
                ' supplied the first samples. Additional reads came from Astra’s requests.'
            : 'Times and sizes are Astra’s requests. Counts reflect frames it received.',
        ),
      )
      p.append(reads)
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
                  : (result.metrics.totalMs / 1000).toFixed(2) + ' s') +
                (__HOSTED__ ? ' on server' : __STANDALONE__ ? ' processing' : ' in companion')
              : 'Local',
            result.metrics.calls + (result.metrics.calls === 1 ? ' model call' : ' model calls'),
          ].join(' · '),
        ),
      )
    }
    p.append(choice('source', 'Go to ' + fmt(result.at), () => back(result!.at), 'primary'))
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
      const label = el('label', 'rename', 'Experiment title')
      label.append(name)
      p.append(label)
      p.append(
        choice('download', 'Export scene', () => {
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
      choice('upload', 'Import scene', () =>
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
        choice('chapters', 'Explore entire video', () =>
          load({ ...initial, scope: 'whole', intent: '' }),
        ),
        !__COMPETITION__ && result?.av && requestVideo
          ? choice(
              'volume',
              __STANDALONE__ ? 'Analyze video and audio' : 'Import reviewed lesson',
              () => {
                dismiss()
                requestVideo()
              },
            )
          : choice('refresh', 'Rebuild from source', () => load({ ...selected, fresh: true })),
        choice(
          'account',
          __DEMO__ ? 'Demo access' : __HOSTED__ ? 'Private server' : 'ChatGPT account',
          openAccount,
        ),
      )
    p.append(choice('source', 'Go to ' + fmt(result?.at ?? initial.at), () => back(result?.at)))
  }
  function chooseConcept(c: Concept) {
    const req: Snapshot = {
      id: initial.id,
      duration: initial.duration,
      scope: 'moment',
      intent: selected.intent,
      selected: c,
      at: c.anchor,
    }
    if (requestConcept && !req.intent) requestConcept(req)
    else void load(req)
  }
  function writeList(parent: HTMLElement, list: Concept[]) {
    for (const c of list) {
      const row = btn('', () => chooseConcept(c), 'concept')
      row.append(el('time', '', fmt(c.anchor)), el('strong', '', c.title), el('span', '', c.objective))
      row.append(icon('next'))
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
    title.disabled = !result
    title.textContent = current?.title || 'Explore the lesson'
    title.title =
      (current?.title || 'Explore the lesson') +
      ' — ' +
      (concepts.length > 1 ? 'Select a concept' : 'View lesson evidence')
    if (concepts.length > 1) title.append(icon('drop'))
  }
  function message(txt: string, actionBtn?: HTMLButtonElement) {
    for (const tip of foot.querySelectorAll('.suggestions')) tip.remove()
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
  function show(r: Result, keepConcepts = false) {
    dismiss()
    view?.destroy()
    endLoading()
    reply.replaceChildren()
    if (r.source === 'example' && lessonVideo && !r.frame) r = { ...r, frame: still(lessonVideo) }
    result = r
    src.hidden = false
    src.replaceChildren(
      icon(r.source === 'cached' ? 'history' : r.source === 'example' ? 'cube' : 'source'),
      status,
    )
    if (r.frame) {
      const thumb = el('img')
      thumb.src = r.frame
      thumb.alt = ''
      src.replaceChildren(thumb, status)
    }
    status.textContent = {
      example: 'Offline example',
      live: 'Live',
      prepared: 'Live with prepared media',
      imported: 'Imported scene',
      cached: 'Cached · ' + fmt(r.at),
    }[r.source]
    if (r.av) {
      status.textContent =
        (r.placement === 'highlight'
          ? 'Video highlight'
          : r.placement === 'section'
            ? 'In this section'
            : r.placement === 'moment'
              ? 'This moment'
              : 'Saved') +
        ' · ' +
        fmt(r.at)
      status.append(el('span', 'method', 'Imported · video & audio'))
    }
    if (r.nativeAudio || r.videoReads) {
      const source = r.source === 'cached' ? 'Cached' : 'Live'
      const label =
        r.placement === 'highlight'
          ? r.limitedPlayback || r.videoReads?.every((x) => x.preview)
            ? 'Found at'
            : 'Video highlight'
          : r.placement === 'section'
            ? 'In this section'
            : source
      status.textContent = label + (label === 'Found at' ? ' ' : ' · ') + fmt(r.at)
      status.append(
        el(
          'span',
          'method',
          (label === source ? '' : source + ' · ') +
            (r.videoReads?.every((x) => x.preview)
              ? r.nativeAudio
                ? 'Frames + audio'
                : 'Frames only'
              : r.videoReads
                ? r.nativeAudio
                  ? 'Video + audio'
                  : 'Video only'
                : 'Frames + native audio'),
        ),
      )
    }
    const fallback =
      r.source !== 'example' && r.source !== 'imported' && !r.av && !r.nativeAudio && !r.videoReads
    if (fallback) {
      const mode = r.mode.toLowerCase()
      const label = __STANDALONE__
        ? mode.includes('timed captions')
          ? 'Frames + captions'
          : 'Frames only'
        : mode.includes('whisper') || mode.includes('transcript')
          ? 'FFmpeg + Whisper fallback'
          : 'Frame fallback'
      status.append(el('span', 'method', label))
    }
    src.title = 'Lesson evidence at ' + fmt(r.at) + ' — ' + r.mode + (r.warning ? ' — ' + r.warning : '')
    if (r.source === 'imported') concepts = []
    if (r.analysis && (!keepConcepts || !concepts.length)) concepts = r.analysis.concepts
    if (!r.scene) {
      current = undefined
      foot.hidden = true
      renderTitle()
      delete box.dataset.ready
      const list = el('div', 'list')
      list.append(el('h2', '', r.analysis?.topic || 'Explore the lesson'))
      if (r.ranges?.length)
        list.append(
          el(
            'small',
            '',
            r.mode +
              (r.videoReads ? ' · Sampled ' : ' · Indexed ') +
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
      box.dataset.view = 'index'
      return
    }
    const base = validateScene(r.scene)
    for (const oldTip of foot.querySelectorAll('.suggestions')) oldTip.remove()
    current = r.source === 'cached' && r.key ? restoredScene(r.key, base) : structuredClone(base)
    foot.hidden = !!offline || r.source === 'example'
    box.dataset.view = 'scene'
    submit.disabled = true
    field.value = ''
    field.disabled = false
    renderTitle()
    view = stage(body, base, current, save, r.at, r.frame)
    body.append(foot)
    updateConnection()
    const alt = r.analysis?.concepts[0]?.suggestions || []
    const tips = el('div', 'suggestions')
    const details = btn('Evidence & assumptions', evidence, 'details')
    details.prepend(icon('info'))
    details.append(icon('next'))
    body.querySelector('.controls')?.append(details)
    for (const x of alt.slice(0, 3))
      tips.append(
        btn(x, () => {
          field.value = x
          submit.disabled = false
          tips.remove()
          field.focus()
        }),
      )
    const offer = () => {
      submit.disabled = !field.value.trim()
      if (tips.childNodes.length && !field.value && !reply.childNodes.length) form.before(tips)
      else tips.remove()
    }
    field.onfocus = field.oninput = offer
    tips.onkeydown = (e) => {
      if (!['ArrowUp', 'ArrowDown'].includes(e.key)) return
      e.preventDefault()
      const choices = [...tips.querySelectorAll('button')]
      const i = choices.indexOf(document.activeElement as HTMLButtonElement)
      const next = choices[i + (e.key === 'ArrowDown' ? 1 : -1)] || field
      next.focus()
    }
    field.onkeydown = (e) => {
      if (e.key === 'ArrowUp' && tips.isConnected) {
        e.preventDefault()
        tips.querySelector('button')?.focus()
      }
    }
    box.dataset.elapsed = String(Math.round(performance.now() - timer))
    box.dataset.ready = r.source
  }
  function endLoading() {
    window.clearInterval(ticker)
    onReturn = undefined
    stopLoading = undefined
    loading?.remove()
    loading = undefined
    body.inert = title.inert = src.inert = more.inert = false
  }
  async function load(
    req: Snapshot,
    start = performance.now(),
    existing?: Result,
    keepConcepts = !!req.selected,
  ) {
    if (!loading && current && existing?.key && existing.key === result?.key) {
      // Reopening the active version must not discard the draft or undo stack.
      dismiss()
      return
    }
    const previousRequest = selected
    dismiss()
    controller?.abort()
    timer = start
    const ac = (controller = new AbortController())
    endLoading()
    body.inert = title.inert = src.inert = more.inert = true
    loading = el('div', 'loading')
    const h = el('h2', '', req.scope === 'whole' ? 'Preparing the lesson' : 'Preparing this moment'),
      sub = el(
        'p',
        '',
        __HOSTED__
          ? 'Astra chooses which parts of the lesson to watch and hear. New experiments use API credits.'
          : __STANDALONE__
            ? req.scope === 'whole'
              ? 'Interastra will sample frames across this video, then return to your place. Only available captions are included.'
              : 'Astra uses the paused frame and available captions. No audio or entire video is uploaded.'
            : req.scope === 'whole'
              ? 'Interastra indexes this lesson with FFmpeg frames and a local transcript when available.'
              : 'Astra checks the paused frame and its context. On a title or transition, it looks for a worked example.',
      ),
      buttons = el('div', 'actions')
    if (!result) {
      foot.hidden = true
      title.textContent = req.scope === 'whole' ? 'Explore entire video' : 'Explore this moment'
      title.disabled = true
      src.hidden = true
    }
    const stop = () => {
      ac.abort()
      endLoading()
      selected = previousRequest
      if (!result) back()
      else more.focus({ preventScroll: true })
    }
    stopLoading = stop
    buttons.append(btn('Cancel', stop))
    h.setAttribute('role', 'status')
    const mark = icon('cube')
    const elapsed = el('time', 'elapsed')
    elapsed.setAttribute('role', 'timer')
    const count = () => {
      const time = fmt(Math.max(0, (performance.now() - start) / 1000))
      elapsed.textContent =
        (req.scope === 'whole' ? 'Entire lesson' : 'Moment ' + fmt(req.at)) + '  ·  ' + time + ' elapsed'
    }
    count()
    ticker = window.setInterval(count, 1000)
    loading.append(mark, h, sub, elapsed, buttons)
    box.append(loading)
    cancelBack.focus({ preventScroll: true })
    try {
      const r =
        existing ??
        (await job(req, ac.signal, (t) => {
          h.textContent = t
          if (__HOSTED__ && t.includes('player'))
            sub.textContent =
              'Astra requests short clips from this lesson. Keep the tab open. Playback will return to your place.'
        }))
      if (r.scene && r.frame) {
        const angle = await align(r.scene, r.frame).catch(() => undefined)
        if (angle) r.scene.camera = angle
      }
      if (!ac.signal.aborted) {
        selected = req
        show(r, keepConcepts)
      }
    } catch (e) {
      if (ac.signal.aborted) return
      window.clearInterval(ticker)
      mark.remove()
      elapsed.remove()
      body.inert = title.inert = src.inert = more.inert = true
      loading.classList.add('error')
      const link = recovery(e, 'primary')
      h.textContent =
        e instanceof JobError && e.action === 'unlock'
          ? 'Resume your session'
          : !__HOSTED__ && e instanceof JobError && e.action === 'signin'
            ? 'Connect your ChatGPT plan'
            : 'Experiment paused'
      sub.textContent = (e as Error).message
      const retry = btn(
        'Retry',
        () => load(req, performance.now(), existing, keepConcepts),
        link ? '' : 'primary',
      )
      const leave = btn(
        current ? 'Keep current scene' : result ? 'Return to lesson' : 'Return to video',
        stop,
      )
      buttons.replaceChildren(retry, leave)
      if (link) {
        buttons.prepend(link)
        if (e instanceof JobError && e.action === 'usage') link.after(btn('Resume options', openAccount))
        link.focus({ preventScroll: true })
        watchRecovery(e, () => {
          if (ac.signal.aborted || !link.isConnected) return
          h.textContent = 'Ready to retry'
          sub.textContent = __HOSTED__
            ? 'The server is connected. Retry to continue.'
            : 'Your ChatGPT account is connected. Retry to continue this experiment.'
          retry.classList.add('primary')
          buttons.replaceChildren(retry, leave)
          retry.focus({ preventScroll: true })
        })
      } else if (ext && !__STANDALONE__ && !__HOSTED__)
        buttons.append(btn('Use a video file', () => rpc('file')))
    }
  }
  form.onsubmit = async (e) => {
    e.preventDefault()
    const intent = field.value.trim()
    if (field.disabled || !intent || !current || !view || !result) return
    if (offline) {
      message('Offline example. Select Analyze with Astra in the player for natural-language edits.')
      return
    }
    onReturn = undefined
    const ac = (controller = new AbortController()),
      snapshot = structuredClone(current)
    field.disabled = true
    submit.disabled = true
    const sent = performance.now()
    const progress = el('span', '', 'Considering your change')
    const elapsed = el('time', 'elapsed', '00:00')
    elapsed.setAttribute('aria-hidden', 'true')
    const interval = window.setInterval(() => {
      elapsed.textContent = fmt((performance.now() - sent) / 1000)
    }, 1000)
    const cancel = btn('Cancel', () => ac.abort())
    foot.querySelector('.suggestions')?.remove()
    reply.replaceChildren(progress, elapsed, cancel)
    const endEdit = () => {
      window.clearInterval(interval)
      if (reply.contains(cancel)) reply.replaceChildren()
      if (controller === ac) {
        field.disabled = false
        submit.disabled = !field.value.trim()
      }
    }
    ac.signal.addEventListener('abort', endEdit, { once: true })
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
        (t) => {
          if (progress.textContent !== t) progress.textContent = t
        },
      )
      if (!r.patch || ac.signal.aborted) return
      const next = applyChange(current, r.patch)
      if (JSON.stringify(next) !== JSON.stringify(current)) view.update(next)
      field.value = ''
      message(r.patch.answer)
    } catch (e) {
      if (!ac.signal.aborted) {
        const retry = btn('Retry', () => form.requestSubmit())
        const link = recovery(e)
        message((e as Error).message, link ?? retry)
        if (link) {
          if (e instanceof JobError && e.action === 'usage') {
            link.classList.add('manageLimit')
            link.after(btn('Resume options', openAccount))
          }
          watchRecovery(e, () => {
            if (!ac.signal.aborted && reply.contains(link))
              message('Connected. Your draft is ready.', retry)
          })
        }
      }
    } finally {
      ac.signal.removeEventListener('abort', endEdit)
      endEdit()
    }
  }
  function key(e: KeyboardEvent) {
    if (document.querySelector('dialog:modal')) return
    if (panel && e.key === 'Tab') {
      const focusable = [...panel.querySelectorAll<HTMLElement>('input, button:not(:disabled)')]
      const first = focusable[0],
        last = focusable.at(-1)
      if (e.shiftKey && document.activeElement === first) {
        e.preventDefault()
        last?.focus()
      } else if (!e.shiftKey && document.activeElement === last) {
        e.preventDefault()
        first?.focus()
      }
    }
    if (e.key === 'Escape') {
      e.stopPropagation()
      e.preventDefault()
      if (panel) dismiss()
      else if (stopLoading) stopLoading()
      else if (foot.querySelector('.suggestions')) {
        foot.querySelector('.suggestions')?.remove()
        field.blur()
      } else if (document.activeElement === field) field.blur()
      else if (field.disabled) controller?.abort()
      else if (reply.childNodes.length) reply.replaceChildren()
      else if (!view?.closeComparison()) back()
    }
  }
  document.addEventListener('keydown', key)
  if (offline) show({ at: initial.at, scene: offline, source: 'example', mode: 'Offline example' })
  else if (cached) void load(cached.request, started, cached.result)
  else void load(initial, started)
  cancelBack.focus({ preventScroll: true })
  function dispose() {
    changes?.close()
    window.removeEventListener('focus', updateConnection)
    document.removeEventListener('visibilitychange', updateConnection)
    onReturn = undefined
    controller?.abort()
    window.clearInterval(ticker)
    view?.destroy()
    document.removeEventListener('keydown', key)
    box.remove()
  }
  return {
    dispose,
    load,
    get key() {
      return result?.key
    },
  }
}
