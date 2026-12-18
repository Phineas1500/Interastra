import test, { after } from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { Readable } from 'node:stream'
import { EventEmitter } from 'node:events'
import {
  mkdirSync,
  mkdtempSync,
  rmSync,
  existsSync,
  readFileSync,
  readdirSync,
  utimesSync,
} from 'node:fs'
import type { Snapshot } from '../src/core/schema.ts'
import { examples } from '../src/client/examples.ts'

function deferred<T>() {
  let resolve!: (v: T) => void
  const promise = new Promise<T>((done) => {
    resolve = done
  })
  return { promise, resolve }
}
const root = mkdtempSync(join(tmpdir(), 'interastra-demo-tests-'))
process.env.INTERASTRA_HOME = root
process.env.INTERASTRA_HOSTED = '1'
process.env.INTERASTRA_DEMO = '1'
const { forVisitor, visitor, library, exampleLink, pruneExamples } =
  await import('../src/hosted/library.ts')
const { settings, save, read, digest, Paused } = await import('../src/companion/process.ts')
const { apiStatus, reserveRequest } = await import('../src/hosted/openai.ts')
const { cacheMoment, sceneHit } = await import('../src/companion/pipeline.ts')
const { preparedMedia } = await import('../src/companion/media.ts')
const { savedScenes } = await import('../src/companion/saved.ts')
const { Scheduler } = await import('../src/companion/jobs.ts')
const { sha, Throttle, matches } = await import('../src/hosted/demo.ts')
const { service } = await import('../src/hosted/server.ts')
const a = 'a'.repeat(64),
  b = 'b'.repeat(64),
  key = 'd'.repeat(64),
  id = 'c'.repeat(32)
const snap: Snapshot = { id: 'example7890', scope: 'moment', at: 21, duration: 120, intent: '' }
const signal = new AbortController().signal
after(() => rmSync(root, { recursive: true, force: true }))

test('every tester needs an individual device and a valid group invitation', () => {
  assert.ok(matches(key, sha(key)))
  assert.ok(!matches('x', sha(key)))
  assert.ok(!matches(key, sha(a)))
  assert.throws(() => library(), /Install/)
  assert.throws(() => forVisitor('../../', () => library()), /Invalid installation/)
  assert.notEqual(forVisitor(a, library), forVisitor(b, library))
})

test('an installation cannot list, guess or overwrite another installation’s experiments', async () => {
  function store(scene: typeof examples.orbit) {
    save(join(library(), 'player-' + snap.id + '.json'), {
      duration: snap.duration,
      audio: true,
      signature: digest(['player', snap.id, snap.duration, true]),
    })
    return cacheMoment(preparedMedia(snap)!, snap, {
      scene,
      at: snap.at,
      source: 'live',
      mode: 'native',
      nativeAudio: true,
      videoReads: [{ start: 20, end: 24, frames: 4, audio: true }],
    })
  }
  const first = forVisitor(a, () => store(examples.orbit))
  await forVisitor(b, async () => {
    assert.equal(sceneHit(snap), undefined)
    const out = await savedScenes({ op: 'list', id: snap.id, offset: 0 }, signal)
    assert.equal(out.items?.length ?? 0, 0)
    await assert.rejects(
      savedScenes({ op: 'open', id: snap.id, key: first, at: snap.at }, signal),
      /no longer available/,
    )
    store(examples.cone)
  })
  for (const [owner, kind] of [
    [a, 'orbit'],
    [b, 'cone'],
    [a, 'orbit'],
  ])
    await forVisitor(owner, async () => {
      assert.equal(sceneHit(snap)?.scene?.kind, kind)
      const saved = await savedScenes({ op: 'list', id: snap.id, offset: 0 }, signal)
      assert.equal(saved.items?.[0]?.scene.kind, kind)
    })
})

test('queued work keeps the correct owner across async completions and cannot cross job leases', async () => {
  const steps: string[] = []
  const gate = deferred<void>()
  const done = deferred<void>()
  const tasks = new Scheduler(async () => {
    const owner = visitor()!
    steps.push(owner)
    if (owner === sha(a)) await gate.promise
    await Promise.resolve()
    assert.equal(visitor(), owner)
    if (owner === sha(b)) done.resolve()
    return { source: 'cached', at: 21, mode: 'native' }
  })
  const http = service(id, sha(key), tasks)
  async function post(path: string, device: string, data: object) {
    const body = Readable.from([Buffer.from(JSON.stringify(data))])
    const req = Object.assign(body, {
      url: path,
      method: 'POST',
      headers: {
        origin: 'chrome-extension://' + id,
        'x-interastra': key,
        'x-interastra-device': device,
        'content-type': 'application/json',
      },
    })
    let status = 0
    const response = deferred<{ status: number; job?: string }>()
    const res = Object.assign(new EventEmitter(), {
      setHeader() {},
      writeHead(n: number) {
        status = n
        return this
      },
      end(s: string) {
        response.resolve({ status, ...JSON.parse(s) })
      },
    })
    http.emit('request', req, res)
    return response.promise
  }
  try {
    assert.equal((await post('/start', '', snap)).status, 403)
    const first = await post('/start', a, snap)
    const same = await post('/start', a, snap)
    const other = await post('/start', b, snap)
    assert.equal(first.status, 200)
    assert.equal(other.status, 200)
    assert.ok(first.job && same.job && other.job)
    assert.equal(tasks.all.size, 2)
    assert.equal(tasks.leases.get(first.job), tasks.leases.get(same.job))
    assert.notEqual(tasks.leases.get(first.job), tasks.leases.get(other.job))
    for (const route of ['/cancel', '/poll', '/read'])
      assert.equal((await post(route, b, { job: first.job })).status, 403)
    assert.equal((await post('/poll', a, { job: first.job })).status, 200)
    gate.resolve()
    await done.promise
    assert.deepEqual(steps, [sha(a), sha(b)])
  } finally {
    gate.resolve()
    http.close()
  }
})

test('requests are reserved per install and across the whole demo, even after midnight and restart', () => {
  const file = join(root, 'api-usage.json')
  settings.installBudget = 2
  settings.budget = 3
  settings.demoBudget = 4
  forVisitor(a, () => {
    reserveRequest()
    reserveRequest()
    assert.equal(apiStatus().reason, 'daily')
    assert.throws(reserveRequest, Paused)
  })
  forVisitor(b, () => {
    assert.equal(apiStatus().calls, 0)
    assert.ok(!('input' in apiStatus()))
    reserveRequest()
    assert.equal(apiStatus().reason, 'shared')
    assert.throws(reserveRequest, Paused)
    save(file, { ...read<object>(file), date: '2024-01-01' })
    assert.equal(apiStatus().calls, 0)
    reserveRequest()
    assert.equal(apiStatus().reason, 'ended')
  })
  forVisitor(a, () => {
    assert.throws(reserveRequest, Paused)
    assert.equal(sceneHit(snap)?.metrics?.calls, 0)
  })
  save(file, { bad: 'ledger' })
  assert.throws(() => forVisitor(b, reserveRequest), Paused)
})
test('a reviewed example only seeds new profiles and retains its original expiration', () => {
  const sample = join(root, 'example')
  mkdirSync(sample)
  const scene = 'scene-' + key + '.json'
  const player = 'player-' + snap.id + '.json'
  const record = { id: snap.id, at: 42, key }
  save(join(sample, 'index.json'), record)
  assert.equal(exampleLink(), undefined)
  save(join(sample, scene), { test: true })
  save(join(sample, player), { test: true })
  save(join(sample, 'private.json'), { secret: true })
  assert.deepEqual(exampleLink(), { id: snap.id, at: 42 })
  const dir = forVisitor(sha('new'), library)
  assert.deepEqual(readdirSync(dir).sort(), [player, scene])
  save(join(dir, scene), { modified: true })
  assert.deepEqual(read(join(forVisitor(sha('new'), library), scene)), { modified: true })
  for (const name of [scene, player, 'index.json', 'private.json'])
    utimesSync(join(sample, name), new Date(0), new Date(0))
  assert.equal(exampleLink(), undefined)
  assert.deepEqual(readdirSync(forVisitor(sha('newer'), library)), [])
  pruneExamples()
  assert.deepEqual(readdirSync(sample), ['private.json'])
})
test('burst throttles are bounded and expire', () => {
  const t = new Throttle()
  assert.equal(t.allow('ip', 1, 10), true)
  assert.equal(t.allow('ip', 1, 11), false)
  assert.equal(t.allow('other', 1, 11), true)
  assert.equal(t.allow('ip', 1, 60010), true)
  for (let i = 0; i < 4200; i++) t.allow(String(i), 1, 60010)
  assert.equal(t.windows.size, 4096)
  assert.ok(t.allow('new', 1, 120020))
})
const path = 'dist/demo'
test(
  'tester extension cannot reach the private API or use its credentials',
  { skip: !existsSync(path + '/manifest.json') },
  () => {
    const manifest = JSON.parse(readFileSync(path + '/manifest.json', 'utf8'))
    assert.equal(manifest.name, 'Interastra · Demo')
    assert.equal(manifest.host_permissions.length, 2)
    assert.ok(/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev\/\*$/.test(manifest.host_permissions[0]))
    assert.equal(manifest.host_permissions[1], 'https://www.youtube.com/*')
    assert.deepEqual(manifest.web_accessible_resources[0].resources, ['index.html'])
    assert.deepEqual(manifest.permissions, ['storage'])
    assert.ok(!manifest.externally_connectable)
    const secrets = ['.interastra/pair.json', '.interastra/oracle/pair.json']
      .filter((x) => existsSync(x))
      .map((x) => JSON.parse(readFileSync(x, 'utf8')).token)
    for (const name of readdirSync(path)) {
      const file = readFileSync(join(path, name))
      for (const value of [
        ...secrets,
        'OPENAI_API_KEY',
        'api.openai.com',
        'sk-proj-',
        '127.0.0.1',
        '.ts.net',
        'Tailscale',
        'auth.openai.com',
        'node:child_process',
      ])
        assert.ok(!file.includes(value), 'Forbidden data in ' + name)
    }
  },
)
