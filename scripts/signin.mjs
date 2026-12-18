// Chrome, FFmpeg, the real companion and a sandboxed Codex CLI. Both the
// identity provider and plan service are simulated, in a disposable home.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { readFileSync, mkdtempSync, rmSync, existsSync, mkdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { testIdentity } from './test-auth.ts'
import { examples } from '../src/client/examples.ts'

const home = mkdtempSync(join(tmpdir(), 'ia-qa-accounts-'))
process.env.INTERASTRA_HOME = home
const { state, authorize, request } = await testIdentity()
const realFetch = globalThis.fetch
const base = 'http://127.0.0.1:47633'
let responseMode = 'success',
  calls = 0,
  modelLookups = 0
const failures = []
const stream = (events) =>
  new Response(
    events.map((event) => 'event: ' + event.type + '\ndata: ' + JSON.stringify(event) + '\n\n').join(''),
    { headers: { 'Content-Type': 'text/event-stream' } },
  )
globalThis.fetch = async (url, options) => {
  try {
    if (String(url).startsWith('https://auth.openai.com/')) return await request(url, options)
    assert.equal(options.headers.Authorization, 'Bearer test-access-local-account-0')
    assert.equal(options.redirect, 'error')
    if (String(url) === 'https://api.openai.com/v1/models') {
      modelLookups++
      return Response.json({
        models: responseMode === 'no-model' ? [] : [{ slug: 'gpt-6.3-astra', visibility: 'list' }],
      })
    }
    assert.equal(String(url), 'https://api.openai.com/v1/responses')
    const body = JSON.parse(options.body)
    assert.equal(body.model, 'gpt-6.3-astra')
    assert.ok(body.stream && body.store === false && !body.tools && !body.client_metadata)
    assert.equal(body.text.format.type, 'json_schema')
    assert.equal(body.input.length, 1)
    assert.ok(!options.body.includes(home) && !options.body.includes('test-access-'))
    calls++
    if (responseMode === 'limit')
      return stream([
        {
          type: 'response.failed',
          response: { error: { code: 'subscription_sharing_usage_limit_exceeded' } },
        },
      ])
    if (responseMode === 'outage')
      return Response.json({ error: { code: 'subscription_sharing_usage_unavailable' } }, { status: 503 })
    if (responseMode === 'partial')
      return stream([{ type: 'response.output_text.delta', delta: 'incomplete' }])
    const parts = body.input[0].content
    const frames = parts.filter((x) => x.type === 'input_image')
    let data = { answer: 'Tilted to 45°.', values: [{ key: 'tilt', value: 45 }], enable: [], disable: [] }
    if (frames.length) {
      assert.ok(frames.length >= 2)
      assert.ok(parts.at(-1).text.includes('frameTimes'))
      const c = {
        id: 'section',
        title: 'Cone and plane',
        start: 1,
        end: 17,
        anchor: 17,
        objective: 'Tilt the plane.',
        representation: 'cone',
        visual: { at: 17, detail: 'Double cone' },
        audio: null,
        observed: [],
        unknowns: [],
        variables: ['Tilt'],
        suggestions: [],
      }
      data = { scene: examples.cone, analysis: { topic: 'Geometry', concepts: [c] } }
    }
    const item = {
      type: 'message',
      id: 'msg_1',
      status: 'completed',
      role: 'assistant',
      content: [{ type: 'output_text', text: JSON.stringify(data), annotations: [] }],
    }
    return stream([
      { type: 'response.created', response: { id: 'resp_1', status: 'in_progress' } },
      { type: 'response.output_item.done', output_index: 0, item },
      { type: 'response.completed', response: { id: 'resp_1', status: 'completed', output: [item] } },
    ])
  } catch (e) {
    failures.push(e.name)
    throw e
  }
}
const { accounts } = await import('../src/companion/chatgpt.ts')
const { baseEnv, settings, root } = await import('../src/companion/process.ts')
const { ledger, pausedFile } = await import('../src/companion/astra.ts')
baseEnv.HOME = home
assert.equal(root, home)
await accounts.signout('codex')
const { server } = await import('../src/companion/server.ts')
const { identity } = await import('../src/companion/identity.ts')
const watch = createServer((req, res) => {
  if (req.url === '/sample.mp4') {
    const data = readFileSync('samples/cone.mp4')
    const start = Number(req.headers.range?.match(/bytes=(\d+)-/)?.[1] || 0)
    res.writeHead(206, {
      'Content-Type': 'video/mp4',
      'Accept-Ranges': 'bytes',
      'Content-Length': data.length - start,
      'Content-Range': 'bytes ' + start + '-' + (data.length - 1) + '/' + data.length,
    })
    return res.end(data.subarray(start))
  }
  res.setHeader('Content-Type', 'text/html')
  res.end(
    '<!doctype html><style>body{max-width:950px;margin:20px auto;font:16px Arial} video,#movie_player{width:100%;aspect-ratio:16/9;background:#141820} #top-level-buttons-computed{display:flex;align-items:center;justify-content:end;gap:8px}</style><ytd-watch-flexy video-id="interastra1"><div id="movie_player"><video class="html5-main-video" src="/sample.mp4" muted controls></video></div><ytd-watch-metadata><div id="above-the-fold"><h2>Conic sections</h2><div id="actions"><div id="top-level-buttons-computed"><segmented-like-dislike-button-view-model>Like</segmented-like-dislike-button-view-model></div></div></div></ytd-watch-metadata></ytd-watch-flexy>',
  )
})
let browser, tab, frame
try {
  const path = join(home, 'silent.mp4')
  execFileSync('ffmpeg', ['-v', 'error', '-i', 'samples/cone.mp4', '-an', '-c:v', 'copy', path])
  settings.sources = { interastra1: { path, offset: 0 } }
  execFileSync(process.execPath, ['scripts/build.mjs', '--mock'])
  server.listen(47633, '127.0.0.1')
  watch.listen(47632, '127.0.0.1')
  await Promise.all([once(server, 'listening'), once(watch, 'listening')])
  const pair = identity()
  const r = await realFetch(base + '/account', {
    method: 'POST',
    headers: {
      origin: 'chrome-extension://' + pair.id,
      'x-interastra': pair.token,
      'content-type': 'application/json',
    },
    body: '{"action":"read"}',
  })
  assert.equal(r.status, 403)
  const stale = await realFetch(base + '/auth/launch?ticket=expired', { redirect: 'manual' })
  assert.equal(stale.status, 303)
  assert.equal(stale.headers.get('location'), '/account?outcome=failed')
  const ext = resolve('dist/mock')
  browser = await chromium.launchPersistentContext('', {
    channel: 'chromium',
    headless: true,
    args: [
      '--disable-extensions-except=' + ext,
      '--load-extension=' + ext,
      '--mute-audio',
      '--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1',
    ],
    viewport: { width: 1152, height: 816 },
  })
  browser.setDefaultTimeout(7500)
  browser.on('page', (p) => p.on('pageerror', (e) => failures.push(e.name)))
  // Exercise the real one-use navigation and HTTP-only cookie. Substitute
  // only the provider's redirect, before the browser can leave loopback.
  await browser.route(base + '/auth/launch?*', async (route) => {
    const response = await route.fetch({ maxRedirects: 0 })
    assert.equal(response.status(), 303)
    const redirect = authorize(response.headers().location)
    assert.equal(redirect.origin, base)
    await route.fulfill({ response, headers: { ...response.headers(), location: redirect.href } })
  })
  await browser.route('https://chatgpt.com/settings/usage', (route) =>
    route.fulfill({ status: 200, contentType: 'text/html', body: '<title>Usage fixture</title>' }),
  )
  const p = (tab = browser.pages()[0])
  const shot = async (page, tag) => {
    await page.evaluate(() => document.fonts.ready)
    const bad = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          'body, .accountPage, .profile, .planWelcome, .activePlan,.workspace,.loading,.actions,.change,.planUse,.reply',
        ),
      ]
        .filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth + 1)
        .map((n) => n.className),
    )
    assert.deepEqual(bad, [])
    await page.mouse.move(1, 1)
    await page.screenshot({ path: 'docs/screenshots/auth-' + tag + '.png', fullPage: true })
  }
  mkdirSync('docs/screenshots', { recursive: true })
  await p.goto('http://127.0.0.1:47632/watch?v=interastra1')
  const video = p.locator('video'),
    control = p.locator('#interastra-button')
  await control.waitFor()
  await video.evaluate((v) => {
    v.currentTime = 17
    v.playbackRate = 1.25
    v.pause()
  })
  await p.waitForFunction(
    () => document.querySelector('video').currentTime === 17 && !document.querySelector('video').seeking,
  )
  const clickMain = () => control.click({ position: { x: 45, y: 18 } })
  const clickMenu = async () => {
    const box = await control.boundingBox()
    await control.click({ position: { x: box.width - 17, y: 18 } })
  }
  await clickMenu()
  await p.keyboard.press('ArrowUp')
  const findButton = (source, name) => source.getByRole('button', { name, exact: true })
  const newTab = async (fn) => {
    const [page] = await Promise.all([browser.waitForEvent('page'), fn()])
    await page.waitForURL(base + '/account')
    await findButton(page, 'Continue with ChatGPT').waitFor()
    return page
  }
  const menu = await newTab(() => p.keyboard.press('Enter'))
  await shot(menu, 'signed-out')
  await menu.setViewportSize({ width: 320, height: 568 })
  await shot(menu, 'phone')
  await menu.close()
  await p.bringToFront()
  await clickMain()
  const getFrame = async () => {
    await p.locator('#interastra-view').waitFor()
    for (let i = 0; i < 150; i++) {
      const active = p
        .frames()
        .find((item) => item.url().startsWith('chrome-extension://' + pair.id + '/index.html'))
      if (active) return active
      await p.waitForTimeout(20)
    }
    throw Error('No extension workspace')
  }
  frame = await getFrame()
  const button = (name) => findButton(frame, name)
  await button('Sign in with ChatGPT').waitFor()
  assert.equal(calls, 0)
  assert.equal(modelLookups, 0)
  assert.ok(!existsSync(ledger))
  await shot(p, 'required')
  const a = await newTab(() => button('Sign in with ChatGPT').click())
  const account = (name) => findButton(a, name)
  const sign = async (name, check) => {
    await Promise.all([
      a.waitForURL((url) => url.searchParams.has('outcome'), { waitUntil: 'commit' }),
      account(name).click(),
    ])
    await check()
    assert.equal(a.url(), base + '/account')
  }
  state.denied = true
  await sign('Continue with ChatGPT', () => a.getByText(/Sign-in canceled/).waitFor())
  assert.equal(state.exchanges, 0)
  state.denied = false
  state.permission = false
  await sign('Continue with ChatGPT', () => account('Enable plan usage').waitFor())
  await shot(a, 'permission')
  await p.bringToFront()
  await button('Retry').click()
  await button('Enable plan usage').waitFor()
  assert.equal(calls, 0)
  assert.equal(modelLookups, 0)
  await a.bringToFront()
  state.permission = true
  await sign('Enable plan usage', () => account('Got it').waitFor())
  assert.equal(state.auth.searchParams.get('prompt'), 'consent')
  await shot(a, 'welcome')
  await account('Got it').click()
  await a.locator('dialog').waitFor({ state: 'detached' })
  await a.locator('.accountPage:not([aria-busy])').waitFor()
  await a.reload()
  await account('Sign out').waitFor()
  assert.equal(await a.locator('dialog').count(), 0)
  const another = await browser.newPage()
  await another.goto(base + '/account')
  await findButton(another, 'Sign out').waitFor()
  assert.equal(await another.locator('dialog').count(), 0)
  assert.equal(await another.evaluate(() => localStorage.length + sessionStorage.length), 0)
  await another.close()
  await a.bringToFront()
  await shot(a, 'connected')
  await a.setViewportSize({ width: 375, height: 680 })
  await a.emulateMedia({ colorScheme: 'dark' })
  await shot(a, 'connected-dark')
  await a.setViewportSize({ width: 1152, height: 816 })
  assert.equal(state.exchanges, 2)
  assert.equal(calls, 0)
  console.log(
    'Signed out, no automatic model job, decline, separate consent and first-use confirmation passed.',
  )
  await p.bringToFront()
  await frame.getByText('Ready to retry').waitFor()
  assert.equal(calls, 0)
  responseMode = 'no-model'
  await button('Retry').click()
  await frame.getByText(/Astra is unavailable/).waitFor({ timeout: 16000 })
  assert.equal(calls, 0)
  responseMode = 'success'
  await button('Retry').click()
  await frame.locator('.workspace[data-ready]').waitFor({ timeout: 16000 })
  await button('Manage usage').waitFor()
  await shot(p, 'experiment')
  assert.equal(calls, 1)
  const field = frame.locator('.change input')
  const send = async (text) => {
    await field.fill(text)
    await button('Send change').click()
  }
  await send('Change tilt')
  await frame.getByText('Tilted to 45°.').waitFor()
  assert.equal(calls, 2)
  for (const mode of ['partial', 'outage']) {
    responseMode = mode
    await send('Test ' + mode)
    await frame.getByText(/could not finish this request/).waitFor()
    assert.ok(!existsSync(pausedFile))
    assert.equal(await field.inputValue(), 'Test ' + mode)
  }
  assert.equal(calls, 4)
  responseMode = 'limit'
  await send('Try once more')
  await frame.getByText(/ChatGPT usage limit reached/).waitFor()
  assert.equal(calls, 5)
  assert.equal(await button('Manage usage').count(), 1)
  await button('Resume options').waitFor()
  assert.ok(existsSync(pausedFile))
  assert.equal(await field.inputValue(), 'Try once more')
  await shot(p, 'limit')
  const [usage] = await Promise.all([browser.waitForEvent('page'), button('Manage usage').click()])
  await usage.waitForURL('https://chatgpt.com/settings/usage')
  assert.equal(await usage.title(), 'Usage fixture')
  await usage.close()
  await p.bringToFront()
  await button('Send change').click()
  await frame.getByText(/Model jobs are paused/).waitFor()
  assert.equal(calls, 5)
  console.log(
    'Verified an unavailable model, a sandboxed scene and edit, incomplete output, an outage and a usage pause.',
  )
  await a.bringToFront()
  await a.reload()
  await account('Resume after reset').click()
  await a.locator('.accountPage:not([aria-busy])').waitFor()
  assert.ok(!existsSync(pausedFile))
  await account('Sign out').click()
  await a.getByText('Signed out of this connection.').waitFor()
  assert.equal(state.revokes, 1)
  await p.bringToFront()
  await button('Send change').click()
  await frame.locator('.reply').getByRole('button', { name: 'Sign in with ChatGPT' }).waitFor()
  assert.equal(await field.inputValue(), 'Try once more')
  await a.bringToFront()
  await sign('Sign in', () => account('Sign out').waitFor())
  assert.equal(state.auth.searchParams.get('client_id'), state.client)
  assert.equal(await a.locator('dialog').count(), 0)
  await p.bringToFront()
  await frame.getByText('Connected. Your draft is ready.').waitFor()
  assert.equal(await field.inputValue(), 'Try once more')
  assert.equal(calls, 5)
  await a.bringToFront()
  await account('Sign out').click()
  await a.getByText('Signed out of this connection.').waitFor()
  await p.bringToFront()
  await button('Back to 00:17').click()
  await p.locator('#interastra-view').waitFor({ state: 'detached' })
  await clickMain()
  frame = await getFrame()
  await frame.locator('.workspace[data-ready="cached"]').waitFor()
  await button('Back to 00:17').click()
  await p.locator('#interastra-view').waitFor({ state: 'detached' })
  assert.deepEqual(await video.evaluate((v) => [v.currentTime, v.paused, v.playbackRate]), [
    17,
    true,
    1.25,
  ])
  assert.equal(calls, 5)
  assert.equal(state.revokes, 2)
  assert.deepEqual(failures, [])
  console.log(
    'Sign-out, revocation, edit draft, offline cached reopening, exact return and saved-account sign-in passed. No external traffic or real model jobs.',
  )
} catch (err) {
  console.error(
    'Synthetic account test stopped at',
    { calls, modelLookups, exchanges: state.exchanges, failures },
    await frame
      ?.locator('.loading,.reply')
      .allTextContents()
      .catch(() => []),
  )
  if (tab) await tab.screenshot({ path: 'docs/screenshots/auth-failed.png' }).catch(() => {})
  throw err
} finally {
  if (browser) await browser.close()
  server.close()
  watch.close()
  globalThis.fetch = realFetch
  rmSync(home, { recursive: true, force: true })
}
