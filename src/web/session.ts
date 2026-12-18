import { PlaybackReader } from '../extension/playback.ts'
import { type ReadStep } from '../core/playback.ts'
import { type Change } from '../core/schema.ts'
import { type Experiment, validateExperiment } from './model.ts'
export type Quota = { paused: boolean; calls: number; limit: number; reason?: string }
export type Link = { code: string; deadline: number; title: string }
export type Request =
  | { op: 'lesson'; id: string; at: number; duration?: number; fresh?: boolean; exact?: boolean }
  | { op: 'edit'; entry: Experiment; intent: string; elapsed: number }
type Read = { ticket: string; step: ReadStep }
type Progress = {
  job: string
  state: 'working' | 'paused' | 'error' | 'done'
  stage: string
  read?: Read
  entry?: Experiment
  reference?: string
  patch?: Change
  calls?: number
  totalMs?: number
  fromCache?: boolean
  limited?: boolean
  samples?: number
}
export async function api<T>(op: string, body: unknown = {}, signal?: AbortSignal): Promise<T> {
  // Opening a shared link also checks availability. Let only the initial
  // connection establish the session, including if the visitor acts quickly.
  if (['share', 'view', 'links', 'revoke'].includes(op) && !connected) await connection()
  const timeout = AbortSignal.timeout(op === 'read' ? 35000 : 16000)
  const r = await fetch('/api/' + op, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    cache: 'no-store',
    credentials: 'same-origin',
    redirect: 'error',
    signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
  })
  const data = await r.json().catch(() => null)
  if (!r.ok || !data)
    throw Error(data?.error || 'Could not connect. Your saved experiments are still available.')
  return data
}
let connect: Promise<Quota> | undefined
let connected = false
export function connection() {
  return (connect ??= api<Quota>('connection')
    .then((q) => {
      connected = true
      return q
    })
    .finally(() => {
      connect = undefined
    }))
}
const defer = (ms: number) => new Promise<void>((ok) => setTimeout(ok, ms))
export async function generate(
  q: Request,
  video: HTMLVideoElement | undefined,
  signal: AbortSignal,
  notify: (s: string) => void,
) {
  const reader = new PlaybackReader()
  const bound = video?.currentSrc
  const current = () =>
    !signal.aborted && video && video.currentSrc === bound && bound?.startsWith('blob:')
      ? video
      : undefined
  signal.addEventListener('abort', () => reader.cancel(), { once: true })
  let job: string | undefined
  try {
    await connection()
    signal.throwIfAborted()
    // A lost start response must never submit the job a second time.
    let status = await api<Progress>('start', q, signal)
    job = status.job
    const until = Date.now() + 390000
    let missed = 0
    while (status.state === 'working') {
      signal.throwIfAborted()
      if (Date.now() > until) throw Error('This request took too long. Try a shorter lesson.')
      notify(status.stage)
      let read = status.read
      while (read) {
        if (!current()) throw Error('Keep this video open until the experiment is ready.')
        const result = await reader.request(read.step, current).catch(() => null)
        signal.throwIfAborted()
        const next = await api<{ read?: Read }>('read', { job, ticket: read.ticket, result }, signal)
        read = next.read
      }
      await defer(status.read ? 80 : 470)
      try {
        status = await api<Progress>('poll', { job }, signal)
        missed = 0
      } catch (e) {
        signal.throwIfAborted()
        // Only read-only status checks can be repeated.
        if (status.read || ++missed > 2) throw e
        notify('Reconnecting to your experiment…')
      }
    }
    if (status.state !== 'done') throw Error(status.stage)
    if (status.entry) status.entry = validateExperiment(status.entry)
    return status
  } finally {
    reader.cancel()
    if (job) void api('cancel', { job }).catch(() => {})
  }
}
