import {
  scene,
  analysis,
  change,
  clamp,
  type Scene,
  type Analysis,
  type Change,
  type Layer,
} from './schema.ts'
import { orbit, section, forward, determinant, regression } from './math.ts'
export const contracts = {
  cone: { keys: { tilt: ['°', 0, 82], height: ['', 0.25, 1.15] }, layers: ['grid'], data: [] },
  orbit: {
    keys: { speed: ['km/s', 0.01, 1000], mass: ['×', 0.1, 8] },
    layers: ['velocity', 'force', 'areas', 'ghost', 'blackHole'],
    data: ['starting radius km', 'GM km³/s² at mass 1', 'body radius km'],
  },
  matrix: {
    keys: { progress: ['%', 0, 100], scale: ['×', 0.1, 3] },
    layers: ['grid', 'ghost', 'vectors'],
    data: ['ix', 'iy', 'iz', 'jx', 'jy', 'jz', 'kx', 'ky', 'kz'],
  },
  network: {
    keys: { input: ['', -3, 3], weight: ['', -6, 6], bias: ['', -6, 6], target: ['', 0, 1] },
    layers: ['training'],
    data: ['second input', 'w21', 'w12', 'w22', 'second hidden bias', 'v1', 'v2', 'output bias'],
  },
  waves: {
    keys: {
      frequency: ['Hz', 0.1, 10],
      amplitude: ['', 0, 3],
      harmonic: ['×', 1, 12],
      mix: ['%', 0, 100],
    },
    layers: ['components', 'grid'],
    data: [],
  },
  rotation: {
    keys: { time: ['s', 0, 100], frequency: ['Hz', -20, 20], radius: ['', 0.05, 10] },
    layers: ['grid', 'components', 'vectors'],
    data: ['optional extra harmonics in triples of radius, signed frequency multiple, phase degrees'],
  },
  apparent: {
    keys: { distance: ['%', 0.1, 100], diameter: ['×', 0.05, 30] },
    layers: ['ghost'],
    data: [],
  },
  diagram: { keys: {}, layers: ['grid'], data: [] },
  softmax: {
    keys: { temperature: ['', 0, 10] },
    layers: [],
    data: ['2–8 logits, between -100 and 100'],
  },
  regression: {
    keys: { slope: ['', -100, 100], intercept: ['', -100, 100] },
    layers: ['residuals', 'grid'],
    data: ['3–16 x,y pairs, normalized to fit within ±100'],
  },
} as const
export function values(s: Scene): Record<string, number> {
  return Object.fromEntries(s.controls.map((c) => [c.key, c.value]))
}
function ensure(test: unknown, msg: string): asserts test {
  if (!test) throw new Error(msg)
}
export function validateScene(raw: unknown): Scene {
  const s = scene.parse(raw),
    v = values(s),
    rules = contracts[s.kind]
  ensure(JSON.stringify(s).length < 32000, 'Scene too large')
  ensure(
    s.layers.every((l) => (rules.layers as readonly string[]).includes(l)),
    'Unsupported layer',
  )
  if (s.kind === 'softmax') {
    ensure(
      s.data.length >= 2 && s.data.length <= 8 && s.data.every((x) => Math.abs(x) <= 100),
      'Provide 2–8 bounded logits',
    )
  } else if (s.kind === 'regression') {
    ensure(
      s.data.length >= 6 && s.data.length % 2 === 0 && s.data.every((x) => Math.abs(x) <= 100),
      'Provide 3–16 bounded point pairs',
    )
    const fit = regression(s.data, 0, 0)
    ensure(
      Number.isFinite(fit.slope) &&
        Number.isFinite(fit.intercept) &&
        Math.abs(fit.slope) <= 100 &&
        Math.abs(fit.intercept) <= 100,
      'Use distinct x positions and normalize coordinates',
    )
  } else if (s.kind === 'rotation') {
    ensure(
      s.data.length % 3 === 0 &&
        s.data.length <= 18 &&
        s.data.every((n, i) =>
          i % 3 === 0 ? n > 0 && n <= 10 : Math.abs(n) <= (i % 3 === 1 ? 32 : 360),
        ),
      'Invalid harmonic triples',
    )
  } else if (s.kind === 'orbit' && s.data.length === 4) {
    ensure(s.data[3] > 0 && s.data[3] <= 31557600, 'Interval must be seconds')
  } else ensure(s.data.length === rules.data.length, 'Wrong number of constants for ' + s.kind)
  ensure(new Set(s.controls.map((c) => c.key)).size === s.controls.length, 'Duplicate controls')
  if (s.kind !== 'diagram')
    ensure(s.controls.length === Object.keys(rules.keys).length, 'Missing or extra control')
  for (const c of s.controls) {
    ensure(!['__proto__', 'constructor', 'prototype', 'toString'].includes(c.key), 'Invalid control')
    ensure(
      c.min < c.max &&
        c.min <= c.value &&
        c.value <= c.max &&
        c.step <= c.max - c.min &&
        (c.max - c.min) / c.step <= 50000,
      'Out of bounds ' + c.key,
    )
    if (s.kind !== 'diagram') {
      ensure(Object.hasOwn(rules.keys, c.key), 'Unknown control ' + c.key)
      const [unit, min, max] = (rules.keys as Record<string, readonly [string, number, number]>)[c.key]
      ensure(c.unit === unit && c.min >= min && c.max <= max, 'Wrong unit or range for ' + c.key)
    }
  }
  for (const o of s.marks) {
    ensure(
      o.bind ? Object.hasOwn(v, o.bind) && o.points.length === o.target.length : o.target.length === 0,
      'Invalid mark binding',
    )
    ensure(o.type === 'point' || o.type === 'label' || o.points.length >= 2, 'Missing second point')
  }
  if (s.kind === 'diagram') {
    ensure(s.marks.length >= 2, 'Diagram needs multiple visible marks')
    for (const c of s.controls)
      ensure(
        s.marks.some(
          (o) =>
            o.bind === c.key &&
            o.points.some((p, i) => p.some((x, j) => Math.abs(x - o.target[i][j]) > 0.05)),
        ),
        'Control has no visible effect',
      )
  }
  if (s.kind === 'cone') {
    const t = s.controls.find((c) => c.key === 'tilt')!
    ensure(t.min === 0 && t.max >= 67, 'Include all cone presets')
    for (const a of [v.tilt, 0, 32, 45, 67]) {
      const { curves } = section(a, v.height)
      ensure(
        curves.length === (a === 67 ? 2 : a <= 45 ? 1 : curves.length) &&
          curves
            .flat()
            .every(
              ([x, y, z]) =>
                Math.abs(z) <= 2.60001 &&
                Math.abs(x * x + y * y - z * z) < 1e-6 &&
                Math.abs(z - v.height - x * Math.tan((a * Math.PI) / 180)) < 1e-5,
            ),
        'Invalid intersection',
      )
    }
  }
  if (s.kind === 'orbit') {
    const [r, mu, b] = s.data
    ensure(r >= 1 && mu > 0 && b > 0 && r > b, 'Start outside a positive central body')
    const m = orbit(r, v.speed, mu * v.mass, b)
    ensure(
      v.speed / m.v0 >= 0.05 && v.speed / m.v0 <= 6 && m.state(1).position.every(Number.isFinite),
      'Implausible orbit. Check km and km/s.',
    )
  }
  if (s.kind === 'matrix')
    ensure(
      s.data.every((n) => Math.abs(n) <= 20) &&
        s.data.some((n, i) => n !== (i % 4 ? 0 : 1)) &&
        s.data.some((n) => n !== 0) &&
        Number.isFinite(determinant(s.data)),
      'Need nontrivial 3x3 matrix, entries within ±20',
    )
  if (s.kind === 'network')
    ensure(
      s.data.every((n) => Math.abs(n) <= 6) &&
        s.data[5] !== 0 &&
        Number.isFinite(forward(v.input, v.weight, v.bias, v.target, s.data).loss),
      'Invalid network',
    )
  return s
}
export function applyChange(original: Scene, raw: Change) {
  const s = structuredClone(original),
    patch = change.parse(raw)
  for (const { key, value } of patch.values) {
    const c = s.controls.find((c) => c.key === key)
    ensure(c && value === clamp(value, c.min, c.max), 'Change outside valid range for ' + key)
    c.value = value
  }
  s.layers = [...new Set([...s.layers, ...patch.enable])].filter(
    (l) => !patch.disable.includes(l),
  ) as Layer[]
  return validateScene(s)
}
export function validateAnalysis(
  raw: unknown,
  start: number,
  end: number,
  heard: boolean,
  evidence?: { times: number[]; transcript: [number, number, string][] },
): Analysis {
  const a = analysis.parse(raw)
  for (const c of a.concepts) {
    ensure(
      c.start >= start - 0.01 && c.start <= c.anchor && c.anchor <= c.end && c.end <= end + 0.01,
      'Concept times outside media range',
    )
    for (const e of [c.audio, c.visual])
      if (e) ensure(e.at >= start - 0.01 && e.at <= end + 0.01, 'Evidence outside media range')
    ensure(!c.audio || heard, 'No speech available')
    if (evidence) {
      ensure(
        evidence.times.some((t) => Math.abs(c.visual.at - t) <= 0.12),
        'Visual evidence must cite an actual supplied frame time. Received ' + c.visual.at,
      )
      const speech = c.audio
      if (speech)
        ensure(
          evidence.transcript.some(
            ([a, b, text]) => !!text.trim() && speech.at >= a - 0.25 && speech.at <= b + 0.25,
          ),
          'Spoken evidence must cite a timestamp in an actual transcript segment. Received ' + speech.at,
        )
    }
  }
  return a
}
