// Local reporting only. No network, generation, credentials or video logic.
// Raw results and third-party screenshots live in ignored directories.
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { join, resolve } from 'node:path'
import assert from 'node:assert/strict'

const opening = process.argv.includes('--opening')
const baseline = resolve('docs/screenshots/reliability')
const root = opening ? resolve('docs/screenshots/openings') : baseline
const spec = JSON.parse(readFileSync('tests/fixtures/reliability.json', 'utf8'))
const points = opening ? [0] : [0, 40, 75]
const read = (name) =>
  existsSync(name)
    ? readFileSync(name, 'utf8')
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((x) => JSON.parse(x))
    : []
const passed = (r) =>
  Boolean(
    r?.success &&
    r.source === 'live' &&
    r.count > 0 &&
    r.playback &&
    (!opening ||
      (r.canvasChanged &&
        r.sliderChanges?.length &&
        r.sliderChanges.length === r.controls?.length &&
        r.sliderChanges.every(Boolean))) &&
    r.reads?.some((s) => s.frames > 0) &&
    r.reads.some((s) => s.audio) &&
    Math.abs(r.back - r.at) < 0.05,
  )
const rows = []
let interruptions = 0,
  firstRequests = 0,
  laterRequests = 0
for (const [originalHost, id, name] of spec) {
  const host = opening ? 'demo' : originalHost
  assert.ok(['demo', 'oracle'].includes(host) && /^[\w-]{11}$/.test(id))
  const dir = join(root, host, id)
  const live = read(join(dir, 'attempts.jsonl'))
  const cache = read(join(dir, 'reopens.jsonl'))
  for (const percent of points) {
    const set = live.filter((r) => r.id === id && r.percent === percent)
    // Early logs recorded the counter just before the click. A disconnected
    // observer before that point did not touch the button or launch a job.
    const runs = set.filter((r) => r.clicked ?? Number.isFinite(r.before))
    interruptions += set.length - runs.length
    const first = runs[0]
    assert.ok(first, 'Missing click at ' + percent + '% of ' + id)
    assert.equal(first.at, Math.floor((first.duration * percent) / 100))
    const success = runs.find(passed)
    const previous = opening
      ? read(join(baseline, originalHost, id, 'attempts.jsonl')).find(
          (x) => x.percent === 0 && (x.clicked ?? Number.isFinite(x.before)),
        )
      : undefined
    const replays = cache.filter((r) => r.id === id && r.percent === percent)
    const verified = (r) =>
      r?.success &&
      r.source === 'cached' &&
      r.count === 0 &&
      r.canvasChanged &&
      Math.abs(r.back - first.at) < 0.05
    const reopened = replays.at(-1)
    const refreshed = opening
      ? read(join(dir, 'rebuilds.jsonl')).find((x) => x.openingRebuild && passed(x))
      : undefined
    const thumbs = {}
    const path = (type, replay = false) => {
      const f = [
        host,
        id,
        ...(replay ? ['reopened'] : []),
        host + '-' + type + '-' + first.at + '.png',
      ].join('/')
      return existsSync(join(root, f)) ? f : null
    }
    if (!opening && verified(reopened)) thumbs['After restart'] = path('experiment', true)
    if (success) {
      thumbs[passed(first) ? 'First click' : 'Successful rerun'] = path('experiment')
      if (opening) thumbs['Source frame'] = path('source')
      if (opening && verified(reopened)) thumbs['After restart'] = path('experiment', true)
      if (refreshed) {
        for (const [label, type] of [
          ['Rebuilt scene', 'experiment'],
          ['Rebuilt evidence', 'source'],
        ])
          thumbs[label] = [host, id, 'rebuilt', host + '-' + type + '-' + first.at + '.png'].join('/')
      }
      thumbs['Lesson evidence'] = path('evidence')
      thumbs['Compare'] = path('compare')
      if (path('cosine', true)) thumbs['Cosine selected'] = path('cosine', true)
      if (opening && previous) {
        const old =
          '../reliability/' +
          originalHost +
          '/' +
          id +
          '/' +
          originalHost +
          '-' +
          (previous.success ? 'experiment' : 'failure') +
          '-0.png'
        if (existsSync(join(root, old)))
          thumbs[previous.success ? 'Earlier build' : 'Earlier failure'] = old
      }
    }
    if (!passed(first)) thumbs['First failure'] = path('failure')
    assert.ok(Object.values(thumbs).every(Boolean), 'Missing screenshot for ' + id + ' at ' + first.at)
    assert.ok(
      Object.values(thumbs).every((f) => existsSync(join(root, f))),
      'Missing capture for ' + id,
    )
    const calls = runs.map(
      (r) => r.count ?? (r.requestCount < r.before ? r.requestCount : r.requestCount - r.before),
    )
    firstRequests += calls[0]
    laterRequests += calls.slice(1).reduce((sum, n) => sum + n, 0)
    rows.push({
      id,
      name,
      host,
      percent,
      at: first.at,
      anchor: success?.anchor,
      title: success?.title,
      ok: passed(first),
      fresh: first.elapsed,
      ...(opening && {
        previous: previous?.success ? previous.elapsed : undefined,
        priorAttempt: !!previous,
        originalHost,
        model: first.timings?.modelMs,
        survey: first.timings?.surveyMs,
        sliders: first.sliderChanges,
        controls: first.controls,
        built: first.version,
        rebuilt: refreshed && {
          time: refreshed.elapsed,
          title: refreshed.title,
          at: refreshed.anchor,
          audio: refreshed.reads.filter((s) => s.audio).map((s) => [s.start, s.audioEnd ?? s.end]),
        },
      }),
      elapsed: success?.elapsed,
      requests: calls,
      limited: success?.limited,
      reads: success?.reads?.length,
      frames: success?.reads?.reduce((n, r) => n + r.frames, 0),
      speech: success?.speech,
      audio: success?.reads?.filter((s) => s.audio).map((s) => [s.start, s.audioEnd ?? s.end]),
      // Keep the original timing even when rechecking a newer renderer.
      firstReplay: verified(replays[0]) ? replays[0].elapsed : undefined,
      replay: verified(reopened) ? reopened.elapsed : undefined,
      version: reopened?.version,
      thumbs,
    })
  }
}
function stats(set, key = 'fresh') {
  const list = set
    .filter((r) => (key !== 'fresh' || r.ok) && Number.isFinite(r[key]))
    .map((r) => r[key])
    .sort((a, b) => a - b)
  const n = list.length
  return {
    success: n,
    total: set.length,
    median: n ? (list[Math.floor((n - 1) / 2)] + list[Math.floor(n / 2)]) / 2 : null,
    p90: list[Math.ceil(n * 0.9) - 1],
    fastest: list[0],
    slowest: list.at(-1),
  }
}
const results = {
  ...(opening && {
    opening: true,
    previous: stats(rows, 'previous'),
    previousAttempts: rows.filter((r) => r.priorAttempt).length,
    matched: stats(rows.filter((r) => r.previous)),
    matchedPublic: stats(rows.filter((r) => r.previous && r.originalHost === 'demo')),
    previousPublic: stats(
      rows.filter((r) => r.originalHost === 'demo'),
      'previous',
    ),
    rebuilt: rows.filter((r) => r.rebuilt).length,
    sliders: rows.reduce((n, x) => n + (x.sliders?.filter(Boolean).length ?? 0), 0),
    under: rows.filter((x) => x.ok && x.fresh < 20000).length,
    model: stats(rows, 'model'),
    survey: stats(rows, 'survey'),
  }),
  first: stats(rows),
  public: stats(rows.filter((r) => r.host === 'demo')),
  development: stats(rows.filter((r) => r.host === 'oracle')),
  openings: stats(rows.filter((r) => !r.percent)),
  later: stats(rows.filter((r) => r.percent)),
  firstReplay: stats(rows, 'firstReplay'),
  afterRestart: stats(rows, 'replay'),
  interruptions,
  firstRequests,
  laterRequests,
  limited: rows.filter((r) => r.ok && r.limited).length,
  recovered: rows.filter((r) => !r.ok && r.elapsed).length,
}
console.log(JSON.stringify(results, null, 2))
if (process.argv.includes('--check')) {
  assert.equal(results.first.total, spec.length * points.length)
  assert.ok(results.first.success >= 0.9 * rows.length, 'First-click goal missed')
  assert.equal(results.afterRestart.success, rows.length, 'Incomplete browser replay')
  assert.equal(results.first.success + results.recovered, rows.length, 'Missing recovery')
  if (opening) {
    assert.equal(results.public.total, spec.length)
    assert.equal(results.under, spec.length, 'At least one opening missed the 20-second target')
    assert.ok(
      rows.every((r) => r.firstReplay && r.audio.length && r.frames > 0 && r.sliders.every(Boolean)),
      'Missing replay, audio, frames or responsive controls',
    )
  }
}
const template = readFileSync('scripts/reliability.html', 'utf8')
const data = JSON.stringify({ results, rows }).replaceAll('<', '\\u003c')
writeFileSync(
  join(root, 'index.html'),
  template.replace('/*RESULTS*/', () => data),
)
