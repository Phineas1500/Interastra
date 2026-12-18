import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { copyFileSync, existsSync, mkdtempSync, rmSync, utimesSync, writeFileSync } from 'node:fs'
import { examples } from '../src/client/examples.ts'
import { savedRequest, type Snapshot, type Result } from '../src/core/schema.ts'

const home = mkdtempSync(join(tmpdir(), 'interastra-history-'))
process.env.INTERASTRA_HOME = home
const { cache, settings, read, save } = await import('../src/companion/process.ts')
const { ledger, pausedFile } = await import('../src/companion/astra.ts')
const { source } = await import('../src/companion/media.ts')
const { cacheMoment, sceneHit } = await import('../src/companion/pipeline.ts')
const { savedScenes, nearbySeconds } = await import('../src/companion/saved.ts')
const lesson = join(home, 'lesson.mp4')
const id = 'lesson-0001',
  other = 'lesson-0002'
const req: Snapshot = { id, scope: 'moment', duration: 220, at: 195, intent: '' }
const signal = new AbortController().signal
const sourceResult: Result = {
  source: 'live',
  at: req.at,
  scene: examples.orbit,
  mode: 'test',
  metrics: { calls: 1, totalMs: 9000 },
}
const list = (key = id, offset = 0) => savedScenes({ op: 'list', id: key, offset }, signal)
const offer = (at: number) => savedScenes({ op: 'offer', id, at }, signal)
const path = (key: string) => join(cache, 'scene-' + key + '.json')
async function add(at: number, patch: Partial<Snapshot> = {}) {
  const request = { ...req, at, ...patch }
  const media = await source.resolve(request, () => {}, signal)
  cacheMoment(media, request, { ...sourceResult, at })
  const result = sceneHit(request)
  assert.ok(result?.key)
  return result.key
}
function legacy(key: string) {
  const file = path(key)
  const scene = read<Result & { history?: unknown }>(file)!
  delete scene.history
  save(file, scene)
}
test.before(() => {
  settings.budget = 0
  settings.sources = { [id]: { path: lesson, offset: 180 }, [other]: { path: lesson, offset: 180 } }
  copyFileSync('samples/orbit.mp4', lesson)
  save(pausedFile, { at: Date.now() })
})

test('read-only requests cannot carry an intent, URL, path or rebuild flag', () => {
  for (const data of [
    { id, op: 'offer', at: 195, intent: 'private' },
    { id, op: 'open', at: 195, key: '../file' },
    { id, op: 'open', at: 195, key: 'a'.repeat(64), fresh: true },
    { id, op: 'list', offset: -1 },
    { id: 'https://example.org', op: 'count' },
    { id, op: 'start', at: 195 },
  ])
    assert.equal(savedRequest.safeParse(data).success, false)
})

test('older cached scenes remain discoverable, with requests and other videos isolated', async () => {
  const key = await add(195)
  legacy(key)
  await add(192.35)
  await add(198, { id: other })
  await add(197, { intent: 'private prompt' })
  legacy(await add(194, { intent: 'old private prompt' }))
  writeFileSync(path('f'.repeat(64)), '{"at":')
  const q = await list()
  assert.equal(q.count, 2)
  assert.deepEqual(
    q.items!.map((s) => s.at),
    [192.35, 195],
  )
  assert.deepEqual(Object.keys(q.items![0]).sort(), ['at', 'key', 'scene'])
  assert.deepEqual(await savedScenes({ op: 'count', id }, signal), { count: 2 })
  assert.deepEqual(
    (await list(other)).items!.map((s) => s.at),
    [198],
  )
  assert.deepEqual((await list('no-saved-01')).items, [])
  await assert.rejects(savedScenes({ op: 'open', id: other, at: 195, key }, signal), /no longer/)
  await assert.rejects(savedScenes({ op: 'open', id, at: 192.35, key }, signal), /no longer/)
  assert.ok(!existsSync(ledger))
})

test('exact and cache-only opens bypass a quota pause, nearby choices are bounded and never automatic', async () => {
  const exact = await offer(195)
  assert.equal(exact.result?.at, 195)
  assert.equal(exact.result?.source, 'cached')
  assert.equal(exact.result?.metrics?.calls, 0)
  const near = await offer(196)
  assert.equal(near.result, undefined)
  assert.equal(near.items?.[0].at, 195)
  assert.equal((await offer(191)).items?.[0].at, 192.35)
  assert.equal((await offer(195 + nearbySeconds)).items?.[0].at, 195)
  assert.deepEqual((await offer(195 + nearbySeconds + 0.1)).items, [])
  const active = await savedScenes({ op: 'open', id, at: 195, key: near.items![0].key }, signal)
  assert.equal(active.result?.metrics?.calls, 0)
  assert.equal(active.result?.key, exact.result?.key)
  assert.equal(active.result?.at, 195)
  assert.ok(existsSync(pausedFile))
  assert.ok(!existsSync(ledger))
})

test('a selected concept can be reopened without colliding with the default scene', async () => {
  const selected = {
    id: 'orbit',
    start: 181,
    anchor: 195,
    end: 202,
    title: 'Orbit',
    objective: 'Try it',
    visual: { at: 195, detail: 'Two arcs' },
    audio: null,
    observed: [],
    unknowns: [],
    representation: 'orbit' as const,
    variables: ['Speed'],
    suggestions: [],
  }
  const key = await add(195, { selected })
  const selectedHit = await savedScenes({ op: 'open', id, key, at: 195 }, signal)
  assert.deepEqual(selectedHit.selected, selected)
  assert.notEqual((await offer(195)).result?.key, key)
  assert.equal((await list()).count, 3)
})

test('paging, corrupt entries, expiry, removal and a changed source cannot trigger regeneration', async () => {
  for (let i = 0; i < 9; i++) await add(180 + i)
  const first = await list()
  const second = await list(id, first.items!.length)
  assert.equal(first.count, 12)
  assert.equal(first.items!.length, 8)
  assert.equal(second.items!.length, 4)
  assert.equal(new Set([...first.items!, ...second.items!].map((s) => s.key)).size, 12)
  const stale = first.items![0]
  const corrupt = first.items![1]
  const deleted = first.items![2]
  const yesterday = new Date(Date.now() - 10 * 86400000)
  utimesSync(path(stale.key), yesterday, yesterday)
  save(path(corrupt.key), { ...sourceResult, scene: { invalid: true }, key: corrupt.key, at: corrupt.at })
  rmSync(path(deleted.key))
  for (const { at, key } of [stale, corrupt, deleted])
    await assert.rejects(savedScenes({ op: 'open', id, at, key }, signal), /no longer/)
  assert.equal((await list()).count, 9)
  copyFileSync('samples/cone.mp4', lesson)
  assert.equal((await list()).count, 0)
  assert.equal((await offer(195)).result, undefined)
  assert.ok(!existsSync(ledger))
})
test.after(() => rmSync(home, { recursive: true, force: true }))
