import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { isIP } from 'node:net'
import { join } from 'node:path'
import { Problem } from '../core/errors.ts'
import {
  basis,
  createExperiment,
  examples,
  isLocal,
  validateExperiment,
  type Basis,
  type Experiment,
} from '../web/model.ts'

export const appOrigin = 'https://interastra.dev'
export const cookieName = '__Host-interastra'
export const codePattern = /^[a-zA-Z0-9_-]{24}$/
const valid = (v: unknown): v is string => typeof v === 'string' && /^[a-f0-9]{64}$/.test(v)
const equals = (s: string, t: string) =>
  valid(s) && valid(t) && timingSafeEqual(Buffer.from(s), Buffer.from(t))
export function networkPrefix(ip: string) {
  const family = isIP(ip)
  if (family === 4) return ip
  if (family !== 6 || ip.includes('%')) throw new Problem('A valid network is required.')
  const [left, right] = ip.split('::')
  const a = left ? left.split(':') : []
  const b = right ? right.split(':') : []
  const full = [...a, ...Array(8 - a.length - b.length).fill('0'), ...b]
  return full
    .slice(0, 4)
    .map((h) => parseInt(h, 16).toString(16))
    .join(':')
}

export class WebAccess {
  private readonly secret: Buffer
  private readonly db: DatabaseSync
  constructor(dir: string) {
    const path = join(dir, 'site-key')
    if (!existsSync(path)) writeFileSync(path, randomBytes(32), { flag: 'wx', mode: 0o600 })
    this.secret = readFileSync(path)
    if (this.secret.length !== 32) throw Error('Site key invalid')
    this.db = new DatabaseSync(join(dir, 'shared.sqlite'))
    this.db.exec(`PRAGMA trusted_schema=OFF;
    CREATE TABLE IF NOT EXISTS links (code TEXT PRIMARY KEY, owner TEXT NOT NULL,
    deadline INTEGER NOT NULL, fingerprint TEXT NOT NULL, payload TEXT NOT NULL, UNIQUE(owner,fingerprint)) STRICT;
    CREATE INDEX IF NOT EXISTS expiry ON links(deadline)`)
    this.prune()
  }
  mac(purpose: string, value: string) {
    return createHmac('sha256', this.secret)
      .update(purpose + '\0' + value)
      .digest('hex')
  }
  network(ip: string) {
    return this.mac('network', networkPrefix(ip))
  }
  extension(device: unknown) {
    if (!valid(device)) throw new Problem('Open the current Interastra extension.')
    return this.mac('extension', device)
  }
  session(raw: string | undefined, mint: boolean) {
    const value = raw
      ?.split(';')
      .map((p) => p.trim())
      .find((p) => p.startsWith(cookieName + '='))
      ?.slice(cookieName.length + 1)
    if (
      value?.length === 129 &&
      value[64] === '.' &&
      valid(value.slice(0, 64)) &&
      equals(this.mac('token', value.slice(0, 64)), value.slice(65))
    )
      return { owner: this.mac('browser', value) }
    if (!mint) return
    const id = randomBytes(32).toString('hex')
    const token = id + '.' + this.mac('token', id)
    return {
      owner: this.mac('browser', token),
      cookie: cookieName + '=' + token + '; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=2592000',
    }
  }
  issue(data: Basis) {
    const original = basis.parse(data)
    return createExperiment(original, this.mac('experiment-v1', JSON.stringify(original)))
  }
  verify(raw: unknown) {
    const e = validateExperiment(raw)
    const serialized = JSON.stringify(e.base)
    if (e.proof.startsWith('example/')) {
      if (!examples.some((v) => e.proof === 'example/' + v.slug && serialized === JSON.stringify(v.base)))
        throw new Problem('Unknown example.')
    } else if (!equals(e.proof, this.mac('experiment-v1', serialized)))
      throw new Problem('Open the original experiment and try again.')
    return e
  }
  share(owner: string, raw: unknown, now = Date.now()) {
    const e = this.verify(raw)
    // Local file names and content never belong in a share. The random file
    // identity is also private, so local experiments stay in this browser.
    if (isLocal(e.base.id)) throw new Problem('Experiments from local files stay private.')
    const payload = JSON.stringify(e)
    if (Buffer.byteLength(payload) > 60000) throw new Problem('This experiment is too large to share.')
    const fingerprint = this.mac('snapshot', payload)
    this.prune(now)
    const existing = this.db
      .prepare('SELECT code,deadline FROM links WHERE owner=? AND fingerprint=?')
      .get(owner, fingerprint)
    if (existing) return { code: String(existing.code), deadline: Number(existing.deadline) }
    const totals = this.db
      .prepare('SELECT COUNT(*) AS n, COUNT(*) FILTER (WHERE owner=?) AS mine FROM links')
      .get(owner)!
    if (Number(totals.n) >= 10000 || Number(totals.mine) >= 50)
      throw new Problem('The sharing limit has been reached. Remove an earlier link first.')
    const code = randomBytes(18).toString('base64url')
    const deadline = now + 30 * 86400000
    this.db
      .prepare('INSERT INTO links VALUES(?,?,?,?,?)')
      .run(code, owner, deadline, fingerprint, payload)
    return { code, deadline }
  }
  open(code: string, now = Date.now()): Experiment {
    const row =
      codePattern.test(code) &&
      this.db.prepare('SELECT payload FROM links WHERE code=? AND deadline>?').get(code, now)
    if (!row) throw new Problem('This link is invalid, expired or no longer shared.')
    return this.verify(JSON.parse(String(row.payload)))
  }
  revoke(owner: string, code: string) {
    return this.db.prepare('DELETE FROM links WHERE code=? AND owner=?').run(code, owner).changes === 1
  }
  links(owner: string, now = Date.now()) {
    const rows = this.db
      .prepare(
        'SELECT code,deadline,payload FROM links WHERE owner=? AND deadline>? ORDER BY deadline DESC LIMIT 50',
      )
      .all(owner, now)
    return rows.map((r) => ({
      code: String(r.code),
      deadline: Number(r.deadline),
      title: this.verify(JSON.parse(String(r.payload))).base.scene.title,
    }))
  }
  prune(now = Date.now()) {
    this.db.prepare('DELETE FROM links WHERE deadline<=?').run(now)
  }
  close() {
    this.db.close()
  }
}
