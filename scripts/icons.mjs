import { readFileSync, writeFileSync } from 'node:fs'
import { chromium } from 'playwright'
const chrome = await chromium.launch({ channel: 'chromium', headless: true })
try {
  const page = await chrome.newPage()
  const svg = readFileSync('static/logo.svg', 'utf8')
  for (const w of [16, 32, 48, 128]) {
    const data = await page.evaluate(
      async ({ w, svg }) => {
        const img = new Image()
        img.src = 'data:image/svg+xml;charset=utf8,' + encodeURIComponent(svg)
        await img.decode()
        const c = document.createElement('canvas')
        c.width = c.height = w
        const g = c.getContext('2d')
        g.fillStyle = '#0e1b30'
        g.beginPath()
        g.roundRect(0, 0, w, w, w * 0.23)
        g.fill()
        g.drawImage(img, w * 0.07, w * 0.07, w * 0.86, w * 0.86)
        return c.toDataURL().split(',')[1]
      },
      { w, svg },
    )
    writeFileSync('static/icon' + w + '.png', Buffer.from(data, 'base64'))
  }
} finally {
  await chrome.close()
}
