import { AsyncLocalStorage } from 'node:async_hooks'
import { join } from 'node:path'
import { copyFileSync, mkdirSync, readdirSync, rmSync, statSync, utimesSync } from 'node:fs'
import { cache, hosted, Problem, read, root, settings } from '../companion/process.ts'

// The private companion and the private API use one local workspace. A demo
// install has its own scene files, player metadata, jobs and repair drafts.
// Server downloads and an explicitly selected, read-only example can be shared.
export const demo = hosted && process.env.INTERASTRA_DEMO === '1'
export type RequestOrigin = { network: string; site?: boolean }
const visitors = new AsyncLocalStorage<{ key: string; origin?: RequestOrigin }>()
export const visitorOrigin = () => visitors.getStore()?.origin
export function visitor() {
  const key = visitors.getStore()?.key
  if (demo && !key) throw new Problem('Install the current demo extension to connect.')
  return key
}
export function forVisitor<T>(key: string | undefined, run: () => T, origin?: RequestOrigin): T {
  if (!demo) return run()
  if (!key || !/^[0-9a-f]{64}$/.test(key)) throw new Problem('Invalid installation.')
  return visitors.run({ key, origin }, run)
}
// No public endpoint can add an example. The operator may put one approved
// default result in a separate directory. Never copy a tester's library.
const sample = join(root, 'example')
const active = (time: number) => Date.now() - time < (settings.hours || 168) * 36e5
export function pruneExamples() {
  if (!demo || !statSync(sample, { throwIfNoEntry: false })?.isDirectory()) return
  for (const file of readdirSync(sample, { withFileTypes: true })) {
    if (!file.isFile() || !/^(?:index|scene-[a-f0-9]{64}|player-[\w-]{11})\.json$/.test(file.name))
      continue
    const path = join(sample, file.name)
    const st = statSync(path, { throwIfNoEntry: false })
    if (st && !active(st.mtimeMs)) rmSync(path, { force: true })
  }
}
function featured() {
  if (!demo) return
  const entry = read<{ id: string; at: number; key: string }>(join(sample, 'index.json'))
  if (
    !entry ||
    !/^[a-zA-Z0-9_-]{11}$/.test(entry.id) ||
    !/^[0-9a-f]{64}$/.test(entry.key) ||
    !Number.isFinite(entry.at) ||
    entry.at < 0 ||
    entry.at >= 86400
  )
    return
  const files = ['scene-' + entry.key + '.json', 'player-' + entry.id + '.json'].map((name) => {
    const source = join(sample, name)
    const st = statSync(source, { throwIfNoEntry: false })
    if (st?.isFile() && active(st.mtimeMs)) return { source, name, mtime: st.mtime }
  })
  if (files.some((file) => !file)) return
  return { id: entry.id, at: entry.at, files }
}
export function exampleLink() {
  const item = featured()
  if (item) return { id: item.id, at: item.at }
}
export function library() {
  const key = visitor()
  if (!key) return cache
  const path = join(cache, 'profile-' + key)
  if (mkdirSync(path, { recursive: true, mode: 0o700 })) {
    for (const f of featured()?.files ?? []) {
      if (!f) continue
      const target = join(path, f.name)
      copyFileSync(f.source, target)
      utimesSync(target, f.mtime, f.mtime)
    }
  }
  return path
}
