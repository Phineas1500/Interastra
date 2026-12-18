import { z } from 'zod'
import {
  scene,
  time,
  control,
  type Result,
  type SavedRequest,
  type SavedReply,
  type Snapshot,
  type Concept,
  type Scene,
} from './schema.ts'
import { Problem } from './errors.ts'
import { validateScene } from './validate.ts'
import type { Entry } from '../companion/concepts.ts'

// The handoff accepts bounded scene data only. No free-form HTML, commands,
// remote resources, credentials, image URLs, arbitrary programs or file paths.
const label = z.string().trim().min(1).max(80)
const note = z.string().trim().min(1).max(360)
const knob = z.tuple([
  control.shape.key,
  control.shape.label,
  control.shape.unit,
  control.shape.min,
  control.shape.max,
  control.shape.step,
  control.shape.value,
])
const card = z.strictObject({
  start: time,
  at: time,
  end: time,
  heard: z.tuple([time, note]),
  title: label,
  seen: note,
  discover: note,
  why: note,
  check: note,
  assumptions: scene.shape.assumptions,
  kind: scene.shape.kind,
  controls: z.array(knob).min(1).max(4),
  data: scene.shape.data,
  labels: scene.shape.labels,
  layers: scene.shape.layers,
  colors: scene.shape.colors.optional(),
  camera: scene.shape.camera.optional(),
  marks: scene.shape.marks.optional(),
})
export const lesson = z.strictObject({
  format: z.literal('interastra/av1'),
  video: z.string().regex(/^[\w-]{11}$/),
  duration: time.positive(),
  highlight: time,
  scenes: z.array(card).min(1).max(8),
})
export type Lesson = z.infer<typeof lesson>
export type Review = Pick<Snapshot, 'id' | 'at' | 'duration'>
export const lessonImport = z.strictObject({
  id: lesson.shape.video,
  at: time,
  duration: time.positive(),
  data: lesson,
})
export const maxLessonBytes = 48000
export const opening = (duration: number) => Math.min(15, duration * 0.05)
export function fromText(text: string, req: Review) {
  if (new TextEncoder().encode(text).length > maxLessonBytes)
    throw new Problem('Choose an Interastra response under 48 KB.')
  const raw = text.trim().replace(/^```(?:json)?\s*\n([\s\S]*?)\n```$/i, '$1')
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    throw new Problem('Paste just the JSON response from Astra, including the braces.')
  }
  return validateLesson(value, req)
}
function simulation(c: Lesson['scenes'][number]): Scene {
  return validateScene({
    kind: c.kind,
    title: c.title,
    version: 1,
    seen: c.seen,
    why: c.why,
    check: c.check,
    discover: c.discover,
    assumptions: c.assumptions,
    labels: c.labels,
    layers: c.layers,
    data: c.data,
    marks: c.marks ?? [],
    camera: c.camera ?? { azimuth: 0, elevation: 85, zoom: 1 },
    colors: c.colors ?? ['#51c8fd', '#ffd158', '#ef8c78', '#62e5b0'],
    controls: c.controls.map(([key, label, unit, min, max, step, value]) => ({
      key,
      label,
      unit,
      min,
      max,
      step,
      value,
    })),
  })
}
export function validateLesson(value: unknown, req: Review) {
  const parsed = lesson.safeParse(value)
  if (!parsed.success)
    throw new Problem(
      'This response does not match the Interastra video format. Ask Astra to follow the supplied format.',
    )
  const data = parsed.data
  if (new TextEncoder().encode(JSON.stringify(data)).length > maxLessonBytes)
    throw new Problem('Ask Astra for a response under 48 KB.')
  if (
    data.video !== req.id ||
    Math.abs(data.duration - req.duration) > 1 ||
    !(req.duration > 0) ||
    req.at > req.duration + 0.15
  )
    throw new Problem(
      'This response belongs to a different video or duration. Open the matching lesson and try again.',
    )
  const times = new Set(data.scenes.map((c) => c.at))
  if (times.size !== data.scenes.length || !times.has(data.highlight))
    throw new Problem('Each scene needs a distinct time. The highlight must match one of them.')
  for (const [i, c] of data.scenes.entries()) {
    if (
      c.start > c.at ||
      c.at > c.end ||
      c.end > data.duration ||
      c.at > req.duration + 0.15 ||
      c.heard[0] < c.start ||
      c.heard[0] > c.end
    )
      throw new Problem('Check the source and audio timestamps for scene ' + (i + 1) + '.')
    try {
      simulation(c)
    } catch {
      throw new Problem(
        'The controls or data for scene ' + (i + 1) + ' failed validation. Ask Astra to correct them.',
      )
    }
  }
  return data
}
// At an opening title, the strongest supported experiment can come from
// anywhere in the video. Elsewhere only a matching interval can auto-open.
// The exact-moment action never relocates a click to a chapter or highlight.
export function chooseCard(data: Lesson, at: number, exact = false) {
  const sorted = data.scenes
    .slice()
    .sort((a, b) => Math.abs(a.at - at) - Math.abs(b.at - at) || a.at - b.at)
  const here = sorted.find((c) => Math.abs(c.at - at) < 0.25)
  if (here || exact) return here
  return (
    sorted.find((c) => c.start <= at && at <= c.end) ??
    (at <= opening(data.duration) ? sorted.find((c) => c.at === data.highlight) : undefined)
  )
}
export function mergedLesson(previous: Lesson | undefined, incoming: Lesson) {
  if (!previous) return incoming
  if (previous.video !== incoming.video || Math.abs(previous.duration - incoming.duration) > 1)
    throw new Problem('A different cut of this video is already saved. Its scenes were kept.')
  const retained = previous.scenes.filter((a) => !incoming.scenes.some((b) => b.at === a.at))
  const scenes = [...incoming.scenes, ...retained]
  if (scenes.length > 8)
    throw new Problem(
      'This video already has saved imports. Use a revision of up to eight scenes at the existing times.',
    )
  return validateLesson(
    { ...incoming, duration: Math.max(previous.duration, incoming.duration), scenes },
    { id: incoming.video, duration: incoming.duration, at: 0 },
  )
}
export type ImportRow = { entry: Entry; result: Result }
export async function lessonRows(raw: unknown, id: string): Promise<ImportRow[]> {
  if (!raw) return []
  const parsed = lesson.safeParse(raw)
  if (!parsed.success) return []
  let data: Lesson
  try {
    data = validateLesson(parsed.data, { id, duration: parsed.data.duration, at: 0 })
  } catch {
    return []
  }
  const concepts = data.scenes.map((c): Concept => ({
    id:
      'av-' +
      String(c.at)
        .replace(/[^0-9]/g, '-')
        .slice(0, 32),
    start: c.start,
    anchor: c.at,
    end: c.end,
    title: c.title,
    objective: c.discover,
    visual: { at: c.at, detail: c.seen },
    audio: { at: c.heard[0], detail: c.heard[1] },
    observed: [],
    unknowns: [],
    representation: c.kind,
    variables: c.controls.map((k) => k[1]),
    suggestions: [],
  }))
  return Promise.all(
    data.scenes.map(async (c, i) => {
      const bytes = new TextEncoder().encode(JSON.stringify([data.format, id, data.duration, c]))
      const key = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)), (n) =>
        n.toString(16).padStart(2, '0'),
      ).join('')
      const model = simulation(c)
      const result: Result = {
        at: c.at,
        key,
        source: 'cached',
        mode: 'Imported video and audio analysis',
        av: true,
        total: data.duration,
        ranges: [[c.start, c.end]],
        scene: model,
        analysis: { topic: c.title, concepts: [concepts[i], ...concepts.filter((_, j) => i !== j)] },
        warning:
          'Imported from a response you supplied. Interastra validated the scene data and timestamps, but cannot verify who produced it.',
        metrics: { calls: 0, totalMs: 0 },
      }
      return { entry: { item: { at: c.at, key, scene: model }, primary: concepts[i] }, result }
    }),
  )
}
export function importedMatch(rows: ImportRow[], raw: unknown, q: SavedRequest): SavedReply | undefined {
  if (!rows.length) return
  if (lesson.safeParse(raw).data?.video !== q.id) return
  if (q.op === 'open') {
    const hit = rows.find((r) => r.result.at === q.at && r.result.key === q.key)
    return hit && { result: hit.result }
  }
  if (q.op !== 'offer' || q.duration === undefined || Math.abs(q.duration - rows[0].result.total!) > 1)
    return
  const card = chooseCard(lesson.parse(raw), q.at, q.exact || !!q.selected)
  const hit = rows.find((row) => row.result.at === card?.at)
  if (!hit || !card) return
  if (q.selected && (q.selected.id !== hit.entry.primary?.id || q.selected.title !== card.title)) return
  return {
    result: {
      ...hit.result,
      placement:
        Math.abs(card.at - q.at) < 0.25
          ? 'moment'
          : card.start <= q.at && q.at <= card.end
            ? 'section'
            : 'highlight',
    },
  }
}
export async function importResult(data: Lesson, req: Review, reviewed = data) {
  const rows = await lessonRows(data, req.id)
  const hit = importedMatch(rows, reviewed, {
    op: 'offer',
    id: req.id,
    at: req.at,
    duration: req.duration,
  })
  return (
    hit?.result ?? {
      ...rows.find((row) => row.result.at === reviewed.highlight)!.result,
      placement: 'highlight' as const,
    }
  )
}
