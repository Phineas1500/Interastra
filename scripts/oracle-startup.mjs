// A restart test for the paired extension. Uses a fresh profile and only
// checks the status page. No YouTube content or model requests are involved.
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { chromium } from 'playwright'
import { remote } from './oracle-client.mjs'

const extension = resolve('dist/oracle')
const initial = await remote('connection')
const profile = mkdtempSync(join(tmpdir(), 'interastra-restart-'))
const expected = initial.paused ? 'Oracle connected · API paused' : 'Connected to Oracle'
let previousOrigin
try {
  for (const phase of ['First launch', 'Restart']) {
    const context = await chromium.launchPersistentContext(profile, {
      channel: 'chromium',
      headless: true,
      timeout: 20000,
      args: ['--disable-extensions-except=' + extension, '--load-extension=' + extension],
    })
    try {
      context.setDefaultTimeout(15000)
      const worker = context.serviceWorkers()[0] || (await context.waitForEvent('serviceworker'))
      const origin = worker.url().replace(/worker\.js$/, '')
      if (previousOrigin) assert.ok(previousOrigin === origin, 'Extension identity changed on restart')
      previousOrigin = origin
      const page = await context.newPage()
      await page.goto(origin + 'server.html')
      await page.getByText(expected, { exact: true }).waitFor()
      const usage = await page.locator('#usage').innerText()
      assert.equal(usage, initial.calls + ' of ' + initial.limit)
      assert.equal(
        context.pages().some((p) => /^https?:/.test(p.url())),
        false,
      )
      console.log(phase, expected, usage)
    } finally {
      await context.close()
    }
  }
  assert.equal((await remote('connection')).calls, initial.calls)
  console.log('Both browser processes closed cleanly. No sign-in or model requests.')
} finally {
  rmSync(profile, { recursive: true, force: true, maxRetries: 3 })
}
