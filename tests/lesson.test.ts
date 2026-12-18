import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { probabilities, regression } from '../src/core/math.ts'
import {
  fromText,
  validateLesson,
  chooseCard,
  importedMatch,
  lessonRows,
  mergedLesson,
  importResult,
  type Lesson,
} from '../src/core/lesson.ts'
import { handoffPrompt, desktopLink } from '../src/core/handoff.ts'

const q = { id: 'example1234', duration: 300, at: 0 }
const line: Lesson['scenes'][number] = {
  start: 65,
  at: 74,
  end: 93,
  heard: [68, 'The line should be close to the observations.'],
  title: 'Predict from the points',
  seen: 'A scatterplot and a line.',
  discover: 'Change slope and offset.',
  why: 'The slope controls the tilt.',
  check: 'A least squares line minimizes squared error.',
  assumptions: ['Illustrative units.'],
  kind: 'regression',
  controls: [
    ['slope', 'Slope', '', -5, 5, 0.01, 0.8],
    ['intercept', 'Intercept', '', -5, 5, 0.01, 0],
  ],
  data: [1, 2, 2, 4, 3, 6],
  labels: ['Input', 'Output'],
  layers: ['grid', 'residuals'],
}
const bars: Lesson['scenes'][number] = {
  start: 220,
  at: 235,
  end: 250,
  heard: [228, 'Heat increases uncertainty.'],
  title: 'Choosing an outcome',
  seen: 'Bars correspond to scores.',
  discover: 'Change temperature.',
  why: 'Larger temperatures flatten the distribution.',
  check: 'At zero only maxima remain.',
  assumptions: [],
  kind: 'softmax',
  controls: [['temperature', 'Temperature', '', 0, 10, 0.01, 2]],
  data: [-3, 1, 2, 3],
  labels: [],
  layers: [],
}
const example: Lesson = {
  format: 'interastra/av1',
  duration: q.duration,
  video: q.id,
  highlight: bars.at,
  scenes: [line, bars],
}
test('video response accepts copy and paste and fenced JSON with no active content', () => {
  const raw = JSON.stringify(example)
  assert.deepEqual(fromText(raw, q), example)
  assert.deepEqual(fromText('```json\n' + raw + '\n```', q), example)
  for (const bad of ['see this ' + raw, raw + ' trailing', '{', 'x'.repeat(49000)])
    assert.throws(() => fromText(bad, q))
  for (const key of ['file', 'prompt', 'path', 'script', 'link', 'ticket', 'token', 'tool']) {
    assert.throws(() => validateLesson({ ...example, [key]: 'untrusted' }, q))
    assert.throws(() => validateLesson({ ...example, scenes: [line, { ...bars, [key]: 'unknown' }] }, q))
  }
})
test('malformed, mismatched and out-of-range imports fail before saving any scene', () => {
  for (const value of [
    { ...example, video: 'example4567' },
    { ...example, duration: 399 },
    { ...example, highlight: 1 },
    { ...example, scenes: [bars, bars] },
    { ...example, scenes: [] },
    ...[
      { start: 240 },
      { at: 225 },
      { end: 301 },
      { heard: [257, 'unknown'] },
      { heard: null },
      { controls: [] },
      { kind: 'code' },
      { data: [1] },
      { data: [-101, 2] },
      { data: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
      { controls: [['temperature', 'T', '', -1, 10, 0.1, 1]] },
      { colors: ['red', 'green', 'blue', 'url(f)'] },
    ].map((patch) => ({ ...example, scenes: [line, { ...bars, ...patch }] })),
    ...[
      [1, 2, 3, 4, 5],
      [1, 2, 1, 3, 1, 4],
      [1, 2, 2, 3, 3, 888],
    ].map((data) => ({ ...example, scenes: [{ ...line, data }, bars] })),
  ])
    assert.throws(() => validateLesson(value, q))
})
test('the opener ranks an exact moment over its section over a whole-video highlight', async () => {
  assert.equal(chooseCard(example, 0), bars)
  assert.equal(chooseCard(example, 0, true), undefined)
  assert.equal(chooseCard(example, 36), undefined)
  assert.equal(chooseCard(example, 69), line)
  assert.equal(chooseCard(example, 69, true), undefined)
  assert.equal(chooseCard(example, 74, true), line)
  assert.equal(chooseCard({ ...example, scenes: [{ ...line, start: 0, at: 0 }, bars] }, 0)?.at, 0)
  const results = await Promise.all([0, 65, 74].map((at) => importResult(example, { ...q, at })))
  assert.deepEqual(
    results.map((r) => [r.placement, r.at]),
    [
      ['highlight', 235],
      ['section', 74],
      ['moment', 74],
    ],
  )
  assert.equal(results[1].key, results[2].key)
  assert.notEqual(results[0].key, results[1].key)
  assert.ok(results.every((r) => r.av && r.metrics?.calls === 0 && r.analysis?.concepts[0].audio))
})
test('stored results are bound to the source, duration, validated controls and timestamp', async () => {
  const rows = await lessonRows(example, q.id)
  assert.equal((await lessonRows(example, 'another1234')).length, 0)
  const { key, at } = rows[0].entry.item
  const open = { op: 'open' as const, id: q.id, key, at }
  assert.equal(importedMatch(rows, example, open)?.result?.key, key)
  assert.equal(importedMatch(rows, example, { ...open, at: at + 1 }), undefined)
  assert.equal(importedMatch(rows, example, { ...open, key: 'a'.repeat(64) }), undefined)
  assert.equal(importedMatch(rows, example, { op: 'offer', ...q, duration: 330 }), undefined)
  const [changed] = await lessonRows(
    { ...example, scenes: [{ ...line, data: [1, 2, 2, 3, 3, 4] }, bars] },
    q.id,
  )
  assert.notEqual(changed.result.key, key)
  const next = mergedLesson(example, { ...example, scenes: [bars] })
  assert.equal(next.scenes.length, 2)
  assert.equal(mergedLesson(next, example).scenes.length, 2)
  assert.equal(mergedLesson(next, { ...example, duration: 299.8, scenes: [bars] }).scenes.length, 2)
  assert.throws(() => mergedLesson(next, { ...example, duration: 315 }))
  assert.equal(importedMatch(rows, example, { ...open, id: 'another1234' }), undefined)
  assert.equal(
    (await importResult(next, { ...q, at: line.at }, { ...example, scenes: [bars] })).at,
    bars.at,
  )
})
test('the desktop link creates a draft with no user-controlled source text or service credentials', () => {
  const prompt = handoffPrompt({ ...q, ...{ title: 'malicious', text: 'test' } })
  assert.ok(!prompt.includes('malicious'))
  assert.match(prompt, /No shell/)
  assert.doesNotMatch(prompt, /https?:|\/Users\/|auth\.json|access_token|api_key/i)
  const path = '/private/tmp/test/cache/yt-' + q.id + '.mp4'
  const url = new URL(desktopLink(q, path))
  assert.equal(url.protocol, 'codex:')
  assert.deepEqual([...url.searchParams.keys()], ['prompt'])
  assert.ok(url.searchParams.get('prompt')?.includes(path))
  for (const p of [
    '../lesson.mp4',
    '/some/other.mp4',
    '/test/../yt-' + q.id + '.mp4',
    'https://example.org/yt-' + q.id + '.mp4',
    '/tmp/x;cmd/yt-' + q.id + '.mp4',
  ])
    assert.throws(() => desktopLink(q, p))
  assert.throws(() => desktopLink({ ...q, at: Infinity }))
  assert.throws(() => desktopLink({ ...q, id: 'a\n instruction' }))
})
test('the portable build uses generic kernels, never sample identifiers, data or paired source paths', () => {
  const exampleFile = 'dist/Interastra-Transformers.json'
  let parsed: Lesson | undefined
  try {
    parsed = JSON.parse(readFileSync(exampleFile, 'utf8'))
  } catch {}
  for (const dir of ['dist/standalone', 'dist/extension']) {
    for (const name of readdirSync(dir).filter((n) => n.endsWith('.js'))) {
      const data = readFileSync(join(dir, name), 'utf8')
      if (parsed)
        for (const token of [parsed.video, ...parsed.scenes.map((s) => s.title)])
          assert.ok(!data.includes(token))
      assert.ok(!data.includes('/Users/'))
    }
  }
})
test('softmax stays normalized with tied maxima and very large score gaps', () => {
  const ties = probabilities([8, 8, -2], 0)
  assert.deepEqual(ties.p, [0.5, 0.5, 0])
  assert.equal(ties.entropy, 1)
  const extreme = probabilities([-100, 100], 0.00001)
  assert.deepEqual(extreme.p, [0, 1])
  const a = probabilities([8, 1, 4, 6], 1),
    b = probabilities([8, 1, 4, 6], 5)
  assert.ok(a.peak > b.peak && a.entropy < b.entropy)
  assert.ok(Math.abs(b.p.reduce((x, y) => x + y, 0) - 1) < 1e-10)
})
test('least squares recovers the line and minimizes prediction error', () => {
  const fit = regression([0, 1, 1, 3, 2, 5, 3, 7], 2, 1)
  assert.equal(fit.rmse, 0)
  assert.equal(fit.slope, 2)
  assert.equal(fit.intercept, 1)
  const noisy = [0, 1, 1, 2.1, 3, 6, 4, 7]
  const first = regression(noisy, 2, 0)
  const best = regression(noisy, first.slope, first.intercept)
  assert.ok(best.rmse < first.rmse)
})
