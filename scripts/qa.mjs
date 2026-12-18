import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
const base = 'http://127.0.0.1:47631'
const headers = {
  'X-Interastra': 'player',
  Origin: base,
  'Sec-Fetch-Site': 'same-origin',
  'Content-Type': 'application/json',
}
for (const [name, h] of Object.entries({
  none: {},
  web: { ...headers, Origin: 'https://www.youtube.com' },
  foreign: { ...headers, Origin: 'chrome-extension://aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' },
  cross: { ...headers, 'Sec-Fetch-Site': 'cross-site' },
})) {
  for (const route of [
    '/status',
    '/saved',
    '/account',
    '/connection',
    '/prepared-lesson',
    '/import-lesson',
  ]) {
    const r = await fetch(base + route, { method: 'POST', headers: h, body: '{}' })
    assert.equal(r.status, 403, name)
  }
}
const good = await fetch(base + '/status', { method: 'POST', headers, body: '{}' })
assert.equal(good.status, 200)
const badLookup = await fetch(base + '/saved', {
  method: 'POST',
  headers,
  body: JSON.stringify({ op: 'open', id: 'sample-cone', at: 17, key: '../secret' }),
})
assert.equal(badLookup.status, 400)
for (const data of [
  { url: 'https://127.0.0.1/' },
  { id: '../../secret', at: 1, duration: 2, scope: 'moment', intent: '' },
  { path: '/private/tmp' },
]) {
  const r = await fetch(base + '/start', { method: 'POST', headers, body: JSON.stringify(data) })
  assert.equal(r.status, 400)
}
console.log('Origin, pairing and source restrictions passed')
const browser = await chromium.launch({ channel: 'chromium', headless: true })
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 900 } })
  const errors = [],
    calls = []
  p.on('pageerror', (err) => errors.push(err.message))
  p.on('request', (r) => {
    if (r.url() === base + '/start') calls.push(JSON.parse(r.postData()).scope)
  })
  const shot = (name) => p.screenshot({ path: 'docs/screenshots/' + name + '.png' })
  await p.goto(base)
  const vid = p.locator('video'),
    make = p.locator('.main')
  const ready = () =>
    p.waitForFunction(() => {
      const v = document.querySelector('video')
      return v.readyState > 1 && v.currentTime > 0 && !v.seeking
    })
  await ready()
  for (const [name, tag] of [
    ['Cutting', 'cone'],
    ['Launching', 'orbit'],
    ['Following', 'network'],
  ]) {
    await p.locator('.lessons button').filter({ hasText: name }).click()
    await ready()
    await vid.evaluate(async (v) => {
      v.playbackRate = 1.5
      v.muted = true
      await v.play()
    })
    await make.click()
    const saved = await vid.evaluate((v) => v.currentTime)
    assert.equal(await vid.evaluate((v) => v.paused), true)
    assert.equal(await p.locator('.workspace').getAttribute('data-ready'), 'example')
    await shot('example-' + tag)
    if (tag === 'cone') {
      for (const shape of ['Circle', 'Ellipse', 'Parabola', 'Hyperbola']) {
        await p.getByRole('button', { name: shape }).click()
        assert.equal(await p.locator('.measure strong').innerText(), shape)
      }
      await p.locator('.model').press('ArrowRight')
      await p.locator('.model').press('+')
      await p.getByRole('button', { name: 'Reset view' }).click()
      await shot('example-hyperbola')
      await p.getByRole('button', { name: 'More options' }).click()
      const [down] = await Promise.all([p.waitForEvent('download'), p.getByText('Export scene').click()])
      const body = readFileSync(await down.path(), 'utf-8')
      const value = JSON.parse(body)
      assert.deepEqual(Object.keys(value), ['format', 'at', 'scene'])
      const choose = async (obj) => {
        const [fc] = await Promise.all([
          p.waitForEvent('filechooser'),
          p.getByText('Import scene').click(),
        ])
        await fc.setFiles({
          name: 'scene.json',
          mimeType: 'application/json',
          buffer: Buffer.from(JSON.stringify(obj)),
        })
      }
      await choose({ ...value, script: 'untrusted' })
      await p.getByText('This is not a valid Interastra scene.').waitFor()
      await choose(value)
      await p.locator('[data-ready=imported]').waitFor()
      await p.setViewportSize({ width: 620, height: 760 })
      await shot('narrow')
      assert.equal(
        await p.evaluate(() => document.querySelector('.workspace').scrollWidth <= innerWidth),
        true,
      )
      await p.setViewportSize({ width: 1280, height: 900 })
    } else if (tag === 'orbit') {
      await p.getByRole('button', { name: 'Equal areas' }).click()
      const arcs = p.locator('.lengths output')
      const initialDistances = await arcs.allInnerTexts()
      assert.equal(initialDistances.length, 2)
      assert.notEqual(initialDistances[0], initialDistances[1])
      await p.getByRole('button', { name: 'Circular' }).click()
      assert.equal(await p.locator('.measure strong').innerText(), 'Circular')
      const circular = await arcs.allInnerTexts()
      assert.equal(circular[0], circular[1])
      await p.getByRole('button', { name: 'Reset view' }).click()
      assert.deepEqual(await arcs.allInnerTexts(), circular)
      await p.getByRole('button', { name: 'Escape' }).click()
      assert.equal(await p.locator('.measure strong').innerText(), 'Escape')
      assert.ok(await p.locator('.lengths').isHidden())
      await p.getByRole('button', { name: 'Play simulation' }).click()
      await p.waitForFunction(() => document.querySelector('.transport span').textContent !== '0 min')
      await p.getByRole('button', { name: 'Pause simulation' }).click()
      await p.getByRole('button', { name: 'Step forward' }).click()
    } else {
      const loss = async () => Number((await p.locator('.measure span').innerText()).split(' ')[1])
      const old = await loss()
      await p.getByRole('button', { name: 'Train once' }).click()
      assert.ok((await loss()) < old)
      await p.getByText('Trace one step').click()
    }
    await p.keyboard.press('Escape')
    const time = await vid.evaluate((v) => [v.currentTime, v.paused, v.playbackRate])
    assert.ok(Math.abs(time[0] - saved) < 0.45 && !time[1] && time[2] === 1.5, JSON.stringify(time))
    await vid.evaluate((v) => v.pause())
  }
  assert.equal(calls.length, 0)
  console.log('Offline presets, sharing, orbit, training and playing handoff passed')
  const [chooser] = await Promise.all([
    p.waitForEvent('filechooser'),
    p.getByText('Use a video file').click(),
  ])
  await chooser.setFiles('samples/network.mp4')
  await p.getByText('network.mp4').waitFor()
  await p.locator('video').evaluate((v) => (v.currentTime = 35))
  await ready()
  assert.equal(calls.length, 0)
  await p.route('**/start', (route) => route.abort('connectionfailed'), { times: 1 })
  await make.click()
  await p.getByText(/Companion offline/).waitFor()
  await p.getByRole('button', { name: 'Retry' }).click()
  await p
    .locator('.loading h2')
    .filter({ hasText: /Transcribing|Extracting/ })
    .waitFor({ timeout: 4500 })
  await p.getByRole('button', { name: 'Cancel' }).click()
  assert.equal(await p.locator('.workspace').count(), 0)
  assert.equal(await p.locator('video').evaluate((v) => v.currentTime), 35)
  console.log('Offline error, retry and early cancel restored the source')
  if (process.argv.includes('--live')) {
    await make.click()
    await p.locator('.model,.loading:has-text("Experiment paused")').waitFor({ timeout: 210000 })
    console.log(
      'Upload',
      await p.locator('.workspace').getAttribute('data-elapsed'),
      await p.locator('.workspace').innerText(),
    )
    await shot('new-file')
    assert.equal(await p.locator('canvas.model').count(), 1)
  }
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
