import { clamp } from './schema.ts'
export const rad = Math.PI / 180
export type V = [number, number, number]
// The first wave series label names the basis. Older scenes did not
// include a basis label and used sine for both components.
export function waveBasis(labels: string[]) {
  const basis = labels[0]?.trim().toLowerCase()
  return basis === 'cosine' || basis === 'cos' ? Math.cos : Math.sin
}
// Subtracting the largest logit avoids overflow even at very low temperatures.
// At zero, sample uniformly among tied maxima (the limit from the right).
export function probabilities(logits: number[], temperature: number) {
  const top = Math.max(...logits)
  const weights = logits.map((x) =>
    temperature === 0 ? Number(x === top) : Math.exp((x - top) / temperature),
  )
  const sum = weights.reduce((a, b) => a + b, 0)
  const p = weights.map((w) => w / sum)
  return { p, peak: Math.max(...p), entropy: -p.reduce((s, x) => (x ? s + x * Math.log2(x) : s), 0) }
}
export function regression(data: number[], slope: number, intercept: number) {
  const points = Array.from(
    { length: data.length / 2 },
    (_, i) => [data[i * 2], data[i * 2 + 1]] as const,
  )
  const meanX = points.reduce((a, [x]) => a + x, 0) / points.length
  const meanY = points.reduce((a, [, y]) => a + y, 0) / points.length
  const xx = points.reduce((a, [x]) => a + (x - meanX) ** 2, 0)
  const xy = points.reduce((a, [x, y]) => a + (x - meanX) * (y - meanY), 0)
  const error = points.reduce((a, [x, y]) => a + (slope * x + intercept - y) ** 2, 0)
  return {
    points,
    slope: xy / xx,
    intercept: meanY - meanX * (xy / xx),
    rmse: Math.sqrt(error / points.length),
  }
}
export function section(tilt: number, h: number, limit = 2.6) {
  // z = h + x tan(tilt). Parameterizing each generator avoids the parabolic singularity.
  const a = tilt * rad,
    t = Math.tan(a),
    curves: V[][] = [],
    plots: V[][] = []
  let clipped = false
  for (const sign of [1, -1]) {
    const d = (sign - h / limit) / t
    if ((tilt === 0 && sign < 0) || d < -1) continue
    const lo = Math.acos(clamp(d, -1, 1))
    const hi = 2 * Math.PI - lo
    if (hi - lo < 2 * Math.PI - 1e-6) clipped = true
    const curve: V[] = [],
      plot: V[] = []
    for (let i = 0; i <= 400; i++) {
      const p = lo + (hi - lo) * (0.5 - 0.5 * Math.cos((i * Math.PI) / 400))
      const r = h / (sign - t * Math.cos(p)),
        x = r * Math.cos(p),
        y = r * Math.sin(p)
      curve.push([x, y, r * sign])
      plot.push([x / Math.cos(a), y, 0])
    }
    curves.push(curve)
    plots.push(plot)
  }
  return {
    curves,
    plots,
    clipped,
    name: tilt === 0 ? 'Circle' : tilt < 45 ? 'Ellipse' : tilt === 45 ? 'Parabola' : 'Hyperbola',
    e: Math.SQRT2 * Math.sin(a),
  }
}
export function orbit(radius: number, speed: number, mu: number, body: number) {
  const v0 = Math.sqrt(mu / radius),
    escape = Math.SQRT2 * v0,
    q = (speed ** 2 * radius) / mu,
    p = radius * q
  const e = Math.abs(q - 1),
    rp = p / (1 + e),
    a = radius / (2 - q)
  const impact = q < 1 && rp <= body
  const type = impact ? 'Impact' : q >= 2 - 1e-10 ? 'Escape' : e < 1e-5 ? 'Circular' : 'Bound'
  const period = type !== 'Escape' ? 2 * Math.PI * Math.sqrt(a ** 3 / mu) : Infinity
  const point = (angle: number): V => {
    const r = p / (1 + (q - 1) * Math.cos(angle))
    return [r * Math.cos(angle), r * Math.sin(angle), 0]
  }
  const stop = impact
    ? Math.acos(clamp((p / body - 1) / (q - 1), -1, 1))
    : type === 'Escape'
      ? Math.acos(clamp(-1 / (q - 1), -1, 1))
      : 2 * Math.PI
  const eccentricAnomaly = (theta: number) => {
    const E = Math.atan2(Math.sqrt(1 - e * e) * Math.sin(theta), q - 1 + Math.cos(theta))
    return E < 0 ? E + 2 * Math.PI : E
  }
  // Exact conic plus elapsed-time inversion. Integral dt/dθ = r²/(r₀v₀).
  const seconds = (theta: number) => {
    const c = Math.cos(theta),
      s = Math.sin(theta)
    if (Math.abs(q - 2) < 1e-7) {
      const d = Math.tan(theta / 2)
      return Math.sqrt((2 * radius ** 3) / mu) * (d + d ** 3 / 3)
    }
    if (q < 2) {
      const E = eccentricAnomaly(theta)
      return (E - (q - 1) * Math.sin(E)) * Math.sqrt(a ** 3 / mu)
    }
    const H = Math.asinh((Math.sqrt(e * e - 1) * s) / (1 + e * c))
    return (e * Math.sinh(H) - H) * Math.sqrt((-a) ** 3 / mu)
  }
  function state(time: number) {
    let lo = 0,
      hi = stop
    const t = impact ? time : time % period
    for (let i = 0; i < 48; i++) {
      const mid = (lo + hi) / 2
      if (seconds(mid) < t) lo = mid
      else hi = mid
    }
    const theta = (lo + hi) / 2,
      position = point(theta)
    const f = mu / (radius * speed)
    const velocity: V = [-f * Math.sin(theta), f * (q - 1 + Math.cos(theta)), 0]
    return { position, velocity, theta, ended: impact && time >= seconds(stop) }
  }
  // Integrate the physical ellipse, independent of the camera or drawn polygon.
  // In eccentric anomaly E, ds = a sqrt(1 - e² cos²E) dE.
  function arcLength(start: number, end: number) {
    const lo = eccentricAnomaly(start)
    const hi = end >= 2 * Math.PI ? 2 * Math.PI : eccentricAnomaly(end)
    const n = 128
    let sum = 0
    for (let i = 0; i <= n; i++) {
      const cosine = Math.cos(lo + ((hi - lo) * i) / n)
      const weight = i === 0 || i === n ? 1 : i % 2 ? 4 : 2
      sum += weight * Math.sqrt(1 - (e * cosine) ** 2)
    }
    return (a * (hi - lo) * sum) / (3 * n)
  }
  return { type, v0, escape, e, rp, a, period, point, state, stop, seconds, arcLength, radius, speed }
}
export function equalTimeSectors(model: ReturnType<typeof orbit>, requestedSeconds?: number) {
  const { period, radius, speed, a, type } = model
  if (!Number.isFinite(period) || type === 'Impact' || a >= radius * 7) return
  const exact = requestedSeconds && requestedSeconds <= period / 2 && requestedSeconds > period / 200
  const dt = exact ? requestedSeconds : period / 12
  const slices = exact ? Math.min(72, Math.floor(period / dt)) : 12
  const first = slices >= 4 ? 1 : 0,
    other = Math.floor(slices / 2)
  const angles = Array.from({ length: slices + 1 }, (_, i) =>
    i === 0 ? 0 : i * dt >= period - 1e-6 ? Math.PI * 2 : model.state(i * dt).theta,
  )
  const distance = (i: number) => model.arcLength(angles[i], angles[i + 1])
  return {
    angles,
    first,
    other,
    seconds: dt,
    areaKm2: (radius * speed * dt) / 2,
    arcAKm: distance(first),
    arcBKm: distance(other),
  }
}
export function forward(x: number, w: number, b: number, y: number, data: number[]) {
  const sigmoid = (x: number) => 1 / (1 + Math.exp(-x))
  const [x2, w21, w12, w22, b2, v1, v2, bo] = data
  const h1 = sigmoid(x * w + x2 * w21 + b),
    h2 = sigmoid(x * w12 + x2 * w22 + b2)
  const out = sigmoid(h1 * v1 + h2 * v2 + bo)
  return { h1, h2, out, loss: (out - y) ** 2 / 2, grad: (out - y) * out * (1 - out) * v1 * h1 * (1 - h1) }
}
export function determinant(m: number[]) {
  return (
    m[0] * (m[4] * m[8] - m[5] * m[7]) -
    m[1] * (m[3] * m[8] - m[5] * m[6]) +
    m[2] * (m[3] * m[7] - m[4] * m[6])
  )
}
export function matrix(m: number[], t: number, scale: number) {
  return m.map((v, i) => (i % 4 ? 0 : 1) * (1 - t) + t * v * scale)
}
export function transform(m: number[], x: number, y: number, z: number): V {
  return [0, 1, 2].map((i) => x * m[i] + y * m[i + 3] + z * m[i + 6]) as V
}
// Signed cycles per second. Extra Fourier components are amplitude/frequency/phase triples.
export function rotation(t: number, f: number, amplitude: number, harmonics: number[]) {
  const tips: V[] = [[0, 0, 0]]
  const add = (r: number, hz: number, phase: number) => {
    const a = 2 * Math.PI * t * hz + phase * rad,
      prev = tips.at(-1)!
    tips.push([prev[0] + r * Math.cos(a), prev[1] + r * Math.sin(a), 0])
  }
  add(amplitude, f, 0)
  for (let i = 0; i < harmonics.length; i += 3) add(harmonics[i], f * harmonics[i + 1], harmonics[i + 2])
  return tips
}
// Find a common period in base revolutions. Fractional frequencies can
// take several turns to close. For aperiodic or very long traces retain
// a bounded one-turn trail without connecting its ends.
export function traceTurns(harmonics: number[]) {
  for (let n = 1; n <= 12; n++) {
    if (harmonics.every((v, i) => i % 3 !== 1 || Math.abs(v * n - Math.round(v * n)) < 1e-7)) return n
  }
  return 1
}
// Small-angle projected diameter ratio of two objects. A is nearer than B.
export function projectedRatio(distance: number, diameter: number) {
  return (diameter * distance) / 100
}
