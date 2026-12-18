import { library } from '../hosted/library.ts'
import { readdirSync, statSync } from 'node:fs'
import { join } from 'node:path'
import {
  analysis,
  concept,
  time,
  type Concept,
  type Result,
  type SavedReply,
  type SavedRequest,
  type Snapshot,
} from '../core/schema.ts'
import { validateAnalysis } from '../core/validate.ts'
import { digest, hosted, Problem, save } from './process.ts'
import { indexFile } from '../hosted/selection.ts'
import {
  lessonImport,
  lessonRows,
  importResult,
  importedMatch,
  validateLesson,
  mergedLesson,
  lesson,
} from '../core/lesson.ts'
import { cached, preparedMedia } from './media.ts'
import { indexChunks, nearbyHit, sceneHit } from './pipeline.ts'
import { browseScenes, type Entry } from './concepts.ts'

export { nearbySeconds } from './concepts.ts'
type History = { video?: string; selected?: Concept; versionOf?: string }
type Hint = History & { at: number; key: string }
type Stored = Result & { history?: History | null }
const hints = new Map<string, { stamp: string; hint?: Hint }>()

// Read each saved file just once for discovery, including scenes created
// before the video index existed. Retain no images, prompts or scene bodies.
// The actual read below always recomputes the versioned, source-bound key.
function candidates(id: string) {
  const folder = library()
  const video = digest(id)
  const entries: Hint[] = []
  const files = new Set(readdirSync(folder).filter((name) => /^scene-[a-f0-9]{64}\.json$/.test(name)))
  for (const name of hints.keys()) if (!files.has(name)) hints.delete(name)
  for (const name of files) {
    const path = join(folder, name)
    const stat = statSync(path, { throwIfNoEntry: false })
    if (!stat?.isFile()) continue
    const stamp = folder + '/' + stat.ino + '/' + stat.ctimeMs
    let entry = hints.get(name)
    if (entry?.stamp !== stamp) {
      const value = cached<Stored>(path)
      const key = name.slice(6, -5)
      entry = { stamp }
      if (
        value?.scene &&
        value.key === key &&
        time.safeParse(value.at).success &&
        value.history !== null
      ) {
        const selected = concept.optional().safeParse(value.history?.selected)
        if (selected.success)
          entry.hint = {
            key,
            at: value.at,
            video: value.history?.video,
            selected: selected.data,
            versionOf: value.history?.versionOf,
          }
      }
      hints.set(name, entry)
    }
    if (entry.hint && (!entry.hint.video || entry.hint.video === video)) entries.push(entry.hint)
  }
  return entries.sort((a, b) => a.at - b.at || a.key.localeCompare(b.key))
}
function moment(id: string, at: number, selected?: Concept): Snapshot {
  return { id, at, duration: 0, scope: 'moment', intent: '', selected }
}
function verified(id: string, h: Hint) {
  const hit = sceneHit(moment(id, h.at, h.selected))
  if (hit?.scene && hit.key === h.key) return hit
}
function sectionsAt(req: Snapshot) {
  const sections: Concept[] = []
  const media = preparedMedia(req)
  if (!media) return sections
  if (hosted) {
    const index = cached<Result>(indexFile(media, req))
    return analysis.safeParse(index?.analysis).data?.concepts ?? []
  }
  for (const { file, start, end } of indexChunks(media, req.id)) {
    if (req.at < start || req.at > end) continue
    const data = cached(file)
    if (!data) continue
    try {
      sections.push(...validateAnalysis(data, start, end, media.audio).concepts)
    } catch {
      // A stale or invalid index provides no evidence for a concept match.
    }
  }
  return sections
}
const avFile = (id: string) => join(library(), 'av-' + digest(id) + '.json')
export async function saveLesson(raw: unknown) {
  const q = lessonImport.parse(raw)
  const path = avFile(q.id)
  const incoming = validateLesson(q.data, q)
  const data = mergedLesson(lesson.safeParse(cached(path)).data, incoming)
  save(path, data)
  return { result: await importResult(data, q, incoming) }
}
export async function savedScenes(
  req: SavedRequest,
  signal: AbortSignal,
  compare = true,
): Promise<SavedReply> {
  signal.throwIfAborted()
  const start = Date.now()
  const data = cached(avFile(req.id))
  const av = await lessonRows(data, req.id)
  const match = importedMatch(av, data, req)
  if (match) return match
  if (req.op === 'offer') {
    if (req.selected && req.selected.anchor !== req.at) throw new Problem('Invalid concept time.')
    const target = moment(req.id, req.at, req.selected)
    target.duration = req.duration ?? 0
    target.exact = req.exact
    const hit = sceneHit(target) ?? (compare ? await nearbyHit(target, signal) : undefined)
    signal.throwIfAborted()
    if (hit?.scene) return { result: hit, selected: req.selected }
  }
  const index = candidates(req.id)
  if (req.op === 'open') {
    const ref = index.find((h) => h.key === req.key && h.at === req.at)
    const result = ref && verified(req.id, ref)
    if (!result)
      throw new Problem(
        'That scene is no longer available. Choose another saved scene or return to the video.',
      )
    result.metrics = { calls: 0, totalMs: Date.now() - start }
    return { result, selected: ref.selected }
  }
  const entries: Entry[] = av.map((r) => r.entry)
  for (const ref of index) {
    const hit = verified(req.id, ref)
    if (!hit?.scene) continue
    const concepts = analysis.safeParse(hit.analysis).data?.concepts ?? []
    const primary = ref.selected ?? concepts[0]
    entries.push({
      item: { at: ref.at, key: ref.key, scene: hit.scene },
      primary: primary && primary.start <= ref.at && ref.at <= primary.end ? primary : undefined,
      context: concepts.slice(1).filter((c) => c.start <= c.anchor && c.anchor <= c.end),
      versionOf: ref.versionOf,
    })
  }
  const sections = req.op === 'offer' && entries.length ? sectionsAt(moment(req.id, req.at)) : []
  return browseScenes(entries, req, sections)
}
