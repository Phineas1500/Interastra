// Only this native runtime persists renewable credentials to a private file.
import { createHash, randomBytes, randomUUID } from 'node:crypto'
import { readFileSync, statSync, unlinkSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { AccountSession, store, unavailable, type AccountData } from '../core/oauth.ts'
import { Problem, exists, read, root, save } from './process.ts'

export { resource } from '../core/oauth.ts'
export class ChatGPTAccounts extends AccountSession {
  private path: string
  private data?: AccountData
  private revision?: number
  private writing = false
  constructor(path = join(root, 'chatgpt.json'), request: typeof fetch = fetch) {
    super(request)
    this.path = path
  }
  begin(id?: string, consent = false, port = 47631) {
    const verifier = randomBytes(32).toString('base64url')
    return this.prepare(
      id,
      consent,
      port,
      verifier,
      createHash('sha256').update(verifier).digest('base64url'),
    )
  }
  protected state() {
    // save() replaces the file atomically. A separate lab or probe process
    // can rotate the selected session while the local player is idle.
    if (this.data && (this.writing || this.revision === this.diskRevision())) return this.data
    // An unreadable selection must never silently revert to a different account.
    const revision = this.diskRevision()
    if (revision !== undefined) {
      const parsed = store.safeParse(read(this.path))
      if (!parsed.success) throw unavailable()
      this.data = parsed.data
    } else {
      if (this.revision !== undefined) throw unavailable()
      this.data = { host: 'urn:uuid:' + randomUUID(), active: 'codex', profiles: [] }
    }
    this.revision = revision
    return this.data
  }
  private diskRevision() {
    return statSync(this.path, { throwIfNoEntry: false })?.ino
  }
  // Only one process may spend a rotating refresh token or replace its grant.
  // A competing operation is safe to retry after the first writer finishes.
  protected claim() {
    const file = this.path + '.lock'
    const busy = () => new Problem('Another request is updating ChatGPT. Retry in a moment.')
    if (this.writing) throw busy()
    if (exists(file)) {
      const pid = Number(readFileSync(file, 'utf8'))
      if (!Number.isSafeInteger(pid) || pid <= 0) throw busy()
      try {
        process.kill(pid, 0)
        throw busy()
      } catch (e) {
        if ((e as NodeJS.ErrnoException).code !== 'ESRCH') throw busy()
        unlinkSync(file)
      }
    }
    try {
      writeFileSync(file, String(process.pid), { mode: 0o600, flag: 'wx' })
    } catch {
      throw busy()
    }
    this.writing = true
    const release = () => {
      this.writing = false
      unlinkSync(file)
    }
    if (this.revision !== this.diskRevision()) {
      release()
      throw busy()
    }
    return release
  }
  protected persist() {
    try {
      const release = this.writing ? undefined : this.claim()
      try {
        save(this.path, this.state())
        this.revision = this.diskRevision()
      } finally {
        release?.()
      }
    } catch {
      this.data = undefined
      throw unavailable()
    }
  }
}
export const accounts = new ChatGPTAccounts()
