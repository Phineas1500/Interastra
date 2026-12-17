import { clamp, type Layer, type Scene } from '../core/schema.ts'
import { values, contracts } from '../core/validate.ts'
import { forward } from '../core/math.ts'
import { draw, plot, pretty } from './draw.ts'
import { el, btn, action, icon } from './ui.ts'
const names: Record<Layer, string> = {
  force: 'Gravity',
  velocity: 'Velocity',
  areas: 'Equal areas',
  ghost: 'Original',
  grid: 'Grid',
  training: 'Training',
  blackHole: 'Black hole',
  components: 'Components',
  vectors: 'Vectors',
}
export function stage(root: HTMLElement, original: Scene, state: Scene, save: () => void) {
  const pad = el('section', 'pad'),
    canvas = el('canvas', 'model'),
    side = el('aside', 'controls'),
    tools = el('div', 'tools'),
    legend = el('div', 'legend'),
    head = el('div', 'measure'),
    label = el('strong'),
    info = el('span'),
    hint = el('p', 'discover', state.discover)
  root.replaceChildren(pad, side)
  pad.append(canvas, tools, legend)
  side.append(head, hint)
  head.append(label, info)
  canvas.tabIndex = 0
  canvas.role = 'img'
  canvas.setAttribute(
    'aria-label',
    state.seen + ' Drag or use arrow keys to rotate. Scroll or use plus and minus to zoom.',
  )
  let camera = structuredClone(state.camera),
    elapsed = 0,
    playing = false,
    step = 3,
    raf = 0,
    last = 0
  const history: Scene[] = []
  const record = () => {
    history.push(structuredClone(state))
    if (history.length > 40) history.shift()
    undo.disabled = false
  }
  const mini = el('canvas', 'plot'),
    continuation = el('small', 'continues', 'Open ends continue beyond the view')
  if (state.kind === 'cone') {
    side.append(mini, continuation)
    mini.setAttribute('aria-label', 'Face-on section')
  }
  const entries: HTMLInputElement[] = []
  if (state.kind === 'matrix') {
    const wrap = el('div', 'matrix')
    for (let i = 0; i < 9; i++) {
      const idx = (i % 3) * 3 + Math.floor(i / 3),
        entry = el('input')
      entry.type = 'number'
      entry.min = '-20'
      entry.max = '20'
      entry.step = '0.1'
      entry.setAttribute(
        'aria-label',
        'Matrix row ' + (Math.floor(i / 3) + 1) + ' column ' + ((i % 3) + 1),
      )
      entry.style.color = state.colors[i % 3]
      entry.onchange = () => {
        const next = Number(entry.value)
        if (Number.isFinite(next)) {
          record()
          state.data[idx] = clamp(next, -20, 20)
          paint()
          save()
        }
      }
      entry.onkeydown = (e) => {
        if (e.key === 'Enter') entry.blur()
      }
      entries[idx] = entry
      wrap.append(entry)
    }
    side.append(wrap, el('small', 'matrixCaption', 'Edit the target matrix by column.'))
  }
  const fields = new Map<string, { input: HTMLInputElement; output: HTMLOutputElement }>()
  const snaps = new Map<number, HTMLButtonElement>(),
    toggles = new Map<Layer, HTMLButtonElement>()
  function setValue(key: string, value: number) {
    const ctrl = state.controls.find((t) => t.key === key)!
    ctrl.value = clamp(value, ctrl.min, ctrl.max)
    if (state.kind === 'orbit' || state.kind === 'rotation') {
      elapsed = 0
      playing = false
    }
    paint()
    save()
  }
  for (const ctrl of state.controls) {
    const [near, far] = state.labels
    const caption =
      state.kind === 'apparent' && near && far
        ? ctrl.key === 'distance'
          ? 'Distance · ' + near + ' / ' + far
          : 'Diameter · ' + far + ' / ' + near
        : ctrl.label
    const group = el('label', 'range'),
      txt = el('span', '', caption),
      input = el('input'),
      out = el('output')
    input.type = 'range'
    input.min = '' + ctrl.min
    input.max = '' + ctrl.max
    input.step = 'any'
    input.setAttribute('aria-label', caption)
    input.onpointerdown = record
    input.onkeydown = (e) => {
      if (e.key.startsWith('Arrow')) {
        e.preventDefault()
        record()
        setValue(
          ctrl.key,
          Number(input.value) + (['ArrowRight', 'ArrowUp'].includes(e.key) ? 1 : -1) * ctrl.step,
        )
      }
    }
    input.oninput = () => setValue(ctrl.key, Math.round(Number(input.value) / ctrl.step) * ctrl.step)
    fields.set(ctrl.key, { input, output: out })
    group.append(txt, out, input)
    side.append(group)
    if (state.kind === 'cone' && ctrl.key === 'tilt') {
      const row = el('div', 'presets')
      for (const [i, name] of ['Circle', 'Ellipse', 'Parabola', 'Hyperbola'].entries()) {
        const a = [0, 32, 45, 67][i],
          button = btn(name, () => {
            record()
            setValue('tilt', a)
          })
        row.append(button)
        snaps.set(a, button)
      }
      side.append(row)
    }
  }
  const layers = el('div', 'layers')
  for (const l of contracts[state.kind].layers) {
    if (l === 'blackHole' || l === 'training') continue
    const toggle = btn(names[l], () => {
      record()
      state.layers = state.layers.includes(l) ? state.layers.filter((x) => x !== l) : [...state.layers, l]
      paint()
      save()
    })
    toggles.set(l, toggle)
    layers.append(toggle)
  }
  if (layers.childNodes.length) side.append(layers)
  const lengths = el('div', 'lengths')
  const distances = ['A', 'B'].map((name) => {
    const row = el('div'),
      bar = el('i'),
      value = el('output')
    value.setAttribute('aria-label', 'Distance along arc ' + name)
    row.append(el('span', '', name), bar, value)
    lengths.append(row)
    return { bar, value }
  })
  if (state.kind === 'orbit') {
    lengths.prepend(el('small', '', 'Distance traveled'))
    lengths.style.setProperty('--orbit', state.colors[1])
    side.append(lengths)
  }
  const restore = () => {
    camera = structuredClone(original.camera)
    paint()
  }
  const zoom = (n: number) => {
    camera.zoom = clamp(camera.zoom * n, 0.4, 3)
    paint()
  }
  const undo = action('undo', 'Undo', () => {
    const prev = history.pop()
    if (prev) {
      Object.assign(state, prev)
      undo.disabled = !history.length
      paint()
      save()
    }
  })
  undo.disabled = true
  const reset = action('reset', 'Reset experiment', () => {
    record()
    Object.assign(state, structuredClone(original))
    playing = false
    elapsed = 0
    step = 3
    restore()
    save()
  })
  reset.append('Reset')
  const spatial = !['waves', 'network', 'apparent'].includes(state.kind)
  if (spatial)
    tools.append(
      action('minus', 'Zoom out', () => zoom(0.88)),
      action('plus', 'Zoom in', () => zoom(1.14)),
      action('view', 'Reset view', restore),
    )
  tools.append(undo, reset)
  const transport = el('div', 'transport'),
    clock = el('span')
  const play = action('play', 'Play simulation', () => {
    playing = !playing
    last = 0
    paint()
  })
  if (['orbit', 'waves', 'rotation'].includes(state.kind)) {
    transport.append(
      play,
      action('step', 'Step forward', () => {
        playing = false
        elapsed += state.kind === 'orbit' ? period() / 100 : 0.025
        paint()
      }),
      clock,
    )
    pad.append(transport)
  }
  if (state.kind === 'network') {
    const trace = btn('Trace one step', () => {
      step = step === 3 ? 0 : step + 1
      paint()
    })
    const train = btn('Train once', () => {
      const v = values(state),
        grad = forward(v.input, v.weight, v.bias, v.target, state.data).grad
      record()
      setValue('weight', v.weight - 2 * v.input * grad)
      setValue('bias', v.bias - 2 * grad)
      step = 3
      paint()
    })
    const row = el('div', 'train')
    row.append(trace, train)
    side.append(row)
  }
  const presets = new Map<number, HTMLButtonElement>()
  if (state.kind === 'orbit') {
    const row = el('div', 'presets')
    for (const [name, f] of [
      ['Circular', 1],
      ['Escape', Math.SQRT2],
    ] as const) {
      const choice = btn(name, () => {
        const speed = Math.sqrt((state.data[1] * values(state).mass) / state.data[0]) * f
        record()
        setValue('speed', speed)
      })
      presets.set(f, choice)
      row.append(choice)
    }
    side.insertBefore(row, fields.get('speed')!.input.parentElement!.nextSibling)
  }
  function period() {
    return 2 * Math.PI * Math.sqrt(state.data[0] ** 3 / (state.data[1] * values(state).mass))
  }
  let prevLegend = ''
  function paint() {
    const r = draw(canvas, state, camera, elapsed, original, step)
    if (r.ended) playing = false
    entries.forEach((e, i) => {
      if (document.activeElement !== e) e.value = String(state.data[i])
    })
    if (label.textContent !== r.name) label.textContent = r.name
    info.textContent = r.info
    if (prevLegend !== r.legend.join()) {
      prevLegend = r.legend.join()
      legend.replaceChildren()
      r.legend.forEach((str, i) => {
        if (!str) return
        const item = el('span', '', str)
        item.style.setProperty('--tone', state.colors[i])
        legend.append(item)
      })
    }
    if (r.plot) {
      plot(mini, r, state.colors[2])
      continuation.hidden = !r.clipped
    }
    if (state.kind === 'orbit') {
      lengths.hidden = !r.sectorDistances
      if (r.sectorDistances) {
        const largest = Math.max(...r.sectorDistances)
        r.sectorDistances.forEach((km, i) => {
          const { value, bar } = distances[i]
          const label = pretty(km, km < 10 ? 2 : 0) + ' km'
          if (value.value !== label) value.value = label
          bar.style.width = (100 * km) / largest + '%'
        })
      }
    }
    for (const ctrl of state.controls) {
      const { input, output } = fields.get(ctrl.key)!
      input.value = '' + ctrl.value
      input.style.setProperty('--value', (100 * (ctrl.value - ctrl.min)) / (ctrl.max - ctrl.min) + '%')
      output.value = pretty(ctrl.value, 3) + (ctrl.unit === '°' ? '' : ' ') + ctrl.unit
      input.setAttribute('aria-valuetext', output.value)
    }
    for (const [f, button] of presets) {
      const speed = Math.sqrt((state.data[1] * values(state).mass) / state.data[0]) * f,
        ctrl = state.controls.find((x) => x.key === 'speed')!
      button.disabled = speed < ctrl.min || speed > ctrl.max
      button.setAttribute('aria-pressed', String(Math.abs(values(state).speed - speed) < 1e-7))
      button.title =
        pretty(speed, 3) + ' km/s' + (button.disabled ? ' · outside the launch range at this mass' : '')
    }
    for (const [a, button] of snaps) button.setAttribute('aria-pressed', String(a === values(state).tilt))
    for (const [l, b] of toggles) b.setAttribute('aria-pressed', String(state.layers.includes(l)))
    const title = playing ? 'Pause simulation' : 'Play simulation'
    if (play.title !== title) {
      play.title = title
      play.setAttribute('aria-label', title)
      play.replaceChildren(icon(playing ? 'pause' : 'play'))
    }
    clock.textContent =
      state.kind === 'orbit'
        ? pretty(elapsed / 60, 1) + ' min'
        : pretty(elapsed + (state.kind === 'rotation' ? values(state).time : 0), 2) + ' s'
    if (playing && !raf) raf = requestAnimationFrame(tick)
  }
  function tick(t: number) {
    raf = 0
    if (!playing) return
    if (last) elapsed += Math.min(0.06, (t - last) / 1000) * (state.kind === 'orbit' ? period() / 25 : 1)
    last = t
    paint()
  }
  function orbitBy(x: number, y: number) {
    camera.azimuth = ((camera.azimuth + x + 540) % 360) - 180
    camera.elevation = clamp(camera.elevation + y, -89, 89)
    paint()
  }
  if (spatial) {
    canvas.onpointerdown = (e) => {
      canvas.setPointerCapture(e.pointerId)
      canvas.focus({ preventScroll: true })
    }
    canvas.onpointermove = (e) => {
      if (canvas.hasPointerCapture(e.pointerId)) orbitBy(-e.movementX * 0.4, e.movementY * 0.4)
    }
    canvas.onwheel = (e) => {
      e.preventDefault()
      zoom(Math.exp(-e.deltaY * 0.0015))
    }
    canvas.onkeydown = (e) => {
      const i = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', '+', '-', '='].indexOf(e.key)
      if (i < 0) return
      e.preventDefault()
      if (i > 3) zoom(i === 5 ? 0.88 : 1.14)
      else orbitBy([-5, 5, 0, 0][i], [0, 0, 5, -5][i])
    }
  } else canvas.style.cursor = 'default'
  const observer = new ResizeObserver(paint)
  observer.observe(pad)
  if (state.kind === 'cone') observer.observe(mini)
  paint()
  return {
    destroy() {
      observer.disconnect()
      cancelAnimationFrame(raf)
      playing = false
    },
    update(next: Scene) {
      record()
      Object.assign(state, next)
      paint()
      save()
    },
    time: () => elapsed,
    paint,
  }
}
