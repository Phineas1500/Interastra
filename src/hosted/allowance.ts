// Durable spending pool, optionally shared by multiple services. Currency is in integer millionths of a US
// dollar. Reserve before sending, including every tool replay and repair.
// https://developers.openai.com/api/docs/models/gpt-6.3-astra
import { DatabaseSync } from 'node:sqlite'
import { existsSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { z } from 'zod'
import { Paused } from '../core/errors.ts'
import { MODEL } from '../core/schema.ts'
import { root, hosted } from '../companion/process.ts'

const maxInput = 922_000
const maxOutput = 6200
const micro = 1_000_000
// Allow for all inputs at the most expensive standard long-context cache
// write rate (12 hours), all outputs, and a 10% processing margin.
export const hold = Math.ceil(((maxInput * 40 + maxOutput * 60) * 11) / 10)
const money = z
  .int()
  .min(0)
  .max(1000 * micro)
const requests = z.int().min(0).max(10000)
const plan = z
  .strictObject({
    start: z.int().positive(),
    end: z.int().positive(),
    daily: money,
    lifetime: money,
    visitor: requests,
    network: requests,
    calls: requests,
  })
  .refine((p) => p.end > p.start && p.end - p.start <= 30 * 86400000 && p.daily <= p.lifetime)
export type Plan = z.infer<typeof plan>
const count = z.int().nonnegative().max(maxInput)
const reported = z.object({
  input_tokens: count,
  output_tokens: z.int().nonnegative().max(maxOutput),
  input_tokens_details: z
    .object({
      cached_tokens: count.optional(),
      cache_write_tokens: count.optional(),
      cache_write_tokens_details: z
        .object({
          ttl_12h_tokens: count,
          ttl_30m_tokens: count,
        })
        .optional(),
    })
    .optional(),
})
export function priceUsage(raw: unknown) {
  const usage = reported.parse(raw)
  const { input_tokens: input, output_tokens: output, input_tokens_details: detail } = usage
  const cached = detail?.cached_tokens ?? 0
  const split = detail?.cache_write_tokens_details
  const writes =
    detail?.cache_write_tokens ?? (split ? split.ttl_12h_tokens + split.ttl_30m_tokens : input - cached)
  const short = split?.ttl_30m_tokens ?? 0
  const extended = split?.ttl_12h_tokens ?? writes
  if (short + extended !== writes || writes + cached > input) throw new Error('Invalid cache accounting.')
  const factor = input > 272_000 ? 2 : 1
  // Missing write details are charged at the longest cache-write rate.
  const amount =
    Math.ceil(
      (((input - cached - writes) * 80 + cached * 4 + short * 100 + extended * 200) * factor) / 10,
    ) +
    output * (factor === 2 ? 60 : 40)
  const charged = Math.ceil((amount * 11) / 10)
  if (charged > hold) throw new Error('Usage exceeded the reservation.')
  return {
    input,
    output,
    cached,
    short,
    extended,
    amount,
    charged,
    estimated: !detail || (!split && writes > 0) || detail.cache_write_tokens === undefined,
  }
}
export type Identity = { person: string; network: string }
type Reason = 'ended' | 'shared' | 'daily' | 'provider'
const paused = () => new Paused('New requests are paused. Saved experiments and examples still work.')
const utc = (now: number) => new Date(now).toISOString().slice(0, 10)

export class Allowance {
  readonly db: DatabaseSync
  readonly policy: Plan
  static create(file: string, raw: unknown) {
    const terms = plan.parse(raw)
    // Deliberately never create or reset an allowance in a server process.
    writeFileSync(file, '', { mode: 0o600, flag: 'wx' })
    const db = new DatabaseSync(file)
    try {
      db.exec(`PRAGMA synchronous=FULL;
        CREATE TABLE policy (id INTEGER PRIMARY KEY CHECK(id=1), config TEXT NOT NULL) STRICT;
        CREATE TABLE calls (
          id INTEGER PRIMARY KEY, stamp INTEGER NOT NULL, day TEXT NOT NULL,
          person TEXT NOT NULL, network TEXT NOT NULL, charged INTEGER NOT NULL CHECK(charged >=0),
          amount INTEGER, input INTEGER, output INTEGER, cached INTEGER, short INTEGER, extended INTEGER, estimated INTEGER
        ) STRICT;
        CREATE INDEX by_day ON calls(day,person,network);`)
      db.prepare('INSERT INTO policy VALUES(1,?)').run(JSON.stringify(terms))
    } finally {
      db.close()
    }
  }

  constructor(file: string) {
    if (!existsSync(file)) throw paused()
    this.db = new DatabaseSync(file)
    try {
      this.db.exec('PRAGMA busy_timeout=2000; PRAGMA synchronous=FULL; PRAGMA trusted_schema=OFF;')
      if (this.db.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok') throw paused()
      this.policy = plan.parse(
        JSON.parse(String(this.db.prepare('SELECT config FROM policy WHERE id=1').get()?.config)),
      )
    } catch {
      this.db.close()
      throw paused()
    }
  }

  status({ person, network }: Identity, now = Date.now()) {
    if (!person || !network || !Number.isSafeInteger(now)) throw paused()
    const p = this.policy
    const row = this.db
      .prepare(
        `SELECT COUNT(*) AS requests,
       COUNT(*) FILTER (WHERE person=?) AS personal,
       COUNT(*) FILTER (WHERE network=?) AS shared,
       COALESCE(SUM(charged),0) AS total FROM calls WHERE day=?`,
      )
      .get(person, network, utc(now))!
    const overall = this.db
      .prepare('SELECT COALESCE(SUM(charged),0) AS total, COALESCE(MAX(stamp),0) AS last FROM calls')
      .get()!
    const calls = Number(row.personal)
    const reason: Reason | undefined =
      now < p.start ||
      now >= p.end ||
      Number(overall.last) > now + 5000 ||
      Number(overall.total) + hold > p.lifetime
        ? 'ended'
        : calls >= p.visitor
          ? 'daily'
          : Number(row.total) + hold > p.daily ||
              Number(row.requests) >= p.calls ||
              Number(row.shared) >= p.network
            ? 'shared'
            : undefined
    return { calls, limit: p.visitor, reason, paused: !!reason }
  }

  reserve(owner: Identity, clock = Date.now) {
    this.db.exec('BEGIN IMMEDIATE')
    try {
      const now = clock()
      if (this.status(owner, now).paused) throw paused()
      const id = this.db
        .prepare('INSERT INTO calls(stamp,day,person,network,charged) VALUES(?,?,?,?,?)')
        .run(now, utc(now), owner.person, owner.network, hold).lastInsertRowid
      this.db.exec('COMMIT')
      return id
    } catch (e) {
      this.db.exec('ROLLBACK')
      throw e
    }
  }

  settle(id: number | bigint, data: { usage?: unknown; service_tier?: string | null; model?: string }) {
    if (data.service_tier && data.service_tier !== 'default') throw paused()
    if (data.model && data.model !== MODEL && !data.model.startsWith(MODEL + '-')) throw paused()
    const r = priceUsage(data.usage)
    const changed = this.db
      .prepare(
        `UPDATE calls SET charged=?, amount=?, input=?, output=?, cached=?,
      short=?, extended=?, estimated=? WHERE id=? AND amount IS NULL`,
      )
      .run(r.charged, r.amount, r.input, r.output, r.cached, r.short, r.extended, Number(r.estimated), id)
    if (changed.changes !== 1) throw paused()
    return r
  }

  report() {
    return {
      policy: this.policy,
      days: this.db
        .prepare(
          `SELECT day,COUNT(*) AS requests,COUNT(*) FILTER (WHERE amount IS NULL) AS held,
      SUM(input) AS input,SUM(output) AS output,SUM(cached) AS cached,SUM(short) AS short,SUM(extended) AS extended,
      SUM(estimated) AS estimates,SUM(amount) AS amount,SUM(charged) AS charged FROM calls GROUP BY day ORDER BY day`,
        )
        .all(),
    }
  }
}
const pool = process.env.INTERASTRA_METER === 'shared' ? '/limits' : root
const file = join(pool, 'allowance.sqlite')
const marker = join(pool, 'allowance.required')
const stop = join(pool, 'generation.paused')
export const web = hosted && process.env.INTERASTRA_WEB === '1'
const required =
  hosted && (web || !!process.env.INTERASTRA_METER || existsSync(marker) || existsSync(file))
let meter: Allowance | undefined
export function allowance() {
  if (!required) return
  if (existsSync(stop) || !existsSync(file)) throw paused()
  try {
    return (meter ??= new Allowance(file))
  } catch {
    throw paused()
  }
}
// Commands are accepted only at service startup, never in an HTTP request.
export function manageAllowance(command: string, config?: string) {
  if (command === '--init-allowance') {
    const policy = plan.parse(JSON.parse(config ?? ''))
    writeFileSync(marker, 'required\n', { mode: 0o600, flag: 'wx' })
    Allowance.create(file, policy)
  } else if (command !== '--report-allowance') throw Error('Unknown command')
  const ledger = new Allowance(file)
  console.log(JSON.stringify(ledger.report()))
  ledger.db.close()
}
