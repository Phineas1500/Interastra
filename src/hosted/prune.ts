import { readdirSync, rmdirSync, rmSync, statSync } from 'node:fs'
import { demo, pruneExamples } from './library.ts'
import { join } from 'node:path'
import { cache, settings, scratch } from '../companion/process.ts'
import { freshFile, pruneSources } from '../companion/source-cache.ts'

export function pruneMedia() {
  pruneSources()
  pruneExamples()
  let size = 0
  const profiles: string[] = []
  const files = readdirSync(cache, { withFileTypes: true }).flatMap((entry) => {
    const dir = join(cache, entry.name)
    if (entry.isFile()) return [dir]
    if (!demo || !entry.isDirectory() || !/^profile-[a-f0-9]{64}$/.test(entry.name)) return []
    profiles.push(dir)
    return readdirSync(dir).map((n) => join(dir, n))
  })
  for (const item of files
    .map((file) => ({ file, st: statSync(file) }))
    .sort((a, b) => b.st.mtimeMs - a.st.mtimeMs)) {
    if (!item.st.isFile()) continue
    if (!freshFile(item.file) || size + item.st.size > (settings.cacheMB ?? 1600) * 1048576)
      rmSync(item.file, { force: true })
    else size += item.st.size
  }
  for (const path of profiles) if (!readdirSync(path).length) rmdirSync(path)
  for (const n of readdirSync(scratch)) {
    if (!/^run-[\w-]{6}$/.test(n)) continue
    const p = join(scratch, n)
    if (Date.now() - statSync(p).mtimeMs > 3600000) rmSync(p, { recursive: true, force: true })
  }
}
