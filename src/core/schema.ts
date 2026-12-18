import { z } from 'zod'
import type { AccessAction } from './account.ts'
z.config({ jitless: true })
export const MODEL = 'gpt-6.3-astra'
export const VERSION = 'interastra-1'
export const mediaLabel = 'FFmpeg frames + local Whisper transcript'
export const videoId = z
  .string()
  .regex(/^(?:[a-zA-Z0-9_-]{11}|file-[a-f0-9]{32}|sample-(?:cone|orbit|network))$/)
export const time = z.number().min(0).max(86400)
const short = z.string().trim().min(1).max(80)
const note = z.string().trim().min(1).max(360)
const color = z.string().regex(/^#[0-9a-fA-F]{6}$/)
const num = z.number().min(-1e12).max(1e12)
const vec = z.array(z.number().min(-12).max(12)).length(3)
const evidence = z.strictObject({ at: time, detail: note })
export const kinds = [
  'cone',
  'orbit',
  'network',
  'softmax',
  'regression',
  'matrix',
  'waves',
  'rotation',
  'apparent',
  'diagram',
] as const
export const concept = z.strictObject({
  id: z.string().regex(/^[a-z0-9-]{1,48}$/),
  start: time,
  anchor: time,
  end: time,
  title: short,
  objective: note,
  visual: evidence,
  audio: evidence.nullable(),
  observed: z.array(short).max(8),
  unknowns: z.array(short).max(4),
  representation: z.enum(kinds),
  variables: z.array(short).min(1).max(4),
  suggestions: z.array(short).max(3),
})
export const analysis = z.strictObject({ topic: short, concepts: z.array(concept).max(8) })
export const control = z.strictObject({
  key: z.string().regex(/^[a-zA-Z][a-zA-Z0-9]{0,20}$/),
  label: z.string().min(1).max(32),
  unit: z.string().max(12),
  min: num,
  max: num,
  step: z.number().positive().max(1e10),
  value: num,
})
const mark = z.strictObject({
  type: z.enum(['point', 'arrow', 'path', 'polygon', 'ring', 'label']),
  label: z.string().max(30),
  color,
  points: z.array(vec).min(1).max(64),
  target: z.array(vec).max(64),
  bind: z.string().max(21),
})
export const scene = z.strictObject({
  version: z.literal(1),
  kind: z.enum(kinds),
  title: short,
  seen: note,
  discover: note,
  why: note,
  assumptions: z.array(note).max(4),
  check: note,
  camera: z.strictObject({
    azimuth: z.number().min(-180).max(180),
    elevation: z.number().min(-89).max(89),
    zoom: z.number().min(0.65).max(1.55),
  }),
  colors: z.array(color).length(4),
  labels: z.array(z.string().max(24)).max(8),
  controls: z.array(control).min(1).max(4),
  data: z.array(num).max(32),
  layers: z
    .array(
      z.enum([
        'velocity',
        'force',
        'areas',
        'ghost',
        'blackHole',
        'grid',
        'components',
        'training',
        'vectors',
        'residuals',
      ]),
    )
    .max(9),
  marks: z.array(mark).max(20),
})
export const moment = z.strictObject({ analysis, scene: scene.nullable() })
export const change = z.strictObject({
  answer: note,
  values: z.array(z.strictObject({ key: short, value: num })).max(4),
  enable: scene.shape.layers,
  disable: scene.shape.layers,
})
export type Scene = z.infer<typeof scene>
export type Control = z.infer<typeof control>
export type Analysis = z.infer<typeof analysis>
export type Concept = z.infer<typeof concept>
export type Change = z.infer<typeof change>
export type Layer = Scene['layers'][number]
const savedKey = z.string().regex(/^[a-f0-9]{64}$/)
export const snapshot = z.strictObject({
  id: videoId,
  at: time,
  duration: time,
  scope: z.enum(['moment', 'whole', 'prepare', 'index']),
  intent: z.string().trim().max(600),
  fresh: z.boolean().optional(),
  exact: z.boolean().optional(),
  versionOf: savedKey.optional(),
  selected: concept.optional(),
})
export type Snapshot = z.infer<typeof snapshot>
// These operations can read local data only. They cannot express a new job,
// a rebuild, an arbitrary path or a prompt.
export const savedRequest = z.discriminatedUnion('op', [
  z.strictObject({ op: z.literal('count'), id: videoId }),
  z.strictObject({
    op: z.literal('offer'),
    id: videoId,
    at: time,
    selected: concept.optional(),
    duration: time.optional(),
    exact: z.boolean().optional(),
  }),
  z.strictObject({ op: z.literal('list'), id: videoId, offset: z.int().nonnegative() }),
  z.strictObject({
    op: z.literal('versions'),
    id: videoId,
    key: savedKey,
    offset: z.int().nonnegative(),
  }),
  z.strictObject({
    op: z.literal('open'),
    id: videoId,
    at: time,
    key: savedKey,
  }),
])
export type SavedRequest = z.infer<typeof savedRequest>
export const savedPageSize = 8
export type SavedScene = {
  at: number
  key: string
  scene: Scene
  group?: { title: string; count: number; first: number; last: number }
}
export type SavedReply = {
  count?: number
  items?: SavedScene[]
  match?: 'concept' | 'nearby'
  title?: string
  result?: Result
  selected?: Concept
}
export const request = z.union([
  snapshot,
  z.strictObject({
    id: videoId,
    at: time,
    scope: z.literal('edit'),
    scene,
    intent: z.string().trim().min(1).max(600),
    elapsed: time,
  }),
])
export type RequestData = z.infer<typeof request>
export const portable = z.strictObject({ format: z.literal('interastra/1'), at: time, scene })
export type Result = {
  playback?: boolean
  videoReads?: {
    start: number
    end: number
    fps?: number
    width?: number
    height?: number
    frames: number
    audio: boolean
    // A player preview is sent with the first prompt, before optional video_read calls.
    preview?: boolean
    times?: number[]
    partial?: boolean
    audioEnd?: number
  }[]
  limitedPlayback?: boolean
  av?: boolean
  nativeAudio?: boolean
  heardRange?: [number, number]
  placement?: 'highlight' | 'section' | 'moment'
  source: 'live' | 'prepared' | 'cached' | 'example' | 'imported'
  mode: string
  at: number
  analysis?: Analysis
  scene?: Scene | null
  patch?: Change
  more?: boolean
  ranges?: number[][]
  total?: number
  frame?: string
  warning?: string
  metrics?: Record<string, number>
  key?: string
}
export type Status = {
  job: string
  state: 'working' | 'done' | 'error' | 'paused'
  stage: string
  action?: AccessAction
  result?: Result
}
export { fmt } from './format.ts'
export const clamp = (n: number, a: number, b: number) => Math.min(b, Math.max(a, n))
export function taskTime(t: number) {
  return Math.round(t * 1000) / 1000
}
