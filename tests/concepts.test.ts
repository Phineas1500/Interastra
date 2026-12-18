import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { copyFileSync, existsSync, mkdtempSync, rmSync, utimesSync } from 'node:fs'
import { examples } from '../src/client/examples.ts'
import { savedRequest, type Concept, type Snapshot } from '../src/core/schema.ts'

const home = mkdtempSync(join(tmpdir(), 'interastra-concepts-'))
process.env.INTERASTRA_HOME = home
const { settings, save } = await import('../src/companion/process.ts')
const { ledger, pausedFile } = await import('../src/companion/astra.ts')
const { source } = await import('../src/companion/media.ts')
const { cacheMoment, indexChunks, sceneHit } = await import('../src/companion/pipeline.ts')
const { savedScenes } = await import('../src/companion/saved.ts')
const signal = new AbortController().signal
const part = (id: string, title: string, start: number, anchor: number, end: number): Concept => ({
  id,
  title,
  start,
  anchor,
  end,
  objective: 'Explain ' + title,
  representation: 'orbit',
  visual: { at: anchor, detail: 'An orbital diagram' },
  audio: null,
  observed: [],
  unknowns: [],
  variables: ['Speed'],
  suggestions: [],
})
const arcs = part('areas-swept', 'Area swept over time', 100, 118, 118.6)
const speed = part('launch-speed', 'Changing launch speed', 120, 124, 124.6)
const setup = async (id: string) => {
  const file = join(home, id + '.mp4')
  copyFileSync('samples/orbit.mp4', file)
  settings.sources![id] = { path: file, offset: 100 }
  const base: Snapshot = { id, at: 118, duration: 140, intent: '', scope: 'moment' }
  const media = await source.resolve(base, () => {}, signal)
  const add = (at: number, concepts: Concept[], patch: Partial<Snapshot> = {}) => {
    const req = { ...base, at, ...patch }
    cacheMoment(media, req, {
      source: 'live',
      at,
      mode: 'test',
      scene: examples.orbit,
      analysis: { topic: 'Orbit', concepts },
    })
    return sceneHit(req)!.key!
  }
  const index = (concepts: Concept[], intent = '') => {
    const [{ file }] = [...indexChunks(media, id, intent)]
    save(file, { topic: 'Orbit', concepts })
    return file
  }
  return {
    add,
    index,
    file,
    list: () => savedScenes({ op: 'list', id, offset: 0 }, signal),
    offer: (at: number, selected?: Concept) => savedScenes({ op: 'offer', id, at, selected }, signal),
    versions: (key: string, offset = 0) => savedScenes({ op: 'versions', id, key, offset }, signal),
    open: (key: string, at: number) => savedScenes({ op: 'open', id, key, at }, signal),
    count: () => savedScenes({ op: 'count', id }, signal),
  }
}
test.before(() => {
  settings.sources = {}
  settings.budget = 0
  save(pausedFile, { at: Date.now() })
})
test.after(() => {
  assert.ok(!existsSync(ledger))
  assert.ok(existsSync(pausedFile))
  rmSync(home, { recursive: true, force: true })
})

test('one concept keeps each timestamp and returns the closest version outside ten seconds', async () => {
  const q = await setup('chapter-001')
  const first = q.add(118, [arcs])
  const second = q.add(121, [{ ...arcs, anchor: 121, end: 121.6, title: 'Area swept over time!' }])
  const separate = q.add(124, [speed])
  assert.deepEqual(await q.count(), { count: 2 })
  const list = await q.list()
  assert.equal(list.items!.length, 2)
  assert.deepEqual(list.items![0].group, { title: arcs.title, count: 2, first: 118, last: 121 })
  assert.equal(list.items![1].key, separate)
  assert.equal(list.items![1].group, undefined)
  const versions = await q.versions(second)
  assert.deepEqual(
    versions.items!.map((x) => x.key),
    [first, second],
  )
  for (const v of versions.items!) {
    assert.equal((await q.open(v.key, v.at)).result?.metrics?.calls, 0)
    assert.equal((await q.offer(v.at)).result?.key, v.key)
  }
  const earlier = await q.offer(101)
  assert.equal(earlier.match, 'concept')
  assert.equal(earlier.items?.[0].key, first)
  assert.equal(earlier.result, undefined)
  assert.equal((await q.offer(120.8)).items?.[0].key, second)
  assert.equal((await q.offer(130)).match, 'nearby')
  assert.deepEqual((await q.offer(136)).items, [])
})

test('only unexpired, public, source-bound indexes can extend the match past a saved moment', async () => {
  const q = await setup('chapter-002')
  const key = q.add(118, [arcs])
  const chapter = { ...arcs, end: 139 }
  q.index([chapter], 'private question')
  assert.deepEqual((await q.offer(135)).items, [])
  q.index([{ ...chapter, end: 160 }])
  assert.deepEqual((await q.offer(135)).items, [])
  const path = q.index([chapter])
  const found = await q.offer(135)
  assert.equal(found.match, 'concept')
  assert.equal(found.items?.[0].key, key)
  const old = new Date(Date.now() - 10 * 86400000)
  utimesSync(path, old, old)
  assert.deepEqual((await q.offer(135)).items, [])
  q.index([chapter])
  copyFileSync('samples/cone.mp4', q.file)
  assert.equal((await q.list()).count, 0)
  await assert.rejects(q.versions(key), /no longer/)
})

test('a prepared boundary beats a closer timestamp, even when the index suggests a different solver', async () => {
  const q = await setup('chapter-003')
  const a = q.add(118, [arcs])
  const b = q.add(124, [speed])
  const second = {
    ...speed,
    id: 'velocity-vector',
    title: 'Changing the vector',
    representation: 'diagram' as const,
    end: 139,
  }
  q.index([{ ...arcs, end: 120 }, second])
  assert.equal((await q.offer(119.95)).items?.[0].key, a)
  assert.equal((await q.offer(120)).items?.[0].key, b)
  assert.equal((await q.offer(135)).items?.[0].key, b)
  assert.equal((await q.offer(124, second)).items?.[0].key, b)
  assert.equal((await q.offer(124, second)).result, undefined)
  assert.deepEqual(
    (await q.offer(124, { ...arcs, anchor: 124, end: 125 })).items?.map((x) => x.key),
    [a],
  )
  await assert.rejects(q.offer(122, second), /Invalid concept time/)
  assert.equal((await q.count()).count, 2)
})

test('an explicit variation stays grouped despite a different title, even when it precedes its parent', async () => {
  const q = await setup('chapter-004')
  const original = q.add(118, [arcs])
  const version = q.add(104, [part('sweeps', 'Two sectors', 100, 104, 104.6)], {
    versionOf: original,
    exact: true,
  })
  assert.equal((await q.count()).count, 1)
  assert.equal((await q.versions(version)).count, 2)
  assert.equal((await q.offer(104)).result?.key, version)
  assert.equal((await q.offer(118)).result?.key, original)
  const privateKey = q.add(127, [speed], { intent: 'private', versionOf: original, exact: true })
  await assert.rejects(q.versions(privateKey), /no longer/)
  const another = await setup('chapter-005')
  another.add(124, [speed], { versionOf: original, exact: true })
  assert.equal((await another.list()).items?.[0].group, undefined)
  await assert.rejects(another.versions(original), /no longer/)
})

test('secondary observations do not turn an unsaved topic into a saved one', async () => {
  const q = await setup('chapter-006')
  q.add(124, [speed, arcs])
  assert.deepEqual((await q.offer(102)).items, [])
  const first = q.add(119, [{ ...arcs, anchor: 119, start: 117, end: 119.6 }])
  assert.equal((await q.offer(102)).items?.[0].key, first)
  assert.equal((await q.count()).count, 2)
  const other = part('different', 'Different', 110, 118, 119)
  assert.deepEqual((await q.offer(118, other)).items, [])
})

test('versions page independently, with strict keys and no silent loss', async () => {
  const id = 'chapter-007'
  const q = await setup(id)
  const keys = Array.from({ length: 11 }, (_, i) => q.add(103 + i, [{ ...arcs, anchor: 103 + i }]))
  q.add(124, [speed])
  assert.equal((await q.list()).count, 2)
  const a = await q.versions(keys[0]),
    b = await q.versions(keys[0], 8)
  assert.equal(a.count, 11)
  assert.equal(a.items!.length, 8)
  assert.equal(b.items!.length, 3)
  assert.deepEqual(
    [...a.items!, ...b.items!].map((x) => x.key),
    keys,
  )
  for (const patch of [{ key: '../x' }, { intent: 'hidden' }, { offset: -1 }, { fresh: true }])
    assert.equal(
      savedRequest.safeParse({ op: 'versions', id, key: keys[0], offset: 0, ...patch }).success,
      false,
    )
})
