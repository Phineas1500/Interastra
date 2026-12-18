import test from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { mkdtempSync, rmSync, existsSync, copyFileSync } from 'node:fs'
import { join } from 'node:path'
import { setTimeout as pause } from 'node:timers/promises'
import type { Snapshot, Result } from '../src/core/schema.ts'
import { examples } from '../src/client/examples.ts'
const home = mkdtempSync(join(tmpdir(), 'interastra-match-'))
process.env.INTERASTRA_HOME = home
const { settings } = await import('../src/companion/process.ts')
const { ledger } = await import('../src/companion/astra.ts')
const { cacheMoment, sceneHit, nearbyHit, pipeline } = await import('../src/companion/pipeline.ts')
const { source } = await import('../src/companion/media.ts')
const { Scheduler } = await import('../src/companion/jobs.ts')
const { savedScenes } = await import('../src/companion/saved.ts')
const lesson = join(home, 'cut.mp4')
const req: Snapshot = { id: 'test-moment', at: 1.24, duration: 3, scope: 'moment', intent: '' }
const signal = new AbortController().signal
const result: Result = { at: req.at, mode: 'test', source: 'example', scene: examples.orbit }

test.before(async () => {
  settings.budget = 0
  settings.sources = { [req.id]: { path: lesson, offset: 0 } }
  // A scene cut within the same second, without a network or any live jobs.
  execFileSync('ffmpeg', [
    '-v',
    'error',
    '-f',
    'lavfi',
    '-i',
    'color=c=blue:s=320x180:r=30:d=3',
    '-vf',
    "drawbox=w=iw:h=ih:c=white:t=fill:enable='gte(t,1.5)'",
    '-c:v',
    'libx264',
    lesson,
  ])
  const src = await source.resolve(req, () => {}, signal)
  cacheMoment(src, req, result)
})

test('fractional first clicks can be reused only when the source frame matches', async () => {
  assert.equal(sceneHit(req)?.scene?.kind, 'orbit')
  const repeat = await nearbyHit({ ...req, at: 1.32 }, signal)
  assert.equal(repeat?.source, 'cached')
  assert.equal(repeat?.metrics?.calls, 0)
  assert.equal((await nearbyHit({ ...req, at: 1 }, signal))?.scene?.kind, 'orbit')
  for (const patch of [
    { at: 1.8 },
    { at: 2.1 },
    { at: 1.3, intent: 'my custom angle' },
    { at: 1.3, fresh: true },
    { at: 1.3, exact: true },
  ])
    assert.equal(await nearbyHit({ ...req, ...patch }, signal), undefined)
  assert.equal(sceneHit({ ...req, intent: 'my custom angle' }), undefined)
  assert.ok(!existsSync(ledger))
})

test('the chooser reuses a verified frame but asks for a cut inside the same second', async () => {
  const check = (at: number) => savedScenes({ op: 'offer', id: req.id, at }, signal)
  const match = await check(1.32)
  assert.equal(match.result?.metrics?.calls, 0)
  assert.equal(match.result?.at, req.at)
  assert.equal(match.items, undefined)
  const cut = await check(1.8)
  assert.equal(cut.result, undefined)
  assert.equal(cut.items?.[0].at, req.at)
  assert.ok(!existsSync(ledger))
})

test('a cached frame bypasses a busy queue, a different frame waits its turn', async () => {
  const queue = new Scheduler(
    async (_req, signal) =>
      new Promise((_, reject) => {
        signal.addEventListener('abort', () => reject(Error('end test')))
      }),
  )
  const busy = queue.start({ ...req, scope: 'index' })
  queue.execute = pipeline
  const waitProbe = async () => {
    for (let n = 0; n < 200 && queue.comparing; n++) await pause(10)
    assert.ok(!queue.comparing)
  }
  const match = queue.start({ ...req, at: 1.35 })
  await waitProbe()
  assert.equal(queue.get(match.job).result?.source, 'cached')
  const diff = queue.start({ ...req, at: 1.92 })
  await waitProbe()
  assert.equal(queue.get(diff.job).state, 'working')
  assert.equal(queue.get(busy.job).state, 'working')
  queue.cancel(diff.job)
  queue.cancel(match.job)
  queue.cancel(busy.job)
  assert.ok(!existsSync(ledger))
})
test('fractional cache entries do not survive replacing the original file', async () => {
  copyFileSync('samples/orbit.mp4', lesson)
  assert.equal(sceneHit(req), undefined)
  assert.equal(await nearbyHit({ ...req, at: 1.3 }, signal), undefined)
})
test.after(() => rmSync(home, { force: true, recursive: true }))
