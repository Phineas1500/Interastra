// Load exactly what a user would unzip. Only --handoff permits network access.
// The optional online check stops at the public form, before any credentials.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { chromium } from 'playwright'

const handoff = process.argv.includes('--handoff')
const zip = resolve('dist/Interastra-Chrome.zip')
const files = execFileSync('unzip', ['-Z1', zip], { encoding: 'utf8' }).trim().split('\n')
assert.ok(files.includes('manifest.json') && files.every((n) => /^[\w-]+\.[\w]+$/.test(n)))
const dir = mkdtempSync(join(tmpdir(), 'interastra-chrome-'))
let ctx
try {
  execFileSync('unzip', ['-q', zip, '-d', dir])
  mkdirSync('docs/screenshots', { recursive: true })
  ctx = await chromium.launchPersistentContext('', {
    headless: !handoff,
    channel: 'chromium',
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: handoff ? 2 : 1,
    colorScheme: 'light',
    args: [
      '--disable-extensions-except=' + dir,
      '--load-extension=' + dir,
      '--mute-audio',
      ...(!handoff ? ['--host-resolver-rules=MAP * ~NOTFOUND'] : []),
    ],
  })
  ctx.setDefaultTimeout(9500)
  const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker'))
  const origin = worker.url().replace('worker.js', '')
  const rules = () =>
    worker.evaluate(async () => (await chrome.declarativeNetRequest.getSessionRules()).length)
  const first = await Promise.any(
    ctx
      .pages()
      .map(async (p) => {
        await p.waitForURL(origin + 'account.html', { timeout: 2800 })
        return p
      })
      .concat(
        ctx.waitForEvent('page', {
          predicate: (p) => p.url() === origin + 'account.html',
          timeout: 4500,
        }),
      ),
  )
  const btn = (name) => first.getByRole('button', { name, exact: true })
  await btn('Continue with ChatGPT').waitFor()
  assert.equal(await rules(), 0)
  const contexts = await worker.evaluate(async () =>
    (await chrome.runtime.getContexts({})).map((x) => x.contextType),
  )
  assert.ok(contexts.includes('OFFSCREEN_DOCUMENT'))
  assert.ok(!/Mac|terminal|companion|localhost/i.test(await first.locator('body').innerText()))
  for (const [key, value] of [
    ['Circle', '0°'],
    ['Parabola', '45°'],
    ['Hyperbola', '65°'],
    ['Ellipse', '32°'],
  ]) {
    await btn(key).click()
    assert.equal(await first.locator('.miniAngle output').innerText(), value)
    assert.equal(await first.locator('.miniTitle strong').innerText(), key)
  }
  const shot = async (name) => {
    await first.evaluate(() => document.fonts.ready)
    assert.ok(await first.evaluate(() => document.body.scrollWidth <= innerWidth))
    await first.mouse.move(8, 8)
    await first.screenshot({
      path: 'docs/screenshots/standalone-' + name + '.png',
      scale: 'css',
      fullPage: true,
    })
  }
  await shot('first')
  await first.emulateMedia({ colorScheme: 'dark' })
  await shot('first-dark')
  await first.setViewportSize({ width: 375, height: 748 })
  await shot('first-mobile')
  await first.setViewportSize({ width: 1280, height: 800 })
  console.log('Extracted production ZIP opened on install and all four offline presets worked.')
  if (handoff) {
    const provider = await worker.evaluate(async () => {
      const issuer = 'https://auth.openai.com'
      const options = {
        credentials: 'omit',
        redirect: 'error',
        cache: 'no-store',
        signal: AbortSignal.timeout(15000),
      }
      const doc = await (await fetch(issuer + '/.well-known/openid-configuration', options)).json()
      if (
        doc.issuer !== issuer ||
        doc.token_endpoint !== issuer + '/api/accounts/oauth/token' ||
        doc.jwks_uri !== issuer + '/.well-known/jwks.json'
      )
        return false
      const keys = await (await fetch(doc.jwks_uri, options)).json()
      return keys.keys.some((key) => key.kty === 'RSA')
    })
    assert.ok(provider)
    // Keep an empty tab available to verify cleanup in a running browser.
    if (ctx.pages().length === 1) await ctx.newPage()
    await first.bringToFront()
    await btn('Continue with ChatGPT').click()
    const arrived = await first
      .waitForURL((u) => u.origin === 'https://auth.openai.com', {
        waitUntil: 'domcontentloaded',
        timeout: 18000,
      })
      .then(
        () => true,
        () => false,
      )
    assert.ok(arrived, 'Could not open the provider page')
    const visible = await first
      .locator('input[type=email],input[autocomplete=username]')
      .first()
      .waitFor({ timeout: 12000 })
      .then(
        () => true,
        () => false,
      )
    assert.ok(visible, 'The sign-in form was not available')
    assert.equal(await rules(), 1)
    await first.close()
    for (let n = 0; n < 40 && (await rules()); n++) await new Promise((ok) => setTimeout(ok, 50))
    assert.equal(await rules(), 0)
    console.log(
      'Public OpenAI configuration, signing keys, sign-in form and canceled callback cleanup passed. No user login or inference.',
    )
  }
} finally {
  await ctx?.close()
  rmSync(dir, { force: true, recursive: true })
}
