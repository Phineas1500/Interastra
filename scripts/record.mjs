// Records the running local product with a real follow-up. The only injected
// element is a pointer indicator for screen recordings made without an OS cursor.
import { chromium } from 'playwright'
import { execFileSync } from 'node:child_process'
import { strict as assert } from 'node:assert'
import { resolve } from 'node:path'
import { sceneHit } from '../src/companion/pipeline.ts'
const cached = sceneHit({ id: 'sample-cone', scope: 'moment', at: 17, duration: 40, intent: '' })
assert.ok(
  cached?.scene?.kind === 'cone' && cached.frame,
  'Prepare the 00:17 conic sample before recording.',
)
const browser = await chromium.launch({ headless: true, channel: 'chromium' })
const size = { width: 1280, height: 800 }
const ctx = await browser.newContext({
  viewport: size,
  recordVideo: { dir: '.interastra/recordings', size },
})
const p = await ctx.newPage()
const video = p.video()
const pause = (ms) => p.waitForTimeout(ms)
async function point(locator, click = true) {
  await locator.scrollIntoViewIfNeeded({ timeout: 3500 })
  const r = await locator.boundingBox()
  await p.mouse.move(r.x + r.width / 2, r.y + r.height / 2, { steps: 14 })
  await pause(220)
  if (click) {
    await p.mouse.down()
    await pause(100)
    await p.mouse.up()
  }
}
try {
  await p.goto('http://127.0.0.1:47631/?live=1', { waitUntil: 'domcontentloaded' })
  await p.waitForFunction(
    () =>
      document.querySelector('video').currentTime === 17 &&
      document.querySelector('video').readyState >= 2,
  )
  await p.evaluate(() => {
    const cursor = document.createElement('span')
    cursor.style.cssText =
      'position:fixed;width:17px;height:17px;border:2px solid white;border-radius:50%;background:#7be5ff60;box-shadow:0 1px 6px #001120;pointer-events:none;z-index:9999;transform:translate(-50%,-50%)'
    window.addEventListener('mousemove', (e) => {
      cursor.style.left = e.clientX + 'px'
      cursor.style.top = e.clientY + 'px'
    })
    window.addEventListener('mousedown', () => (cursor.style.background = '#fff'))
    window.addEventListener('mouseup', () => (cursor.style.background = '#7be5ff60'))
    document.body.append(cursor)
  })
  const start = Date.now()
  await p.mouse.move(778, 578)
  await pause(1300)
  await point(p.locator('.main'))
  await p.locator('canvas.model').waitFor({ timeout: 120000 })
  assert.equal(await p.locator('.workspace').getAttribute('data-ready'), 'cached')
  await pause(920)
  const compare = p.getByRole('button', { name: 'Compare', exact: true })
  await point(compare)
  const reveal = p.getByRole('slider', { name: 'Reveal original lesson frame' })
  await p.locator('.comparison img').evaluate((im) => im.decode())
  await point(reveal, false)
  const bounds = await reveal.boundingBox()
  await p.mouse.down()
  for (const part of [0.72, 0.31]) {
    await p.mouse.move(bounds.x + bounds.width * part, bounds.y + bounds.height / 2, { steps: 26 })
    await pause(280)
  }
  await p.mouse.up()
  assert.ok(Math.abs(Number(await reveal.inputValue()) - 31) <= 2)
  await point(compare)
  await point(p.getByRole('button', { name: 'Circle', exact: true }))
  await pause(1050)
  await point(p.getByRole('button', { name: 'Hyperbola', exact: true }))
  await pause(1100)
  const box = await p.locator('canvas.model').boundingBox()
  const x = box.x + box.width * 0.52,
    y = box.y + box.height * 0.5
  await p.mouse.move(x, y, { steps: 10 })
  await p.mouse.down()
  for (let i = 0; i < 65; i++) {
    await p.mouse.move(x + 150 * Math.sin((i / 64) * Math.PI), y - 55 * Math.sin((i / 64) * Math.PI))
    await pause(16)
  }
  await p.mouse.up()
  await pause(500)
  await point(p.locator('.change input'))
  await p.keyboard.type('Set the tilt to 45° and explain why the curve opens.', { delay: 38 })
  const sent = Date.now()
  await p.keyboard.press('Enter')
  await p.locator('.change input:enabled').waitFor({ timeout: 160000 })
  console.log('Live edit ms', Date.now() - sent, await p.locator('.reply').innerText())
  assert.equal(await p.locator('.measure strong').innerText(), 'Parabola')
  await p.mouse.move(790, 527, { steps: 9 })
  await pause(Math.max(3800, 23500 - (Date.now() - start)))
  await point(p.getByRole('button', { name: 'Lesson evidence' }))
  await pause(2350)
  await point(p.getByRole('button', { name: 'Close', exact: true }))
  await point(p.locator('.back'))
  await pause(1550)
  assert.equal(await p.locator('video').evaluate((v) => v.currentTime), 17)
  console.log('Returned to 17 seconds', Date.now() - start)
} finally {
  await ctx.close()
  await browser.close()
}
const out = resolve('docs/Interastra-demo.mp4')
execFileSync('ffmpeg', [
  '-loglevel',
  'error',
  '-y',
  '-i',
  await video.path(),
  '-c:v',
  'libx264',
  '-pix_fmt',
  'yuv420p',
  '-crf',
  '17',
  '-preset',
  'fast',
  '-movflags',
  '+faststart',
  out,
])
console.log(
  'Recorded seconds',
  execFileSync('ffprobe', [
    '-v',
    'error',
    '-show_entries',
    'format=duration',
    '-of',
    'csv=p=0',
    out,
  ]).toString(),
)
