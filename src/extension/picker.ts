import './picker.css'
import {
  fmt,
  savedPageSize,
  type Snapshot,
  type SavedRequest,
  type SavedReply,
  type Result,
  type SavedScene,
} from '../core/schema.ts'
import { validateScene } from '../core/validate.ts'
import { action, btn, choice, el, icon, rpc } from '../client/ui.ts'
import { restoredScene } from '../client/session.ts'
import { draw, pretty } from '../client/draw.ts'

function timestamp(at: number, precise = false) {
  const seconds = fmt(at).replace(/^0(?=\d:)/, '')
  const ms = Math.min(999, Math.round((at % 1) * 1000))
  return precise && ms ? seconds + '.' + String(ms).padStart(3, '0').replace(/0+$/, '') : seconds
}
const now = () => performance.timeOrigin + performance.now()

type Row = {
  choose?: () => void
  precise?: boolean
  title?: string
  version?: number
  current?: boolean
}
function thumbnail(item: SavedScene, options: Row = {}) {
  const original = validateScene(item.scene)
  const scene = restoredScene(item.key, original)
  const { choose, precise, version, current } = options
  const group = choose && item.group
  const row = choose ? btn('', choose, 'savedRow savedLink') : el('div', 'savedRow')
  const canvas = el('canvas', 'savedImage')
  canvas.setAttribute('aria-hidden', 'true')
  // Render with the same proportions as the real scene, then downsample.
  // Never render arbitrary markup, video content or URLs in a saved row.
  const drawing = el('canvas')
  const reading = draw(drawing, scene, scene.camera, 0, original)
  canvas.width = 208
  canvas.height = 117
  canvas.getContext('2d')!.drawImage(drawing, 0, 0, canvas.width, canvas.height)
  const text = el('span', 'savedText')
  const at = timestamp(item.at, precise)
  const value =
    scene.kind === 'matrix'
      ? reading.info
      : scene.controls
          .slice(0, version ? 2 : 1)
          .map((ctrl) => {
            const suffix = (ctrl.unit && !['°', '%', '×'].includes(ctrl.unit) ? '\u00a0' : '') + ctrl.unit
            return ctrl.label + ' ' + pretty(ctrl.value, 3) + suffix
          })
          .join('\n')
  let title = options.title ?? scene.title
  let detail = (choose ? at + ' · ' : '') + value
  let label = 'Reopen ' + at + ' · ' + scene.title
  if (group) {
    title = group.title
    const first = timestamp(group.first)
    const last = timestamp(group.last)
    detail =
      group.count +
      ' versions · ' +
      first +
      (first === last ? '' : (group.count === 2 ? ' and ' : '–') + last)
    label = 'Show ' + group.count + ' versions of ' + title
    row.classList.add('savedGroup')
  } else if (version) {
    title = at + ' · ' + (scene.title !== original.title ? scene.title : 'Version ' + version)
    detail = value
    label = 'Reopen ' + at + ' · Version ' + version + ' · ' + scene.title
  }
  const name = el('strong', '', title)
  if (current && !group) {
    name.append(el('span', 'currentVersion', 'Current'))
    row.setAttribute('aria-current', 'true')
  }
  text.append(name, el('small', '', detail))
  row.append(canvas, text)
  if (choose) {
    row.append(icon('next'))
    row.setAttribute('aria-label', label)
  }
  return row
}

// Only the empty result of a successful default check, or an explicit Create,
// may start a new job. Listing, reopening, errors and dismissal never do.
export function picker(
  host: HTMLElement,
  initial: Snapshot,
  browse: boolean,
  clickedAt: number,
  layout: ((height: number) => Promise<void>) | undefined,
  enter: (request: Snapshot, started: number, cached?: { result: Result; request: Snapshot }) => void,
  close: () => void,
  currentKey?: string,
) {
  const { id, at } = initial
  const panel = el('section', 'savedPicker')
  const dialog = host instanceof HTMLDialogElement ? host : panel
  if (dialog === panel) panel.setAttribute('role', 'dialog')
  const backLabel = layout ? 'Back to ' + timestamp(at) : 'Back to experiment'
  let disposed = false,
    revision = 0,
    size = 0,
    drawing = 0
  let parent: (() => void) | undefined
  let placed = Promise.resolve()
  const report = () => {
    if (!layout || disposed || !panel.isConnected) return
    const height = panel.offsetHeight
    if (height && height !== size) {
      size = height
      placed = layout(height)
    }
  }
  const observer = new ResizeObserver(report)
  if (layout) observer.observe(panel)
  const leave = () => {
    dispose()
    close()
  }
  const key = (event: KeyboardEvent) => {
    if (event.key === 'Escape') {
      event.preventDefault()
      if (parent && !panel.inert) parent()
      else leave()
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      const buttons = [...panel.querySelectorAll<HTMLButtonElement>('button:not(:disabled)')]
      if (!buttons.length) return
      event.preventDefault()
      const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
      buttons[(i + buttons.length + (event.key === 'ArrowDown' ? 1 : -1)) % buttons.length].focus()
    }
  }
  document.addEventListener('keydown', key)
  function dispose() {
    if (disposed) return
    disposed = true
    observer.disconnect()
    document.removeEventListener('keydown', key)
    host.classList.remove('picking')
    panel.remove()
  }
  function heading(label: string, previous?: () => void) {
    parent = previous
    const top = el('header', 'savedHeading')
    top.append(
      previous ? action('back', 'Previous', previous) : icon('history'),
      el('h2', '', label),
      action('close', 'Close', leave),
    )
    dialog.setAttribute('aria-label', label)
    panel.replaceChildren(top)
  }
  function show(focus?: HTMLButtonElement) {
    const draw = ++drawing
    panel.style.visibility = 'hidden'
    host.classList.add('picking')
    if (!panel.isConnected) host.replaceChildren(panel)
    host.scrollTop = 0
    report()
    // The parent frame is anchored at the bottom of the video. Don't make
    // a new choice clickable while it is still at the old frame's position.
    void placed.then(() =>
      requestAnimationFrame(() => {
        if (disposed || draw !== drawing) return
        panel.style.visibility = ''
        const target = focus ?? panel.querySelector('button')
        target?.focus({ preventScroll: true })
      }),
    )
  }
  function offer(item: SavedScene, count: number, conceptTitle?: string) {
    const delta = Math.abs(at - item.at)
    const seconds = Math.round(delta)
    const distance =
      delta < 1
        ? 'Less than a second away'
        : seconds + (seconds === 1 ? ' second' : ' seconds') + (at >= item.at ? ' earlier' : ' later')
    heading(
      conceptTitle
        ? 'Saved for this concept'
        : !delta
          ? 'Saved concept at this time'
          : 'Saved scene · ' + distance,
    )
    const backToOffer = () => offer(item, count, conceptTitle)
    const sameSecond = Math.floor(at) === Math.floor(item.at)
    const reopen = choice(
      'history',
      'Reopen ' + timestamp(item.at, sameSecond),
      () => open(item),
      'primary',
    )
    const create = choice(
      'plus',
      conceptTitle
        ? 'Create another version'
        : delta
          ? 'Create at ' + timestamp(at, sameSecond)
          : 'Create new',
      () => {
        dispose()
        enter({ ...initial, exact: true, versionOf: conceptTitle ? item.key : undefined }, now())
      },
      'saveCreate',
    )
    const buttons = el('div', conceptTitle ? 'savedActions conceptActions' : 'savedActions')
    buttons.append(reopen, create)
    const bottom = el('div', 'savedMeta')
    const list =
      conceptTitle && item.group
        ? btn('View ' + item.group.count + ' versions', () =>
            read({ op: 'versions', id, key: item.key, offset: 0 }, backToOffer),
          )
        : btn((conceptTitle ? 'All scenes (' : 'All saved scenes (') + count + ')', () =>
            browsePage(0, backToOffer),
          )
    list.append(icon('next'))
    bottom.append(
      list,
      el(
        'small',
        '',
        conceptTitle
          ? 'Creating at ' +
              timestamp(at, sameSecond) +
              (__HOSTED__ ? ' uses API credits.' : ' uses your allowance.')
          : __HOSTED__
            ? 'New scenes use API credits.'
            : 'New scenes use your allowance.',
      ),
    )
    panel.append(thumbnail(item, { title: conceptTitle }), buttons, bottom)
    show(reopen)
  }
  function open(item: SavedScene) {
    void read({ op: 'open', id, at: item.at, key: item.key })
  }
  function browsePage(offset = 0, previous?: () => void) {
    void read({ op: 'list', id, offset }, previous)
  }
  function listing(
    items: SavedScene[],
    count: number,
    req: Extract<SavedRequest, { op: 'list' | 'versions' }>,
    previous?: () => void,
    title?: string,
  ) {
    const { offset } = req
    const versions = req.op === 'versions'
    const page = (offset: number) => void read({ ...req, offset }, previous)
    heading(versions ? title || 'Versions' : 'Saved scenes' + (count ? ' (' + count + ')' : ''), previous)
    if (!items.length) {
      const back = btn(backLabel, leave, 'primary')
      panel.append(
        el('p', '', 'No saved scenes for this video yet. Use Make interactive to create one.'),
        back,
      )
      show(back)
      return
    }
    const rows = items.map((item, i) =>
      thumbnail(item, {
        precise: items.some((other) => other !== item && Math.floor(other.at) === Math.floor(item.at)),
        version: versions ? offset + i + 1 : undefined,
        current: currentKey === item.key,
        choose: item.group
          ? () => read({ op: 'versions', id, key: item.key, offset: 0 }, () => page(offset))
          : () => open(item),
      }),
    )
    panel.append(...rows)
    if (offset || count > items.length) {
      const end = offset + items.length
      const pages = el('div', 'savedPages')
      const before = action('back', 'Earlier scenes', () => page(Math.max(0, offset - savedPageSize)))
      const after = action('next', 'Later scenes', () => page(end))
      before.disabled = offset === 0
      after.disabled = end >= count
      pages.append(before, el('span', '', offset + 1 + '–' + end + ' of ' + count), after)
      panel.append(pages)
    }
    if (!initial.selected)
      panel.append(el('p', 'savedFoot', 'Reopen any scene and return to ' + timestamp(at) + '.'))
    show(rows[0] as HTMLButtonElement)
  }
  async function read(req: SavedRequest, previous?: () => void) {
    if (disposed) return
    const turn = ++revision
    const started = req.op === 'offer' ? clickedAt : now()
    panel.inert = true
    const timer = setTimeout(() => {
      if (disposed || turn !== revision) return
      heading('Checking saved scenes…')
      panel.inert = false
      show()
    }, 240)
    try {
      const reply: SavedReply = await rpc('saved', req)
      if (disposed || turn !== revision) return
      panel.inert = false
      if (req.op === 'open' || (req.op === 'offer' && reply.result)) {
        if (
          reply.result?.source !== 'cached' ||
          !reply.result.scene ||
          (req.op === 'open' && (reply.result.key !== req.key || reply.result.at !== req.at))
        )
          throw Error('That scene is no longer available.')
        validateScene(reply.result.scene)
        dispose()
        // An explicit reopen can be rebuilt at its source. After an automatic
        // same-second match, Rebuild must target the user's original click.
        const request = req.op === 'open' ? { ...initial, at: req.at, selected: reply.selected } : initial
        enter(initial, started, { result: reply.result, request })
        return
      }
      const { items, count } = reply
      if (
        !Array.isArray(items) ||
        count === undefined ||
        !Number.isSafeInteger(count) ||
        count < items.length
      )
        throw Error(
          __STANDALONE__
            ? 'Refresh this tab to load saved scenes.'
            : __DEMO__
              ? 'Check your internet connection and retry to load saved scenes.'
              : __HOSTED__
                ? 'Check Tailscale and retry to load saved scenes.'
                : 'Restart the Interastra companion and refresh this tab to load saved scenes.',
        )
      if (req.op === 'list' || req.op === 'versions') {
        if (req.offset && !items.length && count) return void read({ ...req, offset: 0 }, previous)
        listing(items, count, req, previous, reply.title)
      } else if (req.op === 'offer') {
        if (items.length) offer(items[0], count, reply.match === 'concept' ? reply.title : undefined)
        else {
          dispose()
          enter(initial, clickedAt)
        }
      }
    } catch (err) {
      if (disposed || turn !== revision) return
      panel.inert = false
      heading('Saved scenes unavailable')
      const refresh = req.op === 'open' || req.op === 'versions'
      const retry = btn(
        refresh ? 'View saved scenes' : 'Retry',
        () => (refresh ? browsePage() : read(req, previous)),
        'primary',
      )
      panel.append(el('p', '', (err as Error).message), retry, btn(backLabel, leave))
      show(retry)
    } finally {
      clearTimeout(timer)
    }
  }
  if (browse) browsePage()
  else
    void read({
      op: 'offer',
      id,
      at,
      selected: initial.selected,
      duration: initial.duration,
      exact: initial.exact,
    })
  return dispose
}
