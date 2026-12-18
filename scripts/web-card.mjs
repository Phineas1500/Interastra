// Capture the actual first-party orbit renderer and typography at link preview
// size. All requests stay within the local bundle. No lesson video is used.
import { chromium } from 'playwright'
import { existsSync, readFileSync } from 'node:fs'
import { resolve, basename } from 'node:path'
import assert from 'node:assert/strict'
const browser = await chromium.launch({
  channel: 'chromium',
  headless: true,
  args: ['--disable-extensions'],
})
try {
  const page = await browser.newPage({
    viewport: { width: 1200, height: 630 },
    deviceScaleFactor: 1,
    reducedMotion: 'reduce',
  })
  await page.route('**/*', async (r) => {
    const url = new URL(r.request().url())
    if (url.origin !== 'https://interastra.dev' || url.pathname.startsWith('/api/')) return r.abort()
    const file = resolve('dist/web/site', basename(url.pathname) || 'index.html')
    if (!existsSync(file)) return r.abort()
    await r.fulfill({ path: file })
  })
  await page.goto('https://interastra.dev/')
  await page.locator('#homeStage .model').waitFor()
  await page.addStyleTag({
    content: `
 #availability,#startForm,.sourceChoices,#subjects,.legal,.mast nav,.previewFoot,.intro-copy p{display:none}
 body {background:#f8f8f5;display:block}
 .shell {width:auto;max-width:none}
 .mast {position:absolute;top:51px;left:55px;height:58px;border:0}
 .wordmark {font:600 39px/1 var(--display);letter-spacing:-.034em;gap:12px}
 .wordmark img{width:45px;height:45px}
 body[data-view='home'] main{display:grid;padding:0 45px 0 55px;grid-template-columns:482px auto;gap:21px;align-items:center;height:630px}
 .intro-copy h1{font-size:73px;line-height:1.025;font-weight:565;letter-spacing:-.047em}
 .intro-copy:after{content:'interastra.dev';position:absolute;bottom:62px;font-size:29px;color:#264dce;font-weight:560;letter-spacing:-.01em}
 #homeStage {border-radius:24px;box-shadow:0 16px 34px #17234f12}
 #homeStage .experiment{grid-template-rows:398px 108px;--stage-padding:24px}
 #homeStage .controls{padding:17px 25px 10px}
 #homeStage .range{font-size:20px}
 #homeStage .legend{font-size:16px}
 #homeStage .dock{font-size:17px}
 `,
  })
  await page.evaluate(() => document.fonts.ready)
  await page.waitForTimeout(300)
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth), 1200)
  assert.equal(await page.locator('img, video, iframe').count(), 1)
  assert.equal(await page.locator('img').getAttribute('src'), '/logo.svg')
  const file = resolve('static/web/social.png')
  await page.screenshot({ path: file })
  console.log('Interastra link card', readFileSync(file).length, 'bytes')
} finally {
  await browser.close()
}
