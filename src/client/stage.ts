import { clamp, type Layer, type Scene } from '../core/schema.ts'
import { values, contracts } from '../core/validate.ts'
import { forward, regression, waveBasis } from '../core/math.ts'
import { draw, plot, pretty } from './draw.ts'
import { el, btn, action, icon, choice } from './ui.ts'
import { comparison } from './comparison.ts'
import { adjustment } from './adjustment.ts'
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
  residuals: 'Residuals',
}
export function stage(
  root: HTMLElement,
  original: Scene,
  state: Scene,
  save: () => void,
  at: number,
  source?: string,
) {
  const pad = el('section', 'pad'),
    canvas = el('canvas', 'model'),
    keyBar = el('div', 'keyBar'),
    viewport = el('div', 'viewport'),
    dock = el('div', 'dock'),
    side = el('aside', 'controls'),
    tools = el('div', 'tools'),
    legend = el('div', 'legend'),
    head = el('div', 'measure'),
    label = el('strong'),
    info = el('span'),
    hint = el('p', 'discover', state.discover)
  root.replaceChildren(pad, side)
  const spatial = !['waves', 'network', 'apparent', 'softmax', 'regression'].includes(state.kind)
  pad.dataset.kind = side.dataset.kind = state.kind
  pad.setAttribute('aria-label', 'Experiment view')
  side.setAttribute('aria-label', 'Experiment controls')
  keyBar.append(legend)
  viewport.append(canvas)
  dock.append(tools)
  pad.append(keyBar, viewport, dock)
  const closeComparison = source ? comparison(keyBar, viewport, source, at) : () => false
  side.append(head, hint)
  head.append(label, info)
  canvas.tabIndex = 0
  canvas.role = 'img'
  canvas.setAttribute(
    'aria-label',
    state.seen +
      (spatial ? ' Drag or use arrow keys to rotate. Scroll or use plus and minus to zoom.' : ''),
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
  const scheme = matchMedia('(prefers-color-scheme: dark)')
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
      entry.style.setProperty('--column', state.colors[i % 3])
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
  const fields = new Map<string, ReturnType<typeof adjustment>>()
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
    const field = adjustment(ctrl, caption, values(original)[ctrl.key], record, (n) =>
      setValue(ctrl.key, n),
    )
    fields.set(ctrl.key, field)
    side.append(field.group)
    if (state.kind === 'cone' && ctrl.key === 'tilt') {
      const row = el('div', 'presets curves')
      for (const [i, name] of ['Circle', 'Ellipse', 'Parabola', 'Hyperbola'].entries()) {
        const a = [0, 32, 45, 67][i],
          button = btn(name, () => {
            record()
            setValue('tilt', a)
          })
        button.prepend(icon((['circle', 'ellipse', 'parabola', 'hyperbola'] as const)[i]))
        button.title = name + ' at ' + a + '°'
        const tilt = state.controls.find((c) => c.key === 'tilt')!
        button.disabled = a < tilt.min || a > tilt.max
        row.append(button)
        snaps.set(a, button)
      }
      side.append(row)
    }
  }
  if (state.kind === 'softmax') {
    const row = el('div', 'presets')
    const slider = state.controls[0]
    for (const n of [0, 1, 5]) {
      if (n < slider.min || n > slider.max) continue
      const preset = btn('T = ' + n, () => {
        record()
        setValue('temperature', n)
      })
      row.append(preset)
      snaps.set(n, preset)
    }
    if (row.childElementCount) side.append(row)
    const logits = el('div', 'logitValues')
    for (const [i, x] of state.data.entries()) {
      const entry = el('input')
      entry.type = 'number'
      entry.step = '0.1'
      entry.min = '-100'
      entry.max = '100'
      entry.value = String(x)
      entry.setAttribute('aria-label', 'Logit ' + (i + 1))
      entry.onchange = () => {
        if (Number.isFinite(entry.valueAsNumber)) {
          record()
          state.data[i] = clamp(entry.valueAsNumber, -100, 100)
          paint()
          save()
        }
        entry.value = String(state.data[i])
      }
      entry.onkeydown = (e) => {
        if (e.key === 'Enter') entry.blur()
      }
      entries.push(entry)
      logits.append(entry)
    }
    side.append(el('strong', 'logitLabel', 'Input logits'), logits)
    info.title = 'Shannon entropy in bits. Higher means a less predictable choice.'
  }
  if (state.kind === 'regression') {
    const fit = regression(state.data, 0, 0)
    const best = btn('Fit least squares', () => {
      record()
      for (const ctrl of state.controls) ctrl.value = ctrl.key === 'slope' ? fit.slope : fit.intercept
      paint()
      save()
    })
    const fits = state.controls.every((ctrl) => {
      const target = ctrl.key === 'slope' ? fit.slope : fit.intercept
      return target >= ctrl.min && target <= ctrl.max
    })
    if (fits) {
      const row = el('div', 'presets')
      row.append(best)
      side.append(row)
    }
    info.title = 'Root mean square error between predicted and observed values'
  }
  const waveChoices = new Map<string, HTMLButtonElement>()
  if (state.kind === 'waves') {
    const row = el('div', 'presets')
    for (const name of ['Sine', 'Cosine']) {
      const button = btn(name, () => {
        record()
        state.labels[0] = name.toLowerCase()
        paint()
        save()
      })
      waveChoices.set(name, button)
      row.append(button)
    }
    side.append(row)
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
    toggle.prepend(icon('tick'))
    toggles.set(l, toggle)
    layers.append(toggle)
  }
  const lengths = el('div', 'lengths')
  const distanceCaption = el('small', '', 'Distance traveled')
  const distances = ['A', 'B'].map((name) => {
    const row = el('div'),
      bar = el('i'),
      value = el('output')
    value.setAttribute('aria-label', 'Distance along arc ' + name)
    const track = el('div', 'track')
    track.append(bar)
    row.className = 'distance'
    row.append(el('span', '', name), track, value)
    lengths.append(row)
    return { bar, value }
  })
  if (state.kind === 'orbit') {
    lengths.prepend(distanceCaption)
    lengths.style.setProperty('--orbit', state.colors[1])
    side.append(lengths)
  }
  if (layers.childNodes.length) side.append(layers)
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
  reset.append(el('span', '', 'Reset'))
  const fit = action('view', 'Reset view', restore, 'tool fit'),
    percentage = el('span')
  fit.append(percentage)
  if (spatial) {
    const optics = el('div', 'optics')
    optics.append(
      action('minus', 'Zoom out', () => zoom(1 / 1.14)),
      fit,
      action('plus', 'Zoom in', () => zoom(1.14)),
    )
    tools.append(optics)
  }
  tools.append(undo, reset)
  const transport = el('div', 'transport'),
    clock = el('span')
  const play = action('play', 'Play simulation', () => {
    playing = !playing
    last = 0
    paint()
  })
  const rotateHint = el('span', 'rotateHint', 'Drag to rotate')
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
    dock.prepend(transport)
  } else if (spatial) {
    rotateHint.prepend(icon('rotate'))
    dock.prepend(rotateHint)
  }
  if (state.kind === 'network') {
    legend.setAttribute('role', 'status')
    const trace = choice('trace', 'Trace one step', () => {
      step = step === 3 ? 0 : step + 1
      paint()
    })
    const train = choice('step', 'Train once', () => {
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
      const preset = choice(name === 'Circular' ? 'circle' : 'escape', name, () => {
        const speed = Math.sqrt((state.data[1] * values(state).mass) / state.data[0]) * f
        record()
        setValue('speed', speed)
      })
      presets.set(f, preset)
      row.append(preset)
    }
    side.insertBefore(row, fields.get('speed')!.group.nextSibling)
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
    if (info.textContent !== r.info) info.textContent = r.info
    const scale = Math.round((100 * camera.zoom) / original.camera.zoom) + '%'
    if (percentage.textContent !== scale) percentage.textContent = scale
    if (r.guide) {
      if (legend.textContent !== r.guide) legend.textContent = r.guide
    } else if (prevLegend !== r.legend.join()) {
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
      plot(mini, r, scheme.matches)
      continuation.hidden = !r.clipped
    }
    if (state.kind === 'orbit') {
      if (lengths.hidden === !!r.sectorDistances) lengths.hidden = !r.sectorDistances
      if (r.sectorDistances) {
        const caption = r.intervalMinutes
          ? 'Distance in ' + pretty(r.intervalMinutes, 1) + ' min'
          : 'Distance traveled'
        if (distanceCaption.textContent !== caption) distanceCaption.textContent = caption
        const largest = Math.max(...r.sectorDistances, Number.EPSILON)
        r.sectorDistances.forEach((km, i) => {
          const { value, bar } = distances[i]
          const label = pretty(km, km < 10 ? 2 : 0) + ' km'
          if (value.value !== label) value.value = label
          bar.style.width = (100 * km) / largest + '%'
        })
      }
    }
    for (const ctrl of state.controls) fields.get(ctrl.key)!.update(ctrl.value)
    const v = values(state)
    for (const [f, button] of presets) {
      const speed = Math.sqrt((state.data[1] * v.mass) / state.data[0]) * f,
        ctrl = state.controls.find((x) => x.key === 'speed')!
      const disabled = speed < ctrl.min || speed > ctrl.max
      if (button.disabled !== disabled) button.disabled = disabled
      pressed(button, Math.abs(v.speed - speed) < 1e-7)
      const title =
        pretty(speed, 3) + ' km/s' + (disabled ? ' · outside the launch range at this mass' : '')
      if (button.title !== title) button.title = title
    }
    for (const [a, button] of snaps) pressed(button, a === (v.tilt ?? v.temperature))
    for (const [name, button] of waveChoices)
      pressed(button, (name === 'Cosine') === (waveBasis(state.labels) === Math.cos))
    for (const [l, b] of toggles) pressed(b, state.layers.includes(l))
    const title = playing ? 'Pause simulation' : 'Play simulation'
    if (play.title !== title) {
      play.title = title
      play.setAttribute('aria-label', title)
      play.replaceChildren(icon(playing ? 'pause' : 'play'))
    }
    const time =
      state.kind === 'orbit'
        ? pretty(elapsed / 60, 1) + ' min'
        : pretty(elapsed + (state.kind === 'rotation' ? v.time : 0), 2) + ' s'
    if (clock.textContent !== time) clock.textContent = time
    if (playing && !raf) raf = requestAnimationFrame(tick)
  }
  function pressed(button: HTMLButtonElement, active: boolean) {
    if (button.ariaPressed !== String(active)) button.ariaPressed = String(active)
  }
  function tick(t: number) {
    raf = 0
    if (!playing) return
    if (last) elapsed += Math.min(0.06, (t - last) / 1000) * (state.kind === 'orbit' ? period() / 25 : 1)
    last = t
    paint()
  }
  function orbitBy(x: number, y: number) {
    if (x || y) rotateHint.remove()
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
  observer.observe(viewport)
  if (state.kind === 'cone') {
    observer.observe(mini)
    scheme.addEventListener('change', paint)
  }
  paint()
  return {
    destroy() {
      observer.disconnect()
      scheme.removeEventListener('change', paint)
      cancelAnimationFrame(raf)
      playing = false
    },
    update(next: Scene) {
      record()
      Object.assign(state, next)
      paint()
      save()
    },
    closeComparison,
    time: () => elapsed,
    paint,
  }
}
