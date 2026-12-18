import { after, test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { createHash } from 'node:crypto'
import type { Response as ApiResponse, ResponseVideoReadCall } from 'openai/resources/responses/responses'
import { examples } from '../src/client/examples.ts'
import { change, MODEL, moment, type Snapshot, type Result } from '../src/core/schema.ts'
import { validStep, type ReadStep } from '../src/core/playback.ts'

const dir = mkdtempSync(join(tmpdir(), 'interastra-cloud-'))
process.env.INTERASTRA_HOME = dir
process.env.INTERASTRA_HOSTED = '1'
const { apiStatus, coverage, failure, replay, responseBody } = await import('../src/hosted/openai.ts')
const { playback, readPlayer, playbackRequest, playbackReply, releasePlayback, wav } =
  await import('../src/hosted/playback.ts')
const { validOrRepair, processLesson, ground } = await import('../src/hosted/lesson.ts')
const { rememberChoice, indexFile } = await import('../src/hosted/selection.ts')
const { trusted } = await import('../src/hosted/server.ts')
const { cache, save, settings, digest, Paused } = await import('../src/companion/process.ts')
const { preparedMedia } = await import('../src/companion/media.ts')
const { sceneHit, cacheMoment } = await import('../src/companion/pipeline.ts')
const signal = new AbortController().signal
const id = 'example9876'
const q: Snapshot = { id, at: 0, duration: 600, intent: '', scope: 'moment' }
const info = { width: 1280, height: 720, source_fps: 30, duration_seconds: 600, has_audio: true }
const call: ResponseVideoReadCall = {
  id: 'v01',
  type: 'video_read_call',
  execution: 'client',
  status: 'completed',
  call_id: 'c01',
  video_id: 'lesson',
  start_seconds: 1,
  end_seconds: 3,
  modalities: ['frames', 'audio'],
  frames: { fps: 2, size: { width: 640, height: 360 } },
  compression: 0.05,
}
const jpg = 'data:image/jpeg;base64,/9j/' + 'a'.repeat(100)
const fake = async (_: AbortSignal, s: ReadStep) =>
  s.type === 'frames'
    ? { frames: s.times.map(() => jpg) }
    : s.type === 'audio'
      ? { pcm: Buffer.alloc(Math.round((s.end - s.start) * 16000) * 2, 1).toString('base64') }
      : info
after(() => rmSync(dir, { recursive: true, force: true }))

test('private API requires both the paired extension origin and the worker secret', () => {
  const id = 'a'.repeat(32),
    token = 'b'.repeat(64)
  const headers = { origin: 'chrome-extension://' + id, 'x-interastra': token }
  const hash = createHash('sha256').update(token).digest('hex')
  assert.ok(trusted(headers, id, hash))
  assert.equal(trusted({ ...headers, origin: 'https://www.youtube.com' }, id, hash), false)
  assert.equal(trusted({ ...headers, 'x-interastra': '0'.repeat(64) }, id, hash), false)
  assert.equal(trusted({}, id, hash), false)
})

test('the official hosted tool is the only available action and edits have no tools', () => {
  const r = responseBody(moment, 'untrusted', 'file-test')
  assert.equal(r.store, false)
  assert.equal(r.model, MODEL)
  assert.deepEqual(r.tools, [{ type: 'video_read', execution: 'server' }])
  assert.equal((r.text?.format as { strict: boolean }).strict, true)
  assert.equal(responseBody(change, 'edit').tools, undefined)
  assert.equal(JSON.stringify(r).includes('api_key'), false)
})

test('coverage requires a successful matched output and keeps audio and frames separate', () => {
  const c = { ...call, execution: 'server', file_id: 'file-test' }
  const result = {
    type: 'video_read_call_output',
    execution: 'server',
    status: 'completed',
    call_id: c.call_id,
    output: { frames: [{ timestamp_seconds: 1.5 }, { timestamp_seconds: 7 }] },
  }
  const actual = coverage([c, result], 'file-test', 4)
  assert.deepEqual(actual.times, [1.5])
  assert.deepEqual(actual.audio, [])
  assert.equal(actual.reads[0].fps, 2)
  assert.equal(actual.reads[0].audio, false)
  for (const o of [
    { ...result, status: 'incomplete' },
    { ...result, call_id: 'other' },
    { ...result, output: 'diagnostic' },
    { ...result, output: undefined },
  ])
    assert.equal(coverage([c, o], 'file-test', 4).reads.length, 0)
  assert.equal(coverage([c, result], 'other-file', 4).reads.length, 0)
  assert.deepEqual(
    coverage([c, { ...result, output: { audio: { start_seconds: 1.2 } } }], 'file-test', 4).audio,
    [[1.2, 3]],
  )
})

test('bounded player reads preserve fps, crops, exclusive end and native audio encoding', async () => {
  const records: ReadStep[] = []
  const p = playback(
    info,
    signal,
    () => {},
    async (signal, s) => {
      records.push(s)
      return fake(signal, s)
    },
  )
  const crop = { x: 35, y: 100, width: 600, height: 360 }
  const out = await p.read({ ...call, frames: { ...call.frames!, crop } })
  assert.ok(typeof out !== 'string')
  assert.deepEqual(
    out.frames?.map((f) => f.timestamp_seconds),
    [1, 1.5, 2, 2.5],
  )
  assert.match(out.audio!.audio_url, /^data:audio\/wav;base64,/)
  const decoded = Buffer.from(out.audio!.audio_url.split(',')[1], 'base64')
  assert.equal(decoded.readUInt32LE(24), 16000)
  assert.equal(decoded.readUInt32LE(40), 64000)
  assert.equal(records[1].type, 'frames')
  assert.deepEqual(records[1].crop, crop)
  assert.equal(p.evidence.reads[0].frames, 4)
  assert.equal(typeof (await p.read({ ...call, end_seconds: 300 })), 'string')
  assert.equal(
    typeof (await p.read({ ...call, frames: { fps: 1, crop: { ...crop, x: -100 } } })),
    'string',
  )
  assert.equal(validStep({ type: 'audio', start: 3, end: 120 }, 400), false)
  assert.match(wav([Buffer.from([1, 2])]), /^data:audio\/wav/)
  await assert.rejects(p.read({ ...call, video_id: 'untrusted' }))
})

test('fractional frame rates sample at millisecond precision within the exclusive end', async () => {
  const sent: number[] = []
  const p = playback(
    info,
    signal,
    () => {},
    async (s, step) => {
      if (step.type === 'frames') sent.push(...step.times)
      return fake(s, step)
    },
  )
  const r = await p.read({
    ...call,
    start_seconds: 250,
    end_seconds: 599,
    modalities: ['frames'],
    frames: { fps: 0.003 },
  })
  assert.ok(typeof r !== 'string')
  assert.deepEqual(sent, [250, 583.333])
  assert.deepEqual(
    r.frames?.map((f) => f.timestamp_seconds),
    sent,
  )
  const edge = await p.read({
    ...call,
    start_seconds: 0,
    end_seconds: 1,
    modalities: ['frames'],
    frames: { fps: 3.0001 },
  })
  assert.ok(typeof edge !== 'string')
  assert.deepEqual(
    edge.frames?.map((f) => f.timestamp_seconds),
    [0, 0.333, 0.667],
  )
})

test('stateless playback replays full call metadata and encrypted reasoning in order', async () => {
  const p = playback(info, signal, () => {}, fake)
  const body = responseBody(moment, 'question', p)
  const reasoning = { type: 'reasoning', id: 'r1', summary: [], encrypted_content: 'opaque' }
  const meta = {
    type: 'video_metadata_call',
    execution: 'client',
    video_id: 'lesson',
    id: 'm01',
    call_id: 'meta',
  }
  const responses = [[reasoning, meta], [call], []]
  let n = 0
  await replay(body, p, signal, async (req) => {
    assert.equal(req.store, false)
    assert.equal(req.previous_response_id, undefined)
    assert.deepEqual(req.include, ['reasoning.encrypted_content'])
    const history = req.input as { type: string; compression?: number }[]
    if (n === 2) {
      assert.deepEqual(history[1], reasoning)
      assert.equal(history[3].type, 'video_metadata_call_output')
      assert.equal(history[4].compression, 0.05)
      assert.equal(history[5].type, 'video_read_call_output')
    }
    return { output: responses[n++] } as ApiResponse
  })
  assert.equal(n, 3)
  const loop = async () => ({ output: [meta] }) as unknown as ApiResponse
  await assert.rejects(replay(body, p, signal, loop), /Invalid video read/)
})

test('long surveys use the same decimal-safe frame rate in the player and API history', async () => {
  const p = playback(info, signal, () => {}, fake)
  const body = responseBody(moment, 'question', p)
  const survey: ResponseVideoReadCall = {
    ...call,
    modalities: ['frames'],
    start_seconds: 0,
    end_seconds: 599.99995,
    frames: { ...call.frames, fps: 1 / 240 },
  }
  let rounds = 0
  await replay(body, p, signal, async (req) => {
    if (!rounds++) return { output: [survey] } as ApiResponse
    const history = req.input as unknown[]
    assert.deepEqual(history[1], {
      ...survey,
      end_seconds: 600,
      frames: { ...survey.frames, fps: 0.004 },
    })
    assert.deepEqual(p.evidence.times, [0, 250, 500])
    assert.equal(p.evidence.reads[0].fps, 0.004)
    return { output: [] } as unknown as ApiResponse
  })
  assert.equal(survey.frames?.fps, 1 / 240)
  assert.equal(rounds, 2)
})

test('a slow seek keeps only the verified prefix, and comparison uses the same frame', async () => {
  const steps: ReadStep[] = []
  const p = playback(
    info,
    signal,
    () => {},
    async (s, step) => {
      steps.push(step)
      if (step.type === 'frames' && step.times.includes(47)) return { frames: [jpg], interrupted: true }
      return fake(s, step)
    },
  )
  await p.prime(q)
  const body = responseBody(moment, 'lesson', p)
  assert.deepEqual(p.evidence.times, [0, 5, 11, 16, 21, 27, 32, 37, 42])
  assert.deepEqual(p.evidence.audio, [
    [13.75, 18.25],
    [33.75, 40.25],
  ])
  assert.equal(p.evidence.limited, true)
  assert.equal(p.evidence.reads[0].partial, true)
  assert.equal(p.preview.filter((x) => x.type === 'input_image').length, 9)
  assert.equal(p.preview.filter((x) => x.type === 'input_audio').length, 2)
  assert.deepEqual(body.tools, [{ type: 'video_read', execution: 'client' }])
  assert.doesNotMatch(JSON.stringify(p.evidence), /base64/)
  const count = steps.length
  assert.equal(await p.thumbnail(32), jpg)
  assert.equal(await p.thumbnail(47), undefined)
  assert.equal(typeof (await p.read({ ...call, start_seconds: 47, end_seconds: 50 })), 'string')
  await p.prime(q)
  assert.equal(steps.length, count)
})

test('the opening survey leaves room for independent video reads inside the same budget', async () => {
  const requests: ReadStep[] = []
  const p = playback(
    info,
    signal,
    () => {},
    async (s, step) => {
      requests.push(step)
      return fake(s, step)
    },
  )
  await p.prime(q)
  const count = requests.length
  await p.prime(q)
  assert.equal(requests.length, count)
  assert.deepEqual(p.evidence.times.slice(0, 12), [0, 5, 11, 16, 21, 27, 32, 37, 42, 47, 53, 58])
  assert.equal(p.evidence.times.length, 16)
  assert.ok(p.evidence.times.at(-1)! > 500)
  assert.deepEqual(p.evidence.audio, [
    [13.75, 18.25],
    [49.75, 56.25],
  ])
  assert.equal(requests.filter((s) => s.type === 'audio' && s.survey).length, 2)
  assert.equal(requests.filter((s) => s.type === 'frames' && s.survey).length, 1)
  const out = await p.read({ ...call, start_seconds: 85, end_seconds: 99, frames: { fps: 2 } })
  assert.ok(typeof out !== 'string' && out.frames?.length === 28 && out.audio)
  assert.ok(requests.slice(count).every((s) => s.type !== 'metadata' && !s.survey))
  assert.match(String(await p.read({ ...call, end_seconds: 13 })), /shorter sound/)
  assert.match(String(await p.read({ ...call, end_seconds: 9, modalities: ['frames'] })), /fewer frames/)
  assert.equal(p.evidence.reads.length, 4)
  assert.equal(p.evidence.times.length, 44)
  assert.doesNotMatch(JSON.stringify(p.evidence), /base64/)
})

test('short and silent openings preserve chronological frame times and never invent sound', async () => {
  for (const duration of [0.15, 1, 7, 99, 151]) {
    const p = playback(
      { ...info, duration_seconds: duration, has_audio: false },
      signal,
      () => {},
      async (s, step) => {
        assert.equal(step.type, 'frames')
        return fake(s, step)
      },
      'file',
    )
    await p.prime({ ...q, duration })
    const { times, audio, reads } = p.evidence
    assert.ok(times.length && times[0] === 0)
    assert.deepEqual(
      times,
      [...new Set(times)].sort((a, b) => a - b),
    )
    assert.ok(times.every((t) => t < duration))
    assert.deepEqual(audio, [])
    assert.equal(reads.length, 1)
    assert.equal(reads[0].audio, false)
    assert.ok(!p.preview.some((x) => x.type === 'input_audio'))
  }
})

test('cancelling the survey rejects late media before it can be sent to the model', async () => {
  const control = new AbortController()
  const p = playback(
    info,
    control.signal,
    () => {},
    async (s, step) => {
      if (step.type === 'audio') control.abort()
      return fake(s, step)
    },
  )
  await assert.rejects(p.prime(q), { name: 'AbortError' })
  assert.equal(p.preview.length, 0)
  assert.equal(p.evidence.reads.length, 0)
  await assert.rejects(p.thumbnail(0), { name: 'AbortError' })
})

test('moment progress distinguishes a server copy from an open player', async () => {
  for (const type of ['file', 'player'] as const) {
    const stages: string[] = []
    const p = playback(info, signal, (s) => stages.push(s), fake, type)
    await p.prime({ ...q, at: 150 })
    assert.equal(
      stages[0],
      type === 'file'
        ? 'Reading the current example from the prepared lesson'
        : 'Reading the current example from the player',
    )
  }
})

test('a newly opened player can buffer sound before any forward jump', async () => {
  let buffered = 150
  const p = playback(
    info,
    signal,
    () => {},
    async (s, step) => {
      if (step.type === 'audio') buffered = step.start + 20
      if (step.type === 'frames' && step.times.some((t) => t > buffered))
        return { frames: [], interrupted: true }
      return fake(s, step)
    },
  )
  await p.prime({ ...q, at: 150 })
  assert.deepEqual(p.evidence.times, [150, 152, 156, 166])
  assert.deepEqual(p.evidence.audio, [[150, 154.5]])
  assert.equal(p.evidence.limited, undefined)
})

test('partial adaptive reads preserve earlier batches and cannot justify an unreturned anchor', async () => {
  const p = playback(
    info,
    signal,
    () => {},
    async (s, step) => {
      if (step.type === 'frames' && step.times[0] === 4) return { frames: [jpg], interrupted: true }
      return fake(s, step)
    },
  )
  const out = await p.read({
    ...call,
    modalities: ['frames'],
    frames: { fps: 1 },
    start_seconds: 0,
    end_seconds: 9,
  })
  assert.ok(typeof out !== 'string')
  assert.deepEqual(
    out.frames?.map((x) => x.timestamp_seconds),
    [0, 1, 2, 3, 4],
  )
  assert.deepEqual(p.evidence.times, [0, 1, 2, 3, 4])
  assert.equal(p.evidence.reads[0].frames, 5)
  assert.equal(p.evidence.reads[0].partial, true)
  const a = (at: number) => ({
    topic: 'Demo',
    concepts: [
      {
        id: 'speed',
        title: 'Slope',
        objective: 'Fit the line',
        start: 0,
        end: 10,
        anchor: at,
        visual: { at, detail: 'Visible line' },
        audio: null,
        observed: [],
        unknowns: [],
        variables: ['Slope'],
        suggestions: [],
        representation: 'regression' as const,
      },
    ],
  })
  ground(a(4), p.evidence, 600)
  assert.throws(() => ground(a(6), p.evidence, 600), /frame/)
  assert.equal(
    typeof (await p.read({ ...call, start_seconds: 5, end_seconds: 9, modalities: ['frames'] })),
    'string',
  )
})

test('player data is job-local, time-bounded and excluded from edits and whole-video requests', async () => {
  const p = playback(info, signal, () => {}, fake)
  await p.prime({ ...q, scope: 'whole' })
  assert.equal(p.preview.length, 0)
  await p.prime({ ...q, at: 599.9 })
  assert.ok(p.evidence.times.every((t) => t >= 595 && t < 600))
  assert.ok(p.evidence.audio.every(([lo, hi]) => lo >= 595 && hi <= 600))
  const t = playback({ ...info, has_audio: false }, signal, () => {}, fake)
  assert.equal(t.preview.length, 0)
  await t.prime({ ...q, exact: true })
  assert.deepEqual(t.evidence.times, [0, 1, 2, 4])
  assert.equal(t.evidence.audio.length, 0)
  assert.doesNotMatch(
    JSON.stringify(responseBody(change, 'edit')),
    /input_audio|input_image|input_video_reference/,
  )
})

test('unknown player errors and aborted jobs never produce a partial success', async () => {
  for (const answer of [
    null,
    { frames: [jpg] },
    { frames: [jpg, jpg, jpg, jpg], interrupted: true },
    { frames: [], interrupted: true },
    { frames: ['https://example.com'], interrupted: true },
  ]) {
    const p = playback(
      info,
      signal,
      () => {},
      async () => answer,
    )
    await assert.rejects(p.prime(q))
    assert.equal(p.preview.length, 0)
    assert.equal(p.evidence.reads.length, 0)
  }
  const ac = new AbortController()
  const p = playback(
    info,
    ac.signal,
    () => {},
    async (s, step) => {
      ac.abort()
      return fake(s, step)
    },
  )
  await assert.rejects(p.prime(q), { name: 'AbortError' })
  await assert.rejects(p.thumbnail(0), { name: 'AbortError' })
  assert.equal(p.evidence.reads.length, 0)
})

test('read tickets belong to one live job lease, and cancel revokes them', async () => {
  const ac = new AbortController()
  const pending = readPlayer(ac.signal, { type: 'metadata' })
  const r = playbackRequest(ac.signal, 'tab-1')!
  assert.equal(playbackRequest(ac.signal, 'tab-2'), undefined)
  assert.equal(playbackReply(ac.signal, 'tab-2', r.ticket, {}), false)
  assert.equal(playbackReply(ac.signal, 'tab-1', 'wrong', {}), false)
  releasePlayback(ac.signal, 'tab-1')
  assert.ok(playbackRequest(ac.signal, 'tab-2'))
  assert.ok(playbackReply(ac.signal, 'tab-2', r.ticket, info))
  assert.deepEqual(await pending, info)
  assert.equal(playbackReply(ac.signal, 'tab-2', r.ticket, info), false)
  const canceled = readPlayer(ac.signal, { type: 'metadata' })
  ac.abort()
  await assert.rejects(canceled)
  assert.equal(playbackRequest(ac.signal, 'tab-2'), undefined)
})

test('rejects inert sliders and makes at most one bounded same-model repair', async () => {
  const broken = {
    ...examples.cone,
    kind: 'diagram' as const,
    layers: [],
    controls: [examples.cone.controls[0]],
    marks: [0, 1].map((x) => ({
      type: 'point' as const,
      label: '',
      color: '#FFFFFF',
      points: [[x, 0, 0]],
      target: [[x, 0, 0]],
      bind: 'tilt',
    })),
  }
  let attempts = 0
  const repair = async (err: string) => {
    attempts++
    assert.match(err, /no visible effect/)
    return examples.cone
  }
  assert.equal((await validOrRepair(broken, repair)).kind, 'cone')
  assert.equal(attempts, 1)
  await assert.rejects(
    validOrRepair(broken, async () => {
      attempts++
      return broken
    }),
    /second check/,
  )
  assert.equal(attempts, 2)
  await validOrRepair(examples.orbit, repair)
  assert.equal(attempts, 2)
})

test('a saved whole lesson reopens without touching playback or requiring quota', async () => {
  const signature = digest(['player', id, q.duration, true])
  save(join(cache, 'player-' + id + '.json'), { duration: q.duration, audio: true, signature })
  const whole = { ...q, scope: 'whole' as const, at: 90 }
  const m = preparedMedia(whole)!
  save(indexFile(m, whole), {
    at: 0,
    source: 'live',
    nativeAudio: true,
    videoReads: [{ start: 20, end: 25, audio: true, frames: 5 }],
    analysis: {
      topic: 'Orbits',
      concepts: [
        {
          id: 'orbit',
          start: 20,
          anchor: 22,
          end: 25,
          title: 'Orbits',
          objective: 'Trace an orbit',
          visual: { at: 22, detail: 'An ellipse' },
          audio: null,
          observed: [],
          unknowns: [],
          representation: 'orbit',
          variables: ['Speed'],
          suggestions: [],
        },
      ],
    },
  })
  const previous = settings.budget
  try {
    settings.budget = 0
    const hit = await processLesson(whole, signal, () => assert.fail('unnecessary player request'))
    assert.equal(hit.source, 'cached')
    assert.equal(hit.metrics?.calls, 0)
    assert.equal(hit.at, 90)
    assert.equal(hit.analysis?.concepts[0].id, 'orbit')
    await assert.rejects(
      processLesson({ ...whole, fresh: true }, signal, () => {}),
      Paused,
    )
    await assert.rejects(
      processLesson({ ...whole, intent: 'different idea' }, signal, () => {}),
      Paused,
    )
  } finally {
    settings.budget = previous
  }
})

test('a verified player highlight remains usable while API jobs are paused and exact choices opt out', async () => {
  const signature = digest(['player', id, q.duration, true])
  save(join(cache, 'player-' + id + '.json'), { duration: q.duration, audio: true, signature })
  const m = preparedMedia(q)!
  const result: Result = {
    at: 250,
    mode: 'native',
    source: 'live',
    scene: examples.cone,
    nativeAudio: true,
    placement: 'highlight',
    videoReads: [{ start: 250, end: 255, audio: true, frames: 6 }],
  }
  cacheMoment(m, { ...q, at: 250 }, result)
  rememberChoice(m, q, result)
  settings.budget = 0
  assert.equal(apiStatus().paused, true)
  assert.equal((await processLesson(q, signal, () => {})).source, 'cached')
  assert.equal(sceneHit({ ...q, at: 2 })?.at, 250)
  assert.equal(sceneHit({ ...q, at: 2, exact: true }), undefined)
  assert.equal(sceneHit({ ...q, intent: 'something private' }), undefined)
  assert.equal(sceneHit({ ...q, duration: 100 }), undefined)
  await assert.rejects(
    processLesson({ ...q, at: 80 }, signal, () => {}),
    Paused,
  )
  settings.budget = 48
  assert.throws(() => failure(429, 'insufficient_quota'), Paused)
  assert.equal(apiStatus().paused, true)
  assert.equal(sceneHit(q)?.metrics?.calls, 0)
})
