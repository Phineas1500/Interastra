import test from 'node:test'
import assert from 'node:assert/strict'
import { writeFileSync, mkdtempSync, rmSync, copyFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { examples } from '../src/client/examples.ts'
import { validateScene, applyChange, validateAnalysis } from '../src/core/validate.ts'
import { videoId, portable, fmt, type Snapshot } from '../src/core/schema.ts'
import { windowAt, localMedia } from '../src/companion/media.ts'
import { allowedUrl, publicIPv4 } from '../src/companion/direct.ts'
import { isChatGPT, modelFlags } from '../src/companion/astra.ts'
import { Scheduler } from '../src/companion/jobs.ts'
import { ideasFrom, suggestionsAt } from '../src/core/suggestions.ts'
test('untrusted JSON and invalid geometry rejected', () => {
  for (const scene of Object.values(examples)) {
    validateScene(scene)
    portable.parse({ format: 'interastra/1', scene, at: 4 })
  }
  const s = examples.cone
  for (const patch of [
    { kind: 'code' },
    { script: 'alert(0)' },
    { data: Array(20000).fill(0) },
    { version: 2 },
    { colors: ['javascript:run'] },
    { camera: { ...s.camera, zoom: Infinity } },
    { marks: [{ type: 'script' }] },
    { layers: ['force'] },
    { layers: ['remote'] },
    { title: 'x'.repeat(1000) },
  ])
    assert.throws(() => validateScene({ ...s, ...patch }))
  for (const bad of [
    { key: 'unknown' },
    { unit: 'm' },
    { step: 0 },
    { max: 1000 },
    { value: NaN },
    { value: -2 },
  ])
    assert.throws(() => validateScene({ ...s, controls: [{ ...s.controls[0], ...bad }, s.controls[1]] }))
  assert.throws(() => validateScene({ ...examples.orbit, data: [1, 1, 2] }))
  assert.throws(() => validateScene({ ...examples.network, data: [] }))
  assert.throws(() => validateScene({ ...examples.cone, kind: 'diagram', marks: [] }))
  assert.throws(() => validateAnalysis({ topic: 'x', concepts: [{ anchor: 10000 }] }, 0, 10, false))
})
test('typed edits preserve original and reject unsupported layers and bounds', () => {
  const s = examples.cone
  const patch = {
    answer: 'Try the boundary.',
    values: [{ key: 'tilt', value: 45 }],
    enable: [],
    disable: [],
  }
  const next = applyChange(s, patch)
  assert.equal(next.controls[0].value, 45)
  assert.equal(s.controls[0].value, 32)
  assert.throws(() => applyChange(s, { ...patch, enable: ['velocity'] }))
  assert.throws(() => applyChange(s, { ...patch, values: [{ key: 'tilt', value: 181 }] }))
})
test('source identity and time windows respect offset and exact source end', () => {
  for (const id of ['../etc/passwd', 'https://localhost', '--plugin-dirs', 'file-' + '.'.repeat(32)])
    assert.equal(videoId.safeParse(id).success, false)
  assert.deepEqual(windowAt(100, 100, 90), [100, 106])
  assert.deepEqual(windowAt(190, 100, 90), [118, 190])
  assert.deepEqual(windowAt(102, 100, 3), [100, 103])
  assert.throws(() => windowAt(99, 100, 90))
  assert.throws(() => windowAt(194, 100, 90))
  assert.equal(fmt(3601), '01:00:01')
})
test('replacing a file invalidates its fingerprint and bad media fails safely', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'interastra-'))
  try {
    const f = join(dir, 'source.mp4')
    copyFileSync('samples/cone.mp4', f)
    const a = await localMedia(f, 20, 0)
    const b = await localMedia(f, 20, 0)
    assert.equal(a.signature, b.signature)
    assert.equal(a.total, 60)
    copyFileSync('samples/orbit.mp4', f)
    assert.notEqual((await localMedia(f, 20, 0)).signature, a.signature)
    writeFileSync(f, '#EXTM3U\nfile:///etc/passwd')
    await assert.rejects(localMedia(f, 0, 0))
  } finally {
    rmSync(dir, { recursive: true })
  }
})
test('private destinations blocked, hosts rechecked, ChatGPT required', () => {
  for (const addr of [
    '127.0.0.1',
    '10.0.0.1',
    '100.64.1.2',
    '192.168.1.3',
    '169.254.169.254',
    '0.0.0.0',
    '::1',
    '::ffff:127.0.0.1',
    '224.1.2.3',
    '198.18.0.1',
  ])
    assert.equal(publicIPv4(addr), false)
  assert.ok(publicIPv4('8.8.8.8'))
  for (const url of [
    'https://127.0.0.1',
    'http://a.example',
    'https://a.example@b.example/',
    'https://a.example:9000',
    'https://a.example.evil/',
  ])
    assert.throws(() => allowedUrl(url, ['a.example']))
  assert.ok(isChatGPT('Logged in using ChatGPT\n'))
  assert.equal(isChatGPT('Logged in with an API key'), false)
  assert.ok(modelFlags.includes('forced_login_method="chatgpt"'))
  assert.ok(modelFlags.includes('shell_tool'))
  assert.equal(modelFlags.includes('--oss'), false)
})
const base: Snapshot = { id: 'abcdefghijk', at: 17, duration: 40, intent: '', scope: 'moment' }
test('the menu only offers relevant ideas from nonprivate analyses', () => {
  const c = {
    id: 'topic',
    start: 10,
    anchor: 15,
    end: 20,
    title: 'A cone',
    objective: 'Tilt the plane',
    visual: { at: 16, detail: 'A private frame description' },
    audio: null,
    observed: [],
    unknowns: [],
    representation: 'cone' as const,
    variables: ['Tilt'],
    suggestions: ['Tilt it', 'Show the ellipse', 'Find a circle'],
  }
  const answer = {
    source: 'cached' as const,
    mode: 'test',
    at: 17,
    analysis: {
      topic: 'Practice',
      concepts: [c, { ...c, start: 23, anchor: 25, end: 29, suggestions: ['Change its height'] }],
    },
  }
  const ideas = ideasFrom(base, answer)
  assert.deepEqual(Object.keys(ideas[0]), ['start', 'end', 'anchor', 'suggestions'])
  assert.deepEqual(suggestionsAt(ideas, 17, false), c.suggestions)
  assert.deepEqual(suggestionsAt(ideas, 25, false), ['Change its height'])
  assert.deepEqual(suggestionsAt(ideas, 8, false), [])
  assert.deepEqual(suggestionsAt(ideas, 25, true), ['Change its height', 'Tilt it', 'Show the ellipse'])
  assert.deepEqual(ideasFrom({ ...base, intent: 'a private question' }, answer), [])
  assert.deepEqual(ideasFrom(base, { ...answer, source: 'imported' }), [])
})
test('visual and audio citations must correspond to media actually supplied', () => {
  const evidence = {
    times: [10, 17.83],
    transcript: [[13, 14, 'The orbit is circular.']] as [number, number, string][],
  }
  const check = (visual: number, audio: number) =>
    validateAnalysis(
      {
        topic: 'Orbit',
        concepts: [
          {
            id: 'circle',
            start: 10,
            anchor: 17.83,
            end: 19,
            title: 'Shape',
            objective: 'Compare orbits.',
            visual: { at: visual, detail: 'A circular orbit.' },
            audio: { at: audio, detail: 'Circle' },
            observed: [],
            unknowns: [],
            representation: 'orbit',
            variables: ['Speed'],
            suggestions: [],
          },
        ],
      },
      10,
      19,
      true,
      evidence,
    )
  assert.ok(check(17.8, 13.6))
  assert.throws(() => check(11, 13.6), /supplied frame/)
  assert.throws(() => check(17.83, 15), /transcript segment/)
})
test('jobs share work, use separate leases, only cancel on last release', async () => {
  let calls = 0,
    signal: AbortSignal | undefined
  const queue = new Scheduler(async (_req, s) => {
    calls++
    signal = s
    return new Promise((_, reject) => s.addEventListener('abort', () => reject(Error())))
  })
  const a = queue.start(base),
    b = queue.start(base)
  assert.equal(calls, 1)
  assert.notEqual(a.job, b.job)
  queue.cancel(a.job)
  assert.equal(signal!.aborted, false)
  assert.throws(() => queue.get(a.job))
  queue.cancel(b.job)
  assert.equal(signal!.aborted, true)
})
test('queued foreground beats background and distinct requests remain separate', async () => {
  const sequence: number[] = []
  const queue = new Scheduler(async (req) => {
    sequence.push(req.at)
    return { source: 'live', mode: 'test', at: req.at }
  })
  const job = queue.start(base)
  queue.start({ ...base, scope: 'index', at: 3 })
  queue.start({ ...base, at: 18 })
  await new Promise(setImmediate)
  assert.deepEqual(sequence, [17, 18, 3])
  assert.equal(queue.get(job.job).result?.at, 17)
})
