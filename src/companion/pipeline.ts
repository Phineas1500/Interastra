import { library } from '../hosted/library.ts'
import { join } from 'node:path'
import { readFileSync } from 'node:fs'
import {
  analysis,
  change,
  fmt,
  mediaLabel,
  moment,
  MODEL,
  VERSION,
  taskTime,
  type Analysis,
  type RequestData,
  type Result,
  type Snapshot,
} from '../core/schema.ts'
import { applyChange, validateAnalysis, validateScene } from '../core/validate.ts'
import { ask, requireAccess, type Meter } from './astra.ts'
import { digest, save, settings, competition, Problem, hosted } from './process.ts'
import { apiPrompt, chosen } from '../hosted/selection.ts'
import { accounts } from './chatgpt.ts'
import { focusOn, fullSource, placed, readFocus, type Focus } from './focus.ts'
import {
  source,
  windowAt,
  prepare,
  model,
  cached,
  preparedMedia,
  similarFrame,
  type Stage,
  type Media,
} from './media.ts'
import { promptVersion, prompt, editPrompt } from './prompts.ts'
const version = [VERSION, MODEL, model, promptVersion, hosted ? apiPrompt : 1]
function sceneKey(m: Media, req: Snapshot, range: number[]) {
  return digest([...version, m.signature, req.id, range, req.at, req.intent, req.selected])
}
function timeIndex(req: Snapshot) {
  return join(library(), 'moments-' + digest([...version, req.id, Math.floor(req.at)]) + '.json')
}
function savedTimes(req: Snapshot) {
  const list = cached<number[]>(timeIndex(req))
  return Array.isArray(list)
    ? list.filter((t) => Number.isFinite(t) && Math.floor(t) === Math.floor(req.at)).slice(0, 4)
    : []
}
export function cacheMoment(m: Media, req: Snapshot, result: Result) {
  const key = sceneKey(m, req, windowAt(req.at, m.offset, m.duration))
  // The history index is a hint, never authorization to return an entry.
  // Private requests stay out of it. Older entries have no history field.
  const history = req.intent
    ? null
    : {
        video: digest(req.id),
        selected: req.selected,
        versionOf: req.exact ? req.versionOf : undefined,
      }
  save(join(library(), 'scene-' + key + '.json'), { ...result, key, history })
  // Only times are indexed here. Every candidate must still pass the normal
  // version, source fingerprint, timestamp and frame checks before reuse.
  if (result.scene && req.scope === 'moment' && !req.intent && !req.selected)
    save(timeIndex(req), [req.at, ...savedTimes(req).filter((t) => t !== req.at)].slice(0, 4))
  return key
}
export const mode = (audio: boolean, speech: boolean) =>
  !audio ? 'FFmpeg frames · no audio track' : speech ? mediaLabel : 'FFmpeg frames · speech unavailable'
function readMoment(m: Media, req: Snapshot, start: number): Result | undefined {
  const range = windowAt(req.at, m.offset, m.duration)
  const key = sceneKey(m, req, range)
  const stored = cached<Result & { history?: unknown }>(join(library(), 'scene-' + key + '.json'))
  if (!stored || stored.key !== key || stored.at !== req.at) return
  const { history: _history, ...r } = stored
  if (r.videoReads) {
    r.placement = 'moment'
    delete r.warning
  } else if (r.nativeAudio && r.placement === 'moment') delete r.warning
  if (r.scene) validateScene(r.scene)
  return { ...r, metrics: { calls: 0, totalMs: Date.now() - start }, source: 'cached' }
}
export function sceneHit(req: RequestData): Result | undefined {
  if (req.scope !== 'moment' || req.fresh) return
  const start = Date.now()
  try {
    const m = preparedMedia(req)
    if (!m) return
    const here = readMoment(m, req, start)
    if (here?.scene || !req.duration) return here
    if (hosted) {
      const choice = chosen(m, req)
      if (!choice) return here
      const hit = readMoment(m, { ...req, at: choice.at }, start)
      return hit?.scene && hit.videoReads?.length ? { ...hit, placement: choice.placement } : here
    }
    const choice = readFocus(m, req)
    if (choice && choice.at !== req.at) {
      const hit = readMoment(m, { ...req, at: choice.at }, start)
      if (hit?.scene && hit.nativeAudio) return placed(hit, choice)
    }
    return here
  } catch {
    return
  }
}
export async function nearbyHit(req: RequestData, signal: AbortSignal): Promise<Result | undefined> {
  if (req.scope !== 'moment' || req.intent || req.selected || req.fresh || req.exact) return
  const start = Date.now()
  const times = [...new Set([Math.floor(req.at), ...savedTimes(req)])]
    .filter((t) => t !== req.at)
    .sort((a, b) => Math.abs(a - req.at) - Math.abs(b - req.at))
  for (const at of times) {
    const reference = { ...req, at }
    const previous = sceneHit(reference)
    if (!previous?.scene) continue
    const file = preparedMedia(reference)
    if (!file || file.playback) continue
    // Compare at most one decoded pair per request. On a mismatch or decode
    // problem, fall through to normal analysis of the exact requested moment.
    if (await similarFrame(file, at, req.at, signal).catch(() => false)) {
      return {
        ...previous,
        warning:
          'Reused a visually matching frame from the same second. Playback returns to your exact click.',
        metrics: { calls: 0, totalMs: Date.now() - start },
      }
    }
    break
  }
}
export async function pipeline(
  req: RequestData,
  signal: AbortSignal,
  stage: Stage,
  urgent = () => false,
  checkedFrames = false,
): Promise<Result> {
  const started = Date.now(),
    metrics: Meter = { calls: 0 }
  if (competition && req.scope !== 'prepare' && !accounts.usesCodex)
    throw new Problem('Choose the Codex sign-in on this Mac for the competition build.', 'manage')
  if (req.scope === 'edit') {
    const original = req.scene
    validateScene(original)
    stage('Considering your change')
    const patch = await ask(
      change,
      editPrompt(req),
      [],
      signal,
      metrics,
      (p) => {
        applyChange(original, p)
      },
      stage,
    )
    return { source: 'live', mode: 'Astra · current scene', at: req.at, patch, metrics }
  }
  if (req.scope === 'moment' && !req.fresh) {
    const hit = sceneHit(req) || (!checkedFrames && (await nearbyHit(req, signal)))
    if (hit) return hit
    signal.throwIfAborted()
  }
  // Cache-only actions and media-only preparation work even when signed out.
  const checkFirst = req.scope !== 'prepare' && !preparedMedia(req)
  if (checkFirst) await requireAccess()
  const m = await source.resolve(fullSource(req) ? { ...req, scope: 'prepare' } : req, stage, signal)
  metrics.sourceMs = Date.now() - started
  if (req.scope === 'prepare')
    return { at: req.at, source: 'prepared', mode: 'Local media only', metrics }
  if (req.scope !== 'moment') return indexVideo(m, req, signal, metrics, stage, urgent)
  const saved = req.fresh ? undefined : readMoment(m, req, started)
  if (saved?.scene) return saved
  if (!checkFirst) await requireAccess()
  const focus = await focusOn(m, req, signal, stage, metrics)
  if (focus && focus.at !== req.at) {
    save(timeIndex(req), [req.at, ...savedTimes(req).filter((t) => t !== req.at)].slice(0, 4))
    req = { ...req, at: focus.at }
    // A transition and a direct click on its example share the actual scene.
    const previous = !req.fresh && readMoment(m, req, started)
    if (previous && previous.nativeAudio && previous.scene)
      return placed({ ...previous, metrics: { ...metrics, totalMs: Date.now() - started } }, focus)
  }
  const bounds = windowAt(req.at, m.offset, m.duration)
  const key = sceneKey(m, req, bounds)
  const range = focus ? inspectionRange(m, focus) : bounds
  const p = await prepare(
    m,
    range,
    req.at,
    signal,
    stage,
    metrics,
    false,
    focus ? (focus.sound ? [focus.sound] : []) : undefined,
  )
  stage('Finding the idea at ' + fmt(req.at) + ' and building the model')
  const data = await ask(
    moment,
    prompt(req, p, false, undefined, 'whisper', focus),
    p.images,
    signal,
    metrics,
    (r) => {
      validateAnalysis(r.analysis, p.start, p.end, p.transcript.length > 0, p)
      if (r.scene) {
        validateScene(r.scene)
        if (!r.analysis.concepts.length) throw Error('Scene requires grounded evidence')
        if (focus) {
          const first = r.analysis.concepts[0]
          if (Math.abs(first.anchor - focus.at) > 0.12 || Math.abs(first.visual.at - focus.at) > 0.12)
            throw Error('Use the exact supplied moment for the first anchor and visual evidence.')
          if (focus.sound && !first.audio)
            throw Error('Cite the supplied sound observation in the first concept.')
        }
      }
    },
    stage,
  )
  const nearest = p.times.reduce(
    (i, t, j) => (Math.abs(t - req.at) < Math.abs(p.times[i] - req.at) ? j : i),
    0,
  )
  const frame = 'data:image/jpeg;base64,' + readFileSync(p.images[nearest]).toString('base64')
  metrics.totalMs = Date.now() - started
  const result: Result = {
    ...data,
    key,
    at: req.at,
    source: m.acquired ? 'live' : 'prepared',
    mode: focus ? 'FFmpeg video frames · native Astra audio' : mode(p.audio, !!p.transcript.length),
    ...(focus
      ? {
          nativeAudio: true,
          placement: 'moment' as const,
          heardRange: focus.sound ? ([focus.sound[0], focus.sound[1]] as [number, number]) : undefined,
        }
      : {}),
    frame,
    metrics,
    ranges: focus ? focus.coverage : [range],
    total: m.total,
  }
  save(join(library(), 'analysis-' + key + '.json'), data.analysis)
  cacheMoment(m, req, result)
  return placed(result, focus)
}
function inspectionRange(m: Media, f: Focus) {
  // The second pass gets denser, higher-resolution images around its actual
  // selection. A cited sound clip must remain inside the evidence interval.
  return [
    taskTime(Math.max(m.offset, Math.min(f.at - 15, f.sound?.[0] ?? f.at))),
    taskTime(Math.min(m.offset + m.duration, Math.max(f.at + 8, f.sound?.[1] ?? f.at))),
  ]
}
// A read-only concept lookup and a background index must resolve exactly the
// same source, version, intent and time bounds. Never scan other index files.
export function* indexChunks(m: Media, id: string, intent = '') {
  const base = [...version, m.signature, id]
  const limit = m.offset + m.duration
  if (
    !Number.isFinite(limit) ||
    m.duration <= 0 ||
    m.duration > 86400 ||
    m.offset < 0 ||
    m.offset > 86400
  )
    return
  for (let start = m.offset; start < limit; start += 174) {
    const end = Math.min(start + 180, limit)
    const file = join(library(), 'index-' + digest([...base, start, end, intent]) + '.json')
    yield { start, end, file }
    if (end >= limit) break
  }
}
async function indexVideo(
  m: Media,
  req: Snapshot,
  signal: AbortSignal,
  metrics: Meter,
  stage: Stage,
  urgent: () => boolean,
): Promise<Result> {
  const merged: Analysis = { topic: '', concepts: [] },
    ranges: number[][] = []
  let heard = false,
    processed = 0
  for (const { start, end, file } of indexChunks(m, req.id, req.intent)) {
    let a = req.fresh ? undefined : cached<Analysis>(file)
    if (!a) {
      if (
        processed >= (req.scope === 'index' ? (settings.chunkLimit ?? 2) : 8) ||
        (req.scope === 'index' && urgent())
      )
        break
      processed++
      await requireAccess()
      const p = await prepare(m, [start, end], (start + end) / 2, signal, stage, metrics, true)
      stage('Finding concepts from ' + fmt(start) + ' to ' + fmt(end))
      a = await ask(
        analysis,
        prompt(req, p, true, merged),
        p.images,
        signal,
        metrics,
        (r) => {
          validateAnalysis(r, start, end, !!p.transcript.length, p)
        },
        stage,
      )
      save(file, a)
    }
    if (!merged.topic) merged.topic = a.topic
    for (const c of a.concepts) {
      if (c.audio) heard = true
      if (!merged.concepts.some((x) => Math.abs(x.anchor - c.anchor) < 5)) merged.concepts.push(c)
    }
    ranges.push([start, end])
  }
  merged.concepts.sort((a, b) => a.anchor - b.anchor)
  return {
    more: ranges.at(-1)?.[1] !== m.offset + m.duration,
    at: req.at,
    mode: mode(m.audio, heard),
    source: metrics.calls ? 'live' : 'cached',
    analysis: merged,
    ranges,
    total: m.total,
    metrics,
  }
}
