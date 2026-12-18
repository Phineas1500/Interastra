// No real accounts. Bundle a separate fixture with network access restricted
// to a local test issuer and synthetic Responses streams, in an empty profile.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, rmSync, readFileSync, readdirSync, mkdirSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { createServer } from 'node:http'
import { once } from 'node:events'
import { chromium } from 'playwright'
import { testIdentity } from './test-auth.ts'
import { examples } from '../src/client/examples.ts'
import { MODEL } from '../src/core/schema.ts'

const live = process.argv.includes('--watch')
const native = process.argv.includes('--native-session')
const sessionOnly = native || process.argv.includes('--session')
assert.ok(!sessionOnly || !live)
const dir = resolve('dist/standalone-test')
execFileSync(process.execPath, ['scripts/build-standalone.mjs', '--fixture'])
const profile = mkdtempSync(join(tmpdir(), 'ia-browser-'))
const { state, authorize, request } = await testIdentity()
const checks = [],
  failures = []
let mode = 'success',
  modelChecks = 0,
  callbackHits = 0
const auth = 'https://auth.openai.com'
const service = createServer(async (req, res) => {
  try {
    const path = req.url
    if (req.method === 'OPTIONS') return res.writeHead(405).end()
    let raw = ''
    for await (const buf of req) raw += buf
    if (path.startsWith('/auth.openai.com/')) {
      const r = await request('https:/' + path, {
        redirect: 'error',
        body: raw ? new URLSearchParams(raw) : undefined,
      })
      return res.writeHead(r.status, { 'Content-Type': 'application/json' }).end(await r.text())
    }
    assert.equal(req.headers.authorization, 'Bearer test-access-local-account-' + state.refreshes)
    if (path === '/api.openai.com/v1/models') {
      modelChecks++
      return res
        .writeHead(200, { 'Content-Type': 'application/json' })
        .end(JSON.stringify({ models: mode === 'absent' ? [] : [{ slug: MODEL, visibility: 'list' }] }))
    }
    assert.equal(path, '/api.openai.com/v1/responses')
    const body = JSON.parse(raw)
    assert.equal(body.model, MODEL)
    assert.ok(
      body.stream &&
        body.store === false &&
        body.text.format.type === 'json_schema' &&
        body.text.format.strict === true,
    )
    assert.equal(body.text.format.schema.type, 'object')
    assert.equal(body.input.length, 1)
    assert.ok(!body.tools && !body.tool_choice && !body.metadata && !body.previous_response_id)
    assert.ok(
      !raw.includes('test-access-') &&
        !raw.includes('test-refresh-') &&
        !raw.includes('sensitive-player-text'),
    )
    const parts = body.input[0].content
    const frames = parts.filter((x) => x.type === 'input_image')
    let answer = {
      answer: 'Tilted to 45°.',
      enable: [],
      disable: [],
      values: [{ key: 'tilt', value: 45 }],
    }
    const info = { images: frames.length }
    if (frames.length) {
      assert.ok(
        frames.every(
          (f) => f.image_url.startsWith('data:image/jpeg;base64,') && f.image_url.length > 2000,
        ),
      )
      const text = parts.at(-1).text
      const data = JSON.parse(text.split('Input data ').at(-1))
      assert.equal(data.frameTimes.length, frames.length)
      const whole = data.moment === undefined
      const at = whole ? data.frameTimes[1] : data.moment
      info.captions = data.transcript.length
      info.at = at
      info.whole = whole
      info.hasImage = frames[0].image_url.length > 2000
      if (!whole) assert.ok(data.frameTimes.some((t) => Math.abs(t - at) < 0.121))
      const concept = {
        id: 'cone',
        title: 'Cutting a double cone',
        start: whole ? data.range[0] : at,
        end: whole ? data.range[1] : at,
        anchor: at,
        objective: 'Study the shape of the section.',
        representation: 'cone',
        visual: { at, detail: 'A tilted plane.' },
        audio: null,
        observed: ['Plane'],
        unknowns: [],
        variables: ['Tilt'],
        suggestions: [],
      }
      const analysis = { topic: 'Geometry', concepts: [concept] }
      answer = whole ? analysis : { analysis, scene: examples.cone }
    }
    checks.push(info)
    if (mode === 'outage')
      return res
        .writeHead(503, { 'content-type': 'application/json' })
        .end('{"error":{"code":"subscription_sharing_usage_unavailable"}}')
    if (mode === 'slow') await new Promise((resolve) => setTimeout(resolve, 2000))
    const item = {
      type: 'message',
      role: 'assistant',
      content: [{ type: 'output_text', text: JSON.stringify(answer) }],
    }
    const end =
      mode === 'limit'
        ? {
            type: 'response.failed',
            response: { error: { code: 'subscription_sharing_usage_limit_exceeded' } },
          }
        : { type: 'response.completed', response: { status: 'completed', output: [item] } }
    res.writeHead(200, { 'content-type': 'text/event-stream' })
    res.write('data: {"type":"response.created"}\n\n')
    res.end('data: ' + JSON.stringify(end) + '\n\n')
  } catch (e) {
    failures.push(e.name)
    res.writeHead(500).end()
  }
})
const watchHTML = `<!doctype html><meta charset="utf-8"><style>body{max-width:960px;margin:24px auto;font:16px Arial}#movie_player,video{width:100%;aspect-ratio:16/9;background:#141820} #top-level-buttons-computed{display:flex;justify-content:end;gap:10px;align-items:center}</style>
<ytd-watch-flexy video-id="interastra1"><div id="movie_player"><video src="/sample.mp4" class="html5-main-video" controls muted></video></div><ytd-watch-metadata><div id="above-the-fold"><h2>Section of a cone</h2><div id="actions"><div id="top-level-buttons-computed"><segmented-like-dislike-button-view-model>Like</segmented-like-dislike-button-view-model></div></div></div></ytd-watch-metadata></ytd-watch-flexy><div hidden>sensitive-player-text</div>
<script>const v=document.querySelector("video");const track=v.addTextTrack("captions","English","en");track.mode="hidden";track.addCue(new VTTCue(15,18,"Watch how the cutting angle changes the section."))</script>`
let ctx,
  worker,
  origin,
  p,
  account,
  phase = 'startup'
const video = readFileSync('samples/cone.mp4')
const shot = async (page, name) => {
  await page.evaluate(() => document.fonts.ready)
  await page.screenshot({
    path: resolve('docs/screenshots/standalone-' + name + '.png'),
    scale: 'css',
    fullPage: !live,
  })
}
const button = (x, name) => x.getByRole('button', { name, exact: true })
async function launch(lessonFirst = false) {
  ctx = await chromium.launchPersistentContext(profile, {
    channel: 'chromium',
    headless: !(live || native),
    executablePath: native ? process.env.INTERASTRA_TEST_CHROME : undefined,
    viewport: { width: 1260, height: 830 },
    deviceScaleFactor: live || (native && process.platform === 'darwin') ? 2 : 1,
    colorScheme: null,
    args: [
      '--disable-extensions-except=' + dir,
      '--load-extension=' + dir,
      ...(native ? ['--window-position=35,65', '--window-size=1160,800'] : []),
      '--mute-audio',
      '--autoplay-policy=no-user-gesture-required',
      ...(!live ? ['--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1'] : []),
    ],
  })
  ctx.setDefaultTimeout(8500)
  if (!lessonFirst) {
    if (origin && !ctx.serviceWorkers().length)
      await (ctx.pages()[0] || (await ctx.newPage())).goto(origin + 'account.html')
    worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'))
    origin = worker.url().replace('worker.js', '')
  }
  if (!live)
    await ctx.route('https://www.youtube.com/**', async (r) => {
      if (r.request().url().includes('sample.mp4')) {
        const start = Number(
          r
            .request()
            .headers()
            .range?.match(/bytes=(\d+)-/)?.[1] || 0,
        )
        await r.fulfill({
          status: 206,
          headers: {
            'Content-Type': 'video/mp4',
            'Content-Range': 'bytes ' + start + '-' + (video.length - 1) + '/' + video.length,
            'Accept-Ranges': 'bytes',
          },
          body: video.subarray(start),
        })
      } else {
        const id = new URL(r.request().url()).searchParams.get('v')
        const body = id && /^interastra\d$/.test(id) ? watchHTML.replace('interastra1', id) : watchHTML
        await r.fulfill({ contentType: 'text/html', body })
      }
    })
  let nextCallback = ''
  await ctx.route('https://auth.openai.com/**', async (r) => {
    const u = new URL(r.request().url())
    if (u.pathname === '/complete' && nextCallback) {
      const location = nextCallback
      nextCallback = ''
      return r.fulfill({ status: 302, headers: { location } })
    }
    if (u.pathname !== '/api/accounts/authorize') return r.abort()
    const cb = authorize(u.href)
    assert.equal(cb.hostname, '127.0.0.1')
    assert.ok(+cb.port >= 49152)
    nextCallback = cb.href
    await r.fulfill({
      status: 200,
      contentType: 'text/html',
      body: '<!doctype html><a href="/complete">Complete test authorization</a>',
    })
  })
  await ctx.route('http://127.0.0.1:*/auth/callback**', async (r) => {
    callbackHits++
    await r.abort()
  })
  await ctx.route('https://chatgpt.com/settings/usage', (r) =>
    r.fulfill({ contentType: 'text/html', body: '<title>Usage test</title>' }),
  )
  ctx.on('page', (page) =>
    page.on('pageerror', (err) => {
      if (!live) failures.push(err.name)
    }),
  )
}
const rules = () =>
  worker.evaluate(async () => (await chrome.declarativeNetRequest.getSessionRules()).length)
async function sign(label, check) {
  phase = 'oauth ' + label
  await button(account, label).click()
  await account.getByText('Complete test authorization').waitFor()
  assert.equal(await rules(), 1)
  assert.equal(
    await worker.evaluate(
      async () => (await chrome.declarativeNetRequest.getSessionRules())[0].condition.tabIds.length,
    ),
    1,
  )
  await account.getByText('Complete test authorization').click()
  await check()
  assert.equal(await rules(), 0)
  assert.equal(account.url(), origin + 'account.html')
  assert.equal(callbackHits, 0)
}
async function openWatch(id = 'interastra1', at = 17) {
  p = await ctx.newPage()
  await p.goto('https://www.youtube.com/watch?v=' + id + '&t=' + at + 's', {
    waitUntil: 'domcontentloaded',
    timeout: 45000,
  })
  if (live) {
    // Use only the player's own visible skip control during a pre-roll.
    const deadline = Date.now() + 90000
    while (Date.now() < deadline && !(await p.locator('#interastra-button').isVisible())) {
      const skip = p
        .locator(
          '#movie_player.ad-showing button.ytp-skip-ad-button:visible, #movie_player.ad-showing .ytp-ad-skip-button:visible',
        )
        .first()
      if (await skip.isVisible()) await skip.click({ timeout: 1200 }).catch(() => {})
      await p.waitForTimeout(400)
    }
  }
  await p.locator('#interastra-button').waitFor({ timeout: live ? 65000 : 7500 })
  await p
    .locator('#movie_player video.html5-main-video')
    .first()
    .evaluate((v, t) => {
      v.pause()
      v.playbackRate = 1.25
      if (Math.abs(v.currentTime - t) > 0.001) v.currentTime = t
    }, at)
  await p.waitForFunction(
    (t) => {
      const v = document.querySelector('#movie_player video.html5-main-video')
      return v?.readyState >= 2 && v.currentTime === t && v.paused && !v.seeking
    },
    at,
    { timeout: live ? 30000 : 7500 },
  )
}
const main = () => p.locator('#interastra-button').click({ position: { x: 40, y: 17 } })
async function preparation(on) {
  const toolbar = p.locator('#interastra-button')
  const box = await toolbar.boundingBox()
  await toolbar.click({ position: { x: box.width - 14, y: 17 } })
  for (let n = 0; n < 5; n++) await p.keyboard.press('ArrowDown')
  await p.keyboard.press('Enter')
  await p.waitForTimeout(180)
  await p.keyboard.press(on ? 'ArrowDown' : 'ArrowUp')
  await p.keyboard.press('Enter')
  await p.waitForTimeout(120)
  assert.equal(
    await worker.evaluate(
      async () => (await chrome.storage.local.get('prep-interastra1'))['prep-interastra1'],
    ),
    on ? 'prepare' : 'off',
  )
}
const frame = async () => {
  await p.locator('#interastra-view').waitFor()
  for (let i = 0; i < 150; i++) {
    const f = p.frames().find((f) => f.url().startsWith(origin + 'index.html'))
    if (f) return f
    await p.waitForTimeout(25)
  }
  throw Error('Missing view')
}
const leave = async (f, time = '00:17') => {
  await button(f, 'Back to ' + time).click()
  await p.locator('#interastra-view').waitFor({ state: 'detached' })
}
const confirmPosition = async (at) => {
  const state = await p
    .locator('#movie_player video.html5-main-video')
    .first()
    .evaluate((v) => [v.currentTime, v.paused, v.playbackRate])
  assert.deepEqual(state, [at, true, 1.25])
}
async function privacy() {
  const data = await account.evaluate(async () => {
    const db = await new Promise((ok, no) => {
      const req = indexedDB.open('interastra-local')
      req.onsuccess = () => ok(req.result)
      req.onerror = no
    })
    const values = await Promise.all(
      Array.from(
        db.objectStoreNames,
        (table) =>
          new Promise((ok) => {
            const q = db.transaction(table).objectStore(table).getAll()
            q.onsuccess = () => ok(q.result)
          }),
      ),
    )
    db.close()
    const all = [
      values,
      localStorage,
      sessionStorage,
      await chrome.storage.local.get(),
      await chrome.storage.session.get(),
    ]
    const matches = []
    JSON.stringify(all, (k, v) => {
      if (
        typeof v === 'string' &&
        /eyJ[A-Za-z0-9_-]{45}/.test(v) &&
        !(k === 'frame' && /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(v))
      )
        matches.push('unexpected encoded payload')
      if (
        typeof v === 'string' &&
        /test-access-|test-refresh-|test-authorization|eyJ[A-Za-z0-9_-]{20,}\.[\w-]+\.[\w-]+/.test(v)
      )
        matches.push('credential value')
      if (/idToken|access_token|refresh_token|code_verifier/.test(k)) matches.push('private field')
      return v
    })
    return matches
  })
  assert.deepEqual(data, [], 'Credentials reached browser storage')
}
// The normal suite supplies a test-only FileSystemFileHandle with stable
// permission. --native-session uses the unmodified picker and a disposable
// OS folder so Chrome's real grant/restore UI can also be checked by hand.
async function sessionTests() {
  state.checkRotation = true
  const toggle = () => account.getByRole('switch', { name: 'Stay signed in', exact: true })
  const saved = () => account.locator('.deviceSwitch[aria-checked="true"]')
  const timeout = native ? 150000 : 8500
  const folder = native ? mkdtempSync(join(resolve('dist'), 'ia-session-')) : undefined
  const select = async () => {
    if (native) console.log('Choose this disposable directory in the native Save dialog', folder)
    else
      await account.evaluate(() => {
        window.showSaveFilePicker = async ({ suggestedName }) =>
          (await navigator.storage.getDirectory()).getFileHandle(suggestedName, { create: true })
      })
    await toggle().click()
    await saved().waitFor({ timeout })
    await privacy()
  }
  const metadata = () =>
    account.evaluate(async () => {
      const db = await new Promise((ok, no) => {
        const req = indexedDB.open('interastra-local')
        req.onsuccess = () => ok(req.result)
        req.onerror = no
      })
      const read = (name) =>
        new Promise((ok, no) => {
          const q = db.transaction('preferences').objectStore('preferences').get(name)
          q.onsuccess = () => ok(q.result)
          q.onerror = no
        })
      const [key, info] = await Promise.all([read('session-key'), read('session-file')])
      db.close()
      if (!info) return key ? 'orphaned key' : null
      if (!key || key.extractable || key.algorithm.name !== 'AES-GCM' || key.algorithm.length !== 256)
        return 'bad key'
      if ((await info.file.queryPermission({ mode: 'read' })) !== 'granted')
        return { revision: info.revision, profile: info.profile }
      const file = await info.file.getFile()
      const text = await file.text()
      if (
        file.size < 100 ||
        /test-|local-account|example.org|oaiapp_fixture|eyJ[a-zA-Z0-9_-]{12,}/.test(text)
      )
        return 'bad file'
      return { revision: info.revision, profile: info.profile }
    })
  const restart = async (expected, automatic = false) => {
    const before = [state.refreshes, state.exchanges, modelChecks]
    await ctx.close()
    p = undefined
    await launch()
    account = ctx.pages()[0] || (await ctx.newPage())
    await account.goto(origin + 'account.html')
    await account.locator('.profileList').waitFor()
    await account.bringToFront()
    if (native) {
      for (const other of ctx.pages()) {
        if (other !== account && other.url() === origin + 'account.html') await other.close()
      }
      await account.bringToFront()
    }
    if (expected && (await button(account, 'Resume session').isVisible())) {
      assert.ok(native, 'A granted handle should restore without user interaction')
      if (automatic) console.log('The OS file grant still needs user confirmation.')
      if (before[0] === 0) {
        // Try from an actual lesson before giving access to the file.
        await openWatch('interastra2')
        await main()
        const blocked = await frame()
        const resume = button(blocked, 'Resume session')
        await resume.waitFor()
        await shot(p, 'lesson-resume')
        const [tab] = await Promise.all([ctx.waitForEvent('page'), resume.click()])
        await button(tab, 'Resume session').waitFor()
        await button(tab, 'Return to lesson').waitFor()
        await account.close()
        account = tab
        await account.bringToFront()
      }
      console.log('Chrome requests file consent. No OAuth redirect.')
      await shot(account, 'resume')
      if (!before[0]) {
        const prior = await metadata()
        state.offlineRefresh = true
        await button(account, 'Resume session').click()
        await account.getByText(/Could not verify your ChatGPT connection/).waitFor({ timeout })
        await button(account, 'Resume session').waitFor()
        assert.deepEqual(await metadata(), prior)
        assert.equal(state.refreshes, 0)
        assert.equal(modelChecks, 0)
        state.offlineRefresh = false
        console.log('A temporary renewal outage kept the saved session available for retry.')
      }
      await button(account, 'Resume session').click()
      if (!before[0]) before[0] = 1 // Explicit resume renews the expired test grant.
    } else if (expected)
      console.log(
        native
          ? 'Chrome granted the real local file automatically on restart.'
          : 'The simulated file grant restored automatically on restart.',
      )
    if (expected) {
      await saved().waitFor({ timeout })
      await button(account, 'Sign out').waitFor()
      assert.equal(await button(account, 'Got it').count(), 0)
    } else {
      await button(account, 'Sign in').first().waitFor()
      assert.equal(await button(account, 'Resume session').count(), 0)
      assert.equal(await metadata(), null)
    }
    await privacy()
    assert.deepEqual([state.refreshes, state.exchanges, modelChecks], before)
  }
  const sceneAfterRestart = async (id) => {
    const before = state.refreshes
    const returning = !!p
    if (returning) {
      await Promise.all([account.waitForEvent('close'), button(account, 'Return to lesson').click()])
      const blocked = await frame()
      await blocked.getByText('Ready to retry').waitFor()
      console.log('Returned to the blocked lesson. Ready to retry without a new sign-in.')
      assert.equal(state.refreshes, before)
      await button(blocked, 'Retry').click()
    } else {
      await openWatch(id)
      await main()
    }
    const view = await frame()
    await view.locator('.workspace[data-ready="live"]').waitFor({ timeout: 12000 })
    await leave(view)
    await confirmPosition(17)
    assert.equal(state.refreshes, native ? 1 : before + 1)
    if (returning) {
      account = await ctx.newPage()
      await account.goto(origin + 'account.html')
      await saved().waitFor()
      console.log('The locked lesson resumed at the paused frame. Only Retry started a job.')
    }
    await account.bringToFront()
    await privacy()
  }
  try {
    phase = 'remember opt-in'
    assert.equal(await metadata(), null)
    assert.equal(await toggle().getAttribute('aria-checked'), 'false')
    if (!native) {
      await account.evaluate(() => {
        window.showSaveFilePicker = async () => {
          throw new DOMException('Canceled', 'AbortError')
        }
      })
      await toggle().click()
      await account.locator('.accountPage:not([aria-busy])').waitFor()
      assert.equal(await metadata(), null)
      assert.equal(await toggle().getAttribute('aria-checked'), 'false')
    }
    await select()
    if (native) {
      const files = readdirSync(folder).filter((n) => n.endsWith('.iasession'))
      assert.equal(files.length, 1)
      if (process.platform === 'darwin') {
        // Chrome chooses POSIX file modes. This browser API cannot chmod.
        // Test in an owner-only directory and report the actual mode too.
        const mask = statSync(join(folder, files[0])).mode & 0o777
        console.log('Native encrypted file permissions', mask.toString(8))
        assert.equal(statSync(folder).mode & 0o077, 0)
        assert.equal(mask & 0o022, 0)
      }
    }
    const initial = await metadata()
    assert.ok(initial?.revision && initial.profile)
    if (!native) {
      await worker.evaluate(() => chrome.offscreen.closeDocument())
      await account.reload()
      await saved().waitFor()
      assert.deepEqual(await metadata(), initial)
      assert.equal(state.refreshes, 0)
      assert.equal(modelChecks, 0)
    }
    await shot(account, 'remembered')
    await account.setViewportSize({ width: 320, height: 670 })
    await account.emulateMedia({ colorScheme: 'light' })
    assert.equal(await account.evaluate(() => document.body.scrollWidth <= innerWidth), true)
    await shot(account, 'remembered-small')
    console.log('User opted in. A single encrypted file and a non-exportable key passed storage checks.')
    // Native Chrome can withdraw temporary access on account-tab closure.
    // The renewal must happen while it is open and last through the retry.
    // With a simulated durable grant, force a new rotation on every request.
    if (native) state.lifetime = 3600
    phase = 'first restore and renewal'
    await restart(true)
    if (!state.refreshes) assert.deepEqual(await metadata(), initial)
    else assert.notEqual((await metadata()).revision, initial.revision)
    await sceneAfterRestart('interastra2')
    const rotated = await metadata()
    assert.equal(rotated.profile, initial.profile)
    assert.notEqual(rotated.revision, initial.revision)
    phase = 'second restore with the rotated refresh token'
    await restart(true)
    assert.deepEqual(await metadata(), rotated)
    await sceneAfterRestart('interastra3')
    assert.equal(state.exchanges, 1)
    assert.equal(state.refreshes, native ? 1 : 2)
    assert.equal(modelChecks, 2)
    if (native) assert.deepEqual(await metadata(), rotated)
    else assert.notEqual((await metadata()).revision, rotated.revision)
    console.log('Two full Chrome restarts and two fresh experiments used the original sign-in.')
    phase = 'third restart with a durable file grant'
    const last = await metadata()
    await restart(true, true)
    assert.deepEqual(await metadata(), last)
    assert.equal(state.exchanges, 1)
    await sceneAfterRestart('interastra5')
    assert.equal(state.refreshes, native ? 1 : 3)
    assert.equal(modelChecks, 3)
    console.log('Third restart and experiment passed. Token renewals:', state.refreshes)
    phase = 'cold launch directly into a new lesson'
    await ctx.close()
    await launch(true)
    await openWatch('interastra6')
    assert.equal(
      ctx.pages().some((tab) => tab.url().startsWith(origin + 'account.html')),
      false,
    )
    assert.equal(modelChecks, 3)
    await main()
    const cold = await frame()
    await cold.locator('.workspace[data-ready="live"]').waitFor({ timeout: 12000 })
    await leave(cold)
    await confirmPosition(17)
    assert.equal(state.exchanges, 1)
    assert.equal(state.refreshes, native ? 1 : 4)
    assert.equal(modelChecks, 4)
    account = await ctx.newPage()
    await account.goto(origin + 'account.html')
    await saved().waitFor()
    await privacy()
    console.log('Fourth restart restored automatically from YouTube with no account tab or prompt.')
    phase = 'signout with revocation unavailable'
    state.badRevoke = true
    await button(account, 'Sign out').click()
    await account.getByText(/Signed out locally/).waitFor()
    assert.equal(state.revokes, 1)
    await restart(false)
    console.log('Sign-out removed the local key even with an unavailable revocation service.')
    if (native) return
    state.badRevoke = false
    phase = 'disable persistence'
    await sign('Sign in', () => toggle().waitFor())
    const sibling = await ctx.newPage()
    await sibling.goto(origin + 'account.html')
    await sibling.locator('.deviceSwitch[aria-checked="false"]').waitFor()
    await account.bringToFront()
    await select()
    await sibling.locator('.deviceSwitch[aria-checked="true"]').waitFor()
    await toggle().click()
    await account.locator('.deviceSwitch[aria-checked="false"]').waitFor()
    await sibling.locator('.deviceSwitch[aria-checked="false"]').waitFor()
    await sibling.close()
    await button(account, 'Sign out').waitFor()
    assert.equal(await metadata(), null)
    await restart(false)
    phase = 'corrupted file'
    await sign('Sign in', () => toggle().waitFor())
    await select()
    const replaceFile = () =>
      account.evaluate(async () => {
        const db = await new Promise((ok) => {
          const q = indexedDB.open('interastra-local')
          q.onsuccess = () => ok(q.result)
        })
        const { file } = await new Promise((ok) => {
          const q = db.transaction('preferences').objectStore('preferences').get('session-file')
          q.onsuccess = () => ok(q.result)
        })
        db.close()
        const writer = await file.createWritable()
        await writer.write('unrelated contents')
        await writer.close()
        return file.name
      })
    await replaceFile()
    await restart(false)
    await account.getByText(/file is missing or has changed/).waitFor()
    phase = 'rejected renewal'
    await sign('Sign in', () => toggle().waitFor())
    await select()
    await restart(true)
    state.badRefresh = true
    await openWatch('interastra4')
    await main()
    const view = await frame()
    await button(view, 'Sign in with ChatGPT').waitFor()
    assert.equal(modelChecks, 4)
    await button(account, 'Sign in').waitFor()
    await restart(false)
    state.badRefresh = false
    console.log(
      'Cancel, disable, corrupted file and rejected renewal all failed safely with no extra model jobs.',
    )
    phase = 'external change during a session'
    await sign('Sign in', () => toggle().waitFor())
    await select()
    const replaced = await replaceFile()
    await openWatch('interastra7')
    await main()
    const altered = await frame()
    await altered.locator('.workspace[data-ready="live"]').waitFor()
    await account.getByText(/session file could not be updated/).waitFor()
    assert.equal(await metadata(), null)
    assert.equal(await toggle().getAttribute('aria-checked'), 'false')
    assert.equal(
      await account.evaluate(async (name) => {
        const handle = await (await navigator.storage.getDirectory()).getFileHandle(name)
        return (await handle.getFile()).text()
      }, replaced),
      'unrelated contents',
    )
    await restart(false)
    console.log('A changed file was preserved during renewal. The stale key was discarded.')
    phase = 'account switch'
    await sign('Sign in', () => toggle().waitFor())
    await select()
    state.client = 'oaiapp_fixture_B'
    state.subject = 'different-learner'
    await sign('Continue with ChatGPT', () => button(account, 'Got it').waitFor())
    await button(account, 'Got it').click()
    await account.locator('.accountPage:not([aria-busy])').waitFor()
    assert.equal(await metadata(), null)
    assert.equal(await toggle().getAttribute('aria-checked'), 'false')
    await restart(false)
    assert.equal(await button(account, 'Sign in').count(), 2)
    console.log(
      'Switching accounts never restored another registration’s plan, even with identical emails.',
    )
  } finally {
    if (folder) rmSync(folder, { recursive: true, force: true })
  }
}
mkdirSync('docs/screenshots', { recursive: true })
try {
  service.listen(47633, '127.0.0.1')
  await once(service, 'listening')
  await launch()
  for (let n = 0; n < 80; n++) {
    account = ctx.pages().find((x) => x.url().startsWith(origin + 'account.html'))
    if (account) break
    await new Promise((resolve) => setTimeout(resolve, 50))
  }
  assert.ok(account, 'Missing install welcome')
  await button(account, 'Continue with ChatGPT').waitFor()
  await button(account, 'Parabola').click()
  assert.equal(await account.locator('.miniAngle output').innerText(), '45°')
  await button(account, 'Ellipse').click()
  await shot(account, 'welcome')
  await account.setViewportSize({ width: 320, height: 630 })
  await account.emulateMedia({ colorScheme: 'dark' })
  await shot(account, 'dark')
  assert.equal(await account.evaluate(() => document.body.scrollWidth <= innerWidth), true)
  await account.setViewportSize({ width: 1260, height: 830 })
  await account.emulateMedia({ colorScheme: 'light' })
  if (!live && !sessionOnly) {
    phase = 'signed out'
    await account.close()
    await openWatch()
    await main()
    const f = await frame()
    await button(f, 'Sign in with ChatGPT').waitFor()
    assert.equal(checks.length, 0)
    await shot(p, 'required')
    const [tab] = await Promise.all([ctx.waitForEvent('page'), button(f, 'Sign in with ChatGPT').click()])
    account = tab
    await button(account, 'Continue with ChatGPT').waitFor()
    phase = 'abandoned sign-in'
    await button(account, 'Continue with ChatGPT').click()
    await account.getByText('Complete test authorization').waitFor()
    const other = await ctx.newPage()
    await other.goto(origin + 'account.html')
    await button(other, 'Continue with ChatGPT').click()
    await other.getByText(/close the other Interastra sign-in/).waitFor()
    await other.close()
    assert.equal(await rules(), 1)
    await account.goBack()
    await button(account, 'Continue with ChatGPT').waitFor()
    assert.equal(await rules(), 0)
    state.denied = true
    await sign('Continue with ChatGPT', () => account.getByText(/Sign-in canceled/).waitFor())
    assert.equal(state.exchanges, 0)
    state.denied = false
    state.permission = false
    await sign('Continue with ChatGPT', () => button(account, 'Enable plan usage').waitFor())
    assert.equal(modelChecks, 0)
    state.permission = true
  }
  if (sessionOnly) state.lifetime = 1
  await sign(live || sessionOnly ? 'Continue with ChatGPT' : 'Enable plan usage', () =>
    button(account, 'Got it').waitFor(),
  )
  await button(account, 'Got it').click()
  await account.locator('.accountPage:not([aria-busy])').waitFor()
  await privacy()
  await shot(account, 'connected')
  assert.equal(checks.length, 0)
  console.log('Standalone onboarding, OAuth callback, permission and private token check passed.')
  if (sessionOnly) {
    await sessionTests()
  } else if (live) {
    const id = process.argv[process.argv.indexOf('--watch') + 1]
    const at = Number(process.argv[process.argv.indexOf('--watch') + 2])
    assert.ok(['fxgmMg-YnKw', 'rHLEWRxRGiM'].includes(id))
    phase = 'watch page'
    await openWatch(id, at)
    phase = 'make interactive'
    await main()
    const f = await frame()
    await f.locator('.workspace[data-ready]').waitFor({ timeout: 20000 })
    await f.locator('canvas.model').waitFor()
    assert.equal(checks.length, 1)
    const time = await f.locator('.workspace').getAttribute('data-elapsed')
    phase = 'live layout'
    assert.ok(
      await f.evaluate(() =>
        [...document.querySelectorAll('.workspace,.back,.model,.controls')].every((el) => {
          const r = el.getBoundingClientRect()
          return r.x >= -1 && r.right <= innerWidth + 1 && r.y >= -1 && r.bottom <= innerHeight + 1
        }),
      ),
    )
    await shot(p, 'watch-' + at)
    phase = 'back to watch'
    await leave(
      f,
      await f
        .locator('.back')
        .innerText()
        .then((t) => t.replace('Back to ', '').trim()),
    )
    await confirmPosition(at)
    console.log('Actual watch page, synthetic model only.', { ...checks[0], time })
  } else {
    phase = 'return to scene'
    await button(account, 'Return to lesson').click()
    await p.bringToFront()
    const f = await frame()
    await f.getByText('Ready to retry').waitFor()
    assert.equal(checks.length, 0)
    mode = 'absent'
    await button(f, 'Retry').click()
    await f.getByText(/Astra is unavailable/).waitFor()
    assert.equal(checks.length, 0)
    phase = 'generation'
    mode = 'success'
    await button(f, 'Retry').click()
    await f.locator('.workspace[data-ready]').waitFor()
    await f.locator('canvas.model').waitFor()
    assert.equal(checks.length, 1)
    assert.equal(checks[0].at, 17)
    assert.equal(checks[0].captions, 1)
    await shot(p, 'scene')
    const input = f.locator('.change input')
    const edit = async (intent) => {
      await input.fill(intent)
      await button(f, 'Send change').click()
    }
    phase = 'edit'
    await edit('Show 45 degrees')
    await f.getByText('Tilted to 45°.').waitFor()
    assert.equal(await f.locator('.measure strong').innerText(), 'Parabola')
    await leave(f)
    await confirmPosition(17)
    await main()
    const saved = await frame()
    await saved.locator('.workspace[data-ready="cached"]').waitFor()
    assert.equal(checks.length, 2)
    console.log(
      'Signed-out entry, model availability, real decoded frames, timed captions, edit, exact hit and return passed.',
    )
    await leave(saved)
    phase = 'service worker restart'
    const session = await ctx.newCDPSession(p)
    await session.send('ServiceWorker.enable')
    await session.send('ServiceWorker.stopAllWorkers')
    await session.detach()
    await p.waitForTimeout(250)
    phase = 'nearby hit'
    await p.locator('video').evaluate((v) => {
      v.currentTime = 20
    })
    await p.waitForFunction(() => !document.querySelector('video').seeking)
    await main()
    const near = await frame()
    await button(near, 'Reopen 0:17').click()
    await near.locator('.workspace[data-ready="cached"]').waitFor()
    await near.getByText('Using ChatGPT plan').waitFor()
    assert.equal(checks.length, 2)
    await leave(near, '00:20')
    await confirmPosition(20)
    console.log('The account and cached scene remained available after a service worker stop.')
    phase = 'whole lesson'
    await main()
    const lesson = await frame()
    await button(lesson, 'Reopen 0:17').click()
    await button(lesson, 'More options').click()
    await button(lesson, 'Explore entire video').click()
    await lesson.locator('.list .concept').waitFor()
    await confirmPosition(20)
    assert.ok(checks.at(-1).whole && checks.at(-1).images >= 3)
    phase = 'reuse indexed concept'
    await lesson.locator('.list .concept').click()
    await button(lesson, 'Reopen 0:17').click()
    await lesson.locator('.workspace[data-ready="cached"]').waitFor()
    assert.equal(checks.length, 3)
    console.log(
      'Nearby reuse, whole lesson sampling, timeline recovery and indexed concept reuse passed.',
    )
    phase = 'edit recovery'
    const draft = lesson.locator('.change input')
    const text = 'Increase the angle to 45 degrees'
    const change = async () => {
      await draft.fill(text)
      await button(lesson, 'Send change').click()
    }
    mode = 'outage'
    await change()
    await lesson.getByText(/could not finish/).waitFor()
    assert.equal(await draft.inputValue(), text)
    mode = 'slow'
    await change()
    for (let i = 0; i < 60 && checks.length < 5; i++) await p.waitForTimeout(40)
    assert.equal(checks.length, 5)
    await button(lesson, 'Cancel').click()
    assert.equal(await draft.inputValue(), text)
    phase = 'quota'
    mode = 'limit'
    await change()
    await lesson.getByText(/ChatGPT usage limit reached/).waitFor()
    assert.equal(await draft.inputValue(), text)
    mode = 'success'
    const used = modelChecks
    await change()
    await lesson.getByText(/ChatGPT usage limit reached/).waitFor()
    assert.equal(modelChecks, used)
    assert.equal(checks.length, 6)
    await leave(lesson, '00:20')
    await confirmPosition(20)
    console.log('Canceled and unavailable edits retained the draft. Quota paused subsequent requests.')
    phase = 'browser restart'
    const host = state.auth.searchParams.get('ext_agent_host_id')
    await ctx.close()
    p = undefined
    await launch()
    account = ctx.pages()[0] || (await ctx.newPage())
    await account.goto(origin + 'account.html')
    await button(account, 'Sign in').waitFor()
    await button(account, 'Resume after reset').waitFor()
    await privacy()
    await openWatch()
    await main()
    const offline = await frame()
    await offline.locator('.workspace[data-ready="cached"]').waitFor()
    assert.equal(modelChecks, used)
    await leave(offline)
    phase = 'resume only by request'
    await account.bringToFront()
    await button(account, 'Resume after reset').click()
    await account.getByText(/No request has been sent/).waitFor()
    assert.equal(modelChecks, used)
    await sign('Sign in', () => button(account, 'Sign out').waitFor())
    assert.equal(state.auth.searchParams.get('client_id'), state.client)
    assert.equal(state.auth.searchParams.get('ext_agent_host_id'), host)
    assert.equal(await button(account, 'Got it').count(), 0)
    await privacy()
    phase = 'optional recent context'
    await p.bringToFront()
    await preparation(true)
    await p.locator('video').evaluate(async (v) => {
      v.currentTime = 19
      await v.play()
    })
    await p.waitForTimeout(900)
    await p.locator('video').evaluate((v) => {
      v.currentTime = 27
    })
    await p.waitForTimeout(900)
    await p.locator('video').evaluate((v) => {
      v.pause()
      v.currentTime = 34
    })
    await p.waitForFunction(() => !document.querySelector('video').seeking)
    assert.equal(modelChecks, used)
    await main()
    const prepared = await frame()
    await button(prepared, 'Create another version').click()
    await prepared.locator('.workspace[data-ready="live"]').waitFor()
    assert.equal(checks.at(-1).at, 34)
    assert.ok(checks.at(-1).images >= 3)
    await leave(prepared, '00:34')
    await confirmPosition(34)
    await preparation(false)
    await p.locator('video').evaluate((v) => {
      v.currentTime = 37
    })
    await p.waitForFunction(() => !document.querySelector('video').seeking)
    await main()
    const unprepared = await frame()
    await button(unprepared, 'Create another version').click()
    await unprepared.locator('.workspace[data-ready="live"]').waitFor()
    assert.equal(checks.at(-1).at, 37)
    assert.equal(checks.at(-1).images, 1)
    await leave(unprepared, '00:37')
    await confirmPosition(37)
    console.log('Opt-in buffered video and revocation passed. No background model requests.')
    const afterOptIn = modelChecks
    assert.equal(afterOptIn, used + 2)
    await account.bringToFront()
    phase = 'sign out'
    await button(account, 'Sign out').click()
    await button(account, 'Sign in').waitFor()
    assert.equal(state.revokes, 1)
    assert.equal(modelChecks, afterOptIn)
    await privacy()
    await account.locator('summary').click()
    account.once('dialog', (d) => d.accept())
    await button(account, 'Clear saved scenes').click()
    await account.getByText(/indexes cleared/).waitFor()
    await p.bringToFront()
    await main()
    await button(await frame(), 'Sign in with ChatGPT').waitFor()
    assert.equal(modelChecks, afterOptIn)
    console.log(
      'Browser restart kept scene and pause, forgot credentials, reused the registration and revoked the new grant. Clear library passed.',
    )
  }
  assert.deepEqual(failures, [])
} catch (e) {
  const active = p?.frames().find((f) => f.url().startsWith(origin + 'index.html'))
  console.error(
    'Standalone test failed during',
    phase,
    { modelChecks, requests: checks.length, exchanges: state.exchanges, failures, callbackHits },
    e.name,
  )
  if (active)
    console.error(
      (
        await active
          .locator('.loading,.reply')
          .allTextContents()
          .catch(() => [])
      ).map((t) => t.slice(0, 170)),
    )
  if (account && !account.isClosed())
    console.error(
      'Account screen',
      await account
        .evaluate(() => [
          location.protocol,
          document.querySelector('.accountNotice')?.textContent,
          document.querySelector('h1')?.textContent,
        ])
        .catch(() => []),
    )
  if (p && !p.isClosed()) await shot(p, 'failed').catch(() => {})
  console.error(
    e.stack
      ?.split('\n')
      .filter((line) => line.includes('standalone.mjs:'))
      .slice(-3),
  )
  process.exitCode = 1
} finally {
  if (ctx) await ctx.close()
  service.close()
  rmSync(profile, { force: true, recursive: true })
}
