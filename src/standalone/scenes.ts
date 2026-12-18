import { z } from 'zod'
import {
  analysis,
  concept,
  MODEL,
  scene,
  time,
  VERSION,
  type Snapshot,
  type Result,
  type SavedRequest,
  type SavedReply,
} from '../core/schema.ts'
import { validateScene } from '../core/validate.ts'
import { Problem } from '../core/errors.ts'
import { browseScenes, type Entry } from '../companion/concepts.ts'
import { promptVersion } from '../companion/prompts.ts'
import { records } from './database.ts'
import {
  lessonImport,
  lessonRows,
  importResult,
  importedMatch,
  validateLesson,
  mergedLesson,
  lesson,
} from '../core/lesson.ts'

const key = z.string().regex(/^[0-9a-f]{64}$/)
const saved = z.object({
  key,
  id: z.string().regex(/^[A-Za-z0-9_-]{11}$/),
  created: z.number(),
  versionOf: key.optional(),
  selected: concept.optional(),
  index: z.boolean(),
  result: z.object({
    key,
    at: time,
    total: time,
    mode: z.string().max(200),
    frame: z
      .string()
      .max(850000)
      .regex(/^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/)
      .optional(),
    ranges: z.array(z.tuple([time, time])).max(10),
    scene: scene.nullable().optional(),
    analysis,
    warning: z.string().max(300).optional(),
  }),
})
type Stored = z.infer<typeof saved>
const maxItems = 100
const lifetime = 30 * 24 * 60 * 60 * 1000
const digest = async (data: unknown) =>
  Array.from(
    new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify(data)))),
    (x) => x.toString(16).padStart(2, '0'),
  ).join('')
export function sceneKey(id: string, at: number, selected?: Snapshot['selected'], index = false) {
  return digest([VERSION, promptVersion, MODEL, id, index ? 'whole' : at, index ? null : selected])
}
async function checked(raw: unknown, id: string) {
  const parsed = saved.safeParse(raw)
  if (!parsed.success) return
  const s = parsed.data
  if (
    s.id !== id ||
    s.created < Date.now() - lifetime ||
    s.key !== s.result.key ||
    s.key !== (await sceneKey(id, s.result.at, s.selected, s.index))
  )
    return
  if (!s.index) {
    if (!s.result.scene) return
    try {
      validateScene(s.result.scene)
    } catch {
      return
    }
  }
  return s
}
function reopen(row: Stored): Result {
  return { ...row.result, source: 'cached', metrics: { calls: 0, totalMs: 0 } }
}
export async function exact(req: Snapshot) {
  if (req.fresh || req.intent) return
  const key = await sceneKey(req.id, req.at, req.selected, req.scope === 'whole')
  const hit = await checked(await records('scenes', 'readonly', (s) => s.get(key)), req.id)
  if (hit && Math.abs(hit.result.total - req.duration) < 1) return reopen(hit)
}
export async function remember(req: Snapshot, result: Result) {
  if (req.intent || (!result.scene && req.scope !== 'whole')) return
  const index = req.scope === 'whole'
  const key = await sceneKey(req.id, req.at, req.selected, index)
  const row = saved.parse({
    key,
    id: req.id,
    created: Date.now(),
    index,
    versionOf: req.versionOf,
    selected: req.selected,
    result: { ...result, key },
  })
  await records('scenes', 'readwrite', (s) => s.put(row))
  result.key = key
  await prune()
}
export async function prune() {
  await records('scenes', 'readwrite', (s) => {
    let count = 0
    const q = s.index('created').openKeyCursor(null, 'prev')
    q.onsuccess = () => {
      const cursor = q.result
      if (!cursor) return
      if (++count > maxItems || Number(cursor.key) < Date.now() - lifetime) s.delete(cursor.primaryKey)
      cursor.continue()
    }
    return q
  })
}
export async function saveLesson(raw: unknown) {
  const q = lessonImport.parse(raw)
  const incoming = validateLesson(q.data, q)
  const key = 'av-' + q.id
  const prev = await records('scenes', 'readonly', (s) => s.get(key))
  const data = mergedLesson(lesson.safeParse(prev?.av).data, incoming)
  const result = await importResult(data, q, incoming)
  await records('scenes', 'readwrite', (s) => s.put({ key, id: q.id, created: Date.now(), av: data }))
  await prune()
  return { result }
}
export async function lookup(q: SavedRequest): Promise<SavedReply> {
  const id = q.id
  const native = await records('scenes', 'readonly', (s) => s.get('av-' + id))
  const data = native?.created > Date.now() - lifetime ? native.av : undefined
  const av = await lessonRows(data, id)
  const match = importedMatch(av, data, q)
  if (match) return match
  if (q.op === 'open' || q.op === 'offer') {
    const key = q.op === 'open' ? q.key : await sceneKey(q.id, q.at, q.selected)
    const hit = await checked(await records('scenes', 'readonly', (s) => s.get(key)), id)
    if (hit?.result.scene && hit.result.at === q.at && !hit.index)
      return { result: reopen(hit), selected: hit.selected }
    if (q.op === 'open')
      throw new Problem('That scene has expired or was cleared. Choose another saved scene.')
  }
  const rows = await records('scenes', 'readonly', (s) => s.index('lesson').getAll(id))
  const items = await Promise.all(rows.map((row) => checked(row, id)))
  const entries: Entry[] = av.map((r) => r.entry)
  const sections = []
  for (const item of items) {
    if (!item) continue
    const r = item.result
    if (item.index) {
      sections.push(...r.analysis.concepts)
      continue
    }
    if (!r.scene) continue
    const primary = item.selected ?? r.analysis.concepts[0]
    entries.push({
      item: { at: r.at, scene: r.scene, key: item.key },
      primary: primary && primary.start <= r.at && r.at <= primary.end ? primary : undefined,
      context: r.analysis.concepts.slice(1),
      versionOf: item.versionOf,
    })
  }
  entries.sort((a, b) => a.item.at - b.item.at || a.item.key.localeCompare(b.item.key))
  return browseScenes(entries, q, sections)
}
