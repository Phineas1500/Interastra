import { z } from 'zod'
import { scene, time, taskTime, type Scene } from '../core/schema.ts'
import { validateScene } from '../core/validate.ts'
import { catalog } from './examples.ts'

export const youtubeId = z.string().regex(/^(?!sample-cone$)[\w-]{11}$/)
export const localId = z.string().regex(/^file-[a-f0-9]{32}$/)
export const sourceId = z.union([youtubeId, localId])
export type Position = { id: string; at: number }
export const isLocal = (id: string) => localId.safeParse(id).success
// A single bounded, raster-only comparison frame for the job owner. It
// deliberately isn't a field of an Experiment, basis or share payload.
export const referenceImage = (value: unknown): value is string =>
  typeof value === 'string' &&
  value.length >= 96 &&
  value.length <= 1_500_000 &&
  /^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+={0,2}$/.test(value)
export const watchLink = ({ id, at }: Position) =>
  'https://www.youtube.com/watch?v=' + youtubeId.parse(id) + '&t=' + Math.floor(time.parse(at)) + 's'

export function seconds(text: string) {
  const value = text.trim().toLowerCase()
  if (!value || value.length > 24) throw Error('Enter a time like 7:24.')
  const unit = /^(?:(\d+)h)?(?:(\d+)m)?(?:(\d+(?:\.\d{1,3})?)s?)?$/.exec(value)
  const clock = /^(?:(\d+):)?(\d+):([0-5]?\d(?:\.\d{1,3})?)$/.exec(value)
  const m = unit ?? clock
  if (!m || (clock && clock[1] && Number(clock[2]) > 59)) throw Error('Enter a time like 7:24.')
  return time.parse(taskTime(Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)))
}
export function parseLesson(input: string): Position {
  const raw = input.trim()
  try {
    if (!raw || raw.length > 2048 || /[\s\\]/.test(raw)) throw Error()
    const url = new URL(/^https?:\/\//i.test(raw) ? raw : 'https://' + raw)
    if (url.username || url.password || url.port || !['https:', 'http:'].includes(url.protocol))
      throw Error()
    const host = url.hostname.toLowerCase().replace(/^www\./, '')
    const path = url.pathname.replace(/\/$/, '')
    let id: string | null | undefined
    if (host === 'youtu.be') id = path.slice(1)
    else if (host === 'youtube.com' || host === 'm.youtube.com' || host === 'music.youtube.com') {
      id =
        path === '/watch'
          ? url.searchParams.get('v')
          : /^\/(?:shorts|embed|live)\/([\w-]+)$/.exec(path)?.[1]
    } else if (host === 'youtube-nocookie.com') id = /^\/embed\/([\w-]+)$/.exec(path)?.[1]
    if (!id || url.searchParams.getAll('v').length > 1) throw Error()
    const fragment = new URLSearchParams(url.hash.slice(1))
    const start =
      url.searchParams.get('t') ??
      url.searchParams.get('start') ??
      url.searchParams.get('time_continue') ??
      fragment.get('t')
    return { id: youtubeId.parse(id), at: start === null ? 0 : seconds(start) }
  } catch {
    throw Error('Paste a YouTube video link. You can include a timestamp like ?t=7m24s.')
  }
}

export const basis = z.strictObject({
  id: sourceId,
  at: time,
  duration: time.positive(),
  audio: z.boolean(),
  scene,
})
export type Basis = z.infer<typeof basis>
const proof = z.string().regex(/^(?:example\/[a-z-]{1,30}|[a-f0-9]{64})$/)
const saved = z.strictObject({ base: basis, proof, state: scene })
export type Experiment = z.infer<typeof saved>
export function createExperiment(base: Basis, proof: string): Experiment {
  return { base, proof, state: structuredClone(base.scene) }
}
export const examples = catalog.map(({ base, ...meta }) => ({ ...meta, base: basis.parse(base) }))
export function example(entry: (typeof examples)[number]) {
  return createExperiment(entry.base, 'example/' + entry.slug)
}
export function validateExperiment(raw: unknown): Experiment {
  const e = saved.parse(raw)
  const { base, state } = e
  const original = validateScene(base.scene)
  validateScene(state)
  if (
    base.at > base.duration + 0.15 ||
    original.kind !== state.kind ||
    original.data.length !== state.data.length
  )
    throw Error('Invalid experiment.')
  // Only the controls exposed by the renderer can vary from the source.
  const expected: Scene = structuredClone(original)
  expected.controls.forEach((c, i) => (c.value = state.controls[i]?.value))
  if (['matrix', 'softmax'].includes(original.kind)) expected.data = state.data
  if (original.kind === 'waves' && ['sine', 'cosine'].includes(state.labels[0]))
    expected.labels[0] = state.labels[0]
  expected.layers = state.layers
  if (
    new Set(state.layers).size !== state.layers.length ||
    JSON.stringify(expected) !== JSON.stringify(state)
  )
    throw Error('Unknown experiment change.')
  return e
}
