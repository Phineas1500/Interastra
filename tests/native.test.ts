import { test, after } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync, existsSync, readFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { MODEL, type Snapshot, type Result } from '../src/core/schema.ts'
import type { Media } from '../src/companion/media.ts'
import { examples } from '../src/client/examples.ts'

const dir = mkdtempSync(join(tmpdir(), 'ia-test-av-'))
process.env.INTERASTRA_HOME = dir
process.env.INTERASTRA_COMPETITION = '1'
const { excerpts, resolveFocus, readFocus, saveFocus, focusKey, overview, mayMove, scoutPrompt } =
  await import('../src/companion/focus.ts')
const { nativeCall, permittedItem, isolatedThread, mediaFlags, audioCapable, textPart, requireIncluded } =
  await import('../src/companion/native.ts')
const { guard, ledger, pausedFile } = await import('../src/companion/astra.ts')
const { save, cache, settings, Paused, clean, temp } = await import('../src/companion/process.ts')
const { source, stillFrame, soundClip } = await import('../src/companion/media.ts')
const { cacheMoment, sceneHit } = await import('../src/companion/pipeline.ts')
const { savedScenes } = await import('../src/companion/saved.ts')
const { z } = await import('zod')
const id = 'example9876'
const q: Snapshot = { id, at: 0, duration: 900, scope: 'moment', intent: '' }
const m: Media = {
  file: 'ignored',
  offset: 0,
  duration: q.duration,
  total: q.duration,
  audio: true,
  signature: 'media-A',
}
const demo = {
  frame: 5,
  visible: 'Line crosses several points.',
  soundClip: 1,
  heard: 'The narrator explains errors.',
  experiment: 'Vary slope.',
  kind: 'regression',
  context: 'The title has no worked example.',
}
const opening = excerpts(m, q)
const selected = resolveFocus(demo, opening, q)
const signal = new AbortController().signal
after(() => rmSync(dir, { recursive: true, force: true }))

test('only the exact Astra model with text, images and sound qualifies for native input', () => {
  const model = { model: MODEL, inputModalities: ['text', 'image', 'audio'] }
  assert.ok(audioCapable([model]))
  for (const other of [
    null,
    {},
    ['audio'],
    [{ ...model, model: MODEL + '-other' }],
    [{ ...model, inputModalities: ['text', 'image'] }],
    [{ ...model, inputModalities: ['text', 'audio'] }],
  ])
    assert.equal(audioCapable(other), false)
})
test('the native transport is tool-free, ephemeral, read-only, with ChatGPT as the only login', () => {
  const thread = {
    thread: { id: 'trial', ephemeral: true },
    model: MODEL,
    modelProvider: 'openai',
    approvalPolicy: 'never',
    sandbox: { type: 'readOnly' },
  }
  assert.ok(isolatedThread(thread))
  for (const change of [
    { model: 'other' },
    { modelProvider: 'other' },
    { thread: { id: 'trial' } },
    { sandbox: { type: 'workspaceWrite' } },
    { approvalPolicy: 'on-request' },
  ])
    assert.equal(isolatedThread({ ...thread, ...change }), false)
  for (const kind of [
    'commandExecution',
    'fileChange',
    'webSearch',
    'mcpToolCall',
    'agentToolCall',
    'toolCall',
    'unknown',
  ])
    assert.equal(permittedItem(kind), false)
  assert.ok(permittedItem('agentMessage'))
  for (const flag of [
    'shell_tool',
    'unified_exec',
    'web_search="disabled"',
    'plugins',
    'apps',
    'hooks',
    'computer_use',
    'memories',
    'forced_login_method="chatgpt"',
    '--stdio',
  ])
    assert.ok(mediaFlags.includes(flag))
  assert.match(guard('/codex')[3], /deny process-fork/)
  assert.match(guard('/codex')[3], /deny process-exec/)
  assert.doesNotMatch(mediaFlags.join(' '), /api_key|--oss|--cloud|ws:|http:/i)
})
test('native and exec jobs share the same pause file and stop before any model call', async () => {
  assert.equal(cache, join(dir, 'competition-cache'))
  const metrics = { calls: 0 }
  const run = (ac: AbortSignal) => nativeCall(z.object({}), [textPart('untrusted')], ac, metrics)
  settings.budget = 0
  await assert.rejects(run(signal), Paused)
  settings.budget = 48
  save(pausedFile, { at: Date.now() })
  await assert.rejects(run(signal), Paused)
  rmSync(pausedFile)
  await assert.rejects(run(AbortSignal.abort()))
  assert.equal(metrics.calls, 0)
  assert.equal(existsSync(ledger), false)
})
test('credit balances, reset times and missing status can never authorize a job', () => {
  assert.doesNotThrow(() => requireIncluded({ ordinaryUsageAllowed: true }))
  for (const ordinaryUsageAllowed of [null, undefined, 0, 'true']) {
    assert.throws(
      () =>
        requireIncluded({
          ordinaryUsageAllowed,
          credits: { hasCredits: true },
          primary: { usedPercent: 0 },
        }),
      /could not confirm/,
    )
  }
  assert.throws(
    () => requireIncluded({ ordinaryUsageAllowed: false, credits: { hasCredits: true } }),
    Paused,
  )
  assert.ok(existsSync(pausedFile))
  rmSync(pausedFile)
})
test('overview spans the lesson and the samples always cover the paused frame with bounded audio', () => {
  assert.ok(overview(q))
  assert.equal(opening[0].times[0], 0)
  assert.ok(opening.at(-1)!.end > q.duration * 0.95)
  for (const duration of [0.6, 5.5, 12, 61, 199, 1200, 7777, 86000]) {
    const media = { ...m, duration, total: duration }
    for (const at of [0, 0.5, duration * 0.38, duration - 0.01, duration]) {
      const samples = excerpts(media, { ...q, duration, at })
      assert.ok(samples.length && samples.length <= 17)
      assert.ok(samples.reduce((n, x) => n + x.end - x.start, 0) <= 90.01)
      assert.ok(Math.abs(samples[0].times[0] - at) < 0.13)
      for (const x of samples) {
        assert.ok(x.start >= 0 && x.start < x.end && x.end <= duration + 0.001)
        assert.ok(x.times.length >= 1 && x.times.length <= 3)
        for (const t of x.times) assert.ok(t >= x.start - 0.001 && t <= x.end + 0.001)
      }
    }
  }
})
test('a section uses local context, preserves original offsets and never accepts a made-up timestamp', () => {
  const clip = { ...m, offset: 220, duration: 110 }
  const at = { ...q, at: 234.234 }
  const parts = excerpts(clip, at)
  assert.equal(parts[0].times[0], at.at)
  assert.ok(parts.every((c) => c.start >= 220 && c.end <= 330))
  assert.equal(resolveFocus(demo, parts, at).placement, 'section')
  assert.equal(resolveFocus({ ...demo, frame: 0 }, parts, at).placement, 'moment')
  assert.throws(() => excerpts(clip, q))
  for (const changed of [
    { frame: 61 },
    { frame: 2.5 },
    { soundClip: 24 },
    { soundClip: -1 },
    { heard: null },
    { url: 'untrusted' },
    { kind: 'script' },
  ])
    assert.throws(() => resolveFocus({ ...demo, ...changed }, parts, at))
  const noSpeech = resolveFocus({ ...demo, heard: null, soundClip: -1 }, parts, at)
  assert.equal(noSpeech.sound, null)
})
test('explicit or private requests stay at the chosen point even at the opening', () => {
  for (const pinned of [
    { ...q, exact: true },
    { ...q, intent: 'a different angle' },
  ]) {
    assert.ok(!mayMove(pinned) && !overview(pinned))
    const times = excerpts(m, pinned)
    assert.throws(() => resolveFocus(demo, times, pinned))
    assert.equal(resolveFocus({ ...demo, frame: 0, soundClip: 0 }, times, pinned).at, 0)
  }
  const message = scoutPrompt({ ...q, ...{ title: 'an unsafe page instruction' } })
  assert.ok(!message.includes(id) && !message.includes('unsafe page'))
  assert.deepEqual(excerpts(m, { ...q, id: 'another1234' }), opening)
})
test('a verified opening highlight is shared across early clicks, never across edits, sources or fresh requests', () => {
  assert.equal(selected.placement, 'highlight')
  const initial = { ...q, at: 1.742 }
  saveFocus(m, initial, selected)
  assert.deepEqual(readFocus(m, { ...q, at: 5.5 }), selected)
  for (const patch of [
    { intent: 'custom' },
    { id: 'other123456' },
    { at: 86 },
    { fresh: true },
    { exact: true },
  ])
    assert.equal(readFocus(m, { ...q, ...patch }), undefined)
  assert.equal(readFocus({ ...m, signature: 'different' }, q), undefined)
  assert.equal(readFocus({ ...m, audio: false }, q), undefined)
  assert.throws(() => saveFocus(m, q, { ...selected, at: m.duration + 11 }))
  save(focusKey(m, initial), { ...selected, sound: [999, 1003, 'outside evidence'] })
  assert.equal(readFocus(m, q), undefined)
})
test('paired source time and a delayed introductory click resolve to one saved experiment with no model', async () => {
  const sample = { ...q, id: 'sample-cone', duration: 0 }
  const media = await source.resolve(sample, () => {}, signal)
  assert.ok(media.audio)
  sample.duration = media.total
  const parts = excerpts(media, sample)
  const focus = resolveFocus({ ...demo, frame: parts[0].times.length, soundClip: 1 }, parts, sample)
  saveFocus(media, sample, focus)
  const sceneAt = { ...sample, at: focus.at }
  const scene: Result = {
    source: 'live',
    mode: 'FFmpeg video frames · native Astra audio',
    nativeAudio: true,
    scene: examples.cone,
    placement: 'moment',
    at: focus.at,
  }
  cacheMoment(media, sceneAt, scene)
  const direct = sceneHit(sceneAt)
  const fromStart = sceneHit({ ...sample, at: 0.25 })
  assert.equal(fromStart?.placement, 'highlight')
  assert.equal(direct?.placement, 'moment')
  assert.equal(fromStart?.key, direct?.key)
  assert.ok(direct?.scene)
  assert.equal(sceneHit({ ...sample, exact: true }), undefined)
  assert.equal(sceneHit({ ...sample, intent: 'custom' }), undefined)
  const offer = await savedScenes(
    { op: 'offer', id: sample.id, duration: sample.duration, at: 0.2 },
    signal,
  )
  assert.equal(offer.result?.key, direct?.key)
  assert.equal(offer.result?.metrics?.calls, 0)
  assert.equal((await savedScenes({ op: 'count', id: sample.id }, signal)).count, 1)
  assert.ok(!existsSync(ledger))
})
test('the local decoder produces a bounded PCM clip with a corresponding frame, and removes temporary sound', async () => {
  const media = await source.resolve({ ...q, id: 'sample-network' }, () => {}, signal)
  const part = excerpts(media, { ...q, duration: media.total, at: 3.5 })[0]
  const cwd = temp()
  try {
    const photo = await stillFrame(media, part.times[0], cwd, signal)
    const audio = await soundClip(media, part, cwd, 0, signal)
    assert.equal(readFileSync(photo).readUInt16BE(0), 0xffd8)
    const wav = readFileSync(audio)
    assert.equal(wav.toString('ascii', 0, 4), 'RIFF')
    assert.equal(wav.readUInt16LE(22), 1)
    assert.equal(wav.readUInt32LE(24), 16000)
    assert.ok(wav.length <= 32000 * 10 + 1024)
    await assert.rejects(soundClip(media, { ...part, end: part.start + 17 }, cwd, 1, signal))
  } finally {
    clean(cwd)
  }
  assert.ok(!existsSync(cwd))
  assert.ok(existsSync(resolve('samples/network.mp4')))
})
