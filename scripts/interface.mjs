// Exercise the real player and controls. The test intercepts model requests
// before they reach the companion. No account, media acquisition or model job.
import { strict as assert } from 'node:assert'
import { mkdirSync } from 'node:fs'
import { chromium } from 'playwright'
import { examples } from '../src/client/examples.ts'

mkdirSync('docs/screenshots', { recursive: true })
const browser = await chromium.launch({ headless: true, channel: 'chromium' })
const base = 'http://127.0.0.1:47631/'
const p = await browser.newPage({ viewport: { width: 1280, height: 820 }, reducedMotion: 'reduce' })
const errors = []
let requests = 0
p.on('pageerror', (e) => errors.push(e.message))
p.on('console', (msg) => {
  if (msg.type() === 'error') errors.push(msg.text().slice(0, 100))
})
p.setDefaultTimeout(5000)
const shot = async (tag) => {
  await p.evaluate(() => document.fonts.ready)
  await p.mouse.move(1, 1)
  await p.screenshot({ path: 'docs/screenshots/ui-' + tag + '.png', scale: 'css' })
}
const button = (name) => p.getByRole('button', { name, exact: true })
const ready = async () => {
  await p.waitForFunction(() => {
    const v = document.querySelector('video')
    return v.currentTime === 17 && v.readyState > 1 && !v.seeking
  })
  await p.evaluate(() => document.fonts.ready)
}
const checkFit = async (label) => {
  const bad = await p.evaluate(() => {
    const problems = []
    for (const el of document.querySelectorAll(
      'body, #app, .controls, .workspace, .dock, .legend, .bar, .range, .studio, .presets, .playerbar, .deck, .library, .mediaControls, .drawer, .layers, .change, .pad, .measure, .curves button, .lessons button',
    )) {
      if (el.clientWidth && el.scrollWidth > el.clientWidth + 1)
        problems.push([el.className || el.nodeName, el.clientWidth, el.scrollWidth])
    }
    return problems
  })
  assert.deepEqual(bad, [], label + ' overflows ' + JSON.stringify(bad))
}
try {
  let pausedFrame
  let hold = false,
    cancellations = 0
  const working = { job: 'slow-example', state: 'working', stage: 'Extracting frames' }
  const suggestions = ['What changes when the plane tilts?', 'Try a steeper cut.']
  await p.route('**/start', async (route) => {
    requests++
    if (hold) return route.fulfill({ json: working })
    const q = route.request().postDataJSON()
    const result =
      q.scope === 'edit'
        ? {
            source: 'live',
            at: q.at,
            mode: 'Test fixture',
            patch: {
              answer: 'The plane now runs parallel to the side of the cone.',
              values: [{ key: 'tilt', value: 45 }],
              enable: [],
              disable: [],
            },
          }
        : {
            source: 'cached',
            mode: 'Test fixture using FFmpeg and Whisper',
            at: q.at,
            frame: pausedFrame,
            scene: examples.cone,
            analysis: {
              concepts: [
                { suggestions, visual: { at: q.at, detail: 'A cone with a sloping cut' }, unknowns: [] },
              ],
            },
            metrics: { totalMs: 0, calls: 0 },
          }
    await route.fulfill({ json: { job: 'ui-check', state: 'done', stage: 'Ready', result } })
  })
  await p.route('**/poll', (route) => route.fulfill({ json: working }))
  await p.route('**/cancel', (route) => {
    if (route.request().postDataJSON().job === working.job) cancellations++
    return route.fulfill({ json: {} })
  })
  await p.goto(base)
  await ready()
  assert.equal(await p.getByRole('switch').isChecked(), false)
  assert.equal(
    await p.evaluate(() =>
      ['Funnel', 'Hanken'].every((face) =>
        [...document.fonts].some((f) => f.family === face && f.status === 'loaded'),
      ),
    ),
    true,
  )
  await shot('lessons')
  await p.emulateMedia({ colorScheme: 'dark' })
  await shot('dark-player')
  await p.emulateMedia({ colorScheme: 'light' })
  await button('Player settings').click()
  await button('Clear data').waitFor()
  await p.keyboard.press('Escape')
  assert.equal(await button('Clear data').count(), 0)
  await button('More ways to explore').click()
  await button('Custom request').click()
  await p.locator('textarea').fill('Show another view')
  await p.keyboard.press('Escape')
  await p.getByRole('slider', { name: 'Seek in lesson' }).press('ArrowRight')
  assert.equal(await p.locator('video').evaluate((v) => v.currentTime), 18)
  await p.getByRole('slider', { name: 'Seek in lesson' }).press('ArrowLeft')
  await ready()
  await button('Mute lesson').click()
  assert.equal(await p.locator('video').evaluate((v) => v.muted), true)
  await button('Unmute lesson').click()
  await p.locator('.speed').selectOption('1.25')
  await button('Make interactive').click()
  await button('Compare').click()
  const divider = p.getByRole('slider', { name: 'Reveal original lesson frame' })
  await divider.press('ArrowRight')
  assert.equal(await divider.inputValue(), '51')
  const box = await divider.boundingBox()
  await p.mouse.move(box.x + box.width * 0.51, box.y + box.height / 2)
  await p.mouse.down()
  await p.mouse.move(box.x + box.width * 0.37, box.y + box.height / 2, { steps: 8 })
  await p.mouse.up()
  assert.ok(Math.abs(Number(await divider.inputValue()) - 37) <= 2)
  await p.locator('.comparison img').evaluate((im) => im.decode())
  pausedFrame = await p.locator('.comparison img').getAttribute('src')
  await shot('compare')
  // The pointer can start outside the visual thumb and cross either edge.
  const handle = p.locator('.comparison .handle')
  for (const [fraction, expected] of [
    [1.08, 100],
    [-0.04, 0],
    [0.63, 63],
  ]) {
    await p.mouse.move(box.x + box.width * 0.18, box.y + 20)
    await p.mouse.down()
    await p.mouse.move(box.x + box.width * fraction, box.y + 22, { steps: 6 })
    await p.mouse.up()
    assert.equal(Number(await divider.inputValue()), expected)
    const b = await handle.boundingBox()
    assert.ok(b.x >= box.x && b.x + b.width <= box.x + box.width)
  }
  await divider.press('Home')
  assert.equal(await divider.inputValue(), '0')
  await divider.press('End')
  assert.equal(await divider.inputValue(), '100')
  await p.keyboard.press('Escape')
  assert.equal(await button('Compare').getAttribute('aria-pressed'), 'false')
  const paper = () => p.locator('.controls').evaluate((el) => getComputedStyle(el).backgroundColor)
  assert.equal(await paper(), 'rgb(255, 255, 255)')
  await p.emulateMedia({ colorScheme: 'dark' })
  assert.equal(await paper(), 'rgb(32, 36, 43)')
  await shot('dark-scene')
  await button('Lesson evidence').click()
  await shot('dark-evidence')
  await p.keyboard.press('Escape')
  await p.emulateMedia({ colorScheme: 'light' })
  assert.equal(await paper(), 'rgb(255, 255, 255)')
  await p.locator('.readout').first().click()
  const angle = p.getByRole('spinbutton', { name: /tilt value/i })
  await angle.fill('45')
  await angle.press('Enter')
  const title = () => p.locator('.measure strong').innerText()
  assert.equal(await title(), 'Parabola')
  await button('Undo').click()
  assert.equal(await title(), 'Ellipse')
  await p.locator('.readout').first().click()
  await angle.fill('67')
  await angle.press('Escape')
  assert.equal(await title(), 'Ellipse')
  await button('Hyperbola').click()
  assert.equal(await title(), 'Hyperbola')
  // At the default zoom, neither the amber plane nor the cyan cone should
  // touch an edge. Ignore low-opacity dot-grid and glow pixels.
  const clipped = () =>
    p.locator('canvas.model').evaluate((canvas) => {
      const c = canvas.getContext('2d')
      const { width: w, height: h } = canvas
      return [
        [0, 0, w, 2],
        [0, h - 2, w, 2],
        [0, 0, 2, h],
        [w - 2, 0, 2, h],
      ].some(([x, y, a, b]) => c.getImageData(x, y, a, b).data.some((n, i) => i % 4 === 3 && n > 115))
    })
  assert.equal(await clipped(), false, 'Steep cutting plane clipped at default zoom')
  await p.locator('.origin').first().click()
  assert.equal(await title(), 'Ellipse')
  await button('Lesson evidence').click()
  assert.equal(await p.locator('.drawer img').count(), 1)
  await shot('evidence')
  await p.keyboard.press('Escape')
  assert.deepEqual(
    await p.evaluate(() => document.activeElement.getAttribute('aria-label')),
    'Lesson evidence',
  )
  await button('Back to 00:17').click()
  assert.deepEqual(await p.locator('video').evaluate((v) => [v.currentTime, v.playbackRate, v.paused]), [
    17,
    1.25,
    true,
  ])
  assert.equal(requests, 0)
  console.log('Player fonts, offline controls, comparison, precision input, evidence and playback passed')

  const sizes = [
    [1440, 900],
    [1100, 700],
    [880, 620],
    [768, 1024],
    [620, 760],
    [568, 320],
    [390, 844],
    [320, 568],
  ]
  for (const [w, h] of sizes) {
    await p.setViewportSize({ width: w, height: h })
    await checkFit('player ' + w)
    if (w === 390 || w === 768) await shot('lessons-' + w)
    for (const kind of ['cone', 'orbit', 'network']) {
      await p.locator('.lessons button[data-kind=' + kind + ']').click()
      await ready()
      await button('Make interactive').click()
      await p.locator('canvas.model').waitFor()
      if (kind === 'orbit') await button('Equal areas').click()
      await checkFit(kind + ' ' + w)
      if ([1440, 880, 568, 390, 320].includes(w)) await shot(kind + '-' + w)
      if (kind === 'cone') {
        await button('Hyperbola').click()
        assert.equal(await clipped(), false, 'Cone at ' + w)
        await p.locator('.model').press('ArrowRight')
        assert.equal(await clipped(), false, 'Rotated cone at ' + w)
      }
      if (kind === 'orbit' && w === 1100) {
        await button('Circular').click()
        await p.locator('.readout').first().click()
        await p.getByRole('spinbutton', { name: /speed value/i }).press('Enter')
        assert.equal(await title(), 'Circular')
        assert.equal(await button('Circular').getAttribute('aria-pressed'), 'true')
      }
      if (kind === 'network' && w === 320) {
        for (const text of [
          'Read the two inputs',
          'Apply weights, bias and sigmoid',
          'Combine the hidden activations',
          'Compare with target 1',
        ]) {
          await button('Trace one step').click()
          assert.equal(await p.locator('.legend').innerText(), text)
          await checkFit('network trace')
        }
      }
      await p.keyboard.press('Escape')
    }
  }
  assert.equal(requests, 0)
  console.log('Responsive layout checks passed at', sizes.map((d) => d.join('×')).join(', '))
  await p.setViewportSize({ width: 1120, height: 760 })
  await p.locator('.lessons [data-kind=cone]').click()
  await ready()
  await p.getByRole('switch').check()
  await button('Make interactive').click()
  const field = p.locator('.change input')
  assert.equal(await button('Send change').isDisabled(), true)
  await field.focus()
  await field.press('ArrowUp')
  await p.keyboard.press('ArrowDown')
  assert.equal(await p.evaluate(() => document.activeElement.textContent), suggestions[1])
  await p.keyboard.press('ArrowUp')
  await p.keyboard.press('Enter')
  assert.equal(await field.inputValue(), suggestions[0])
  assert.equal(await button('Send change').isDisabled(), false)
  await field.press('Enter')
  await p.getByText('The plane now runs parallel to the side of the cone.').waitFor()
  assert.equal(await title(), 'Parabola')
  await shot('test-answer')
  await button('Dismiss').click()
  await button('Undo').click()
  assert.equal(await title(), 'Ellipse')
  await button('Toggle focus view').click()
  for (const [w, h] of [
    [1270, 760],
    [930, 524],
    [790, 445],
    [580, 690],
    [390, 844],
    [320, 568],
  ]) {
    await p.setViewportSize({ width: w, height: h })
    await checkFit('live form ' + w)
    if (w === 390 || w === 790) await shot('test-form-' + w)
  }
  assert.equal(requests, 2)
  await p.setViewportSize({ width: 1120, height: 760 })
  hold = true
  await p.emulateMedia({ colorScheme: 'dark' })
  await field.fill('Try a horizontal cut')
  await field.press('Enter')
  await p.locator('.reply .elapsed').waitFor()
  assert.equal(await field.isDisabled(), true)
  await shot('dark-edit')
  const cancelled = p.waitForRequest(
    (r) => r.url().endsWith('/cancel') && r.postDataJSON().job === working.job,
  )
  await button('Cancel').click()
  await cancelled
  assert.equal(await field.isDisabled(), false)
  assert.equal(await field.inputValue(), 'Try a horizontal cut')
  assert.equal(await title(), 'Ellipse')
  await p.emulateMedia({ colorScheme: 'light' })
  await button('Hyperbola').click()
  await button('More options').click()
  await button('Rebuild from source').click()
  await p.getByText('Extracting frames').waitFor()
  await p.getByText(/00:01 elapsed/).waitFor()
  assert.equal(await p.locator('.experiment').evaluate((el) => el.inert), true)
  await shot('processing')
  const stopped = p.waitForRequest(
    (r) => r.url().endsWith('/cancel') && r.postDataJSON().job === working.job,
  )
  await p.keyboard.press('Escape')
  await stopped
  assert.equal(await p.locator('.loading').count(), 0)
  assert.equal(await p.locator('.experiment').evaluate((el) => el.inert), false)
  assert.equal(await title(), 'Hyperbola')
  await button('Undo').click()
  assert.equal(await title(), 'Ellipse')
  await button('Back to 00:17').click()
  assert.equal(cancellations, 2)
  await ready()
  assert.equal(requests, 4)
  assert.deepEqual(errors, [])
  console.log('Intercepted suggestions, edit, reply, undo, form layouts and cancel during rebuild passed')
} catch (e) {
  await shot('diagnostic')
  throw e
} finally {
  await browser.close()
}
