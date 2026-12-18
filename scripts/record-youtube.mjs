// Demonstrate an authorized, already cached orbit scene in the production
// extension. The question is live. No cuts or changes of speed are applied.
import { preview, target } from './preview.mjs'
import { sceneHit } from '../src/companion/pipeline.ts'
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'

const input = process.argv[2]
const { id, at } = target(input)
assert.ok(id && at !== undefined, 'Give a timestamped watch URL with a prepared orbit experiment.')
const hosted = process.argv.includes('--hosted')
const scene = hosted
  ? (await (await import('./oracle-client.mjs')).remote('saved', { op: 'offer', id, at })).result
  : sceneHit({ id, at, duration: 0, intent: '', scope: 'moment' })
assert.ok(
  scene?.scene?.kind === 'orbit' && scene.scene.layers.includes('areas'),
  'Prepare an orbit with equal areas first.',
)
const check = process.argv.includes('--check')
const size = { width: 1440, height: 880 }
const { ctx, page: p } = await preview(input, size, { edition: hosted ? 'oracle' : 'local' })
const delay = (ms) => p.waitForTimeout(ms)
const shot = (tag) => p.screenshot({ scale: 'css', path: 'docs/screenshots/' + tag + '.png' })
const raw = resolve('.interastra/recordings/watch.webm')
mkdirSync(resolve('.interastra/recordings'), { recursive: true, mode: 0o700 })
const marker = await p.evaluateHandle(() => {
  const dot = document.createElement('span')
  dot.style.cssText =
    'position:fixed;width:15px;height:15px;border:2px solid white;border-radius:50%;background:#12bdffaa;box-shadow:0 1px 6px #001120;pointer-events:none;z-index:2147483647;transform:translate(-50%,-50%);top:-30px;left:-30px'
  document.documentElement.append(dot)
  return dot
})
let x = 0,
  y = 0
async function move(toX, toY, n = 15) {
  const fromX = x,
    fromY = y
  for (let i = 1; i <= n; i++) {
    const t = 0.5 - 0.5 * Math.cos((i * Math.PI) / n)
    x = fromX + (toX - fromX) * t
    y = fromY + (toY - fromY) * t
    await Promise.all([
      p.mouse.move(x, y),
      marker.evaluate(
        (el, point) => {
          el.style.left = point[0] + 'px'
          el.style.top = point[1] + 'px'
        },
        [x, y],
      ),
    ])
    if (n > 1) await delay(12)
  }
}
async function point(locator, click = true, fraction = 0.5) {
  await locator.waitFor({ timeout: 6000 })
  const b = await locator.boundingBox()
  assert.ok(b)
  await move(b.x + b.width * fraction, b.y + b.height / 2)
  await delay(130)
  if (!click) return
  await marker.evaluate((el) => (el.style.background = 'white'))
  await p.mouse.down()
  await delay(85)
  await p.mouse.up()
  await marker.evaluate((el) => (el.style.background = '#12bdffaa'))
}

try {
  const media = p.locator('#movie_player video.html5-main-video').first()
  const player = await p.locator('#movie_player').boundingBox()
  const button = p.locator('#interastra-button')
  const b = await button.boundingBox()
  assert.ok(player && b && player.y >= 0 && b.y + 50 < size.height)
  const rate = await media.evaluate((v) => v.playbackRate)
  await delay(950)
  assert.deepEqual(await media.evaluate((v) => [v.currentTime, v.paused]), [at, true])
  await shot('youtube-button-' + at)
  const cropW = Math.floor((player.x + player.width + 12) / 2) * 2
  const cropH = Math.floor((b.y + b.height + 16) / 2) * 2
  console.log('Lesson area', cropW, cropH)
  if (!check) await p.screencast.start({ path: raw, size, quality: 94, fps: 25 })
  const start = Date.now()
  await move(player.x + player.width * 0.65, player.y + player.height * 0.72, 1)
  if (!check) await delay(2100)
  const panelReady = p.waitForEvent('framenavigated', {
    predicate: (f) => f.url().startsWith('chrome-extension://'),
    timeout: 8000,
  })
  await point(button, true, 0.39)
  const panel = await panelReady
  await panel.locator('canvas.model').waitFor({ timeout: 6500 })
  assert.equal(await panel.locator('.workspace').getAttribute('data-ready'), 'cached')
  const distances = panel.locator('.lengths output')
  const initial = await distances.allInnerTexts()
  assert.equal(initial.length, 2)
  assert.notEqual(initial[0], initial[1])
  console.log('Initial distances', initial)
  const btn = (name) => panel.getByRole('button', { name, exact: true })
  await panel.evaluate(() => document.fonts.ready)
  await shot('youtube-' + at)
  await point(btn('Compare'))
  const divider = panel.getByRole('slider', { name: 'Reveal original lesson frame' })
  await panel.locator('.comparison img').evaluate((im) => im.decode())
  await point(divider, false)
  const bounds = await divider.boundingBox()
  await shot('youtube-' + at + '-comparison')
  for (let pass = 0; pass < (check ? 3 : 1); pass++) {
    await divider.hover({ position: { x: x - bounds.x, y: y - bounds.y } })
    await p.mouse.down()
    await panel.locator('.comparison.dragging').waitFor({ timeout: 1800 })
    for (const part of [0.68, 0.29]) {
      await move(bounds.x + bounds.width * part, bounds.y + bounds.height / 2, 18)
      await panel.waitForFunction(
        (target) => Math.abs(document.querySelector('.comparison input').valueAsNumber - target) <= 1,
        100 * part,
        { timeout: 1800 },
      )
      if (!check) await delay(140)
    }
    await p.mouse.up()
    await panel.locator('.comparison.dragging').waitFor({ state: 'detached', timeout: 1800 })
    console.log('Comparison drag passed', pass + 1)
  }
  const finalSplit = Number(await divider.inputValue())
  assert.ok(Math.abs(finalSplit - 29) <= 2, 'Unexpected divider position ' + finalSplit)
  await divider.press('Escape')
  assert.equal(await btn('Compare').getAttribute('aria-pressed'), 'false')
  console.log('Compared lesson frame and experiment')
  await point(panel.locator('.lengths'), false, 0.6)
  if (!check) await delay(950)
  await point(btn('Circular'))
  const changed = await distances.allInnerTexts()
  assert.ok(changed[0] && changed[0] === changed[1])
  console.log('Circular distances', changed)
  await point(panel.locator('.lengths'), false, 0.62)
  if (!check) await delay(1150)
  const pad = await panel.locator('.model').boundingBox()
  const mx = pad.x + pad.width * 0.46,
    my = pad.y + pad.height * 0.5
  await move(mx, my)
  await p.mouse.down()
  await move(mx + 95, my - 83, 32)
  await move(mx + 24, my - 33, 23)
  await p.mouse.up()
  await point(btn('Play simulation'))
  await delay(check ? 520 : 1950)
  await point(btn('Pause simulation'))
  console.log('Elapsed to pause', Date.now() - start)
  await shot('youtube-' + at + '-changed')
  if (!check) {
    await point(panel.locator('.change input'), true, 0.3)
    await p.keyboard.type('Why are the two distances equal now?', { delay: 48 })
    const sent = Date.now()
    await p.keyboard.press('Enter')
    await move(pad.x + pad.width * 0.74, pad.y + pad.height * 0.72)
    await panel.locator('.change input:enabled').waitFor({ timeout: 160000 })
    const answer = await panel.locator('.reply span').innerText()
    assert.equal(await panel.locator('.change input').inputValue(), '')
    assert.ok(answer.length > 8)
    console.log('Question ms', Date.now() - sent, answer)
    assert.deepEqual(await distances.allInnerTexts(), changed)
    await shot('youtube-' + at + '-answer')
    await delay(Math.max(4000, 26300 - (Date.now() - start)))
  }
  await point(panel.locator('.back'))
  await p.locator('#interastra-view').waitFor({ state: 'detached', timeout: 3500 })
  await delay(check ? 300 : 2050)
  assert.deepEqual(await media.evaluate((v) => [v.currentTime, v.paused, v.playbackRate]), [
    at,
    true,
    rate,
  ])
  console.log('Restored exact time and rate', at, rate)
  if (!check) {
    await p.screencast.stop()
    const out = resolve(hosted ? 'docs/Interastra-Oracle.mp4' : 'docs/Interastra-YouTube.mp4')
    execFileSync('ffmpeg', [
      '-v',
      'error',
      '-y',
      '-i',
      raw,
      '-vf',
      'crop=' + cropW + ':' + cropH + ':0:0',
      '-an',
      '-c:v',
      'libx264',
      '-pix_fmt',
      'yuv420p',
      '-crf',
      '16',
      '-preset',
      'fast',
      '-movflags',
      '+faststart',
      out,
    ])
    console.log(
      'Seconds',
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
  }
} finally {
  await ctx.close()
}
