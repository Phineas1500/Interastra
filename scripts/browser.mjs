import { chromium } from 'playwright'
import { createServer } from 'node:http'
import { resolve, join } from 'node:path'
import { readFileSync, existsSync, statSync, createReadStream } from 'node:fs'
import { strict as assert } from 'node:assert'
const real = process.argv.includes('--youtube')
const mock = process.argv.includes('--mock')
if (real && mock) throw Error('Choose a single browser mode')
const checkSaved = process.argv.includes('--saved')
let service, savedFixture
if (mock) {
  const api = await import('./mock.ts')
  if (checkSaved) savedFixture = api.savedFixture()
  service = await api.mockCompanion(savedFixture)
}
const requested = process.argv[2] === '--video'
const id = mock ? 'interastra1' : requested ? process.argv[3] : 'rHLEWRxRGiM'
const at = mock ? 17 : requested ? Number(process.argv[4]) : 135
assert.match(id, /^[\w-]{11}$/)
assert.ok(Number.isFinite(at) && at >= 0, 'A valid timestamp is required')
if (!real && !mock && !existsSync(resolve('.interastra/cache/yt-' + id + '.mp4'))) {
  throw Error(
    'The local watch fixture needs a cached full video. For a cached excerpt use --youtube --window.',
  )
}
const fixture = createServer((req, res) => {
  const u = new URL(req.url, 'http://127.0.0.1:47632')
  if (u.pathname === '/video') {
    const key = u.searchParams.get('v')
    if (!/^[\w-]{11}$/.test(key)) return res.writeHead(400).end()
    const file = resolve('.interastra/cache/yt-' + key + '.mp4')
    const path =
      mock && key === 'interastra2'
        ? 'samples/orbit.mp4'
        : !mock && existsSync(file)
          ? file
          : 'samples/cone.mp4'
    const total = statSync(path).size
    const start = Number((req.headers.range || '').match(/bytes=(\d+)-/)?.[1] || 0)
    res.writeHead(206, {
      'Content-Type': 'video/mp4',
      'Accept-Ranges': 'bytes',
      'Content-Length': total - start,
      'Content-Range': 'bytes ' + start + '-' + (total - 1) + '/' + total,
    })
    const stream = createReadStream(path, { start })
    stream.pipe(res)
    res.on('close', () => stream.destroy())
    return
  }
  res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' })
  res.end(`<!doctype html><html dark><style>
 body{margin:0 auto;padding:26px;max-width:1100px;font:15px Arial;color:#111;background:white}
 html[dark] body{background:#0f0f0f;color:white}
 #movie_player{aspect-ratio:16/9}video{width:100%;height:100%;background:black}
 /* Like YouTube, isolate the actions from the fixed experiment above the player. */
 #above-the-fold{display:block;isolation:isolate}#top-level-buttons-computed{display:flex;align-items:center;justify-content:end}
 button{font:500 14px Arial;background:#8882;color:inherit;border:0;border-radius:22px;height:36px;padding:0 16px}
 h2{font-size:22px}p{color:#89939e} </style>
 <body><ytd-watch-flexy><div id="movie_player"><video class="html5-main-video" controls muted></video></div>
 <ytd-watch-metadata><div id="above-the-fold"><h2>Interastra · Local navigation test</h2>
 <div id="actions"></div></div></ytd-watch-metadata></ytd-watch-flexy>
 <script>
 function replaceRow(){document.querySelector('#actions').innerHTML='<div id="top-level-buttons-computed"><segmented-like-dislike-button-view-model><button onclick="this.textContent=123">Like  |  Dislike</button></segmented-like-dislike-button-view-model><button>Share</button></div>'}
 function load(id, push=true, index=1){
 if(push) history.pushState({},'', '/watch?v='+id+'&list=localtest&index='+index)
 document.querySelector('ytd-watch-flexy').setAttribute('video-id',id)
 const v=document.querySelector('video');v.src='/video?v='+id
 replaceRow();dispatchEvent(new Event('yt-navigate-finish'))
 }
 addEventListener('popstate',()=>load(new URL(location.href).searchParams.get('v'),false))
 load(new URL(location.href).searchParams.get('v'))
 </script>`)
})
if (!real) await new Promise((ok) => fixture.listen(47632, '127.0.0.1', ok))
const dir = resolve('dist', mock ? 'mock' : real ? 'extension' : 'testing')
const ctx = await chromium.launchPersistentContext('', {
  headless: !process.argv.includes('--window'),
  channel: 'chromium',
  // Let embedded frames receive the page's color scheme. Playwright's default
  // emulation forces every frame to use light mode independently of its host.
  colorScheme: null,
  deviceScaleFactor: process.argv.includes('--window') ? 2 : 1,
  viewport: { width: 1360, height: 940 },
  args: [
    '--disable-extensions-except=' + dir,
    '--load-extension=' + dir,
    '--autoplay-policy=no-user-gesture-required',
    '--mute-audio',
  ],
})
const p = ctx.pages()[0]
const output = resolve('docs/screenshots')
const shot = async (tag) => p.screenshot({ scale: 'css', path: join(output, tag + '.png') })
let panel
async function exerciseExtension() {
  const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'))
  console.log('Worker ready', worker.url().startsWith('chrome-extension:'))
  p.on('pageerror', (e) => {
    if (!real) console.log('page error', e.message.slice(0, 120))
  })
  p.on('console', (m) => {
    if (m.type() === 'error' && (!real || m.text().includes('Interastra')))
      console.log('error', m.text().slice(0, 100))
  })
  // Buffer the earlier scene for the paused seek in the saved-scene test.
  const expected = process.argv.indexOf('--expect-at')
  const cue = Math.max(
    0,
    Math.floor(
      checkSaved ? Math.min(at - 10, expected >= 0 ? Number(process.argv[expected + 1]) - 2 : at) : at,
    ),
  )
  await p.goto(
    (real ? 'https://www.youtube.com' : 'http://127.0.0.1:47632') +
      '/watch?v=' +
      id +
      (real ? '&t=' + cue + 's' : ''),
    { waitUntil: 'domcontentloaded', timeout: 60000 },
  )
  const button = p.locator('#interastra-button')
  // The extension intentionally stays hidden while a pre-roll ad is playing.
  await button.waitFor({ timeout: real ? 75000 : 18000 })
  const v = p.locator('#movie_player video.html5-main-video').first()
  if (!real) {
    for (let i = 0; i < 6; i++) {
      await p.evaluate((id) => window.load(id), i % 2 ? id : 'abcdefghijk')
      await button.waitFor()
    }
    if (mock && process.argv.includes('--lifecycle')) {
      await p.evaluate(() => window.load('interastra2', true, 2))
      const checkHistory = async (key, index) => {
        await p.waitForFunction(
          ({ key, index }) => {
            const q = new URL(location.href).searchParams
            const video = document.querySelector('video')
            return (
              q.get('v') === key &&
              q.get('list') === 'localtest' &&
              q.get('index') === String(index) &&
              video.src.endsWith('v=' + key) &&
              video.readyState > 0
            )
          },
          { key, index },
        )
        await button.waitFor()
        assert.equal(await button.count(), 1)
        assert.equal(await p.locator('#interastra-view').count(), 0)
      }
      await checkHistory('interastra2', 2)
      await p.goBack()
      await checkHistory(id, 1)
      await p.goForward()
      await checkHistory('interastra2', 2)
      await p.goBack()
      await checkHistory(id, 1)
      console.log('Playlist selection and browser back/forward passed')
    }
    await p.evaluate(() => {
      for (let j = 0; j < 8; j++) window.replaceRow()
    })
    await button.waitFor()
    assert.equal(await button.count(), 1)
    await p.locator('#top-level-buttons-computed button').first().click()
    assert.equal(await p.locator('#top-level-buttons-computed button').first().innerText(), '123')
  }
  if (real) {
    console.log(
      'Native initial state',
      await v.evaluate((v) => [v.duration, v.currentTime, v.readyState]),
    )
    await v.evaluate((v) => v.pause())
    await shot('native-loaded')
    await p.waitForFunction(() => document.querySelector('#movie_player video')?.readyState >= 2, null, {
      timeout: 14000,
    })
  }
  await v.evaluate((v, t) => {
    v.pause()
    if (v.currentTime !== t) v.currentTime = t
    v.playbackRate = 1.25
  }, at)
  await p.waitForFunction(
    () => {
      const v = document.querySelector('#movie_player video')
      return v.readyState >= 2 && !v.seeking
    },
    null,
    { timeout: 10000 },
  )
  await button.scrollIntoViewIfNeeded()
  const pos = await button.boundingBox()
  const actual = await v.evaluate((v) => v.currentTime)
  console.log('Button', pos, 'time', actual)
  assert.ok(
    Math.abs(actual - at) < 0.15,
    'Seek did not reach the requested moment. Stopped before analysis.',
  )
  await shot((real ? 'youtube-button-' : 'fixture-button-') + at)
  if (!real) {
    await p.evaluate(() => document.documentElement.removeAttribute('dark'))
    await p.waitForFunction(() => !document.querySelector('#interastra-button').hasAttribute('dark'))
    await shot('light-' + at)
    await p.evaluate(() => document.documentElement.setAttribute('dark', ''))
  }
  if (process.argv.includes('--lifecycle') && !real) {
    assert.equal(
      await worker.evaluate(async () => Object.keys(await chrome.storage.local.get()).length),
      0,
    )
    assert.equal(
      await worker.evaluate(async () => Object.keys(await chrome.storage.session.get()).length),
      0,
    )
    await p.evaluate(() => document.querySelector('#movie_player').classList.add('ad-showing'))
    await button.waitFor({ state: 'detached', timeout: 3000 })
    await p.evaluate(() => document.querySelector('#movie_player').classList.remove('ad-showing'))
    await button.waitFor({ timeout: 3000 })
    await p.setViewportSize({ width: 960, height: 800 })
    await p.waitForFunction(() => document.querySelector('ytd-watch-metadata > #interastra-button'))
    await p.setViewportSize({ width: 1360, height: 940 })
    await p.waitForFunction(() =>
      document.querySelector('#top-level-buttons-computed > #interastra-button'),
    )
    await button.click({ position: { x: pos.width - 14, y: 18 } })
    for (let i = 0; i < 5; i++) await p.keyboard.press('ArrowDown')
    await p.keyboard.press('Enter')
    await p.waitForTimeout(160)
    await shot('preparation-settings')
    // Choose the second preparation option from the focused Off setting.
    await p.keyboard.press('ArrowDown')
    await p.keyboard.press('Enter')
    await p.waitForTimeout(300)
    assert.equal(
      await worker.evaluate(
        async (id) => (await chrome.storage.local.get('prep-' + id))['prep-' + id],
        id,
      ),
      'prepare',
    )
    console.log('Ad suppression, narrow placement, opt-in warm-up passed')
    await p.evaluate(() => window.load('abcdefghijk'))
    await button.waitFor()
    await p.evaluate((id) => window.load(id), id)
    await button.waitFor()
    await p.waitForFunction(() => document.querySelector('video').readyState > 1)
    await v.evaluate((v, t) => {
      v.pause()
      v.currentTime = t
      v.playbackRate = 1.25
    }, at)
    await p.waitForTimeout(300)

    const jobs = await worker.evaluate(async () => Object.keys(await chrome.storage.session.get()))
    assert.ok(jobs.some((k) => k.startsWith('warm')))
    console.log('Opt-in persisted on return')
  }
  if (checkSaved) {
    const { exerciseSaved } = await import('./saved.mjs')
    return exerciseSaved({ p, v, button, shot, at, id, mock: savedFixture, real })
  }
  const before = performance.now()
  if (process.argv.includes('--custom')) {
    await button.click({ position: { x: pos.width - 14, y: 18 } })
    await p.keyboard.press('ArrowDown')
    await p.keyboard.press('ArrowDown')
    await p.keyboard.press('Enter')
    await p.keyboard.insertText(
      'Show the most important transformation here. Let me scale the basis by 1.5.',
    )
    await p.keyboard.press('Enter')
  } else await button.click({ position: { x: 60, y: 18 } })
  await p.waitForSelector('#interastra-view', { timeout: 4000 })
  for (let attempts = 0; attempts < 60; attempts++) {
    panel = p.frames().find((f) => f.url().startsWith('chrome-extension://'))
    if (panel) break
    await p.waitForTimeout(65)
  }
  if (!panel) throw Error('No workspace iframe')
  await panel
    .locator(
      '.workspace[data-ready], .loading:has-text("Experiment paused"), .notice, .savedActions, .savedPicker .savedFoot',
    )
    .waitFor({ timeout: 190000 })
  if (await panel.locator('.savedPicker').count())
    throw Error('A saved scene is available. Use --saved to test the chooser without generating.')
  console.log(
    'Click to render',
    Math.round(performance.now() - before),
    'In-app click to controls (ms)',
    await panel.locator('.workspace').getAttribute('data-elapsed', { timeout: 2000 }),
    await panel.locator('body').innerText(),
  )
  console.log(
    'sizes',
    await panel.evaluate(() => [
      innerWidth,
      innerHeight,
      devicePixelRatio,
      document.body.clientWidth,
      document.body.clientHeight,
    ]),
    await p.locator('#interastra-view').boundingBox(),
    await panel.locator('.back').boundingBox(),
    await panel.locator('.controls').boundingBox(),
  )
  const tag = (real ? 'youtube-' : 'fixture-') + at
  await panel.evaluate(() => document.fonts.ready)
  await shot(tag)
  assert.equal(await panel.locator('canvas.model').count(), 1)
  if (mock) {
    const sceneTheme = (dark) =>
      panel.waitForFunction(
        (expected) => matchMedia('(prefers-color-scheme: dark)').matches === expected,
        dark,
        { timeout: 2500 },
      )
    await sceneTheme(true)
    await p.evaluate(() => document.documentElement.removeAttribute('dark'))
    await sceneTheme(false)
    await p.evaluate(() => document.documentElement.setAttribute('dark', ''))
    await sceneTheme(true)
    console.log('Embedded controls followed watch-page theme changes')
  }
  if (process.argv.includes('--verify-source')) {
    const compare = panel.getByRole('button', { name: 'Compare', exact: true })
    if (await panel.locator('.source img').count()) {
      await compare.click()
      await panel.locator('.comparison img').evaluate((im) => im.decode())
      const slider = panel.getByRole('slider', { name: 'Reveal original lesson frame' })
      await slider.press('ArrowLeft')
      assert.equal(await slider.inputValue(), '49')
      await panel.locator('.comparison .divider').waitFor({ state: 'visible' })
      // Wait for the extension frame to be composited into the watch page.
      await panel.evaluate(
        () => new Promise((ok) => requestAnimationFrame(() => requestAnimationFrame(() => ok()))),
      )
      await shot(tag + '-comparison')
      await slider.press('Escape')
      assert.equal(await compare.getAttribute('aria-pressed'), 'false')
      console.log('Source frame comparison passed')
    }
    await panel.getByRole('button', { name: 'Lesson evidence' }).click()
    console.log('Source details', await panel.locator('.drawer small').allInnerTexts())
    await panel.getByRole('button', { name: 'Close', exact: true }).click()
  }
  if (process.argv.includes('--worker')) {
    const client = await ctx.newCDPSession(p)
    await client.send('ServiceWorker.enable')
    await client.send('ServiceWorker.stopAllWorkers')
    await client.detach()
    console.log('Sent stop to Chrome service workers')
  }
  if (process.argv.includes('--edit')) {
    const prompt = panel.locator('.change input')
    await prompt.fill('Set the scale to 0.5 and keep the rest unchanged.')
    await prompt.press('Enter')
    await panel.locator('.change input:enabled').waitFor({ timeout: 160000 })
    console.log(
      'Edit',
      await panel.locator('.reply').innerText(),
      await panel.locator('.range output').allInnerTexts(),
    )
    assert.equal(await panel.getByRole('slider', { name: /scale/i }).inputValue(), '0.5')
    await shot(tag + '-edit')
    await panel.getByRole('button', { name: 'Undo' }).click()
  }
  if (process.argv.includes('--whole')) {
    await panel.getByRole('button', { name: 'More options' }).click()
    await panel.getByText('Explore entire video').click()
    await panel.locator('.list,.loading:has-text("Experiment paused")').waitFor({ timeout: 300000 })
    console.log('Index', await panel.locator('.experiment').innerText())
    await shot('index')
    await panel.locator('.concept').first().click()
    await panel.locator('.model').waitFor({ timeout: 180000 })
    await shot('indexed-scene')
    console.log('Selected', await panel.locator('.title').innerText())
  }
  if (process.argv.includes('--lifecycle') && !real) {
    const other = await ctx.newPage()
    await other.goto('http://127.0.0.1:47632/watch?v=' + (mock ? 'interastra2' : 'fxgmMg-YnKw'))
    const b = other.locator('#interastra-button')
    await b.waitFor()
    await other.locator('video').evaluate(
      (v, t) => {
        v.pause()
        v.currentTime = t
      },
      mock ? 21 : 195,
    )
    await b.click({ position: { x: 65, y: 18 } })
    await other.waitForSelector('#interastra-view')
    const frame = await other
      .waitForEvent('framenavigated', {
        predicate: (f) => f.url().startsWith('chrome-extension://'),
        timeout: 2500,
      })
      .catch(() => other.frames().find((f) => f.url().startsWith('chrome-extension://')))
    await frame.locator('.model').waitFor({ timeout: 5000 })
    assert.equal(await frame.locator('.back').innerText(), mock ? 'Back to 00:21' : 'Back to 03:15')
    assert.equal(await panel.locator('.back').innerText(), mock ? 'Back to 00:17' : 'Back to 02:15')
    await other.evaluate(() => window.load('abcdefghijk'))
    await other.locator('#interastra-view').waitFor({ state: 'detached', timeout: 3000 })
    await other.waitForFunction(() => document.querySelector('video').readyState >= 1)
    assert.equal(await other.locator('video').evaluate((v) => v.currentTime), 0)
    assert.equal(await other.locator('video').evaluate((v) => v.paused), true)
    await other.close()
    console.log('Two tab sessions isolated. Navigation discarded old playback state.')
  }
  const canvas = panel.locator('canvas.model'),
    rect = await canvas.boundingBox()
  const x = rect.x + rect.width / 2,
    y = rect.y + rect.height / 2
  await p.mouse.move(x, y)
  await p.mouse.down()
  await p.mouse.move(x - 65, y + 65, { steps: 10 })
  await p.mouse.up()
  await p.mouse.wheel(0, -40)
  if (process.argv.includes('--hero')) {
    await panel.getByRole('button', { name: 'Circular', exact: true }).click()
    assert.equal(await panel.locator('.measure strong').innerText(), 'Circular')
    await panel.getByRole('button', { name: 'Play simulation' }).click()
    await p.waitForTimeout(550)
    await panel.getByRole('button', { name: 'Pause simulation' }).click()
  } else await panel.locator('.range input[type=range]').first().press('ArrowLeft')
  await shot(tag + '-changed')
  await panel.getByRole('button', { name: /Back to/ }).click()
  await p.locator('#interastra-view').waitFor({ state: 'detached', timeout: 3000 })
  const restored = await v.evaluate((v) => [v.currentTime, v.paused, v.playbackRate])
  console.log('Restored', restored)
  assert.ok(Math.abs(restored[0] - at) < 0.15 && restored[1] && restored[2] === 1.25)
  if (real && process.argv.includes('--menus')) {
    async function unchanged(action) {
      const state = await v.evaluate((v) => [v.currentTime, v.paused, v.playbackRate])
      console.log('Playback after', action, state)
      assert.ok(state[1] && Math.abs(state[0] - at) < 0.1 && state[2] === 1.25, action)
    }
    const cdp = await ctx.newCDPSession(p)
    const accessibility = async () =>
      (await cdp.send('Accessibility.getFullAXTree')).nodes.filter((n) => !n.ignored)
    async function chooseOption(n) {
      const rect = await button.boundingBox()
      await button.click({ position: { x: rect.width - 14, y: 18 } })
      for (let i = 0; i < n; i++) await p.keyboard.press('ArrowDown')
      await p.keyboard.press('Enter')
      await p.waitForTimeout(160)
    }
    await chooseOption(2)
    await unchanged('opening custom request')
    await shot('youtube-custom')
    const ax = await accessibility()
    const field = ax.find(
      (n) => n.role?.value === 'textbox' && n.name?.value === 'What would you like to explore?',
    )
    assert.ok(field, 'Custom prompt is missing')
    const customButtons = ax.slice(ax.indexOf(field) + 1).filter((n) => n.role?.value === 'button')
    const ideas = customButtons.findIndex((n) => n.name?.value?.startsWith('Explore at '))
    console.log('Grounded suggestions', ideas)
    assert.ok(ideas > 0 && ideas <= 3)
    await p.keyboard.press('Tab')
    await p.keyboard.press('Tab')
    await p.keyboard.press('Enter')
    const filled = (await accessibility()).find(
      (n) => n.role?.value === 'textbox' && n.name?.value === field.name.value,
    )
    assert.ok(filled?.value?.value?.length)
    await unchanged('choosing suggestion')
    await p.keyboard.press('Shift+Enter')
    await p.keyboard.type('Try it here. Seek, tilt, jump and focus')
    await unchanged('typing including player shortcuts')
    await p.keyboard.press('Escape')
    await unchanged('closing custom request')
    assert.equal(await p.locator('#interastra-view').count(), 0)
    await chooseOption(5)
    await p.keyboard.press('ArrowDown')
    await p.keyboard.press('Enter')
    await p.waitForTimeout(1600)
    await chooseOption(5)
    await shot('youtube-preparation')
    assert.ok((await accessibility()).some((n) => n.name?.value === 'Media cached on this device'))
    await p.keyboard.press('ArrowUp')
    await p.keyboard.press('Enter')
    await p.waitForTimeout(150)
    const currentWorker = ctx.serviceWorkers().find((w) => w.url().startsWith('chrome-extension:'))
    assert.equal(
      await currentWorker.evaluate(
        async (id) => (await chrome.storage.local.get('prep-' + id))['prep-' + id],
        id,
      ),
      'off',
    )
    await cdp.detach()
    await unchanged('changing preparation')
    await p.locator('#movie_player .ytp-size-button').first().click({ force: true, timeout: 3500 })
    await p.waitForFunction(
      () => document.querySelector('ytd-watch-flexy')?.hasAttribute('theater'),
      null,
      { timeout: 4000 },
    )
    await button.scrollIntoViewIfNeeded()
    await p.waitForTimeout(550)
    assert.equal(await button.count(), 1)
    await shot('youtube-theater')
    await unchanged('theater mode')
    console.log(
      'Suggestions, keyboard selection, cache status, revoking preparation and theater mode passed',
    )
  }
}
try {
  await exerciseExtension()
} catch (e) {
  await shot('diagnostic')
  console.error(
    'UI',
    await p.title(),
    await panel
      ?.locator('body')
      .innerText({ timeout: 1000 })
      .catch(() => ''),
  )
  throw e
} finally {
  await ctx.close()
  fixture.close()
  service?.close()
}
