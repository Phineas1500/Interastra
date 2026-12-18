// The model describes one experiment once. Derive the concept index,
// display defaults and mark bindings locally before normal validation.
import { z } from 'zod'
import {
  concept,
  control,
  kinds,
  moment,
  scene,
  time,
  type Scene,
  type Snapshot,
} from '../core/schema.ts'
import { instructions } from '../companion/prompts.ts'
import type { Playback } from './playback.ts'

const xy = z.array(z.number().min(-12).max(12)).max(128)
const drawing = z.strictObject({
  type: scene.shape.marks.element.shape.type,
  label: scene.shape.marks.element.shape.label,
  ink: z.int().min(0).max(3),
  xy: xy.min(2),
  to: xy,
})
const openingScene = z.strictObject({
  at: time,
  seen: scene.shape.seen,
  audio: concept.shape.audio,
  title: scene.shape.title,
  kind: z.enum([...kinds, 'polar']),
  discover: scene.shape.discover,
  why: scene.shape.why,
  check: scene.shape.check,
  assumptions: scene.shape.assumptions,
  controls: z
    .array(
      z.strictObject({
        key: control.shape.key,
        label: control.shape.label,
        unit: control.shape.unit,
        range: z.array(control.shape.value).length(4),
      }),
    )
    .min(1)
    .max(4),
  data: scene.shape.data,
  labels: scene.shape.labels,
  layers: scene.shape.layers,
  colors: scene.shape.colors.nullable(),
  drawing: z.array(drawing).max(8),
  suggestions: concept.shape.suggestions,
})
export const openingReply = z.strictObject({ experiment: openingScene.nullable() })

function points(coords: number[]) {
  // Keep malformed geometry invalid for the usual validator and repair.
  const out: number[][] = []
  for (let i = 0; i < coords.length; i += 2) out.push([...coords.slice(i, i + 2), 0])
  return out
}

// Convert r(θ) = a + Σ A cos(kθ + φ) to the existing exact rotation solver.
// Multiplying a cosine by exp(iθ) gives two phasors. The radius control is
// the constant a. This is a wire shorthand, never a new executable scene.
function polarHarmonics(data: number[]) {
  if (!data.length || data.length % 3 || data.length > 9) throw Error('Invalid polar terms')
  const harmonics: number[] = []
  for (let i = 0; i < data.length; i += 3) {
    const amplitude = data[i],
      k = data[i + 1],
      phase = data[i + 2]
    if (!amplitude || Math.abs(amplitude) > 20 || !k || Math.abs(k) > 31 || Math.abs(phase) > 360)
      throw Error('Invalid polar coefficient')
    const r = Math.abs(amplitude) / 2
    const p = (phase + (amplitude < 0 ? 180 : 0)) % 360
    harmonics.push(r, 1 + k, p, r, 1 - k, -p)
  }
  return harmonics
}

export function expandOpening(reply: z.infer<typeof openingReply>): z.infer<typeof moment> {
  if (!reply.experiment) return { scene: null, analysis: { topic: 'Lesson', concepts: [] } }
  const { at, audio, drawing, suggestions, colors, kind: inputKind, data, ...fields } = reply.experiment
  const { title, controls, seen, discover } = fields
  const kind = inputKind === 'polar' ? 'rotation' : inputKind
  const palette = colors ?? ['#51c8fd', '#ffd158', '#62e5b0', '#ff7686']
  const model: Scene = {
    ...fields,
    kind,
    data: inputKind === 'polar' ? polarHarmonics(data) : data,
    version: 1,
    controls: controls.map(({ range: [min, max, step, value], ...rest }) => ({
      ...rest,
      min,
      max,
      step,
      value,
    })),
    camera:
      kind === 'cone'
        ? { azimuth: -30, elevation: 21, zoom: 1 }
        : kind === 'matrix'
          ? { azimuth: 30, elevation: 25, zoom: 1 }
          : { azimuth: 0, elevation: 85, zoom: 1 },
    colors: palette,
    marks: drawing.map(({ type, label, ink, xy, to }) => ({
      type,
      label,
      color: palette[ink],
      points: points(xy),
      target: points(to),
      bind: to.length ? controls[0].key : '',
    })),
  }
  // A single witnessed point is sufficient. Do not invent section boundaries
  // based on distance between sparsely sampled frames or the playback click.
  const item = {
    id:
      title
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .slice(0, 48)
        .replace(/^-+|-+$/g, '') || kind,
    title,
    start: at,
    end: at,
    anchor: at,
    objective: discover,
    visual: { at, detail: seen },
    audio,
    observed: [],
    unknowns: [],
    representation: kind,
    variables: controls.map((c) => c.label),
    suggestions,
  }
  return { scene: model, analysis: { topic: title, concepts: [item] } }
}

export function openingInstruction(q: Snapshot, p: Playback) {
  return [
    'The viewer clicked at ' +
      q.at +
      ' s of ' +
      p.info.duration_seconds +
      ' s. The timestamped opening and survey frames and original audio clips above are the first pass. Use the original clock.',
    p.evidence.limited ? 'Only part of the lesson loaded. Do not repeat the wide seek.' : '',
    'Find the strongest visually demonstrable relationship in this evidence. Prefer a real worked example with measurable consequences over an introduction, logo or generic overview. If the click itself shows a useful example, prioritize it. Choose the frame with the most helpful detail. Listen to the supplied clips. If sufficient, respond directly. Use video_read when a missing detail affects the experiment or the evidence is inconclusive. You can choose time, resolution, crop and fps. Limits are 15 seconds of sound per read, 36 total, 28 frames per read, 58 total.',
    'Set at to an exact supplied frame time. In seen describe only that frame. In audio paraphrase relevant speech and cite its actual second inside a heard clip, or use null if unavailable or unrelated. Never claim you heard a diagram or saw a spoken explanation. A specific narrated relationship can support a clearly labeled illustrative model. No defensible experiment means experiment:null.',
    'Use one concise sentence per field, aiming for 8–12 words. Preserve precise science. In discover tell the viewer what to change and observe from the initial values. Never ask to increase an already maximized control. Include one short actionable suggestion. Avoid stale labels. Use consistent plain-text variables, not LaTeX or lookalike subscripts.',
    instructions,
    'Prefer an exact solver over interpolating two examples in a diagram. For a polar curve r(θ) = a + Σ A cos(kθ + φ) with positive a, use kind polar. Use rotation controls and layers, radius initially a, frequency nonzero, time spanning a full trace. Use data triples [A,k,φ in degrees] per term (1–3 terms, nonzero |A|≤20, nonzero |k|≤31, |φ|≤360). For sine use phase -90. Preserve fractional k. Label axes x and y. Include the equation in the explanation. For rotations and polar curves with no required starting angle, start partway through a turn so frequency changes are immediately visible.',
    'Opening output conventions override layout fields. Each control range is [min,max,step,initial]. Camera and version are handled locally. Prefer colors:null for blue, yellow, green and coral. Use drawing:[] for all solvers. For diagram use one slider and the fewest marks that clearly explain the geometry (2–8). Use flat x,y pairs in xy at slider minimum, same-length pairs in to at maximum, or to:[] for fixed marks. Ink is the zero-based palette index. Move meaningful geometry by at least 0.5 units. Preserve equations, labels, direction, proportion and named quantities. Never fake a mathematical curve with unsupported motion.',
  ]
    .filter(Boolean)
    .join('\n')
}
