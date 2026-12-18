import { library } from './library.ts'
import { join } from 'node:path'
import { digest, save } from '../companion/process.ts'
import { cached, type Media } from '../companion/media.ts'
import type { Result, Snapshot } from '../core/schema.ts'
import { opening } from '../core/lesson.ts'

export const apiPrompt = 'video-read-v1'
export const allowChoice = (q: Snapshot) => q.scope === 'moment' && !q.intent && !q.selected && !q.exact
export const isOpening = (q: Snapshot) => allowChoice(q) && q.at <= opening(q.duration)
function selectionFile(m: Media, q: Snapshot) {
  return join(
    library(),
    'chosen-' + digest([apiPrompt, m.signature, q.id, isOpening(q) ? 'opening' : q.at]) + '.json',
  )
}
export function rememberChoice(m: Media, q: Snapshot, result: Result) {
  if (!allowChoice(q) || !result.scene || !result.videoReads?.length || result.at === q.at) return
  save(selectionFile(m, q), { at: result.at, placement: result.placement })
}
export function chosen(m: Media, q: Snapshot) {
  if (!allowChoice(q) || q.fresh || !q.duration) return
  const x = cached<{ at: number; placement: Result['placement'] }>(selectionFile(m, q))
  if (!x || !Number.isFinite(x.at) || x.at < 0 || x.at >= m.duration || x.at === q.at) return
  if (x.placement !== (isOpening(q) ? 'highlight' : 'section')) return
  return x
}
export function indexFile(m: Media, q: Pick<Snapshot, 'id' | 'intent'>) {
  return join(library(), 'concepts-' + digest([apiPrompt, m.signature, q.id, q.intent]) + '.json')
}
