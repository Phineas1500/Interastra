import { test } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { once } from 'node:events'
import { examples, example, referenceImage } from '../src/web/model.ts'
const root = mkdtempSync(join(tmpdir(), 'interastra-web-'))
Object.assign(process.env, {
  INTERASTRA_HOME: root,
  INTERASTRA_HOSTED: '1',
  INTERASTRA_WEB: '1',
  INTERASTRA_DEMO: '1',
})
const { webService } = await import('../src/hosted/web-server.ts')
const { hold, Allowance } = await import('../src/hosted/allowance.ts')
const { boundedFormat } = await import('../src/companion/media.ts')
const { reserveRequest } = await import('../src/hosted/openai.ts')
const { visitorOrigin } = await import('../src/hosted/library.ts')
const fakeId = 'a'.repeat(32)
const site = 'https://interastra.dev'
const chrome = 'chrome-extension://' + fakeId
const frame =
  'data:image/jpeg;base64,' +
  Buffer.from([255, 216, 255, ...Array(80).fill(5), 255, 217]).toString('base64')
test('comparison transport allows only bounded JPEG data and never remote or active content', () => {
  assert.equal(referenceImage(frame), true)
  for (const value of [
    undefined,
    'file:///private',
    'https://example.org/frame.jpg',
    'javascript:alert(1)',
    frame.replace('jpeg', 'svg+xml'),
    frame + '#',
    frame + 'A'.repeat(1500000),
  ]) {
    assert.equal(referenceImage(value), false)
  }
})
test('operator chooses known sizes before approximate stream sizes', () => {
  const parts = boundedFormat(1000000).split('/')
  assert.match(parts[0], /filesize<850000/)
  assert.match(parts[1], /filesize_approx<850000/)
  assert.ok(!parts.join('').includes('<?'))
})
test('web identity, jobs, quota pause, shares and extension are isolated end to end', async (t) => {
  const now = Date.now()
  Allowance.create(join(root, 'allowance.sqlite'), {
    start: now - 3000,
    end: now + 86400000,
    daily: hold + 1000000,
    lifetime: 2 * hold,
    calls: 10,
    visitor: 1,
    network: 6,
  })
  const ex = examples[0].base
  let delay!: () => void
  const pending = new Promise<void>((ok) => (delay = ok))
  const service = webService(fakeId, root, async (q) => {
    assert.equal(visitorOrigin()?.site, true)
    const r = reserveRequest()!
    await pending
    r.meter.settle(r.id, { usage: { input_tokens: 2000, output_tokens: 500 } })
    return {
      source: 'live',
      mode: 'source',
      at: q.at,
      scene: ex.scene,
      total: ex.duration,
      nativeAudio: true,
      frame,
      key: 'private',
      metrics: { calls: 1, inputTokens: 2000 },
    }
  })
  service.listen(0, '127.0.0.1')
  await once(service, 'listening')
  const addr = service.address()
  if (!addr || typeof addr === 'string') throw Error('bind')
  const url = 'http://127.0.0.1:' + addr.port
  t.after(async () => {
    service.close()
    await once(service, 'close')
    rmSync(root, { recursive: true, force: true })
  })
  async function api(
    op: string,
    body: unknown = {},
    cookie = '',
    origin = site,
    other: Record<string, string> = {},
  ) {
    const r = await fetch(url + '/api/' + op, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-Interastra-Network': '192.0.2.14',
        cookie,
        origin,
        ...other,
      },
      body: JSON.stringify(body),
    })
    const data = (await r.json()) as any
    return { status: r.status, data, cookie: r.headers.get('set-cookie')?.split(';')[0] ?? '' }
  }
  const a = await api('connection')
  const b = await api('connection')
  assert.ok(a.cookie && a.cookie !== b.cookie)
  assert.equal(a.data.limit, 1)
  assert.equal((await api('connection', {}, a.cookie, 'https://fake.example')).status, 403)
  assert.equal((await api('connection', {}, a.cookie, chrome)).status, 400)
  assert.equal(
    (await api('connection', {}, '', chrome, { 'X-Interastra-Device': '0'.repeat(64) })).data.limit,
    1,
  )
  assert.equal((await api('view', {}, '', chrome)).status, 403)
  assert.equal((await api('saved', {}, a.cookie)).status, 403)
  assert.equal(
    (await api('start', { op: 'lesson', id: 'http://localhost', at: 0 }, a.cookie)).status,
    400,
  )
  const raw = { op: 'lesson', at: ex.at, id: ex.id }
  assert.equal((await api('start', raw)).status, 403)
  const {
    data: { job },
  } = await api('start', raw, a.cookie)
  assert.ok(job)
  assert.equal((await api('start', raw, a.cookie)).status, 429)
  assert.equal((await api('poll', { job }, b.cookie)).status, 403)
  assert.equal((await api('cancel', { job }, b.cookie)).status, 403)
  assert.equal((await api('read', { job, ticket: 'invalid' }, a.cookie)).status, 403)
  delay()
  const result = (await api('poll', { job }, a.cookie)).data
  assert.equal(result.state, 'done')
  assert.equal(result.entry.base.scene.title, ex.scene.title)
  assert.equal(result.reference, frame)
  assert.doesNotMatch(JSON.stringify(result.entry), /data:image/)
  assert.doesNotMatch(JSON.stringify(result), /do not serialize|private|inputTokens/)
  assert.equal((await api('connection', {}, a.cookie)).data.reason, 'daily')
  assert.equal((await api('connection', {}, b.cookie)).data.paused, false)
  const {
    data: { code },
  } = await api('share', result.entry, a.cookie)
  assert.ok(code)
  assert.equal((await api('share', { ...result.entry, reference: frame }, a.cookie)).status, 400)
  assert.equal((await api('revoke', { code }, b.cookie)).data.removed, false)
  const shared = (await api('view', { code }, b.cookie)).data
  assert.equal(shared.entry.state.title, ex.scene.title)
  assert.doesNotMatch(JSON.stringify(shared), /data:image|reference|frame":/)
  assert.equal((await api('revoke', { code }, a.cookie)).data.removed, true)
  assert.equal((await api('view', { code })).status, 400)
  await api('cancel', { job }, a.cookie)
  const next = (await api('start', raw, a.cookie)).data
  assert.equal((await api('poll', { job: next.job }, a.cookie)).data.state, 'paused')
  writeFileSync(join(root, 'generation.paused'), '')
  assert.equal((await api('connection', {}, b.cookie)).data.paused, true)
  assert.equal((await api('share', example(examples[1]), b.cookie)).status, 200)
  for (const path of [
    '/site-key',
    '/api-usage.json',
    '/allowance.sqlite',
    '/shared.sqlite',
    '/Interastra.zip',
  ])
    assert.equal((await fetch(url + path)).status, 404)
})
