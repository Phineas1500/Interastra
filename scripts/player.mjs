import { chromium } from 'playwright'
import { strict as assert } from 'node:assert'
const browser = await chromium.launch({ channel: 'chromium', headless: true })
try {
  const p = await browser.newPage({ viewport: { width: 1280, height: 860 } })
  p.on('pageerror', (e) => console.error(e.message))
  p.on('console', (m) => {
    if (m.type() === 'error') console.log(m.text().slice(0, 180))
  })
  await p.goto('http://127.0.0.1:47631/?live=1')
  await p.waitForFunction(() => document.querySelector('video').currentTime === 17)
  await p.screenshot({ path: 'docs/screenshots/player.png' })
  for (let i = 0; i < 2; i++) {
    await p.locator('.main').click()
    await p
      .locator('.workspace[data-ready], .loading:has-text("Experiment paused")')
      .waitFor({ timeout: 160000 })
    console.log(
      await p.locator('.workspace').innerText(),
      await p.locator('.workspace').getAttribute('data-elapsed'),
    )
    assert.equal(await p.locator('.measure strong').textContent({ timeout: 3000 }), 'Ellipse')
    if (!i) await p.screenshot({ path: 'docs/screenshots/cone.png' })
    await p.getByRole('button', { name: 'Hyperbola' }).click()
    assert.equal(await p.locator('.measure strong').textContent(), 'Hyperbola')
    if (!i) await p.screenshot({ path: 'docs/screenshots/hyperbola.png' })
    await p.getByRole('button', { name: 'Reset experiment' }).click()
    await p.keyboard.press('Escape')
    assert.equal(await p.locator('video').evaluate((v) => v.currentTime), 17)
  }
} finally {
  await browser.close()
}
