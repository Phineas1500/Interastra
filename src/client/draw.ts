import { Vector3, OrthographicCamera } from 'three'
import { clamp, type Scene } from '../core/schema.ts'
import {
  section,
  rad,
  orbit,
  equalTimeSectors,
  forward,
  transform,
  determinant,
  matrix,
  rotation,
  projectedRatio,
  type V,
} from '../core/math.ts'
import { values } from '../core/validate.ts'

export const ink = '#0a101c',
  white = '#eff6ff',
  muted = '#a5b7ce',
  ice = '#77dfff'
type P = [number, number]
type C = CanvasRenderingContext2D
export type Reading = {
  name: string
  info: string
  legend: string[]
  plot?: V[][]
  clipped?: boolean
  ended?: boolean
  sectorDistances?: [number, number]
}
export const pretty = (n: number, d = 2) =>
  Math.abs(n) >= 1e6
    ? n.toExponential(2)
    : Number(n.toFixed(d)).toLocaleString('en-US', { maximumFractionDigits: d })
const seq = (n: number, f: (t: number) => V) => Array.from({ length: n + 1 }, (_, i) => f(i / n))
export function line(c: C, pts: P[], color: string, width = 1, fill = '', dash: number[] = []) {
  if (!pts.length) return
  c.beginPath()
  for (const [x, y] of pts) c.lineTo(x, y)
  if (fill) {
    c.fillStyle = fill
    c.fill()
  }
  c.strokeStyle = color
  c.lineWidth = width
  c.setLineDash(dash)
  c.stroke()
  c.setLineDash([])
}
function text(
  c: C,
  s: string,
  x: number,
  y: number,
  color = white,
  size = 13,
  font = '500',
  align: CanvasTextAlign = 'center',
) {
  c.save()
  c.font = font + ' ' + size + 'px -apple-system,BlinkMacSystemFont,"Helvetica Neue",sans-serif'
  c.textBaseline = 'middle'
  c.textAlign = align
  c.lineJoin = 'round'
  c.lineWidth = 4
  c.strokeStyle = '#080d17ce'
  c.strokeText(s, x, y)
  c.fillStyle = color
  c.fillText(s, x, y)
  c.restore()
}
function glow(c: C, color: string, blur: number, draw: () => void) {
  c.save()
  c.shadowColor = color
  c.shadowBlur = blur
  draw()
  c.restore()
}
function dot(c: C, [x, y]: P, r: number, color: string | CanvasGradient, border?: string) {
  c.beginPath()
  c.arc(x, y, r, 0, Math.PI * 2)
  c.fillStyle = color
  c.fill()
  if (border) {
    c.lineWidth = 1.4
    c.strokeStyle = border
    c.stroke()
  }
}
function arrow(c: C, a: P, b: P, col: string, width = 2.5) {
  const angle = Math.atan2(b[1] - a[1], b[0] - a[0])
  const p = (t: number): P => [b[0] - 11 * Math.cos(angle + t), b[1] - 11 * Math.sin(angle + t)]
  line(c, [a, [b[0] - 6 * Math.cos(angle), b[1] - 6 * Math.sin(angle)]], col, width)
  line(c, [p(0.38), b, p(-0.38)], col, 1, col)
}
export function frame(canvas: HTMLCanvasElement) {
  const d = Math.min(devicePixelRatio || 1, 2.5),
    w = canvas.clientWidth || 640,
    h = canvas.clientHeight || 360
  if (canvas.width !== Math.floor(w * d) || canvas.height !== Math.floor(h * d)) {
    canvas.width = Math.floor(w * d)
    canvas.height = Math.floor(h * d)
  }
  const c = canvas.getContext('2d')!
  c.setTransform(d, 0, 0, d, 0, 0)
  c.clearRect(0, 0, w, h)
  c.lineJoin = 'round'
  c.lineCap = 'round'
  return { c, w, h }
}
export function plot(canvas: HTMLCanvasElement, r: Reading, color: string) {
  if (!r.plot) return
  const { c, w, h } = frame(canvas)
  const all = r.plot.flat(),
    xs = all.map((p) => p[0]),
    dx = (Math.max(...xs) + Math.min(...xs)) / 2
  const f = Math.min(
    (w - 36) / (Math.max(...xs) - Math.min(...xs)),
    (h - 20) / (2 * Math.max(...all.map((p) => Math.abs(p[1])))),
  )
  for (let i = -5; i <= 5; i++)
    for (let j = 0; j < 2; j++) {
      const a = w / 2 + i * 22,
        b = h / 2 + i * 22
      line(
        c,
        j
          ? [
              [a, 0],
              [a, h],
            ]
          : [
              [0, b],
              [w, b],
            ],
        i ? '#253449' : '#475970',
        0.7,
      )
    }
  for (const path of r.plot) {
    const pts = path.map(([x, y]): P => [w / 2 + (x - dx) * f, h / 2 - y * f])
    glow(c, color, 7, () => line(c, pts, color, 2))
    if (r.clipped) for (const p of [pts[0], pts.at(-1)!]) dot(c, p, 2.8, ink, color)
  }
}
export function draw(
  canvas: HTMLCanvasElement,
  s: Scene,
  camera: Scene['camera'],
  elapsed = 0,
  original = s,
  step = 3,
): Reading {
  const { c, w, h } = frame(canvas),
    v = values(s),
    [a, b, d] = s.colors
  const g = c.createRadialGradient(w * 0.51, h * 0.44, 0, w * 0.5, h * 0.45, Math.max(w, h) * 0.62)
  g.addColorStop(0, '#142337')
  g.addColorStop(0.6, '#0c1626')
  g.addColorStop(1, '#080e19')
  c.fillStyle = g
  c.fillRect(0, 0, w, h)
  const cam = new OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 0.001, 100)
  const az = camera.azimuth * rad,
    el = camera.elevation * rad
  cam.up.set(0, 0, 1)
  cam.position
    .set(Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el))
    .multiplyScalar(20)
  cam.lookAt(0, 0, 0)
  cam.updateMatrixWorld()
  const right = new Vector3().setFromMatrixColumn(cam.matrixWorld, 0),
    up = new Vector3().setFromMatrixColumn(cam.matrixWorld, 1)
  const vec = new Vector3()
  let u = Math.min(w, h) * 0.145 * camera.zoom,
    ox = w / 2,
    oy = h / 2
  const map = ([x, y, z]: number[]): P => {
    vec.set(x, y, z)
    return [ox + u * vec.dot(right), oy - u * vec.dot(up)]
  }
  function path(points: V[], col: string, width = 1, fill = '', dash: number[] = []) {
    line(c, points.map(map), col, width, fill, dash)
  }
  const shown = (l: Scene['layers'][number]) => s.layers.includes(l)
  const labels: { x: number; y: number; width: number }[] = []
  function tag(p: P, str: string, col = white, dx = 0, dy = -16) {
    if (!str) return
    const width = 7 * str.length + 10,
      x = clamp(p[0] + dx, width / 2 + 5, w - width / 2 - 5)
    let y = clamp(p[1] + dy, 16, h - 16)
    for (
      let j = 0;
      j < 6 && labels.some((l) => Math.abs(l.x - x) < (l.width + width) / 2 && Math.abs(l.y - y) < 18);
      j++
    )
      y += y > h - 32 ? -40 : 19
    labels.push({ x, y, width })
    text(c, str, x, y, col, 13, '600')
  }
  function marks() {
    for (const o of s.marks) {
      const ctrl = s.controls.find((t) => t.key === o.bind)
      const pts = o.points.map((p, i) =>
        map(
          ctrl
            ? p.map(
                (z, j) => z + ((o.target[i][j] - z) * (ctrl.value - ctrl.min)) / (ctrl.max - ctrl.min),
              )
            : p,
        ),
      )
      const x = pts[0],
        y = pts[1]
      if (o.type === 'point') dot(c, x, 5, o.color)
      if (o.type === 'arrow') arrow(c, x, y, o.color)
      if (o.type === 'path' || o.type === 'polygon')
        line(c, pts, o.color, 2, o.type === 'polygon' ? o.color + '33' : '')
      if (o.type === 'ring') dot(c, x, Math.hypot(x[0] - y[0], x[1] - y[1]), o.color + '25', o.color)
      if (o.type === 'label' || !s.marks.some((m) => m.type === 'label' && m.label === o.label))
        tag(o.type === 'arrow' ? y : x, o.label, o.color, 0, o.type === 'label' ? 0 : -16)
    }
  }
  if (s.kind === 'cone') {
    const r = section(v.tilt, v.height),
      angle = v.tilt * rad
    u = Math.min(w * 0.129, h * 0.13) * camera.zoom
    oy = h * 0.51
    const radius = 2.6
    const ring = (z: number, side = 0) =>
      seq(90, (t) => [
        Math.abs(z) * Math.cos(t * Math.PI + az + side * Math.PI),
        Math.abs(z) * Math.sin(t * Math.PI + az + side * Math.PI),
        z,
      ])
    for (const sign of [1, -1]) {
      const surf = seq(100, (t) => [
        radius * Math.cos(t * 2 * Math.PI),
        radius * Math.sin(t * 2 * Math.PI),
        sign * radius,
      ])
      path([[0, 0, 0], ...surf, [0, 0, 0]], a + '45', 1, a + '18')
      for (let j = 0; j < 52; j++) {
        const x = (j * Math.PI) / 26,
          y = ((j + 1) * Math.PI) / 26
        path(
          [
            [0, 0, 0],
            [radius * Math.cos(x), radius * Math.sin(x), sign * radius],
            [radius * Math.cos(y), radius * Math.sin(y), sign * radius],
          ],
          'transparent',
          1,
          a +
            Math.floor(12 + 12 * Math.cos(x + 0.4))
              .toString(16)
              .padStart(2, '0'),
        )
      }
    }
    for (const side of [0, 1]) {
      if (side === 1) {
        const pt = (x: number, y: number): V => [x * Math.cos(angle), y, v.height + x * Math.sin(angle)]
        const l = Math.max(3.05, ...r.plots.flat().map((p) => Math.abs(p[0]))),
          breadth = 2.7
        const pts = [pt(-l, -breadth), pt(l, -breadth), pt(l, breadth), pt(-l, breadth), pt(-l, -breadth)]
        path(pts, b + 'ce', 1.35, b + '42')
        for (let i = -4; i <= 4; i++) {
          path([pt(i * 0.6, -breadth), pt(i * 0.6, breadth)], b + '35', 0.8)
          path([pt(-l, i * 0.54), pt(l, i * 0.54)], b + '35', 0.8)
        }
      }
      for (const sign of [1, -1]) {
        for (let j = 1; j <= 12; j++)
          path(
            ring((sign * radius * j) / 12, side),
            a + (j === 12 ? 'c0' : side ? '73' : '3e'),
            j === 12 ? 1.6 : 0.8,
          )
        if (shown('grid'))
          for (let j = 0; j < 15; j++) {
            const t = (j / 15 + side) * Math.PI + az
            path(
              [
                [0, 0, 0],
                [radius * Math.cos(t), radius * Math.sin(t), sign * radius],
              ],
              a + (side ? '75' : '3d'),
              0.85,
            )
          }
      }
    }
    path(
      [
        [0, 0, -3],
        [0, 0, 3],
      ],
      white + '55',
      1,
      '',
      [3, 5],
    )
    for (const curve of r.curves) {
      glow(c, d, 14, () => path(curve, d, 4))
      glow(c, d, 5, () => path(curve, '#fffcde', 1.35))
      if (r.clipped) for (const p of [curve[0], curve.at(-1)!]) dot(c, map(p), 3, ink, d)
    }
    marks()
    return {
      name: r.name,
      info: 'e = ' + pretty(r.e, 3),
      legend: [s.labels[0] || 'Cone', s.labels[1] || 'Plane', s.labels[2] || 'Section'],
      plot: r.plots,
      clipped: r.clipped,
    }
  }
  if (s.kind === 'diagram') {
    const max = Math.max(
      ...s.marks.flatMap((m) => [...m.points, ...m.target]).map((p) => Math.hypot(...p)),
      1,
    )
    u = (Math.min(w, h) * 0.39 * camera.zoom) / max
    if (shown('grid'))
      for (let i = -5; i <= 5; i++) {
        const t = (max * i) / 5
        path(
          [
            [-max, t, 0],
            [max, t, 0],
          ],
          '#37527088',
        )
        path(
          [
            [t, -max, 0],
            [t, max, 0],
          ],
          '#37527088',
        )
      }
    marks()
    return { name: s.labels[0] || 'Diagram', info: 'Illustrative model', legend: [] }
  }
  return extra(s, camera, elapsed, original, step, {
    c,
    w,
    h,
    map,
    path,
    tag,
    marks,
    shown,
    set: (scale, x, y) => {
      u = scale
      ox = x
      oy = y
    },
  })
}
type Space = {
  c: C
  w: number
  h: number
  map: (p: number[]) => P
  path: (pts: V[], col: string, width?: number, fill?: string, dash?: number[]) => void
  tag: (p: P, str: string, col?: string, dx?: number, dy?: number) => void
  marks: () => void
  shown: (l: Scene['layers'][number]) => boolean
  set: (s: number, x: number, y: number) => void
}
function extra(
  s: Scene,
  camera: Scene['camera'],
  elapsed: number,
  original: Scene,
  step: number,
  space: Space,
): Reading {
  const { c, w, h, map, path, tag, shown, marks, set } = space
  const [a, b, d, k] = s.colors,
    v = values(s)
  if (s.kind === 'orbit') {
    const [r, mu, body] = s.data,
      ov = values(original)
    const current = orbit(r, v.speed, mu * v.mass, shown('blackHole') ? 0 : body),
      ref = orbit(r, ov.speed, mu * ov.mass, body)
    const state = current.state(elapsed),
      origin: V = [0, 0, 0]
    const radius = Math.hypot(...state.position),
      speed = Math.hypot(...state.velocity)
    const bound = Number.isFinite(current.period) && current.type !== 'Impact'
    const pathOf = (model: typeof current) =>
      seq(420, (t) => model.point(t * (model.stop - (model.type === 'Escape' ? 0.001 : 0))))
    const pts = pathOf(current)
    const follow = radius > r * 6
    const full = bound && current.a < r * 7
    // Fit the entire closed path. Follow a departing body only when it would leave the view.
    const fit = pts.filter((p) => full || Math.hypot(...p) < Math.max(r * 2.3, radius * 1.1))
    set(1, 0, 0)
    const points = [...fit, state.position, origin].map(map)
    const xs = points.map((p) => p[0]),
      ys = points.map((p) => p[1])
    const left = Math.min(...xs, -body),
      right = Math.max(...xs, body),
      top = Math.min(...ys, -body),
      bottom = Math.max(...ys, body)
    const u =
      camera.zoom *
      Math.min((w * 0.8) / Math.max(r * 2.6, right - left), (h * 0.7) / Math.max(r * 2.4, bottom - top))
    set(u, w * 0.5 - ((right + left) * u) / 2, h * 0.49 - ((bottom + top) * u) / 2)
    const center = map(origin),
      sat = map(state.position)
    for (let i = 1; i <= 150; i++) {
      const x = (((i * 269.2233) % 97) / 97) * w,
        y = (((i * i * 73.319) % 151) / 151) * h
      dot(c, [x, y], 0.35 + (i % 9) / 12, i % 7 ? '#94b6d144' : '#c7eaff75')
    }
    if (shown('ghost') && (Math.abs(ov.speed - v.speed) > 0.000001 || v.mass !== ov.mass))
      path(pathOf(ref), '#9fb9cf93', 1.5, '', [5, 6])
    const areas = shown('areas') ? equalTimeSectors(current, s.data[3]) : undefined
    if (areas) {
      const { angles, first, other, seconds: dt } = areas
      for (let i = 0; i < angles.length - 1; i++) {
        const start = angles[i],
          end = angles[i + 1]
        const arc = seq(72, (t) => current.point(start + (end - start) * t))
        path(
          [origin, ...arc, origin],
          b + '78',
          0.9,
          b + (i === first ? 'a4' : i === other ? '76' : i % 2 ? '12' : '44'),
        )
        if (i === first || i === other) {
          const p = map(current.state((i + 0.5) * dt).position.map((x) => x * 0.8))
          tag(p, i === first ? 'A' : 'B', b, 0, 0)
        }
      }
      const interval = dt / 60
      text(
        c,
        'Equal areas   ·   ' + pretty(interval, 1) + ' min each',
        w < 590 ? w - 104 : w / 2,
        h - 26,
        b,
        w < 510 ? 11 : 13,
        '600',
      )
    }
    glow(c, b + 'bb', 7, () => path(pts, b, 1.8))
    if (current.type === 'Escape' || (!full && bound))
      path([origin, state.position], b + '55', 0.9, '', [4, 5])
    const size = shown('blackHole') ? Math.max(9, body * u * 0.3) : Math.max(body * u, 5)
    const [x, y] = center
    const orb = c.createRadialGradient(x - size * 0.28, y - size * 0.43, size * 0.08, x, y, size)
    orb.addColorStop(0, '#dbf9ff')
    orb.addColorStop(0.26, a)
    orb.addColorStop(0.78, '#154779')
    orb.addColorStop(1, '#092743')
    glow(c, shown('blackHole') ? b : a, 20, () =>
      dot(c, center, size, shown('blackHole') ? '#02050a' : orb, shown('blackHole') ? b : '#94e3ff'),
    )
    if (!shown('blackHole') && size > 10) {
      c.save()
      c.beginPath()
      c.arc(x, y, size, 0, 2 * Math.PI)
      c.clip()
      c.translate(x, y)
      c.rotate(0.33)
      c.lineWidth = 0.8
      c.strokeStyle = '#d9faff73'
      for (let i = -3; i <= 3; i++) {
        c.beginPath()
        c.ellipse(0, 0, Math.max(0.1, Math.abs(i) * size * 0.3), size, 0, 0, 2 * Math.PI)
        c.stroke()
        c.beginPath()
        c.ellipse(
          0,
          i * size * 0.26,
          size * Math.sqrt(1 - (i * 0.26) ** 2),
          size * 0.12,
          0,
          0,
          2 * Math.PI,
        )
        c.stroke()
      }
      const shade = c.createLinearGradient(-size, -size, size, size)
      shade.addColorStop(0, '#a2f7ff44')
      shade.addColorStop(0.4, '#346bc744')
      shade.addColorStop(0.68, '#051127cf')
      shade.addColorStop(1, '#041322')
      dot(c, [0, 0], size, shade)
      c.restore()
    }
    tag(center, shown('blackHole') ? 'Equal mass' : s.labels[0] || 'Primary', a, 0, size + 17)
    if (shown('velocity') && !state.ended) {
      const length = (Math.min(w, h) * 0.19) / current.v0
      const tip = map(state.position.map((q, i) => q + (state.velocity[i] * length) / u))
      arrow(c, sat, tip, d)
      tag(tip, 'v', d, 0, -12)
    }
    if (shown('force') && !state.ended) {
      const len = Math.min(0.65, (Math.min(w, h) * 0.14 * v.mass * (r / radius) ** 2) / (u * radius))
      const tip = map(state.position.map((q) => q * (1 - len)))
      arrow(c, sat, tip, k)
      tag(tip, 'F', k, 0, 14)
    }
    glow(c, b, 14, () => dot(c, sat, 5.5, '#fff8cf', b))
    tag(sat, pretty(speed, 2) + ' km/s', white, 0, 18)
    if (follow) text(c, 'Tracking distance', w / 2, 25, muted, 12)
    marks()
    return {
      name: state.ended ? 'Impact' : current.type,
      info:
        'e = ' + pretty(current.e, 3) + (bound ? '  ·  ' + pretty(current.period / 60, 1) + ' min' : ''),
      legend: [
        s.labels[0] || 'Primary',
        'Orbit',
        shown('velocity') ? 'Velocity' : '',
        shown('force') ? 'Gravity' : '',
      ],
      ended: state.ended,
      sectorDistances: areas ? [areas.arcAKm, areas.arcBKm] : undefined,
    }
  }
  if (s.kind === 'matrix') {
    const m = matrix(s.data, v.progress / 100, v.scale)
    const bases: V[] = [
      [1, 0, 0],
      [0, 1, 0],
      [0, 0, 1],
    ]
    const target = (p: V) => transform(m, ...p)
    const span =
      Math.max(...bases.map((p) => Math.hypot(...transform(s.data, ...p))), 1) *
      Math.max(1, Math.sqrt(v.scale))
    set((Math.min(w, h) * 0.29 * camera.zoom) / span, w * 0.5, h * 0.54)
    const grid = (f: (p: V) => V, ghost = false) => {
      for (let axis = 0; axis < 3; axis++)
        for (let i = -2; i <= 2; i++)
          for (let j = -2; j <= 2; j++) {
            const point = (x: number) =>
              f([x, i, j].map((_, l, all) => all[(l + 3 - axis) % 3] * 0.64) as V)
            const color = ghost
              ? '#c7d6ed1d'
              : s.colors[axis] + (i === 0 && j === 0 ? 'c0' : i === 0 || j === 0 ? '53' : '25')
            path([point(-2), point(2)], color, ghost ? 0.65 : 1, '', ghost ? [3, 4] : [])
          }
    }
    if (shown('ghost')) grid((x) => x, true)
    if (shown('grid')) grid(target)
    const pointLabels: Array<() => void> = []
    const origin = map([0, 0, 0])
    for (const i of [2, 1, 0]) {
      const p = target(bases[i]),
        end = map(p),
        tone = s.colors[i]
      if (shown('ghost')) line(c, [origin, map(bases[i])], tone + '88', 1.6, '', [3, 4])
      glow(c, tone, 10, () => arrow(c, origin, end, tone, 3.4))
      const coords = p.map((x) => pretty(x, 2)).join(', ')
      pointLabels.push(() =>
        tag(
          end,
          (s.labels[i] || ['î', 'ĵ', 'k̂'][i]) + '  (' + coords + ')',
          tone,
          end[0] < origin[0] ? -42 : 42,
          end[1] > origin[1] ? 15 : -15,
        ),
      )
    }
    if (shown('vectors')) {
      const example: V = [0.8, 0.5, 0.45]
      const end = map(target(example))
      arrow(c, origin, end, k, 2.4)
      tag(end, 'Mv', k, 0, 18)
    }
    dot(c, origin, 3, '#fff')
    for (const show of pointLabels) show()
    marks()
    return {
      name:
        Math.abs(determinant(m)) < 1e-7 ? 'Collapsed' : determinant(m) < 0 ? 'Reflected' : 'Transformed',
      info: 'det = ' + pretty(determinant(m), 3),
      legend: s.labels.slice(0, 3),
    }
  }
  if (s.kind === 'network') {
    const { input: x, weight: w1, bias: b1, target: y } = v
    const { h1, h2, out, loss } = forward(x, w1, b1, y, s.data)
    const [x2, w21, w12, w22, b2, v1, v2, bo] = s.data
    const radius = Math.min(w / 11, h * 0.084, 45)
    const pts: P[] = [
      [w * 0.15, h * 0.34],
      [w * 0.15, h * 0.68],
      [w * 0.5, h * 0.34],
      [w * 0.5, h * 0.68],
      [w * 0.84, h * 0.51],
    ]
    const nodes = [x, x2, h1, h2, out]
    for (const [i, j, weight] of [
      [0, 2, w1],
      [1, 2, w21],
      [0, 3, w12],
      [1, 3, w22],
      [2, 4, v1],
      [3, 4, v2],
    ]) {
      const color = weight > 0 ? a : k
      const [x, y] = pts[i],
        end = pts[j]
      const active = step >= (j === 4 ? 2 : 1)
      line(c, [pts[i], end], color + (active ? 'bd' : '38'), 1 + Math.abs(weight) * 1.35)
      const t = (i === 0 && j === 3) || (i === 1 && j === 2) ? 0.29 : 0.5
      if (active) text(c, pretty(weight, 2), x + (end[0] - x) * t, y + (end[1] - y) * t - 12, color, 12)
    }
    for (const [i, [x, y]] of pts.entries()) {
      const tone = i < 2 ? a : i < 4 ? b : d,
        val = nodes[i]
      const active = i < 2 || step >= (i === 4 ? 2 : 1)
      glow(c, tone + '75', 14, () => dot(c, [x, y], radius, '#101c30', active ? tone : '#465570'))
      c.save()
      c.beginPath()
      c.arc(x, y, radius - 2, 0, Math.PI * 2)
      c.clip()
      if (active) {
        c.fillStyle = tone + '46'
        c.fillRect(x - radius, y + radius - 2 * radius * clamp(val, 0, 1), 2 * radius, 2 * radius)
      }
      c.restore()
      text(c, active ? pretty(val, 3) : '?', x, y, white, Math.min(radius * 0.43, 16), '600')
      if (i >= 2) text(c, 'b = ' + pretty([b1, b2, bo][i - 2]), x, y + radius + 16, muted, 12)
    }
    for (const [i, str] of ['Input', 'Hidden', 'Output'].entries())
      text(c, str, pts[i * 2][0], h * 0.13, s.colors[i], 14, '600')
    text(
      c,
      [
        'Read the two inputs',
        'Apply weights, bias and sigmoid',
        'Combine the hidden activations',
        'Compare with target ' + pretty(y),
      ][step],
      w * 0.5,
      h * 0.89,
      white,
      13,
    )
    return { name: 'ŷ = ' + pretty(out, 3), info: 'Loss ' + pretty(loss, 5), legend: [] }
  }
  if (s.kind === 'rotation') {
    const t = v.time + elapsed,
      tips = rotation(t, v.frequency, v.radius, s.data)
    const radius = s.data.reduce((a, n, i) => (i % 3 ? a : a + n), v.radius)
    const u =
      (Math.min(h * 0.31, w * 0.27) * camera.zoom) / Math.max(radius * (s.data.length ? 0.75 : 1), 1)
    set(u, w / 2, h * 0.5)
    const f = (x: number, y: number): P => map([x, y, 0])
    const range = Math.max(radius, 1) * 1.3
    if (shown('grid')) {
      for (let i = -4; i <= 4; i++) {
        const q = (i * range) / 4
        line(c, [f(-range, q), f(range, q)], i ? '#344d6966' : '#a6bdd9', i ? 1 : 1.3)
        line(c, [f(q, -range), f(q, range)], i ? '#344d6966' : '#a6bdd9', i ? 1 : 1.3)
      }
    }
    tag(f(range, 0), s.labels[0] || 'Re', d, 7, 17)
    tag(f(0, range), s.labels[1] || 'Im', k, 20, 20)
    if (s.data.length && v.frequency) {
      const trace = seq(540, (q) =>
        rotation(t - q / Math.abs(v.frequency), v.frequency, v.radius, s.data).at(-1)!,
      )
      path(trace, a + '9b', 1.5)
    }
    const [x, y] = tips.at(-1)!
    if (shown('components')) {
      line(c, [f(0, 0), f(x, 0)], d, 2.6)
      line(c, [f(x, 0), f(x, y)], k, 2.6)
      line(c, [f(0, y), f(x, y)], k + 'ae', 1, '', [4, 5])
    }
    for (let i = 1; i < tips.length; i++) {
      const [cx, cy] = tips[i - 1],
        r = Math.hypot(tips[i][0] - cx, tips[i][1] - cy)
      path(
        seq(160, (q) => [cx + r * Math.cos(q * 2 * Math.PI), cy + r * Math.sin(q * 2 * Math.PI), 0]),
        b + 'ae',
        1.5,
      )
      if (shown('vectors')) glow(c, a, 7, () => arrow(c, f(cx, cy), map(tips[i]), a, 2.5))
    }
    glow(c, a, 12, () => dot(c, f(x, y), 4, white, a))
    tag(f(x, y), '(' + pretty(x) + ', ' + pretty(y) + ')', white, 0, y > 0 ? -18 : 18)
    text(
      c,
      s.data.length
        ? 'Vector sum'
        : 'z = ' + pretty(v.radius) + ' exp(2πi · ' + pretty(v.frequency) + 't)',
      w * 0.5,
      h * 0.055,
      white,
      16,
    )
    return {
      name: pretty((((v.frequency * t * 360) % 360) + 360) % 360, 1) + '°',
      info: 't = ' + pretty(t, 2) + ' s',
      legend: [],
    }
  }
  if (s.kind === 'apparent') {
    const ratio = projectedRatio(v.distance, v.diameter),
      refRatio = projectedRatio(values(original).distance, values(original).diameter),
      r1 =
        (Math.min(w * 0.185, h * 0.27) * camera.zoom) / Math.max(1, ratio, shown('ghost') ? refRatio : 0)
    const left = w * 0.27,
      right = w * 0.73,
      y = h * 0.48
    const disk = (cx: number, r: number, color: string, name: string) => {
      const grad = c.createRadialGradient(cx - r * 0.38, y - r * 0.48, 0, cx, y, r)
      grad.addColorStop(0, '#fff')
      grad.addColorStop(0.37, color)
      grad.addColorStop(0.95, color + '75')
      grad.addColorStop(1, color + 'be')
      glow(c, color + '66', 18, () => dot(c, [cx, y], r, grad, color))
      const dy = h * 0.33
      line(
        c,
        [
          [cx - r, y + dy - 4],
          [cx - r, y + dy + 4],
          [cx - r, y + dy],
          [cx + r, y + dy],
          [cx + r, y + dy - 4],
          [cx + r, y + dy + 4],
        ],
        color,
        1.5,
      )
      text(c, name, cx, h * 0.13, color, 16, '600')
    }
    disk(left, r1, a, s.labels[0] || 'A')
    disk(right, ratio * r1, b, s.labels[1] || 'B')
    if (shown('ghost')) dot(c, [right, y], r1 * refRatio, 'transparent', a + '77')
    text(c, 'Apparent diameter   1  ∶  ' + pretty(ratio, 3), w / 2, h * 0.87, white, 14, '600')
    return {
      name: pretty(ratio, 3) + ' ×',
      info: 'Equal at ' + pretty(100 / v.diameter, 1) + '%',
      legend: [],
    }
  }
  if (s.kind === 'waves') {
    const { amplitude, frequency, mix, harmonic } = v
    if (shown('grid'))
      for (let i = 0; i <= 10; i++) {
        line(
          c,
          [
            [w * (0.07 + i * 0.086), h * 0.18],
            [w * (0.07 + i * 0.086), h * 0.82],
          ],
          '#6885a344',
        )
        text(c, (i / 10).toFixed(1), w * (0.07 + i * 0.086), h * 0.85, muted, 11)
      }
    line(
      c,
      [
        [w * 0.07, h * 0.5],
        [w * 0.93, h * 0.5],
      ],
      '#839fba99',
    )
    for (let j = 0; j <= 2; j++) {
      if (j < 2 && !shown('components')) continue
      const pts: P[] = Array.from({ length: 1601 }, (_, i) => {
        const t = 2 * Math.PI * frequency * (elapsed + i / 1600)
        const val = (j !== 1 ? Math.sin(t) : 0) + (j !== 0 ? mix * 0.01 * Math.sin(t * harmonic) : 0)
        return [w * (0.07 + (0.86 * i) / 1600), h * (0.5 - 0.055 * amplitude * val)]
      })
      line(c, pts, s.colors[j] + (j < 2 ? '99' : 'ff'), j < 2 ? 1.3 : 2.6)
    }
    return {
      name: pretty(frequency) + ' Hz',
      info: 'T = ' + pretty(1 / frequency, 3) + ' s',
      legend: [shown('components') ? 'Base' : '', shown('components') ? 'Harmonic' : '', 'Sum'],
    }
  }
  throw Error('Unknown model')
}
