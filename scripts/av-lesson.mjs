// Opt-in integration test. Use an authorized imported lesson. No sign-in,
// account automation, prompt submission, model request or video-specific rules.
import { chromium } from 'playwright'
import { resolve, join } from 'node:path'
import { mkdirSync, readFileSync, mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { execFileSync } from 'node:child_process'
import assert from 'node:assert/strict'
import { lesson, chooseCard, validateLesson } from '../src/core/lesson.ts'
import { fmt } from '../src/core/format.ts'
const [file, times] = process.argv.slice(2)
if (!file || !times) throw Error('Pass the lesson JSON path and a comma-separated list of seconds.')
const data = lesson.parse(JSON.parse(readFileSync(file, 'utf8')))
const id = data.video
const points = times.split(',').map(Number)
for (const at of points) {
  validateLesson(data, { id, at, duration: data.duration })
  assert.ok(chooseCard(data, at), 'No scene for requested time')
}
const desktop = process.argv.includes('--desktop')
const dir = resolve(desktop ? 'dist/testing' : 'dist/standalone')
let server, home
if (desktop) {
  home = mkdtempSync(join(tmpdir(), 'interastra-qa-'))
  process.env.INTERASTRA_HOME = home
  execFileSync(process.execPath, ['scripts/build.mjs', '--fixture'])
  ;({ server } = await import('../src/companion/server.ts'))
  await new Promise((ok, fail) => server.once('error', fail).listen(47631, '127.0.0.1', ok))
}
const shots = resolve('docs/screenshots')
mkdirSync(shots, { recursive: true })
const ctx = await chromium.launchPersistentContext('', {
  headless: process.argv.includes('--headless'),
  channel: 'chromium',
  viewport: { width: 1360, height: 850 },
  deviceScaleFactor: process.platform === 'darwin' && !process.argv.includes('--headless') ? 2 : 1,
  colorScheme: 'light',
  args: [
    '--disable-extensions-except=' + dir,
    '--load-extension=' + dir,
    '--mute-audio',
    '--autoplay-policy=no-user-gesture-required',
  ],
})
ctx.setDefaultTimeout(11500)
const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'))
const origin = worker.url().replace('worker.js', '')
const page = await ctx.newPage()
const cdp = await ctx.newCDPSession(page)
const tag = desktop ? 'desktop' : 'browser'
const capture = async (name) =>
  page.screenshot({
    path: join(shots, 'av-' + tag + '-' + name + '.png'),
    animations: 'disabled',
    scale: 'css',
  })
const video = page.locator('#movie_player video.html5-main-video').first()
const toolbar = page.locator('#interastra-button')
const guard = async () => {
  const errors = await page.locator('#movie_player.ytp-error').count()
  if (errors) throw Error('Playback unavailable')
}
let phase = 'watch'
const seek = async (at) => {
  await guard()
  await video.evaluate((v, t) => {
    v.pause()
    v.playbackRate = 1.25
    v.currentTime = t
  }, at)
  await page.waitForFunction(
    (t) => {
      const v = document.querySelector('#movie_player video.html5-main-video')
      return v?.paused && v.readyState >= 2 && !v.seeking && Math.abs(v.currentTime - t) < 0.02
    },
    at,
    { timeout: 35000 },
  )
}
const click = async (re) => {
  for (let n = 0; n < 30; n++) {
    const tree = (await cdp.send('Accessibility.getFullAXTree')).nodes
    const item = tree.find(
      (v) => !v.ignored && ['button', 'popUpButton'].includes(v.role?.value) && re.test(v.name?.value),
    )
    if (!item) {
      await page.waitForTimeout(65)
      continue
    }
    const { model } = await cdp.send('DOM.getBoxModel', { backendNodeId: item.backendDOMNodeId })
    const [x, y, , , r, b] = model.border
    await page.mouse.click((x + r) / 2, (y + b) / 2)
    return
  }
  throw Error('Missing toolbar control ' + re)
}
const panel = async () => {
  await page.locator('#interastra-view').waitFor()
  for (let i = 0; i < 140; i++) {
    const frame = page.frames().find((f) => f.url().startsWith(origin + 'index.html'))
    if (frame) return frame
    await page.waitForTimeout(35)
  }
  throw Error('Missing Interastra panel')
}
const button = (f, name) => f.getByRole('button', { name, exact: true })
const back = async (f, at) => {
  await button(f, 'Back to ' + fmt(at)).click()
  await page.locator('#interastra-view').waitFor({ state: 'detached' })
  const [time, paused, speed] = await video.evaluate((v) => [v.currentTime, v.paused, v.playbackRate])
  assert.ok(Math.abs(time - at) < 0.05 && paused && speed === 1.25, 'Did not restore playback')
}
const openReview = async () => {
  await toolbar.scrollIntoViewIfNeeded()
  await click(/^More ways to explore$/)
  await click(desktop ? /^Import reviewed lesson$/ : /^Analyze video and audio$/)
  const f = await panel()
  await f.locator('.avLesson').waitFor()
  return f
}
const ready = async (f) => {
  await f.locator('.workspace[data-ready="cached"] .model').waitFor()
  await f.evaluate(async () => {
    await document.fonts.ready
    await new Promise((resolve) => requestAnimationFrame(resolve))
  })
}
let phaseAt = points[0]
async function open(at) {
  await page.goto('https://www.youtube.com/watch?v=' + id + '&t=' + Math.floor(at) + 's', {
    waitUntil: 'domcontentloaded',
    timeout: 50000,
  })
  await page.bringToFront()
  const deadline = Date.now() + 75000
  while (Date.now() < deadline && !(await toolbar.isVisible())) {
    const skip = page
      .locator(
        '#movie_player.ad-showing button.ytp-skip-ad-button:visible,#movie_player.ad-showing .ytp-ad-skip-button:visible',
      )
      .first()
    if (await skip.isVisible()) await skip.click({ timeout: 1400 }).catch(() => {})
    await guard()
    await page.waitForTimeout(500)
  }
  await toolbar.waitFor()
  await seek(at)
}
try {
  console.log('Chrome', ctx.browser()?.version(), tag)
  await open(phaseAt)
  const duration = await video.evaluate((v) => v.duration)
  assert.ok(Math.abs(data.duration - duration) < 1, 'Wrong video duration')
  phase = 'handoff'
  let f = await openReview()
  if (desktop) {
    assert.equal(await f.locator('.avPrefer').count(), 0)
  } else {
    await f.locator('.avPrefer input').check()
    await f.getByText(/Saved scenes still open first/).waitFor()
    await back(f, phaseAt)
    await toolbar.click({ position: { x: 38, y: 17 } })
    f = await panel()
    await f.locator('.avLesson').waitFor()
    await f.locator('.avPrefer input:checked').waitFor()
  }
  assert.ok(
    await f.evaluate(() =>
      ['.avBody', '.avMain', '.avReply'].every((s) => {
        const el = document.querySelector(s)
        return el.scrollWidth <= el.clientWidth + 1
      }),
    ),
  )
  if (desktop) {
    const started = performance.now()
    await button(f, 'Prepare MP4').click()
    await f.waitForFunction(
      () =>
        !document.querySelector('.avLink').hidden ||
        !document.querySelector('.avActions button').disabled,
      undefined,
      { timeout: 177000 },
    )
    assert.ok(await f.locator('.avLink').isVisible(), await f.locator('.avNote').innerText())
    console.log('Prepared MP4 in', Math.round(performance.now() - started), 'ms')
  }
  const link = await f.locator('.avLink').getAttribute('href')
  assert.equal(new URL(link).protocol, 'codex:')
  const prompt = new URL(link).searchParams.get('prompt')
  assert.ok(prompt.includes(id) && prompt.includes('Video Understanding'))
  assert.equal(prompt.includes('yt-' + id + '.mp4'), desktop)
  await capture('handoff')
  // Exercise both clipboard paths without touching the system clipboard.
  // The Work prompt must omit the Mac path while Review prompt always
  // corresponds to the local draft after a successful copy.
  phase = 'copy'
  await f.evaluate(() => {
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: async (text) => (window.copiedPrompt = text) },
    })
  })
  await button(f, 'Copy prompt').click()
  await f.getByText(/Paste the prompt alongside/).waitFor()
  const portable = await f.evaluate(() => window.copiedPrompt)
  assert.ok(portable.includes(id) && portable.includes('attached to this message'))
  assert.ok(!portable.includes('yt-' + id + '.mp4'))
  const preview = f.locator('.avPrompt')
  await f.locator('.avDetails summary').click()
  assert.equal(await preview.inputValue(), prompt)
  await f.locator('.avDetails summary').click()
  await f.evaluate(() => {
    navigator.clipboard.writeText = async () => {
      throw Error('No clipboard access')
    }
    document.execCommand = () => false
  })
  await button(f, 'Copy prompt').click()
  await f.getByText(/prompt is selected/).waitFor()
  assert.equal(await preview.inputValue(), portable)
  assert.ok(await preview.evaluate((t) => t.selectionStart === 0 && t.selectionEnd === t.value.length))
  await f.locator('.avDetails summary').click()
  await f.waitForFunction((text) => document.querySelector('.avPrompt').value === text, prompt)
  phase = 'validation'
  const field = f.locator('.avInput')
  await field.fill(
    JSON.stringify({
      ...data,
      video: id.split('').reverse().join('') === id ? 'otherVideo0' : id.split('').reverse().join(''),
    }),
  )
  await button(f, 'Review scenes').click()
  await f.getByText(/different video/).waitFor()
  await field.fill(JSON.stringify(data))
  await button(f, 'Review scenes').click()
  await f.locator('.avRow').first().waitFor()
  assert.equal(await f.locator('.avRow').count(), data.scenes.length)
  await capture('review')
  await button(f, 'Edit response').click()
  await f.locator('input[type=file]').setInputFiles(resolve(file))
  await f.locator('.avRow').first().waitFor()
  phase = 'accept'
  const start = performance.now()
  await button(f, 'Save and open').click()
  await ready(f)
  console.log('Review click to first render', Math.round(performance.now() - start), 'ms')
  phase = 'in-scene handoff'
  const draft = f.locator('.change input')
  await draft.fill('Unsent edit')
  await button(f, 'More options').click()
  await button(f, desktop ? 'Import reviewed lesson' : 'Analyze video and audio').click()
  await button(f, 'Back to experiment').click()
  assert.equal(await draft.inputValue(), 'Unsent edit')
  await openReview()
  await page.keyboard.press('Escape')
  await f.locator('.avDialog').waitFor({ state: 'detached' })
  assert.equal(await draft.inputValue(), 'Unsent edit')
  await back(f, phaseAt)
  phase = 'reload'
  // A fresh watch document verifies persistence and avoids asking YouTube
  // to fetch a distant segment from an expired player buffer.
  for (const at of points) {
    phase = 'reopen'
    phaseAt = at
    await open(at)
    await toolbar.scrollIntoViewIfNeeded()
    const selected = chooseCard(data, at)
    const start = performance.now()
    await toolbar.click({ position: { x: 38, y: 17 } })
    const view = await panel()
    await ready(view)
    const elapsed = Math.round(performance.now() - start)
    const title = await view.locator('.title').innerText()
    const text = await view.locator('.status').innerText()
    const measurement = await view.locator('.measure').innerText()
    assert.equal(title.trim(), selected.title)
    assert.ok(text.includes(fmt(selected.at)) && text.includes('video & audio'))
    console.log({
      at,
      source: selected.at,
      ms: elapsed,
      title,
      status: text.replaceAll('\n', ' '),
      measurement: measurement.replaceAll('\n', ' '),
    })
    await capture(String(at))
    phase = 'controls'
    const slider = view.locator('.range input[type=range]').first()
    await slider.press('ArrowRight')
    assert.notEqual(await view.locator('.measure').innerText(), measurement)
    await button(view, 'Reset experiment').click()
    if (selected.kind === 'regression') {
      await button(view, 'Fit least squares').click()
      assert.notEqual(await view.locator('.measure').innerText(), measurement)
      await button(view, 'Reset experiment').click()
    }
    if (selected.kind === 'softmax') {
      await button(view, 'T = 0').click()
      assert.ok((await view.locator('.measure').innerText()).includes('100%'))
      await button(view, 'Reset experiment').click()
    }
    phase = 'evidence'
    await button(view, 'Lesson evidence').click()
    await view.getByText('In the audio · ' + fmt(selected.heard[0])).waitFor()
    await page.keyboard.press('Escape')
    phase = 'restore'
    await back(view, at)
  }
  phase = 'library'
  await toolbar.scrollIntoViewIfNeeded()
  await click(/^Saved scenes \(\d+\)$/)
  const stored = await panel()
  await stored.locator('.savedRow').first().waitFor()
  assert.equal(await stored.locator('.savedRow').count(), data.scenes.length)
  await capture('library')
  console.log(
    'Validated real YouTube playback, review, evidence, controls, history, reload and restoration.',
  )
} catch (e) {
  console.error('Failed at', phase, phaseAt)
  await capture('failure').catch(() => {})
  throw e
} finally {
  await ctx.close()
  if (server) await new Promise((done) => server.close(done))
  if (home) rmSync(home, { recursive: true, force: true })
}
