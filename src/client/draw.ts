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
  traceTurns,
  waveBasis,
  projectedRatio,
  probabilities,
  regression,
  type V,
} from '../core/math.ts'
import { values } from '../core/validate.ts'

export const ink = '#13171e',
  white = '#eff6ff',
  muted = '#a5b7ce',
  ice = '#77dfff'
type P = [number, number]
type C = CanvasRenderingContext2D
export type Reading = {
  name: string
  info: string
  legend: string[]
  guide?: string
  plot?: V[][]
  clipped?: boolean
  ended?: boolean
  sectorDistances?: [number, number]
  intervalMinutes?: number
}
export const pretty = (n: number, d = 2) =>
  Math.abs(n) >= 1e6
    ? n.toExponential(2)
    : Number(n.toFixed(d)).toLocaleString('en-US', { maximumFractionDigits: d })
const seq = (n: number, f: (t: number) => V) => Array.from({ length: n + 1 }, (_, i) => f(i / n))
// Fit the projected geometry across the full control range. Using both
// endpoints keeps the scale fixed while a slider moves. A ring's second
// point specifies its radius, so its opposite edge counts as well.
export function diagramView(
  marks: Scene['marks'],
  project: (p: number[]) => P,
  width: number,
  height: number,
  zoom: number,
) {
  let left = Infinity,
    right = -Infinity,
    top = Infinity,
    bottom = -Infinity
  function include([x, y]: P, radius = 0) {
    left = Math.min(left, x - radius)
    right = Math.max(right, x + radius)
    top = Math.min(top, y - radius)
    bottom = Math.max(bottom, y + radius)
  }
  for (const m of marks) {
    for (const points of [m.points, m.target]) {
      if (!points.length) continue
      if (m.type === 'ring') {
        const center = project(points[0])
        const rim = project(points[1])
        include(center, Math.hypot(rim[0] - center[0], rim[1] - center[1]))
      } else {
        for (const p of points) include(project(p))
      }
    }
  }
  const scale =
    zoom *
    Math.min(
      (width - 2 * Math.min(56, width * 0.1)) / Math.max(0.5, right - left),
      (height - 2 * Math.min(32, height * 0.14)) / Math.max(0.5, bottom - top),
    )
  return {
    scale,
    x: width / 2 - (scale * (left + right)) / 2,
    y: height / 2 - (scale * (top + bottom)) / 2,
  }
}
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
  c.font = font + ' ' + size + 'px Hanken, -apple-system,BlinkMacSystemFont,"Helvetica Neue",sans-serif'
  c.textBaseline = 'middle'
  c.textAlign = align
  c.lineJoin = 'round'
  c.lineWidth = 3
  c.strokeStyle = '#10141bce'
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
  const tip = Math.min(11, 0.48 * Math.hypot(b[0] - a[0], b[1] - a[1]))
  const p = (t: number): P => [b[0] - tip * Math.cos(angle + t), b[1] - tip * Math.sin(angle + t)]
  line(c, [a, [b[0] - tip * 0.6 * Math.cos(angle), b[1] - tip * 0.6 * Math.sin(angle)]], col, width)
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
export function plot(canvas: HTMLCanvasElement, r: Reading, dark = false) {
  if (!r.plot) return
  const { c, w, h } = frame(canvas)
  const all = r.plot.flat(),
    xs = all.map((p) => p[0]),
    dx = (Math.max(...xs) + Math.min(...xs)) / 2
  const f = Math.min(
    (w - 36) / (Math.max(...xs) - Math.min(...xs)),
    (h - 20) / (2 * Math.max(...all.map((p) => Math.abs(p[1])))),
  )
  const color = dark ? '#97b3ff' : '#3052c9'
  const grid = dark ? '#2a374a' : '#e1e6f0'
  const axis = dark ? '#51627c' : '#b0bacb'
  for (let i = -Math.ceil(Math.max(w, h) / 40); i <= Math.ceil(Math.max(w, h) / 40); i++) {
    const x = Math.floor(w / 2) + 0.5 + i * 20,
      y = Math.floor(h / 2) + 0.5 + i * 20
    line(
      c,
      [
        [x, 0],
        [x, h],
      ],
      i ? grid : axis,
      1,
    )
    line(
      c,
      [
        [0, y],
        [w, y],
      ],
      i ? grid : axis,
      1,
    )
  }
  for (const path of r.plot) {
    const pts = path.map(([x, y]): P => [w / 2 + (x - dx) * f, h / 2 - y * f])
    line(c, pts, color, 2.1, r.name === 'Ellipse' || r.name === 'Circle' ? color + '16' : '')
    if (r.clipped) for (const p of [pts[0], pts.at(-1)!]) dot(c, p, 2.6, 'white', color)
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
  if (s.kind === 'softmax') {
    const { p, peak, entropy } = probabilities(s.data, v.temperature)
    const small = w < 245 || h < 125
    const left = small ? 5 : w < 425 ? 68 : Math.min(w * 0.23, 143)
    const width = Math.max(1, w - left - (small ? 5 : 78))
    const stride = Math.min((h - (small ? 0 : 54)) / p.length, 64)
    const height = stride * p.length
    const top = (h - height) / 2
    const bh = Math.max(2, Math.min(stride * 0.49, 23))
    const size = Math.max(9, Math.min(15, stride * 0.48))
    const label = w >= 425 && s.labels.length === p.length
    if (!small) {
      text(c, 'Logit', left - 17, top - 12, muted, 12, '600', 'right')
      text(c, 'Probability', left, top - 12, muted, 12, '600', 'left')
      if (label) text(c, 'Item', 19, top - 12, muted, 12, '600', 'left')
    }
    const ticks = width > 230 ? 4 : 2
    for (let i = 0; i <= ticks; i++) {
      const x = left + (width * i) / ticks
      line(
        c,
        [
          [x, top + 3],
          [x, top + height - 3],
        ],
        '#aabee42e',
      )
      if (!small) text(c, (100 * i) / ticks + '%', x, top + height + 12, muted, 11)
    }
    p.forEach((prob, i) => {
      const center = top + (i + 0.5) * stride
      const col = prob === peak ? b : a
      if (!small) {
        if (label) {
          c.save()
          c.beginPath()
          c.rect(15, center - stride / 2, Math.max(0, left - 82), stride)
          c.clip()
          text(c, s.labels[i], 19, center, white, size, '500', 'left')
          c.restore()
        }
        text(
          c,
          (s.data[i] > 0 ? '+' : '') + pretty(s.data[i]),
          left - 17,
          center,
          prob === peak ? b : white,
          size,
          '600',
          'right',
        )
        const percent =
          prob > 0 && prob < 0.0005 ? '<0.1' : prob > 0.9995 && prob < 1 ? '>99.9' : pretty(100 * prob, 1)
        text(c, percent + '%', w - 16, center, prob === peak ? b : white, size, '650', 'right')
      }
      const bar = (len: number, color: string) => {
        c.beginPath()
        c.roundRect(left, center - bh / 2, len, bh, Math.min(4, bh / 4))
        c.fillStyle = color
        c.fill()
      }
      bar(width, '#9dafca11')
      if (prob > 0) bar(width * prob, col)
    })
    return {
      name: pretty(peak * 100, 1) + '% peak',
      info: pretty(entropy) + ' bits',
      legend: ['Probability', 'Most likely'],
    }
  }
  if (s.kind === 'regression') {
    const { points, rmse } = regression(s.data, v.slope, v.intercept)
    const xs = points.map(([x]) => x),
      ys = points.map(([, y]) => y)
    const small = w < 245 || h < 128
    const left = small ? 3 : 48,
      right = w - (small ? 3 : 23),
      top = small ? 3 : 30,
      bottom = h - (small ? 3 : 44)
    const minX = Math.floor(Math.min(0, ...xs)),
      maxX = Math.ceil(Math.max(0, ...xs)) || 1
    const minY = Math.floor(Math.min(0, ...ys)),
      maxY = Math.ceil(Math.max(0, ...ys)) || 1
    const x0 = minX - (maxX - minX) * 0.04,
      x1 = maxX + (maxX - minX) * 0.05
    const y0 = minY - (maxY - minY) * 0.06,
      y1 = maxY + (maxY - minY) * 0.05
    const X = (x: number) => left + ((x - x0) / (x1 - x0)) * (right - left)
    const Y = (y: number) => bottom - ((y - y0) / (y1 - y0)) * (bottom - top)
    const predict = (x: number) => v.slope * x + v.intercept
    if (!small) {
      text(c, s.labels[1] || 'y', left, top - 14, muted, 13, '500', 'left')
      text(c, s.labels[0] || 'x', right, bottom + 34, muted, 13, '500', 'right')
      const ticks = (low: number, high: number, n: number, draw: (x: number) => void) => {
        const step = Math.max(1, Math.ceil((high - low) / n))
        for (let i = Math.ceil(low / step) * step; i <= high; i += step) draw(i)
      }
      ticks(minX, maxX, Math.max(2, Math.floor((right - left) / 55)), (x) => {
        if (s.layers.includes('grid'))
          line(
            c,
            [
              [X(x), top],
              [X(x), bottom],
            ],
            '#aabee41e',
          )
        text(c, String(x), X(x), bottom + 13, muted, 11)
      })
      ticks(minY, maxY, Math.max(2, Math.floor((bottom - top) / 36)), (y) => {
        if (s.layers.includes('grid'))
          line(
            c,
            [
              [left, Y(y)],
              [right, Y(y)],
            ],
            '#aabee41e',
          )
        text(c, String(y), left - 9, Y(y), muted, 11, '500', 'right')
      })
    }
    c.save()
    c.beginPath()
    c.rect(left, top, right - left, bottom - top)
    c.clip()
    line(
      c,
      [
        [X(0), top],
        [X(0), bottom],
      ],
      '#aabee486',
    )
    line(
      c,
      [
        [left, Y(0)],
        [right, Y(0)],
      ],
      '#aabee486',
    )
    if (s.layers.includes('residuals')) {
      for (const [x, y] of points) {
        line(
          c,
          [
            [X(x), Y(y)],
            [X(x), Y(predict(x))],
          ],
          d,
          small ? 1 : 1.5,
          '',
          [3, 3],
        )
      }
    }
    line(
      c,
      [
        [X(x0), Y(predict(x0))],
        [X(x1), Y(predict(x1))],
      ],
      a,
      small ? 1.5 : 2.6,
    )
    for (const [x, y] of points) dot(c, [X(x), Y(y)], small ? 2.1 : 4.4, b, ink)
    c.restore()
    const sign = v.intercept < 0 ? ' − ' : ' + '
    return {
      name: 'y = ' + pretty(v.slope) + 'x' + sign + pretty(Math.abs(v.intercept)),
      info: 'RMSE ' + pretty(rmse),
      legend: ['Prediction', 'Observed', s.layers.includes('residuals') ? 'Residual' : ''],
    }
  }
  // A neutral drawing surface keeps lesson colors independent of the surrounding UI.
  if (s.kind !== 'orbit' && s.layers.includes('grid') && s.kind !== 'matrix') {
    const gap = Math.max(18, Math.round(Math.min(w, h) / 16))
    c.fillStyle = '#bfcce32d'
    for (let x = (w / 2) % gap; x < w; x += gap)
      for (let y = (h / 2) % gap; y < h; y += gap) c.fillRect(Math.round(x), Math.round(y), 1.1, 1.1)
  }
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
  const pins: P[] = []
  function tag(p: P, str: string, col = white, dx = 0, dy = -16) {
    if (!str) return
    c.font = '600 13px Hanken, -apple-system, BlinkMacSystemFont, sans-serif'
    const maxWidth = Math.max(12, w - 22)
    if (c.measureText(str).width > maxWidth) {
      let end = str.length - 1
      while (end > 0 && c.measureText(str.slice(0, end) + '…').width > maxWidth) end--
      str = str.slice(0, end) + '…'
    }
    const width = c.measureText(str).width + 10,
      x = clamp(p[0] + dx, width / 2 + 5, w - width / 2 - 5)
    let y = clamp(p[1] + dy, 13, h - 13)
    // Search both sides of the anchor so labels at the bottom do not cycle
    // between two occupied rows.
    const occupied = labels.filter((l) => Math.abs(l.x - x) < (l.width + width) / 2)
    const markers = pins.filter(([px]) => Math.abs(px - x) < width / 2 + 4)
    for (let i = 0; i <= (occupied.length + markers.length + 1) * 2; i++) {
      // If another label has taken the space above an anchor, try below
      // it before moving farther away. Never cover the underlying point.
      const candidate = i === 1 && dy ? p[1] - dy : y + (i % 2 === 0 ? -1 : 1) * Math.floor(i / 2) * 19
      if (
        candidate >= 12 &&
        candidate <= h - 12 &&
        markers.every(([, py]) => Math.abs(py - candidate) >= 13) &&
        occupied.every((l) => Math.abs(l.y - candidate) >= 18)
      ) {
        y = candidate
        break
      }
    }
    labels.push({ x, y, width })
    text(c, str, x, y, col, 13, '600')
  }
  function marks() {
    const captions: [P, string, string, number, number][] = []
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
      if (o.type === 'point') {
        dot(c, x, 5, o.color)
        pins.push(x)
      }
      if (o.type === 'arrow') {
        arrow(c, x, y, o.color)
        pins.push(y)
      }
      if (o.type === 'path' || o.type === 'polygon')
        line(c, pts, o.color, 2, o.type === 'polygon' ? o.color + '33' : '')
      if (o.type === 'ring') dot(c, x, Math.hypot(x[0] - y[0], x[1] - y[1]), o.color + '25', o.color)
      if (o.type === 'label' || !s.marks.some((m) => m.type === 'label' && m.label === o.label)) {
        let anchor = x,
          offset = o.type === 'label' ? 0 : -16
        if (o.type === 'arrow') {
          anchor = y
          if (y[1] > x[1] + 8) offset = 16
        }
        if (o.type === 'ring') anchor = [x[0], x[1] - Math.hypot(x[0] - y[0], x[1] - y[1])]
        if ((o.type === 'path' || o.type === 'polygon') && pts.length <= 5) {
          const xs = pts.map(([a]) => a),
            ys = pts.map(([, b]) => b)
          const left = Math.min(...xs),
            right = Math.max(...xs)
          const top = Math.min(...ys),
            bottom = Math.max(...ys)
          const center = (left + right) / 2
          if (bottom - top < 1) anchor = [center, top]
          if (
            pts.length >= 4 &&
            right - left > 30 &&
            pts.every(([a, b]) => (a === left || a === right) && (b === top || b === bottom))
          ) {
            const closed = o.type === 'polygon' || pts.length === 5
            anchor = [center, closed ? bottom : top]
            if (closed && bottom - top < 40) offset = 16
          }
        }
        captions.push([anchor, o.label, o.color, 0, offset])
      }
    }
    // Draw every label after the geometry so later paths cannot obscure it.
    for (const caption of captions) tag(...caption)
  }
  if (s.kind === 'cone') {
    const r = section(v.tilt, v.height),
      angle = v.tilt * rad
    const radius = 2.6
    const pt = (x: number, y: number): V => [x * Math.cos(angle), y, v.height + x * Math.sin(angle)]
    const offsets = r.plots.flat().map((p) => p[0])
    const start = Math.min(-3.05, ...offsets),
      end = Math.max(3.05, ...offsets),
      breadth = 2.7
    const plane = [pt(start, -breadth), pt(end, -breadth), pt(end, breadth), pt(start, breadth)]
    // Fit the cutting plane as well as both rims. Keep the apex still unless
    // the plane reaches an edge, and always honor a deliberate zoom.
    const bounds = (axis: Vector3) => {
      const rim = radius * (Math.hypot(axis.x, axis.y) + Math.abs(axis.z))
      const corners = plane.map((p) => axis.dot(vec.set(...p)))
      return [Math.min(-rim, ...corners), Math.max(rim, ...corners)]
    }
    const [leftEdge, rightEdge] = bounds(right),
      [bottom, top] = bounds(up)
    const inset = Math.min(15, w * 0.04, h * 0.04)
    const fit = Math.min(
      w * 0.119,
      h * 0.132,
      (w - 2 * inset) / (rightEdge - leftEdge),
      (h - 2 * inset) / (top - bottom),
    )
    ox = clamp(w * 0.5, inset - leftEdge * fit, w - inset - rightEdge * fit)
    oy = clamp(h * 0.51, inset + top * fit, h - inset + bottom * fit)
    u = fit * camera.zoom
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
        path([...plane, plane[0]], b + 'ce', 1.35, b + '42')
        for (let i = -4; i <= 4; i++) {
          path([pt(i * 0.6, -breadth), pt(i * 0.6, breadth)], b + '35', 0.8)
          path([pt(start, i * 0.54), pt(end, i * 0.54)], b + '35', 0.8)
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
      glow(c, d + 'c0', 8, () => path(curve, d, 3.6))
      path(curve, '#ffffeb', 1.2)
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
    const view = diagramView(
      s.marks,
      ([x, y, z]) => {
        vec.set(x, y, z)
        return [vec.dot(right), -vec.dot(up)]
      },
      w,
      h,
      camera.zoom / original.camera.zoom,
    )
    u = view.scale
    ox = view.x
    oy = view.y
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
      Math.min((w * 0.81) / Math.max(r * 2.6, right - left), (h * 0.81) / Math.max(r * 2.4, bottom - top))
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
    }
    glow(c, b + '88', 4, () => path(pts, b, 1.9))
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
      intervalMinutes: areas ? areas.seconds / 60 : undefined,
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
    // Include both endpoint grids. Keeping the fit independent of progress
    // keeps the camera steady while the learner interpolates the columns.
    set(1, 0, 0)
    const originalGrid = bases.map(map)
    const transformedGrid = bases.map((p) => map(transform(s.data, ...p)))
    const projection = (axis: 0 | 1, points: P[]) => points.reduce((sum, p) => sum + Math.abs(p[axis]), 0)
    const extent = (axis: 0 | 1) =>
      1.28 * Math.max(projection(axis, originalGrid), projection(axis, transformedGrid))
    const fit = Math.min((Math.min(w, h) * 0.29) / span, (w * 0.47) / extent(0), (h * 0.47) / extent(1))
    set(fit * camera.zoom, w * 0.5, h * 0.5)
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
    const compact = h < 260
    const radius = Math.max(1, Math.min(w * 0.09, h * (compact ? 0.12 : 0.096), 45))
    const first = h * (compact ? 0.315 : 0.31)
    const second = h * (compact ? 0.75 : 0.715)
    const pts: P[] = [
      [w * 0.14, first],
      [w * 0.14, second],
      [w * 0.5, first],
      [w * 0.5, second],
      [w * 0.85, (first + second) / 2],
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
      const diagonal = (i === 0 && j === 3) || (i === 1 && j === 2)
      const t = diagonal ? 0.31 : 0.5
      const offset = diagonal ? 0 : (i % 2 ? 1 : -1) * (compact ? 9 : 13)
      if (active)
        text(
          c,
          pretty(weight, 2),
          x + (end[0] - x) * t,
          y + (end[1] - y) * t + offset,
          color,
          compact ? 11 : 13,
          '600',
        )
    }
    for (const [i, [x, y]] of pts.entries()) {
      const tone = i < 2 ? a : i < 4 ? b : d,
        val = nodes[i]
      const active = i < 2 || step >= (i === 4 ? 2 : 1)
      glow(c, tone + '75', 14, () => dot(c, [x, y], radius, '#101c30', active ? tone : '#465570'))
      c.save()
      c.beginPath()
      c.arc(x, y, Math.max(0, radius - 2), 0, Math.PI * 2)
      c.clip()
      if (active) {
        c.fillStyle = tone + '46'
        c.fillRect(x - radius, y + radius - 2 * radius * clamp(val, 0, 1), 2 * radius, 2 * radius)
      }
      c.restore()
      text(c, active ? pretty(val, 3) : '?', x, y, white, clamp(radius * 0.56, 9, 16), '600')
      if (i >= 2)
        text(
          c,
          'b = ' + pretty([b1, b2, bo][i - 2]),
          x,
          y + radius + (compact ? 10 : 16),
          muted,
          compact ? 11 : 12,
        )
    }
    for (const [i, str] of ['Input', 'Hidden', 'Output'].entries())
      text(c, str, pts[i * 2][0], h * (compact ? 0.08 : 0.105), s.colors[i], compact ? 12 : 14, '600')
    return {
      name: 'ŷ = ' + pretty(out, 3),
      info: 'Loss ' + pretty(loss, 5),
      legend: [],
      guide: [
        'Read the two inputs',
        'Apply weights, bias and sigmoid',
        'Combine the hidden activations',
        'Compare with target ' + pretty(y),
      ][step],
    }
  }
  if (s.kind === 'rotation') {
    const t = v.time + elapsed,
      tips = rotation(t, v.frequency, v.radius, s.data)
    const radius = s.data.reduce((a, n, i) => (i % 3 ? a : a + n), v.radius)
    const u =
      (Math.min(h * 0.31, w * 0.27) * camera.zoom) / Math.max(radius * (s.data.length ? 0.65 : 1), 1)
    set(u, w / 2, h * 0.5)
    const f = (x: number, y: number): P => map([x, y, 0])
    const range = Math.max(radius, 1) * (s.data.length ? 0.94 : 1.3)
    if (shown('grid')) {
      for (let i = -4; i <= 4; i++) {
        const q = (i * range) / 4
        line(c, [f(-range, q), f(range, q)], i ? '#344d6966' : '#a6bdd9', i ? 1 : 1.3)
        line(c, [f(q, -range), f(q, range)], i ? '#344d6966' : '#a6bdd9', i ? 1 : 1.3)
      }
    }
    if (s.data.length && v.frequency) {
      const turns = traceTurns(s.data)
      const trace = seq(Math.min(2160, 540 * turns), (q) =>
        rotation(t - (q * turns) / Math.abs(v.frequency), v.frequency, v.radius, s.data).at(-1)!,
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
    tag(f(range, 0), s.labels[0] || 'Re', d, 17, 15)
    tag(f(0, range), s.labels[1] || 'Im', k, 36, 10)
    return {
      name: pretty((((v.frequency * t * 360) % 360) + 360) % 360, 1) + '°',
      info: 't = ' + pretty(t, 2) + ' s',
      legend: s.data.length ? ['Vector sum', 'Circles'] : [],
      guide: s.data.length
        ? undefined
        : 'z = ' + pretty(v.radius) + ' exp(2πi · ' + pretty(v.frequency) + 't)',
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
    return {
      name: pretty(ratio, 3) + ' ×',
      info: 'Equal at ' + pretty(100 / v.diameter, 1) + '%',
      guide: 'Apparent diameter   1  ∶  ' + pretty(ratio, 3),
      legend: [],
    }
  }
  if (s.kind === 'waves') {
    const { amplitude, frequency, mix, harmonic } = v
    const wave = waveBasis(s.labels)
    // Keep a fixed vertical scale across adjustments, using the actual
    // amplitude limits instead of reserving the largest possible range.
    const bound = (key: string) => s.controls.find((c) => c.key === key)!.max
    const peak = bound('amplitude') * (1 + bound('mix') / 100)
    const factor = 0.38 / Math.max(1e-6, peak)
    // Center the current instant. This shows both sides of a cosine peak
    // and keeps the same time origin when switching between the two bases.
    if (shown('grid'))
      for (let i = -5; i <= 5; i++) {
        const x = w * (0.5 + i * 0.086)
        line(
          c,
          [
            [x, h * 0.12],
            [x, h * 0.88],
          ],
          i ? '#6885a344' : '#a5b7ce99',
        )
        if (w > 400 || i % 5 === 0)
          text(
            c,
            i === 0 ? '0' : (i > 0 ? '+' : '−') + (Math.abs(i) / 10).toFixed(1) + (i === 5 ? ' s' : ''),
            x,
            h * 0.93,
            i ? muted : white,
            11,
          )
      }
    line(
      c,
      [
        [w * 0.07, h * 0.5],
        [w * 0.93, h * 0.5],
      ],
      '#839fba99',
    )
    const phase = 2 * Math.PI * frequency
    const sum = (t: number) => amplitude * (wave(t) + mix * 0.01 * wave(t * harmonic))
    for (let j = 0; j <= 2; j++) {
      if (j < 2 && !shown('components')) continue
      const pts: P[] = Array.from({ length: 1601 }, (_, i) => {
        const offset = (i - 800) / 1600
        const t = phase * (elapsed + offset)
        const val = j === 2 ? sum(t) : amplitude * (j === 0 ? wave(t) : mix * 0.01 * wave(t * harmonic))
        return [w * (0.5 + 0.86 * offset), h * (0.5 - factor * val)]
      })
      line(c, pts, s.colors[j] + (j < 2 ? '99' : 'ff'), j < 2 ? 1.3 : 2.6)
    }
    const current = sum(phase * elapsed)
    dot(c, [w / 2, h * (0.5 - factor * current)], 4.5, d, ink)
    if (h >= 160)
      text(
        c,
        'Sum = ' + pretty(Math.abs(current) < 0.0005 ? 0 : current, 3),
        w / 2,
        h * 0.05,
        d,
        13,
        '600',
      )
    return {
      name: pretty(frequency) + ' Hz',
      info: 'T = ' + pretty(1 / frequency, 3) + ' s',
      legend: [shown('components') ? 'Base' : '', shown('components') ? 'Harmonic' : '', 'Sum'],
    }
  }
  throw Error('Unknown model')
}
