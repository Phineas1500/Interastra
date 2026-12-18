// Install exactly the archive offered to public visitors. Pass --generate
// only to test a real authorized YouTube lesson. A website download can be
// reused here, while saved scenes must remain private to each installation.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { parseLesson, watchLink } from '../src/web/model.ts'
const position = parseLesson(
  process.argv.find((arg) => arg.startsWith('--source='))?.slice(9) ??
    'https://youtu.be/d8IDtE-Ea0o?t=202',
)
const prepared = process.argv.includes('--expect-prepared')
const fromPlayer = process.argv.includes('--expect-player')
if (prepared || fromPlayer) assert.ok(process.argv.includes('--generate') && !(prepared && fromPlayer))
const site = 'https://interastra.dev'
const folder = mkdtempSync(join(tmpdir(), 'interastra-public-qa-'))
const { id } = JSON.parse(readFileSync('static/web/identity.json', 'utf8'))
const extension = 'chrome-extension://' + id
const artifacts = resolve('docs/screenshots/web')
mkdirSync(artifacts, { recursive: true })
const options = {
  channel: 'chromium',
  headless: true,
  viewport: { width: 1365, height: 854 },
  reducedMotion: 'reduce',
  acceptDownloads: true,
}
const args = ['--no-proxy-server', '--host-resolver-rules=MAP *.ts.net ~NOTFOUND', '--mute-audio']
let browser
const hash = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
let count = 0,
  observed
async function lesson(page) {
  const t = position.at
  await page.goto(watchLink(position), {
    waitUntil: 'domcontentloaded',
  })
  await page.bringToFront()
  const toolbar = page.locator('#interastra-button')
  await toolbar.waitFor({ timeout: 75000 })
  const video = page.locator('#movie_player video.html5-main-video').first()
  await page.waitForFunction(
    (t) => {
      const v = document.querySelector('#movie_player video.html5-main-video')
      return (
        v &&
        v.readyState >= 2 &&
        !v.seeking &&
        !v.closest('.ad-showing') &&
        v.duration > t &&
        Math.abs(v.currentTime - t) < 24
      )
    },
    t,
    { timeout: 65000 },
  )
  await video.evaluate((v, t) => {
    v.pause()
    v.currentTime = t
  }, t)
  await page.waitForFunction(
    (t) => {
      const v = document.querySelector('#movie_player video.html5-main-video')
      return v?.paused && Math.abs(v.currentTime - t) < 0.1 && !v.seeking && v.readyState >= 2
    },
    t,
    { timeout: 25000 },
  )
  await toolbar.scrollIntoViewIfNeeded()
  await page.waitForTimeout(420)
  const started = performance.now()
  await toolbar.click({ position: { x: 36, y: 17 } })
  await page.locator('#interastra-view').waitFor()
  const f =
    page.frames().find((f) => f.url().startsWith(extension + '/index.html')) ||
    (await page.waitForEvent('framenavigated', (f) => f.url().startsWith(extension + '/index.html')))
  const state = f
    .locator(
      '.workspace[data-ready] .model,.loading.error,.avLesson,.notice:not(:empty),.savedPicker .savedActions',
    )
    .first()
  await state.waitFor({ timeout: 225000 })
  const elapsed = Math.round(performance.now() - started)
  await page.locator('#interastra-view').screenshot({ path: join(artifacts, 'fallback-scene.png') })
  if (!(await f.locator('canvas.model').isVisible())) throw Error((await state.innerText()).slice(0, 190))
  console.log('Public extension', elapsed, 'ms', count, 'sample uploads', observed)
  assert.ok(observed?.calls > 0, 'Expected a new experiment in the fresh installation')
  assert.ok(['prepared', 'live'].includes(observed.source))
  if (prepared) {
    assert.equal(count, 0)
    assert.equal(observed.source, 'prepared')
  }
  if (fromPlayer) assert.ok(count > 0, 'Expected playback reads from the active tab')
  const slider = f.locator('input[type=range]:visible').first()
  assert.ok(await slider.isVisible())
  const before = await slider.inputValue()
  const canvas = f.locator('canvas.model')
  const old = await canvas.screenshot()
  await slider.press(await slider.evaluate((v) => (v.value === v.max ? 'Home' : 'End')))
  assert.notEqual(await slider.inputValue(), before)
  assert.ok(!old.equals(await canvas.screenshot()))
  await f.getByRole('button', { name: /^Back to / }).click()
  await page.locator('#interastra-view').waitFor({ state: 'detached' })
  assert.ok(Math.abs((await video.evaluate((v) => v.currentTime)) - t) < 0.12)
  console.log('Slider and return to', t, 'seconds verified.')
}
try {
  browser = await chromium.launchPersistentContext(join(folder, 'source'), {
    ...options,
    args: [...args, '--disable-extensions'],
  })
  const page = browser.pages()[0]
  await page.goto(site, { waitUntil: 'domcontentloaded' })
  await page.locator('.chrome').click()
  const event = page.waitForEvent('download')
  await page.locator('#modal a[download]').click()
  const dl = await event
  assert.equal(dl.suggestedFilename(), 'Interastra-for-Chrome.zip')
  const zip = join(folder, dl.suggestedFilename())
  await dl.saveAs(zip)
  assert.equal(hash(zip), hash(resolve('dist/web/site', dl.suggestedFilename())))
  console.log('Matched public download', hash(zip))
  await browser.close()
  const dir = join(folder, 'unpacked')
  execFileSync('unzip', ['-q', zip, '-d', dir])
  const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
  assert.deepEqual(m.host_permissions, [site + '/*', 'https://www.youtube.com/*'])
  assert.deepEqual(m.permissions, ['storage'])
  const profile = join(folder, 'user')
  for (const step of ['first', 'restart']) {
    browser = await chromium.launchPersistentContext(profile, {
      ...options,
      args: [...args, '--load-extension=' + dir, '--disable-extensions-except=' + dir],
    })
    browser.setDefaultTimeout(18000)
    browser.on('request', (req) => {
      if (req.url() === site + '/api/read') count++
    })
    browser.on('response', async (r) => {
      if (!r.url().startsWith(site + '/api/')) return
      if (!r.ok()) console.log(new URL(r.url()).pathname, r.status())
      if (r.url() !== site + '/api/poll') return
      const data = await r.json().catch(() => null)
      const result = data?.result
      if (result?.scene)
        observed = {
          kind: result.scene.kind,
          source: result.source,
          sourceMs: result.metrics?.sourceMs,
          title: result.scene.title,
          nativeAudio: result.nativeAudio,
          calls: result.metrics?.calls,
        }
    })
    const homeURL = extension + '/server.html'
    let home = browser.pages().find((p) => p.url() === homeURL)
    if (!home && step === 'first') {
      const until = Date.now() + 14000
      while (!home && Date.now() < until) {
        await new Promise((r) => setTimeout(r, 120))
        home = browser.pages().find((p) => p.url() === homeURL)
      }
      assert.ok(home, 'No welcome screen')
    }
    if (!home) {
      home = await browser.newPage()
      await home.goto(homeURL)
    }
    await home.locator('#state:not([data-state=pending])').waitFor()
    await home.screenshot({ path: join(artifacts, 'fallback-' + step + '.png') })
    const state = await home.locator('#state').innerText()
    console.log(
      'Chrome',
      browser.browser()?.version(),
      m.version,
      step,
      state,
      await home.locator('#usage').innerText(),
    )
    assert.ok(['Demo connected', 'Demo paused'].includes(state))
    assert.ok(!browser.pages().some((p) => p.url().startsWith('http')))
    if (step === 'restart' && process.argv.includes('--generate')) {
      assert.equal(state, 'Demo connected')
      await lesson(home)
    }
    await browser.close()
  }
} finally {
  await browser?.close().catch(() => {})
  rmSync(folder, { force: true, recursive: true })
}
