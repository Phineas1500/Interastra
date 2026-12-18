import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Allowance, priceUsage, hold, type Plan } from '../src/hosted/allowance.ts'

const start = Date.UTC(2026, 11, 18)
const plan: Plan = {
  start,
  end: start + 2 * 86400000,
  daily: hold + 1_000_000,
  lifetime: 2 * hold,
  visitor: 50,
  network: 80,
  calls: 1000,
}
const person = { person: 'a', network: 'net' }
const usage = {
  input_tokens: 10000,
  output_tokens: 500,
  input_tokens_details: {
    cached_tokens: 2000,
    cache_write_tokens: 3000,
    cache_write_tokens_details: { ttl_30m_tokens: 2500, ttl_12h_tokens: 500 },
  },
}

test('standard Astra costs include cache reads, writes, native input and long context', () => {
  assert.deepEqual(priceUsage(usage), {
    amount: 95800,
    charged: 105380,
    input: 10000,
    output: 500,
    cached: 2000,
    short: 2500,
    extended: 500,
    estimated: false,
  })
  assert.equal(priceUsage({ input_tokens: 922000, output_tokens: 6200 }).charged, hold)
  assert.equal(priceUsage({ input_tokens: 272000, output_tokens: 1 }).amount, 5440040)
  assert.equal(priceUsage({ input_tokens: 272001, output_tokens: 1 }).amount, 10880100)
  assert.throws(() => priceUsage({ ...usage, input_tokens: 10 }))
  assert.throws(() => priceUsage({ ...usage, output_tokens: 6201 }))
  assert.throws(() =>
    priceUsage({
      ...usage,
      input_tokens_details: { ...usage.input_tokens_details, cache_write_tokens: 1 },
    }),
  )
})
function setup(t: import('node:test').TestContext, terms = plan) {
  const dir = mkdtempSync(join(tmpdir(), 'interastra-limit-'))
  const file = join(dir, 'ledger')
  t.after(() => rmSync(dir, { recursive: true, force: true }))
  assert.throws(() => new Allowance(file))
  Allowance.create(file, terms)
  assert.throws(() => Allowance.create(file, terms))
  const a = new Allowance(file)
  const b = new Allowance(file)
  t.after(() => {
    a.db.close()
    b.db.close()
  })
  return { a, b }
}
test('reserving is durable across handles and a missing response never refunds the hold', (t) => {
  const { a, b } = setup(t)
  const id = a.reserve(person, () => start)
  assert.equal(b.status(person, start).reason, 'shared')
  assert.throws(() => b.reserve(person, () => start))
  for (const data of [{}, { usage, service_tier: 'priority' }, { usage, model: 'other' }])
    assert.throws(() => a.settle(id, data))
  assert.equal(a.report().days[0].held, 1)
  assert.equal(b.status(person, start + 86400000).paused, false)
  b.reserve(person, () => start + 86400000)
  assert.equal(a.status(person, start + 86400000).reason, 'ended')
})
test('settle exactly once, enforce visitor and network caps plus UTC rollover and stop time', (t) => {
  const { a, b } = setup(t, { ...plan, visitor: 1, network: 2 })
  assert.throws(() => a.reserve(person, () => start - 1))
  const id = a.reserve(person, () => start)
  b.settle(id, { usage, service_tier: 'default' })
  assert.throws(() => b.settle(id, { usage }))
  assert.equal(a.status(person, start).reason, 'daily')
  b.settle(
    b.reserve({ ...person, person: 'b' }, () => start),
    { usage },
  )
  assert.equal(b.status({ ...person, person: 'c' }, start).reason, 'shared')
  assert.equal(a.status({ network: 'other', person: 'c' }, start).paused, false)
  assert.equal(b.status(person, start + 86400000).calls, 0)
  assert.equal(b.status(person, plan.end).reason, 'ended')
  assert.throws(() => a.reserve(person, () => plan.end))
  assert.equal(a.report().days[0].charged, 210760)
  assert.ok(!JSON.stringify(a.report()).includes('"person"'))
})
