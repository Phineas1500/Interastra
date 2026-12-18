// Explicit live QA. Requires a permitted YouTube lesson and costs allowance
// only for uncached clicks. Never clicks a sign-in or approves a new version.
import { chromium } from 'playwright'
import { resolve, join } from 'node:path'
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import { fmt } from '../src/core/format.ts'

const demo = process.argv.includes('--demo')
const hosted = demo || process.argv.includes('--hosted')
const opening = process.argv.includes('--opening')
const benchmark = process.argv.includes('--benchmark') || opening
if (benchmark) assert.ok(hosted, 'A benchmark requires an explicitly selected hosted build')
let { remote } = hosted && !demo ? await import('./oracle-client.mjs') : {}
const [id, times] = process.argv.slice(2).filter((a) => !a.startsWith('--'))
assert.match(id ?? '', /^[\w-]{11}$/, 'Pass an authorized YouTube video ID and comma-separated seconds')
const points = times?.split(',').map(Number)
if (opening) assert.deepEqual(points, [0], 'Opening latency measures exactly 0:00')
assert.ok(points?.length && points.every((n) => Number.isFinite(n) && n >= 0 && n <= 86400))
if (benchmark)
  assert.ok(
    points.every((n) => n < 100),
    'Use percentages below 100',
  )
const cachedOnly = process.argv.includes('--cached')
const rebuild = process.argv.includes('--rebuild')
const afterRebuild = process.argv.includes('--after-rebuild')
if (rebuild) assert.ok(opening && !cachedOnly, 'A source rebuild is a separate, billable opening check')
if (afterRebuild) assert.ok(opening && cachedOnly, 'Use --opening --cached to check a saved rebuild')
// Retain only the dedicated test profile when resuming a multi-point live
// check. This preserves previous results and the installation's usage cap.
const reuse = process.argv.find((a) => a === '--reuse-profile' || a.startsWith('--reuse-profile='))
if (reuse) assert.match(reuse, /^--reuse-profile(?:=[a-z0-9-]{1,30})?$/)
const profile =
  demo && reuse
    ? resolve('.interastra/qa-demo-chrome' + reuse.slice('--reuse-profile'.length).replace('=', '-'))
    : ''
process.env.INTERASTRA_COMPETITION = '1'
const { cache, read, settings } = await import('../src/companion/process.ts')
const { ledger } = await import('../src/companion/astra.ts')
const { sceneHit } = await import('../src/companion/pipeline.ts')
const { accounts } = await import('../src/companion/chatgpt.ts')
const { pausedFile, login } = await import('../src/companion/astra.ts')
async function observe(op, data) {
  // Match the extension's handling of dropped *read-only* observations.
  // Never replay a button press, submit a job or retry an API request.
  assert.ok(op === 'connection' || (op === 'saved' && ['offer', 'open'].includes(data?.op)))
  for (let attempt = 0; ; attempt++) {
    try {
      return await remote(op, data)
    } catch (err) {
      if (attempt >= 2 || err.message !== 'fetch failed') throw err
      await new Promise((resolve) => setTimeout(resolve, 300 * (attempt + 1)))
    }
  }
}
const calls = async () => (hosted ? (await observe('connection')).calls : (read(ledger)?.calls ?? 0))
async function hit(req) {
  if (!hosted) return sceneHit(req)
  const resp = await observe('saved', { op: 'offer', id: req.id, at: req.at, duration: req.duration })
  if (resp.result) return resp.result
  if (!resp.items?.[0]) return null
  const { at, key } = resp.items[0]
  return (await observe('saved', { op: 'open', id: req.id, at, key })).result
}
if (!hosted && !cachedOnly) {
  assert.ok(!read(pausedFile) && accounts.usesCodex, 'Check your Codex sign-in and usage first.')
  await login()
}
if (!hosted)
  assert.ok(
    !readdirSync(cache).some((n) => n.startsWith('av-')),
    'This test expects a library without hand imports',
  )
const external = hosted || process.argv.includes('--connected')
let server, ctx
const dir = resolve(demo ? 'dist/demo' : hosted ? 'dist/oracle' : 'dist/extension'),
  results = benchmark
    ? resolve('docs/screenshots', opening ? 'openings' : 'reliability', demo ? 'demo' : 'oracle', id)
    : resolve('docs/screenshots'),
  shots = afterRebuild
    ? join(results, 'rebuilt', 'reopened')
    : rebuild
      ? join(results, 'rebuilt')
      : benchmark && cachedOnly
        ? join(results, 'reopened')
        : results
mkdirSync(shots, { recursive: true })
if (!external) {
  if (cachedOnly) settings.budget = 0
  ;({ server } = await import('../src/companion/server.ts'))
  await new Promise((ok, no) => server.once('error', no).listen(47631, '127.0.0.1', ok))
}
let page, at, observed
const capture = (name) =>
  page.screenshot({
    path: join(shots, (demo ? 'demo-' : hosted ? 'oracle-' : 'competition-') + name + '.png'),
    animations: 'disabled',
    scale: 'css',
  })
try {
  console.log(profile ? 'Using dedicated demo QA profile' : 'Starting disposable Chrome profile')
  ctx = await chromium.launchPersistentContext(profile, {
    timeout: 30000,
    channel: 'chromium',
    headless: process.argv.includes('--headless'),
    viewport: { width: 1360, height: 850 },
    deviceScaleFactor: process.argv.includes('--scale1') ? 1 : 2,
    colorScheme: 'light',
    args: [
      '--disable-extensions-except=' + dir,
      ...(process.argv.includes('--headless')
        ? ['--force-device-scale-factor=' + (process.argv.includes('--scale1') ? '1' : '2')]
        : []),
      '--load-extension=' + dir,
      ...(demo ? ['--host-resolver-rules=MAP *.ts.net ~NOTFOUND', '--no-proxy-server'] : []),
      '--mute-audio',
      '--autoplay-policy=no-user-gesture-required',
    ],
  })
  if (demo) remote = (await import('./demo-observer.mjs')).observeDemo(ctx)
  if (rebuild)
    ctx.on('request', (r) => {
      if (observed && r.serviceWorker() && r.method() === 'POST' && r.url().endsWith('/start')) {
        const { at, scope, fresh, selected, exact, intent } = r.postDataJSON()
        observed.openingRebuild =
          at === 0 && scope === 'moment' && fresh === true && !selected && !exact && !intent
      }
    })
  if (opening)
    ctx.on('response', async (r) => {
      if (!r.request().serviceWorker() || r.request().method() !== 'POST' || !r.url().endsWith('/poll'))
        return
      const metrics = (await r.json().catch(() => null))?.result?.metrics
      if (!metrics || !observed) return
      observed.timings = Object.fromEntries(
        [
          'calls',
          'totalMs',
          'modelMs',
          'sourceMs',
          'surveyMs',
          'uploadMs',
          'outputTokens',
          'inputTokens',
          'reasoningTokens',
        ]
          .filter((k) => Number.isFinite(metrics[k]))
          .map((k) => [k, metrics[k]]),
      )
    })
  ctx.setDefaultTimeout(14000)
  const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'))
  const origin = worker.url().replace('worker.js', '')
  const version = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8')).version
  console.log('Chrome', ctx.browser()?.version(), 'extension', version)
  const home =
    (demo && ctx.pages().find((p) => p.url() === origin + 'server.html')) || (await ctx.newPage())
  if (hosted) {
    await home.goto(origin + 'server.html')
    await home.locator('#state:not([data-state=pending])').waitFor()
    await home.screenshot({
      path: join(shots, demo ? 'demo-connected.png' : 'oracle-account.png'),
      scale: 'css',
    })
    const paused = cachedOnly && (await observe('connection')).paused
    const online = paused
      ? demo
        ? 'Demo paused'
        : 'Oracle connected · API paused'
      : demo
        ? 'Demo connected'
        : 'Connected to Oracle'
    if (paused) console.log('Checking cache-only access with model jobs paused')
    assert.equal(await home.locator('#state').innerText(), online)
    await home.reload()
    await home.getByText(online).waitFor()
    if (demo)
      console.log('Public demo verified, private DNS blocked. Requests before test:', await calls())
    if (!demo) console.log('Connected to private API backend. No companion process.')
  } else {
    await home.goto('http://127.0.0.1:47631/')
    assert.ok(
      await home.evaluate(async () => {
        const r = await fetch('/status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'X-Interastra': 'player' },
          body: '{}',
        })
        return (await r.json()).competition
      }),
      'The companion is not running in competition mode.',
    )
    if (process.argv.includes('--account')) {
      await home.goto('http://127.0.0.1:47631/account')
      await home.getByText('Using ChatGPT plan').waitFor()
      await home.getByRole('button', { name: 'Open YouTube', exact: true }).waitFor()
      assert.equal(await home.locator('.profileList,.continueChat').count(), 0)
      await home.screenshot({ path: join(shots, 'competition-account.png'), scale: 'css' })
      await home.reload()
      await home.getByText('Using ChatGPT plan').waitFor()
      console.log('Mac sign-in survived reload. No other accounts or manual token controls.')
    }
  }
  await home.close()
  page = await ctx.newPage()
  const video = page.locator('#movie_player video.html5-main-video').first(),
    toolbar = page.locator('#interastra-button')
  async function open(t) {
    console.log('Opening watch page', t)
    await page.goto('https://www.youtube.com/watch?v=' + id + '&t=' + Math.floor(t) + 's', {
      waitUntil: 'domcontentloaded',
      timeout: 50000,
    })
    await page.bringToFront()
    const deadline = Date.now() + 100000
    let steady = 0
    while (Date.now() < deadline) {
      const skip = page
        .locator(
          '#movie_player.ad-showing button.ytp-skip-ad-button:visible,#movie_player.ad-showing .ytp-ad-skip-button:visible',
        )
        .first()
      if (await skip.isVisible()) await skip.click({ timeout: 1200 }).catch(() => {})
      if (await page.locator('#movie_player.ytp-error').count())
        throw Error('YouTube playback failed before analysis')
      if (await page.locator('#movie_player.ad-showing').count()) {
        steady = 0
        await video
          .evaluate((v) => {
            if (v.paused) void v.play().catch(() => {})
          })
          .catch(() => {})
      } else if ((await toolbar.isVisible()) && ++steady >= 3) {
        const ready = await video.evaluate((v, t) => {
          if (
            v.closest('.ad-showing') ||
            !Number.isFinite(v.duration) ||
            v.duration < t ||
            v.readyState === 0
          )
            return false
          if (!v.paused) v.pause()
          if (v.playbackRate !== 1.25) v.playbackRate = 1.25
          if (v.seeking) return false
          if (Math.abs(v.currentTime - t) >= 0.03) {
            v.currentTime = t
            return false
          }
          return v.readyState >= 2
        }, t)
        if (ready && steady >= 5) {
          await toolbar.scrollIntoViewIfNeeded()
          if (!(await page.locator('#movie_player.ad-showing').count())) return
        }
      }
      await page.waitForTimeout(340)
    }
    throw Error('The lesson did not finish loading before analysis.')
  }
  async function experiment(t, requireHit = false) {
    const before = await calls()
    if (benchmark) observed = { at: t, before, clicked: false }
    const duration = await video.evaluate((v) => v.duration)
    const mutedBefore = await video.evaluate((v) => v.muted)
    const pitchBefore = await video.evaluate((v) => v.preservesPitch)
    const req = { id, at: t, duration, scope: 'moment', intent: '' }
    if (requireHit) assert.ok((await hit(req))?.scene, 'A saved scene was required before clicking.')
    if (rebuild) {
      const offer = await observe('saved', { op: 'offer', id, at: t, duration })
      assert.ok(
        offer.result?.scene && offer.result.source === 'cached',
        'Rebuild requires an automatic saved opening',
      )
    } else if (opening && !requireHit)
      assert.ok(!(await hit(req))?.scene, 'A fresh opening must have no saved result')
    let start = performance.now()
    await toolbar.click({ position: { x: 38, y: 17 } })
    if (benchmark) observed.clicked = true
    await page.locator('#interastra-view').waitFor()
    let f
    for (let n = 0; n < 100 && !f; n++) {
      f = page.frames().find((x) => x.url().startsWith(origin + 'index.html'))
      if (!f) await page.waitForTimeout(55)
    }
    assert.ok(f)
    if (rebuild) {
      await f.locator('.workspace[data-ready=cached] .model').waitFor()
      assert.equal(await calls(), before)
      await f.getByRole('button', { name: 'More options', exact: true }).click()
      const action = f.getByRole('button', { name: 'Rebuild from source', exact: true })
      await action.waitFor()
      start = performance.now()
      await action.click()
    }
    const deadline = Date.now() + 375000
    let last = '',
      reopened = false
    while (Date.now() < deadline) {
      const state = await f.evaluate(
        (fresh) => ({
          ready:
            document.querySelector('.workspace[data-ready] .model') != null &&
            (!fresh ||
              (!document.querySelector('.loading') &&
                !document.querySelector('.workspace[data-ready=cached]'))),
          error: document
            .querySelector(
              '.loading.error,.avLesson,.savedPicker .savedActions,.list,.notice:not(:empty)',
            )
            ?.innerText?.slice(0, 280),
          stage: document.querySelector('.loading h2')?.textContent,
        }),
        rebuild,
      )
      if (state.ready) break
      if (hosted && !reopened && state.error?.startsWith('Reopen ')) {
        const offered = Math.round(performance.now() - start)
        if (benchmark) observed.offered = offered
        assert.ok((await hit(req))?.scene, 'A verified saved scene must exist')
        assert.equal(await calls(), before, 'Showing the choice must not incur API usage')
        console.log(
          'Offered a saved experiment at ' + offered + ' ms',
          state.error.replaceAll('\n', ' · '),
        )
        await capture('choice-' + t)
        reopened = true
        await f.getByRole('button', { name: /^Reopen / }).click()
        await f.locator('.savedActions').waitFor({ state: 'hidden' })
        continue
      }
      if (state.error) throw Error(state.error)
      if (state.stage && state.stage !== last) {
        last = state.stage
        console.log(t, Math.round(performance.now() - start), last)
      }
      await page.waitForTimeout(performance.now() - start < 1000 ? 16 : 100)
    }
    await f.locator('.workspace[data-ready] .model').waitFor()
    await f.evaluate(async () => {
      await document.fonts.ready
      await new Promise((ok) => requestAnimationFrame(ok))
    })
    const elapsed = Math.round(performance.now() - start)
    const label = (await f.locator('.status').innerText()).replaceAll('\n', ' ')
    const title = await f.locator('.title').innerText()
    const source = await f.locator('.workspace').getAttribute('data-ready')
    if (demo || benchmark) {
      const box = await page.locator('#interastra-view').boundingBox()
      const dims = await f.evaluate(() => ({
        width: innerWidth,
        height: innerHeight,
        scale: devicePixelRatio,
      }))
      console.log('Display', dims, 'in', box?.width, box?.height)
      assert.ok(
        box && Math.abs(dims.width - box.width) < 2 && Math.abs(dims.height - box.height) < 2,
        'Frame does not fill player',
      )
    }
    const match = await hit(req)
    const generated = hosted ? undefined : read(join(cache, 'scene-' + match?.key + '.json'))
    const after = await calls()
    const count = after < before ? after : after - before
    const record = {
      at: t,
      elapsed,
      source,
      label,
      title,
      count,
      kind: match?.scene?.kind,
      anchor: match?.at,
      limited: !!match?.limitedPlayback,
      playback: !!match?.playback,
      speech: !!match?.analysis?.concepts[0]?.audio,
      stats: count ? generated?.metrics : undefined,
      reads: hosted && (count || benchmark) ? match?.videoReads : undefined,
    }
    console.log(JSON.stringify(record))
    if (benchmark) Object.assign(observed, record)
    if (opening && !requireHit) {
      assert.ok(['live', 'prepared'].includes(source) && count > 0, 'Generation must be fresh')
      if (rebuild) assert.ok(observed.openingRebuild, 'Rebuild must analyze the original 0:00 click')
      assert.ok(Math.abs(match.analysis.concepts[0].visual.at - match.at) < 0.6)
      assert.equal(title, match.scene.title)
      assert.ok(match.frame && match.scene.check && match.scene.why && match.scene.discover)
      observed.controls = match.scene.controls.map((c) => c.label)
    }
    assert.match(label, hosted ? /(?:Video|Frames) \+ audio/i : /native audio/i)
    if (hosted)
      assert.ok(match?.videoReads?.some((s) => s.frames > 0) && match?.videoReads?.some((s) => s.audio))
    assert.ok(match?.scene && match.nativeAudio && !match.av)
    assert.equal(await f.locator('.avLesson').count(), 0)
    if (requireHit || reopened) {
      assert.equal(source, 'cached')
      assert.equal(count, 0)
    }
    if (!requireHit || cachedOnly) {
      await capture(String(t))
      await page.locator('#interastra-view').screenshot({
        path: join(
          shots,
          (demo ? 'demo-experiment-' : hosted ? 'oracle-experiment-' : 'experiment-') + t + '.png',
        ),
        scale: 'css',
      })
    }
    const range = f.locator('.range input[type=range]').first()
    const value = await range.inputValue()
    await range.press(
      Number(value) === Number(await range.getAttribute('max')) ? 'ArrowLeft' : 'ArrowRight',
    )
    assert.notEqual(await range.inputValue(), value)
    await f.getByRole('button', { name: 'Reset experiment', exact: true }).click()
    if ((benchmark && cachedOnly) || opening) {
      // Check pixels inside the experiment, independently of the slider's
      // text and control position. No model requests or source-frame export.
      const canvas = f.locator('canvas.model')
      const pixels = () =>
        canvas.evaluate(async (el) => {
          const image = el.getContext('2d').getImageData(0, 0, el.width, el.height)
          return new Uint8Array(await crypto.subtle.digest('SHA-256', image.data)).join('.')
        })
      const inputs = f.locator('.range input[type=range]')
      const changed = []
      const stepped = []
      for (let i = 0; i < (opening ? await inputs.count() : 1); i++) {
        const input = inputs.nth(i)
        await input.press('Home')
        const low = await pixels()
        await input.press('End')
        let moves = low !== (await pixels())
        if (!moves) {
          // A time control may cover an exact number of revolutions.
          await input.press('ArrowLeft')
          moves = low !== (await pixels())
        }
        if (!moves && match.scene.kind === 'rotation' && match.scene.controls[i].key === 'frequency') {
          // At t=0 every frequency has the same phase. Compare both
          // frequencies at the same nonzero elapsed time, without autoplay.
          const step = f.getByRole('button', { name: 'Step forward', exact: true })
          await input.press('Home')
          await step.click()
          const slow = await pixels()
          await input.press('End')
          await step.click()
          moves = slow !== (await pixels())
          if (moves) stepped.push(i)
        }
        changed.push(moves)
        await f.getByRole('button', { name: 'Reset experiment', exact: true }).click()
      }
      if (opening) {
        observed.sliderChanges = changed
        if (stepped.length) observed.stepped = stepped
        assert.ok(
          changed.length === match.scene.controls.length && changed.every(Boolean),
          'Every slider must change the drawing',
        )
      }
      observed.canvasChanged = changed[0]
      assert.ok(observed.canvasChanged, 'Slider did not change the drawing')
    }
    if (benchmark && cachedOnly && match.scene.kind === 'waves') {
      const base = f.getByRole('button', { name: 'Sine', exact: true })
      const shifted = f.getByRole('button', { name: 'Cosine', exact: true })
      observed.basis = (await shifted.getAttribute('aria-pressed')) === 'true' ? 'cosine' : 'sine'
      await base.click()
      assert.equal(await base.getAttribute('aria-pressed'), 'true')
      await shifted.click()
      assert.equal(await shifted.getAttribute('aria-pressed'), 'true')
      await page.locator('#interastra-view').screenshot({
        path: join(shots, (demo ? 'demo' : 'oracle') + '-cosine-' + t + '.png'),
        scale: 'css',
      })
      await f.getByRole('button', { name: 'Reset experiment', exact: true }).click()
    }
    const measurement = await f.locator('.measure').innerText()
    const preset = { network: 'Train once', regression: 'Fit least squares', softmax: 'T = 0' }[
      match.scene.kind
    ]
    if (preset) {
      await f.getByRole('button', { name: preset, exact: true }).click()
      const next = await f.locator('.measure').innerText()
      if (match.scene.kind === 'softmax') assert.match(next, /100%/)
      console.log(preset, measurement.replaceAll('\n', ' '), '→', next.replaceAll('\n', ' '))
      await f.getByRole('button', { name: 'Reset experiment', exact: true }).click()
    }
    if (hosted && (!requireHit || cachedOnly)) {
      const compare = f.getByRole('button', { name: 'Compare', exact: true })
      await compare.click()
      const divider = f.getByRole('slider', { name: 'Reveal original lesson frame' })
      await divider.press('ArrowRight')
      assert.equal(await divider.inputValue(), '51')
      await capture('compare-' + t)
      await compare.click()
    }
    await f.getByRole('button', { name: 'Lesson evidence', exact: true }).click()
    await f
      .getByText(
        hosted
          ? /Astra · (?:native video and audio|(?:player|source) frames and native audio)/i
          : /native Astra audio/i,
      )
      .first()
      .waitFor()
    if (opening)
      await page.locator('#interastra-view').screenshot({
        path: join(shots, (demo ? 'demo-source-' : 'oracle-source-') + t + '.png'),
        scale: 'css',
      })
    if (hosted) await f.locator('.readSummary summary').click()
    if (match.heardRange || (hosted && match.analysis?.concepts[0].audio))
      await f.getByText(/^In the audio/).waitFor()
    if (!requireHit || cachedOnly) await capture('evidence-' + t)
    await page.keyboard.press('Escape')
    assert.equal((await calls()) - before, count, 'Local interaction called a model')
    if (hosted && !requireHit && process.argv.includes('--edit')) {
      const c = match.scene.controls[0]
      const next = Number((c.value + c.step <= c.max ? c.value + c.step : c.value - c.step).toFixed(5))
      const field = f.getByRole('textbox').last()
      const sent = performance.now()
      await field.fill(
        'Set ' + c.label + ' to ' + next + ' ' + c.unit + ' and leave the other controls unchanged.',
      )
      await f.getByRole('button', { name: 'Send change', exact: true }).click()
      await f.locator('.reply button[aria-label=Dismiss]').waitFor({ timeout: 80000 })
      assert.ok(Math.abs(Number(await range.inputValue()) - next) < 0.0001)
      assert.equal((await calls()) - before, count + 1)
      console.log(
        'Astra edit in',
        Math.round(performance.now() - sent),
        'ms',
        c.label,
        c.value,
        '→',
        next,
      )
      await capture('edit-' + t)
      await f.getByRole('button', { name: 'Undo', exact: true }).click()
      assert.ok(Math.abs(Number(await range.inputValue()) - c.value) < 0.0001)
    }
    if (hosted && process.argv.includes('--whole')) {
      const previous = await calls()
      await f.getByRole('button', { name: 'More options', exact: true }).click()
      await f.getByRole('button', { name: 'Explore entire video', exact: true }).click()
      await f.locator('.list, .loading.error').first().waitFor({ timeout: 225000 })
      if (await f.locator('.loading.error').count())
        throw Error(await f.locator('.loading.error').innerText())
      const concepts = await f.locator('.list .concept').allInnerTexts()
      const requests = (await calls()) - previous
      assert.ok(concepts.length)
      if (requireHit) assert.equal(requests, 0)
      console.log('Whole video:', concepts.length, 'concepts and', requests, 'model calls')
      await capture('whole-' + t)
    }
    await f.getByRole('button', { name: 'Back to ' + fmt(t), exact: true }).click()
    await page.locator('#interastra-view').waitFor({ state: 'detached' })
    const [time, paused, rate] = await video.evaluate((v) => [v.currentTime, v.paused, v.playbackRate])
    assert.equal(await video.evaluate((v) => v.muted), mutedBefore, 'Player mute state changed')
    assert.equal(
      await video.evaluate((v) => v.preservesPitch),
      pitchBefore,
      'Player pitch correction changed',
    )
    assert.ok(Math.abs(time - t) < 0.05 && paused && rate === 1.25, 'Playback restoration failed')
    if (demo || benchmark) console.log('Back restored playback at', time.toFixed(2), 's')
    if (benchmark) observed.back = time
  }
  if (benchmark) {
    const out = join(
      afterRebuild ? join(results, 'rebuilt') : results,
      rebuild ? 'rebuilds.jsonl' : cachedOnly ? 'reopens.jsonl' : 'attempts.jsonl',
    )
    let duration
    if (points[0] !== 0) {
      const previous = join(results, 'attempts.jsonl')
      assert.ok(existsSync(previous), 'First run must start at 0 to measure duration')
      duration = readFileSync(previous, 'utf8')
        .trim()
        .split('\n')
        .map((row) => JSON.parse(row))
        .find((row) => row.id === id && Number.isFinite(row.duration))?.duration
    }
    for (const percent of points) {
      at = percent === 0 ? 0 : Math.floor((duration * percent) / 100)
      if (!Number.isFinite(at)) throw Error('No lesson duration')
      const check = await observe('connection')
      if (check.paused && !cachedOnly) throw Error('Paused by the configured request limit')
      observed = { at, clicked: false }
      let failure
      try {
        await open(at)
        const seconds = await video.evaluate((v) => v.duration)
        if (duration !== undefined) assert.ok(Math.abs(seconds - duration) < 1)
        duration = seconds
        await experiment(at, cachedOnly)
      } catch (e) {
        failure = String(e.message).slice(0, 320)
        await capture('failure-' + at).catch(() => {})
        console.error('Failed at', at, failure)
        process.exitCode = 1
      }
      const state = await observe('connection')
      appendFileSync(
        out,
        JSON.stringify({
          id,
          version,
          percent,
          duration,
          ...observed,
          requestCount: state.calls,
          success: !failure,
          failure,
        }) + '\n',
      )
      if (state.paused || !duration) break
    }
    console.log('Completed benchmark for', id)
  } else {
    for (at of points) {
      await open(at)
      await experiment(at, cachedOnly)
      if (!cachedOnly) await experiment(at, true)
    }
    console.log('All one-click checks passed')
  }
} catch (e) {
  if (page && !page.isClosed()) await capture('failure-' + at).catch(() => {})
  if (demo && remote) console.log('Requests so far:', await calls().catch(() => 'unknown'))
  throw e
} finally {
  await ctx?.close()
  if (server) await new Promise((ok) => server.close(ok))
}
