import { dirname, join } from 'node:path'
import { mkdirSync, readdirSync, renameSync, rmSync, statSync, utimesSync } from 'node:fs'
import { cache, exists, hosted, Problem, settings } from './process.ts'

export function freshFile(file: string) {
  return exists(file) && Date.now() - statSync(file).mtimeMs < (settings.hours || 168) * 36e5
}

// Keep public downloads out of the operator's staged library and the visitor
// profiles. The dedicated directory has its own size bound and the same TTL.
export const incoming = join(cache, 'acquired')
export function fullSource(id: string) {
  const name = 'yt-' + id + '.mp4'
  const staged = join(cache, name)
  if (!hosted || process.env.INTERASTRA_WEB !== '1' || freshFile(staged)) return staged
  return join(incoming, name)
}

const leases = new Map<string, number>()
export async function usingSource<T>(id: string, fn: () => Promise<T>) {
  const name = 'yt-' + id + '.mp4'
  leases.set(name, (leases.get(name) ?? 0) + 1)
  try {
    return await fn()
  } finally {
    const n = leases.get(name)! - 1
    if (n) leases.set(name, n)
    else leases.delete(name)
  }
}

// Serialize eviction and publication on the server's event loop. No file in
// use by another scene can disappear between reading its frames.
export function pruneSources(reserve = 0, replacing = '') {
  let budget = (settings.sourceCacheMB ?? 3200) * 1048576 - reserve
  if (budget < 0) throw new Problem('This lesson exceeds the media cache limit.')
  if (!exists(incoming)) return
  const candidates = []
  for (const entry of readdirSync(incoming, { withFileTypes: true })) {
    if (!entry.isFile() || !/^yt-[\w-]{11}\.mp4$/.test(entry.name)) continue
    const path = join(incoming, entry.name)
    if (path === replacing) continue
    const st = statSync(path)
    if (leases.has(entry.name)) budget -= st.size
    else candidates.push({ path, size: st.size, used: Math.max(st.atimeMs, st.mtimeMs) })
  }
  if (budget < 0) throw new Problem('Other lessons are using this cache. Try again shortly.')
  for (const item of candidates.sort((a, b) => b.used - a.used)) {
    if (!freshFile(item.path) || item.size > budget) rmSync(item.path, { force: true })
    else budget -= item.size
  }
}

export function publishSource(file: string, target: string) {
  if (dirname(target) === incoming) {
    mkdirSync(incoming, { recursive: true, mode: 0o700 })
    // A downloader can preserve the origin's Last-Modified time. Start the
    // seven-day window at receipt, with the same clock for both download paths.
    const now = new Date()
    utimesSync(file, now, now)
    pruneSources(statSync(file).size, target)
  }
  renameSync(file, target)
}
