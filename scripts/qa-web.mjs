// The default checks examples, browser persistence and a revocable share.
// Explicit --lessons, --generate, --moment, --file, --edit and --source
// checks can use the live allowance. --blocked alone simulates a source failure.
import { chromium } from 'playwright'
import assert from 'node:assert/strict'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { createHash } from 'node:crypto'
import { catalog } from '../src/web/examples.ts'
import { parseLesson, watchLink } from '../src/web/model.ts'
const args = process.argv.slice(2)
const use = (opt) => args.includes('--' + opt)
const only = args.find((a) => a.startsWith('--only='))?.slice(7)
const sourceUrl = args.find((a) => a.startsWith('--source='))?.slice(9)
const requested = sourceUrl === undefined ? undefined : parseLesson(sourceUrl)
if (use('expect-fallback') || use('expect-prepared')) {
  assert.ok(requested && !use('blocked'), 'Supply --source=YOUTUBE_URL')
  assert.ok(!(use('expect-fallback') && use('expect-prepared')))
}
if (requested) assert.ok(!use('lessons') && !use('paused'))
if (only !== undefined) assert.ok(use('lessons') && catalog.some((item) => item.slug === only))
const site = 'https://interastra.dev'
const outputs = resolve('docs/screenshots/web')
mkdirSync(outputs, { recursive: true })
const log = (what, details) => console.log(what, JSON.stringify(details))
const browser = await chromium.launch({
  channel: 'chromium',
  headless: true,
  args: [
    '--disable-extensions',
    '--no-proxy-server',
    '--host-resolver-rules=MAP *.ts.net ~NOTFOUND',
    '--mute-audio',
  ],
})
const errors = []
const pageFor = async () => {
  const p = await browser.newPage({ viewport: { width: 1365, height: 854 }, reducedMotion: 'reduce' })
  p.setDefaultTimeout(10500)
  p.on('pageerror', (e) => errors.push(e.message.slice(0, 140)))
  p.on('console', (m) => {
    if (
      m.type() === 'error' &&
      m.text().includes('Content Security Policy') &&
      m.location().url.startsWith(site)
    )
      errors.push(m.text().slice(0, 90))
  })
  return p
}
const page = await pageFor()
const $ = (s) => page.locator(s)
const press = async (s) => $(s).click()
const btn = (name) => page.getByRole('button', { name, exact: true }).click()
const text = async (s) => (await $(s).innerText()).trim()
const shot = async (name, p = page) =>
  p.screenshot({ path: outputs + '/web-' + name + '.png', fullPage: true })
const paint = async (p = page) =>
  p.evaluate(() => new Promise((res) => requestAnimationFrame(() => requestAnimationFrame(() => res()))))
const digest = async (canvas) =>
  createHash('sha256')
    .update(await canvas.screenshot())
    .digest('hex')
const controls = async (p = page) =>
  p.locator('#fullStage input[type=range]').evaluateAll((ns) => ns.map((n) => [n.id, n.value]))
const scene = '#fullStage canvas.model'
const submit = async (url) => {
  await $('#link').fill(url)
  await press('#startForm .make')
}
const close = () => press('#close')
const root = 'https://www.youtube.com/watch?v=wjZofJX0v4M'
let starts = 0,
  reads = 0
page.on('request', (r) => {
  if (r.url() === site + '/api/start') starts++
  if (r.url() === site + '/api/read') reads++
})
async function change(prefix) {
  const el = $(prefix + ' input[type=range]:visible').first()
  const canvas = $(prefix + ' canvas.model')
  await paint()
  const previous = await digest(canvas)
  const initial = await el.inputValue()
  const key = await el.evaluate((i) =>
    Math.abs(i.value - i.min) > Math.abs(i.value - i.max) ? 'Home' : 'End',
  )
  await el.press(key)
  await paint()
  assert.notEqual(await el.inputValue(), initial)
  assert.notEqual(
    await digest(canvas),
    previous,
    'moving ' + (await el.getAttribute('id')) + ' should change the canvas',
  )
  return [await el.getAttribute('id'), initial, await el.inputValue()]
}
async function saveAndCompare() {
  const title = await text('#sceneTitle')
  const state = await controls()
  if ((await text('#save')) === 'Save') await press('#save')
  await press('#saved')
  await press('.saveRow:first-child .openItem')
  assert.equal(await text('#sceneTitle'), title)
  assert.deepEqual(await controls(), state)
  log('saved', title)
}
async function checkShare() {
  const title = await text('#sceneTitle')
  const state = await controls()
  const n = starts
  await press('#share')
  assert.equal(await $('.copyRow').count(), 0)
  await btn('Create link')
  await page.waitForSelector('.copyRow input, #modal .error')
  if (await $('#modal .error').count()) throw Error(await text('#modal .error'))
  const link = await $('.copyRow input').inputValue()
  assert.ok(/^https:\/\/interastra\.dev\/#s=[\w-]{24}$/.test(link))
  await close()
  const p = await pageFor()
  try {
    await p.goto(link)
    await p.waitForSelector(scene + ',#modal[open]')
    assert.equal(await p.locator('#sceneTitle').innerText(), title)
    assert.deepEqual(await controls(p), state)
    assert.match(await p.locator('#originLine').innerText(), /Shared experiment/)
    await shot('shared', p)
    await p.reload()
    await p.locator(scene).waitFor()
    assert.deepEqual(await controls(p), state)
  } finally {
    await press('#saved')
    await btn('Manage shared links')
    const row = $('.linkItem').first()
    assert.ok((await row.locator('input').inputValue()) === link)
    await row.getByRole('button', { name: 'Revoke link' }).click()
    await btn('Confirm removal')
    await page.getByText('Link revoked.', { exact: true }).waitFor()
    await close()
  }
  await p.reload()
  await p.locator('#modal[open]').waitFor()
  assert.match(await p.locator('#dialogName').innerText(), /Couldn’t open/)
  await p.close()
  assert.equal(starts, n)
  log('sharing', { crossBrowser: true, reload: true, revoke: true })
}
async function comparisonLayout() {
  const layout = await $('#fullStage .controls').evaluate((n) => ({
    width: innerWidth,
    clipped: n.scrollHeight > n.clientHeight + 1,
    wider: document.documentElement.scrollWidth > innerWidth,
    playerFits: document.querySelector('#playerMount').getBoundingClientRect().right <= innerWidth,
    sliderRows: new Set(
      [...n.querySelectorAll('.range')].map((row) => row.getBoundingClientRect().bottom),
    ).size,
    sliders: n.querySelectorAll('.range').length,
  }))
  assert.ok(!layout.clipped && !layout.wider && layout.playerFits, JSON.stringify(layout))
  if (layout.width >= 1100 && layout.sliders === 4) assert.ok(layout.sliderRows <= 2)
}
async function checkPlayer(play = false) {
  if (await $('#source').isHidden()) await press('#compare')
  await comparisonLayout()
  if (await $('#sourceModes').isVisible()) await btn('Video')
  const frame = $('#playerMount iframe')
  assert.ok((await frame.getAttribute('src')).startsWith('https://player.interastra.dev/?v='))
  const embedded = frame.contentFrame().locator('iframe')
  assert.ok((await embedded.getAttribute('src')).startsWith('https://www.youtube-nocookie.com/embed/'))
  await page.waitForFunction(
    () =>
      !document.getElementById('useTime').disabled ||
      /unavailable|loading|couldn’t play/.test(document.getElementById('embedNote').textContent),
    null,
    { timeout: 16000 },
  )
  const ready = await $('#useTime').isEnabled()
  let advances = false
  if (ready && play) {
    const start = (await $('#when').inputValue()).split(':').reduce((s, n) => s * 60 + Number(n), 0)
    const yt = embedded.contentFrame()
    const playButton = yt.locator('.ytp-large-play-button:visible,.ytp-play-button:visible').first()
    if (await playButton.isVisible()) await playButton.click()
    else await embedded.click()
    advances = await page
      .waitForFunction(
        (t) => {
          const at = document
            .getElementById('useTime')
            .textContent.slice(4)
            .split(':')
            .reduce((s, n) => s * 60 + Number(n), 0)
          return at >= t + 1 && at < t + 28
        },
        start,
        { timeout: 22000 },
      )
      .then(
        () => true,
        () => false,
      )
    if (advances) await press('#useTime')
  }
  await shot('compare')
  log('player', { ready, advances, at: await $('#when').inputValue(), note: await text('#embedNote') })
  assert.ok(ready || /unavailable|loading|couldn’t play/.test(await text('#embedNote')))
  if (use('play')) assert.ok(advances, 'The embed must report real playback progress')
  if (use('gallery')) {
    const initial = page.viewportSize()
    for (const width of [1100, 840, 390, 320]) {
      await page.setViewportSize({ width, height: 820 })
      await paint()
      await comparisonLayout()
    }
    await page.setViewportSize(initial)
    log('compare widths', [1100, 840, 390, 320])
  }
  await press('#compare')
}
async function checkStill(name = 'reference') {
  if (await $('#source').isHidden()) await press('#compare')
  const frame = $('#playerMount img')
  await frame.waitFor()
  await comparisonLayout()
  const [width, height] = await frame.evaluate(async (n) => {
    await n.decode()
    return [n.naturalWidth, n.naturalHeight]
  })
  assert.ok(width > 150 && height > 70)
  assert.equal(await $('#playerMount iframe').count(), 0)
  assert.equal(await $('#useTime').isVisible(), false)
  assert.equal(
    await page.evaluate(() => Object.values(localStorage).some((v) => v.includes('data:image/'))),
    false,
  )
  log('comparison', { width, height, stored: false })
  await shot(name)
  await press('#compare')
}
async function recovery() {
  await press('#compare')
  await $('#useTime:not([disabled])').waitFor()
  const selected = await $('#when').inputValue()
  const start = selected.split(':').reduce((s, n) => s * 60 + Number(n), 0)
  const iframe = $('#playerMount iframe')
  const box = await iframe.boundingBox()
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2)
  await page.waitForFunction(
    (t) => {
      const use = document.getElementById('useTime')
      const current = use.textContent
        .slice(4)
        .split(':')
        .reduce((s, n) => s * 60 + Number(n), 0)
      return document.querySelector('#embedNote button') || current >= t + 1
    },
    start,
    { timeout: 29000 },
  )
  const offered = await $('#embedNote button').isVisible()
  if (offered) {
    await shot('recovery')
    await btn('Play from beginning')
    await page.waitForFunction(
      () => {
        const t = document.getElementById('useTime').textContent
        return /^Use 00:0[1-9]/.test(t)
      },
      null,
      { timeout: 18000 },
    )
    await shot('restarted')
  }
  assert.equal(await $('#when').inputValue(), selected)
  log('recovery', { offered, selected, player: await text('#useTime') })
  await press('#compare')
}
async function throttle() {
  // Run in a dedicated test session. Every attempt asks for a position
  // past the end of this prepared lesson, rejected before any model call.
  assert.equal(starts, 0)
  const url = root + '&t=9999s'
  for (let i = 0; i < 7; i++) {
    const start = page.waitForResponse((r) => r.url() === site + '/api/start')
    await submit(url)
    const reply = await start
    await $('#pending.failed').waitFor()
    const msg = await text('#jobStatus')
    if (i < 6) {
      assert.match(msg, /past the end/)
    } else {
      assert.equal(reply.status(), 429)
      assert.match(msg, /wait a minute/)
      await shot('throttle')
    }
    await press('.backHome')
  }
  await $('#homeStage .model').waitFor()
  await press('#saved')
  await press('.saveRow:first-child .openItem')
  await $(scene).waitFor()
  const status = page.waitForResponse((r) => r.url() === site + '/api/connection')
  await page.reload()
  assert.equal((await (await status).json()).calls, first.calls)
  assert.equal(reads, 0)
  log('throttle', { starts, saved: true, reads })
}
async function smoke() {
  await submit('')
  assert.equal(await $('#dialogBody .openItem').count(), catalog.length)
  await close()
  assert.equal(starts, 0)
  for (let i = 0; i < 4; i++) {
    await $('#subjects button').nth(i).click()
    assert.match(await text('#credit'), /Pre-generated with Astra/)
    const changed = await change('#homeStage')
    await press('#expand')
    await $(scene).waitFor()
    const state = await controls()
    assert.ok(state.some(([k, v]) => k === changed[0] && v === changed[2]))
    log('example', { name: await text('#sceneTitle'), changed })
    await shot('example-' + i)
    if (i === 0) {
      await saveAndCompare()
      if (!use('offline')) await checkShare()
      if (use('recover')) await recovery()
    }
    if (i === 2 && !use('offline')) await checkPlayer(use('play'))
    await press('.backHome')
  }
  await page.reload()
  await press('#saved')
  await press('.saveRow:first-child .openItem')
  assert.match(await text('#originLine'), /Saved/)
  await press('.backHome')
  await submit('https://example.org/embed/somevideo')
  assert.match(await text('#validation'), /YouTube/)
  await press('#pickLesson')
  assert.equal(await $('#dialogBody .openItem').count(), 4)
  await shot('choose')
  await $('#dialogBody .openItem').nth(1).click()
  assert.equal(await $('#link').inputValue(), root)
  assert.equal(await $('#validation').isVisible(), false)
  assert.equal(starts, 0)
  await press('.chrome')
  assert.equal(await $('#modal a[download]').getAttribute('href'), '/Interastra-for-Chrome.zip')
  await close()
  log('smoke', { starts, reads })
  if (use('throttle')) await throttle()
}

// Exercise the real static site during a simulated API outage. Only block
// backend calls in this new context. No fixtures or replacement responses.
async function gallery() {
  const p = await pageFor()
  const unexpected = []
  await p.route(site + '/api/**', (r) => {
    if (r.request().url() !== site + '/api/connection')
      unexpected.push(new URL(r.request().url()).pathname)
    return r.abort('connectionrefused')
  })
  p.on('request', (r) => {
    if (new URL(r.url()).hostname.includes('youtube')) unexpected.push('video')
  })
  try {
    for (const [w, h] of [
      [390, 844],
      [320, 680],
      [768, 1024],
      [1024, 760],
      [1440, 900],
    ]) {
      await p.setViewportSize({ width: w, height: h })
      await p.goto(site + '/')
      await p.locator('#homeStage canvas.model').waitFor()
      await p.locator('#availability').waitFor()
      await p.evaluate(() => document.fonts.ready)
      assert.equal(await p.evaluate(() => document.documentElement.scrollWidth), w)
      await shot('no-api-' + w, p)
      for (const item of catalog) {
        const url = site + '/#example=' + item.slug
        await p.goto(url)
        await p.getByRole('heading', { name: item.base.scene.title, exact: true }).waitFor()
        await paint(p)
        assert.match(await p.locator('#originLine').innerText(), /Pre-generated example/)
        assert.equal(
          await p.evaluate(() => document.documentElement.scrollWidth),
          w,
          item.slug + ' at ' + w + 'px',
        )
        const canvas = p.locator(scene)
        assert.ok((await canvas.boundingBox()).width >= 258)
        const slider = p.locator('#adjust-' + item.focus)
        const initial = await slider.inputValue()
        await slider.press(await slider.evaluate((i) => (i.value === i.max ? 'Home' : 'End')))
        assert.notEqual(await slider.inputValue(), initial)
        if (w === 390) await shot('mobile-' + item.slug, p)
        if (item === catalog[0] && w === 390) {
          await p.locator('#save').click()
          await p.reload()
          await p.locator('#saved').click()
          await p.locator('.saveRow .openItem').first().click()
          assert.notEqual(await slider.inputValue(), initial)
        }
      }
      log('no-api', { width: w, examples: catalog.length })
    }
    assert.deepEqual(unexpected, [])
  } catch (e) {
    await shot('gallery-error', p)
    throw e
  } finally {
    await p.close()
  }
}
async function paused() {
  assert.ok(first.paused)
  await $('#availability').waitFor()
  await submit(root)
  await $('#pending.failed').waitFor({ timeout: 30000 })
  log('paused', [await text('#jobTitle'), await text('#jobStatus')])
  assert.match(await text('#jobStatus'), /paused|allowance|limit/i)
  await shot('paused')
  await press('#jobActions .quiet')
  await $('#homeStage .model').waitFor()
}
async function runJob(name, trigger) {
  assert.ok(!first.paused, 'Live generation is disabled')
  const n = starts
  const before = reads
  const stages = new Set()
  let report
  const watch = async (r) => {
    if (![site + '/api/start', site + '/api/poll'].includes(r.url())) return
    const j = await r.json().catch(() => null)
    if (j?.state === 'working' && j.stage) stages.add(j.stage)
    if (j && j.state && j.state !== 'working')
      report = {
        state: j.state,
        samples: j.samples,
        calls: j.calls,
        totalMs: j.totalMs,
        at: j.entry?.base.at,
        kind: j.entry?.base.scene?.kind,
        audio: j.entry?.base.audio,
        cached: j.fromCache,
      }
  }
  page.on('response', watch)
  await page.evaluate(() => {
    window.t0 = performance.now()
    for (const q of ['#startForm', '#editForm', '#moment', '#file']) {
      const target = document.querySelector(q)
      target.addEventListener(
        q === '#moment' ? 'click' : q === '#file' ? 'change' : 'submit',
        () => {
          window.t0 = performance.now()
        },
        { once: true, capture: true },
      )
    }
  })
  await trigger()
  if (name === 'edit') {
    await page.waitForFunction(
      () => !document.getElementById('edit').disabled && !document.getElementById('answer').hidden,
      null,
      { timeout: 125000 },
    )
  } else {
    await page
      .locator('#pending.failed:visible,#fullStage canvas.model:visible')
      .first()
      .waitFor({ timeout: 400000 })
  }
  await paint()
  const elapsed = await page.evaluate(() => Math.round(performance.now() - window.t0))
  page.off('response', watch)
  assert.equal(starts, n + 1)
  log(name, { elapsed, reads: reads - before, ...report })
  if (stages.size) log('stages', [...stages])
  await shot(name)
  if (name === 'blocked') {
    assert.equal(await text('#jobTitle'), 'This lesson needs another source')
    assert.match(await text('#jobStatus'), /No model request was made/)
    await btn('Get the Chrome extension')
    assert.ok(await $('#modal a[download]').isVisible())
    await close()
    return
  }
  if (name === 'edit') {
    log('answer', await text('#answer'))
    assert.equal(await $('#edit').inputValue(), '')
    return
  }
  if (await $('#pending.failed').isVisible()) throw Error(await text('#jobStatus'))
  log('render', {
    title: await text('#sceneTitle'),
    origin: await text('#originLine'),
    controls: await controls(),
  })
  assert.ok(report?.state === 'done')
  assert.equal(report.cached, false, 'Expected a fresh, individually measured generation')
  assert.ok(report.calls > 0)
  assert.ok(report.samples > 0)
  await press('#details')
  log('evidence', (await text('#dialogBody')).slice(0, 330))
  await close()
  assert.equal(await text('#save'), 'Saved')
  return { stages, report }
}
// A separate visitor requests the end of the maximum permitted duration.
// Only the actual source can establish the duration. This cannot start a model
// job, even if the requester accidentally supplies a full 24-hour video.
async function verifySourceReuse(id) {
  const p = await pageFor()
  const stages = new Set()
  let submitted = 0
  try {
    const connection = () => p.waitForResponse((r) => r.url() === site + '/api/connection')
    const firstVisit = connection()
    await p.goto(site, { waitUntil: 'domcontentloaded' })
    const before = await (await firstVisit).json()
    p.on('response', async (r) => {
      if (r.url() === site + '/api/start') submitted++
      if (![site + '/api/start', site + '/api/poll'].includes(r.url())) return
      const data = await r.json().catch(() => null)
      if (data?.state === 'working') stages.add(data.stage)
    })
    const after = p.waitForResponse((r) => submitted === 1 && r.url() === site + '/api/connection')
    await p.locator('#link').fill(watchLink({ id, at: 86400 }))
    const start = performance.now()
    await p.locator('#startForm .make').click()
    await p.locator('#pending.failed').waitFor()
    const elapsed = Math.round(performance.now() - start)
    const end = await (await after).json()
    assert.match(await p.locator('#jobStatus').innerText(), /past the end/)
    assert.equal(end.calls, before.calls)
    assert.equal(submitted, 1)
    assert.ok([...stages].every((stage) => stage === 'Waiting for the server'))
    log('second visitor duration check', {
      elapsed,
      stages: [...stages],
      calls: end.calls - before.calls,
    })
  } finally {
    await p.close()
  }
}
async function live() {
  if (requested && !use('blocked')) {
    const { stages, report } = await runJob('source', () => submit(sourceUrl))
    assert.equal(reads, 0)
    assert.ok(report.audio)
    if (use('expect-fallback')) {
      assert.ok(stages.has('Preparing the full lesson on a second connection'))
      assert.ok([...stages].some((s) => s.startsWith('Saving the lesson')))
    }
    if (use('expect-prepared')) {
      assert.ok(
        ![...stages].some((s) =>
          /Checking the source|Preparing the authorized video|second connection|Saving the lesson/.test(
            s,
          ),
        ),
      )
      assert.ok([...stages].every((s) => !s.includes('from the player')))
    }
    await checkStill('source-frame')
    log('interactive', await change('#fullStage'))
    await saveAndCompare()
    await verifySourceReuse(requested.id)
    await press('.backHome')
  }
  if (use('lessons')) {
    for (const [i, entry] of catalog.entries()) {
      if (only && entry.slug !== only) continue
      await press('#pickLesson')
      await $('#dialogBody .openItem').nth(i).click()
      const url = new URL(await $('#link').inputValue())
      assert.equal(url.searchParams.get('v'), entry.base.id)
      assert.equal(url.searchParams.has('t'), false)
      await runJob('fresh-' + entry.slug, () => press('#startForm .make'))
      assert.match(await text('#originLine'), /Frames \+ audio/)
      await checkStill('fresh-source-' + entry.slug)
      log('interactive', await change('#fullStage'))
      await saveAndCompare()
      await press('.backHome')
    }
    assert.equal(starts, only ? 1 : catalog.length)
    assert.equal(Number(await text('#savedCount')), starts)
    return
  }
  if (use('blocked')) {
    if (!requested) {
      log('recovery fixture', 'Simulated acquisition failure in Chrome')
      await page.route(
        site + '/api/start',
        (route) =>
          route.fulfill({ status: 400, json: { error: 'YouTube did not provide a usable copy.' } }),
        { times: 1 },
      )
    }
    const [quota] = await Promise.all([
      page.waitForResponse((r) => starts === 1 && r.url() === site + '/api/connection', {
        timeout: 90000,
      }),
      runJob('blocked', () => submit(sourceUrl ?? root)),
    ])
    const { calls } = await quota.json()
    assert.equal(calls, first.calls)
    await press('#jobActions .make')
    assert.equal(await $('#dialogBody .openItem').count(), catalog.length)
    await close()
    assert.ok(await $('#pending.failed').isVisible())
    await press('#jobActions .make')
    await $('#dialogBody .openItem').nth(1).click()
    assert.equal(await $('#link').inputValue(), root)
    assert.ok(await $('#link').isVisible())
    assert.equal(starts, 1)
    log('recovery', { chosen: 'lesson', extraJobs: starts - 1, modelCalls: calls - first.calls })
  }
  if (use('file')) {
    await press('.fileAction')
    const choice = page.waitForEvent('filechooser')
    await btn('Choose video and start')
    const picker = await choice
    await runJob('local-file', () => picker.setFiles(resolve('samples/orbit.mp4')))
    assert.ok(await $('#share').isHidden())
    assert.ok(reads > 0)
    await press('#compare')
    await $('#playerMount video[controls]').waitFor()
    await shot('file-compare')
    await press('#compare')
    log('localControl', await change('#fullStage'))
    await saveAndCompare()
    await press('.backHome')
  }
  if (use('generate')) {
    const stamp = args.find((a) => /^--at=\d+$/.test(a))?.slice(5) || '0'
    const url = root + '&t=' + stamp + 's'
    const picked = use('blocked') && !use('file') && stamp === '0'
    await runJob('generate-' + stamp, () => (picked ? press('#startForm .make') : submit(url)))
    await checkStill()
    assert.match(await text('#originLine'), /Frames \+ audio/)
    log('liveControl', await change('#fullStage'))
    if (use('share')) await checkShare()
    if (use('compare')) await checkPlayer(use('play'))
    const state = await controls()
    const n = starts
    await press('.backHome')
    await submit(url)
    await $('#modal[open]').waitFor()
    assert.match(await text('#dialogName'), /explored this part/)
    await press('#dialogBody .openItem:first-of-type')
    assert.deepEqual(await controls(), state)
    assert.equal(starts, n)
    log('duplicate prompt', true)
  }
  if (use('moment')) {
    if (!use('generate')) {
      await $('#subjects button').nth(1).click()
      await press('#expand')
    }
    await press('#compare')
    await $('#when').fill('08:42')
    await runJob('moment', () => press('#moment'))
    assert.equal(await $('#when').inputValue(), '08:42')
    await press('#compare')
    log('momentControl', await change('#fullStage'))
  }
  if (use('edit')) {
    if (!use('generate') && !use('moment')) {
      await $('#subjects button').first().click()
      await press('#expand')
    }
    const control = $('#fullStage input[type=range]:visible').first()
    const [label, value] = await control.evaluate((e) => [
      e.labels[0].textContent,
      Math.abs(e.value - e.min) > Math.abs(e.value - e.max) ? e.min : e.max,
    ])
    await $('#edit').fill('Set ' + label + ' to ' + value + ' and explain the effect briefly.')
    await runJob('edit', () => press('#send'))
    assert.equal(Number(await control.inputValue()), Number(value))
    await saveAndCompare()
  }
}
let first
try {
  const [r] = await Promise.all([
    page.waitForResponse((response) => response.url() === site + '/api/connection'),
    page.goto(site, { waitUntil: 'domcontentloaded' }),
  ])
  first = await r.json()
  await $('#homeStage .model').waitFor()
  log('site', { chrome: browser.version(), ...first })
  if (
    use('paused') ||
    (!requested &&
      !args.some((a) =>
        ['--lessons', '--generate', '--blocked', '--file', '--edit', '--moment'].includes(a),
      ))
  )
    await smoke()
  if (use('paused')) await paused()
  if (use('gallery')) await gallery()
  await live()
  assert.deepEqual(errors, [])
} catch (e) {
  const state = await page
    .evaluate(() => ({
      title: document.getElementById('jobTitle')?.textContent,
      message: document.getElementById('jobStatus')?.textContent,
      answer: document.getElementById('answer')?.textContent,
    }))
    .catch(() => ({}))
  log('failure', { ...state, errors })
  await shot('error').catch(() => {})
  throw e
} finally {
  await browser.close()
}
