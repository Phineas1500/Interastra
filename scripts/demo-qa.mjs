// Start from the actual public invitation in a clean browser. Test the ZIP
// that Chrome receives, without the private route or any development server.
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, mkdirSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { randomBytes } from 'node:crypto'
import { config, hash, zip } from './demo-config.mjs'
const { id, invite, url, token } = config()
const origin = 'chrome-extension://' + id
const shots = resolve('docs/screenshots')
mkdirSync(shots, { recursive: true })
const root = mkdtempSync(join(tmpdir(), 'interastra-invite-'))
const dir = join(root, 'unpacked')
const args = ['--host-resolver-rules=MAP *.ts.net ~NOTFOUND', '--no-proxy-server', '--mute-audio']
const launch = {
  channel: 'chromium',
  headless: true,
  timeout: 25000,
  viewport: { width: 1360, height: 830 },
  deviceScaleFactor: 1,
  reducedMotion: 'reduce',
}
const response = async (path, headers, body = {}) =>
  fetch(url + path, {
    method: 'POST',
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(10000),
    redirect: 'error',
    credentials: 'omit',
  })
const client = {
  Origin: origin,
  'X-Interastra': token,
  'X-Interastra-Device': randomBytes(32).toString('hex'),
  'Content-Type': 'application/json',
}
const capture = async (page, name) => {
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({ path: join(shots, 'demo-' + name + '.png'), fullPage: true })
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),
    'horizontal overflow',
  )
}
let ctx
try {
  const health = await fetch(url + '/health', { signal: AbortSignal.timeout(15000), redirect: 'error' })
  assert.equal(health.status, 204)
  const start = await response('/connection', client)
  assert.equal(start.status, 200)
  const initial = await start.json()
  assert.equal(initial.connection, 'api')
  for (const [name, path, headers, expected] of [
    ['no invitation', '/download', { Origin: url }, 403],
    ['invalid invitation', '/download', { Origin: url, 'X-Interastra-Invite': '0'.repeat(64) }, 403],
    ['wrong website', '/download', { Origin: 'https://example.org', 'X-Interastra-Invite': invite }, 403],
    ['web page', '/connection', { ...client, Origin: 'https://www.youtube.com' }, 403],
    ['missing install', '/connection', { ...client, 'X-Interastra-Device': '' }, 403],
    ['old ZIP', '/connection', { ...client, 'X-Interastra': 'b'.repeat(64) }, 403],
    ['blocked account operation', '/account', client, 404],
    ['blocked file operation', '/upload', client, 404],
    ['local mapping', '/start', client, 400],
  ]) {
    const r = await response(
      path,
      headers,
      path === '/start' ? { id: 'sample-cone', duration: 5, at: 0, intent: '', scope: 'prepare' } : {},
    )
    assert.equal(r.status, expected, name)
  }
  console.log('Public HTTPS responds. Invalid links, other origins and private operations were rejected.')
  ctx = await chromium.launchPersistentContext(join(root, 'download'), {
    ...launch,
    args,
    acceptDownloads: true,
  })
  const page = await ctx.newPage()
  await page.goto(url, { waitUntil: 'domcontentloaded' })
  await page.getByText(/Open the full link/).waitFor()
  assert.ok(await page.locator('#download').isDisabled())
  await page.goto(url + '/#' + invite)
  await page.locator('#download:enabled').waitFor()
  await capture(page, 'install')
  const ecc = page.locator('#eccentricity')
  await ecc.press('ArrowLeft')
  assert.equal(await page.locator('output').textContent(), '0.52')
  await page.getByRole('button', { name: 'Play preview' }).click()
  await page.getByRole('button', { name: 'Pause preview' }).click()
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: /Download for Chrome/ }).click(),
  ])
  assert.equal(download.suggestedFilename(), 'Interastra.zip')
  const file = join(root, 'Interastra.zip')
  await download.saveAs(file)
  const local = readFileSync(zip)
  assert.ok(hash(readFileSync(file)) === hash(local), 'Public ZIP differs from the local release')
  console.log('Public ZIP verified.', local.length, 'bytes, SHA-256', hash(local))
  await page.setViewportSize({ width: 390, height: 820 })
  await capture(page, 'mobile')
  await ctx.close()
  ctx = undefined
  execFileSync('unzip', ['-q', file, '-d', dir])
  const m = JSON.parse(readFileSync(join(dir, 'manifest.json'), 'utf8'))
  assert.deepEqual(m.host_permissions, [url + '/*', 'https://www.youtube.com/*'])
  assert.deepEqual(m.permissions, ['storage'])
  const browserArgs = [...args, '--load-extension=' + dir, '--disable-extensions-except=' + dir]
  const profile = join(root, 'tester')
  for (const run of ['first-install', 'restart']) {
    ctx = await chromium.launchPersistentContext(profile, { ...launch, args: browserArgs })
    ctx.setDefaultTimeout(18000)
    const welcome = origin + '/server.html'
    let home = ctx.pages().find((p) => p.url() === welcome)
    if (run === 'first-install' && !home) {
      const until = Date.now() + 15000
      while (Date.now() < until && !home) {
        await new Promise((resolve) => setTimeout(resolve, 125))
        home = ctx.pages().find((p) => p.url() === welcome)
      }
      assert.ok(home, 'The extension did not open a welcome page on install')
    }
    if (!home) {
      home = await ctx.newPage()
      await home.goto(welcome)
    }
    await home.locator('#state:not([data-state=pending])').waitFor()
    await capture(home, run)
    assert.equal(
      await home.locator('#state').innerText(),
      initial.paused ? 'Demo paused' : 'Demo connected',
    )
    await home.getByRole('button', { name: 'Check connection' }).click()
    await home.locator('#state:not([data-state=pending])').waitFor()
    assert.equal(await home.locator('#usage').innerText(), '0 of ' + initial.limit)
    assert.ok(!ctx.pages().some((p) => p.url().startsWith('http')))
    console.log(run, 'connected, no sign-in, no private network. Chrome', ctx.browser()?.version())
    if (run === 'restart' && process.argv.includes('--example')) {
      assert.ok(initial.example, 'The operator example has expired or was never selected.')
      const watch = home.getByRole('link', { name: /Try a YouTube example/ })
      const link = new URL(await watch.getAttribute('href'))
      assert.equal(link.origin, 'https://www.youtube.com')
      assert.equal(link.searchParams.get('v'), initial.example.id)
      const at = initial.example.at
      assert.equal(link.searchParams.get('t'), Math.floor(at) + 's')
      await watch.click()
      await home.bringToFront()
      const video = home.locator('#movie_player video.html5-main-video').first()
      const toolbar = home.locator('#interastra-button')
      await toolbar.waitFor({ timeout: 75000 })
      await home.waitForFunction(
        (t) => {
          const video = document.querySelector('#movie_player video.html5-main-video')
          return (
            video &&
            video.readyState >= 2 &&
            !video.seeking &&
            !video.closest('.ad-showing') &&
            Math.abs(video.currentTime - t) < 8
          )
        },
        at,
        { timeout: 65000 },
      )
      const time = await video.evaluate((v) => {
        v.pause()
        return v.currentTime
      })
      assert.ok(Math.abs(time - at) < 8)
      const start = performance.now()
      await toolbar.click({ position: { x: 38, y: 17 } })
      await home.locator('#interastra-view').waitFor()
      const frame =
        home.frames().find((x) => x.url().startsWith(origin + '/index.html')) ||
        (await home.waitForEvent('framenavigated', (f) => f.url().startsWith(origin + '/index.html')))
      const ready = frame.locator('.workspace[data-ready=cached] .model')
      const reopen = frame.getByRole('button', { name: /^Reopen / })
      await ready.or(reopen).first().waitFor()
      if (await reopen.isVisible()) await reopen.click()
      await ready.waitFor()
      console.log(
        'Example opened from the real welcome link at',
        time.toFixed(2),
        's, elapsed',
        Math.round(performance.now() - start),
        'ms',
      )
      await home
        .locator('#interastra-view')
        .screenshot({ path: join(shots, 'demo-invitation-example.png') })
      const circular = frame.getByRole('button', { name: 'Circular', exact: true })
      if (await circular.count()) {
        const readout = frame.locator('.measure')
        const before = await readout.innerText()
        await circular.click()
        assert.notEqual(await readout.innerText(), before)
        console.log(
          'Experiment values',
          before.replaceAll('\n', ' '),
          '→',
          (await readout.innerText()).replaceAll('\n', ' '),
        )
      }
      await frame.getByRole('button', { name: /^Back to / }).click()
      await home.locator('#interastra-view').waitFor({ state: 'detached' })
      assert.ok(Math.abs((await video.evaluate((v) => v.currentTime)) - time) < 0.1)
      await home.goto(welcome)
      await home.locator('#state:not([data-state=pending])').waitFor()
      assert.equal(await home.locator('#usage').innerText(), '0 of ' + initial.limit)
      console.log('Returned to the original frame with zero new model requests.')
    }
    await ctx.close()
    ctx = undefined
  }
} catch (e) {
  throw new Error(String(e.message).replaceAll(invite, '<invite>').replaceAll(token, '<demo>'))
} finally {
  await ctx?.close()
  rmSync(root, { recursive: true, force: true, maxRetries: 3 })
}
