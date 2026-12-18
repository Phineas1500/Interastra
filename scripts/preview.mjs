import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { existsSync } from 'node:fs'

const player = 'http://127.0.0.1:47631/'

export function target(input) {
  if (input === undefined) return { url: player }
  const address = new URL(input)
  const id = address.searchParams.get('v')
  const cue = address.searchParams.get('t')
  if (
    address.origin !== 'https://www.youtube.com' ||
    address.pathname !== '/watch' ||
    !/^[a-zA-Z0-9_-]{11}$/.test(id || '') ||
    address.username ||
    address.password
  )
    throw new Error('Use a regular https://www.youtube.com/watch link.')
  if (cue && (!/^\d{1,5}s?$/.test(cue) || parseInt(cue, 10) >= 86400))
    throw new Error('Use a timestamp in seconds, for example &t=90s.')
  const at = cue ? parseInt(cue, 10) : undefined
  return { url: address.origin + '/watch?v=' + id + (cue ? '&t=' + at + 's' : ''), id, at }
}

// This is a disposable browser, separate from personal Chrome. It never presses
// the extension button. Only an explicit timestamp asks for a single pause/seek.
export async function preview(input, size, hosted = false) {
  const { url, id, at } = target(input)
  const dir = resolve(hosted ? 'dist/oracle' : 'dist/extension')
  if (hosted) {
    if (!id || !existsSync(resolve(dir, 'manifest.json')))
      throw Error('Prepare the private build and pass an authorized watch link.')
    const { remote } = await import('./oracle-client.mjs')
    await remote('connection')
  } else {
    const online = await fetch(player, { signal: AbortSignal.timeout(2200), redirect: 'error' })
      .then((r) => r.text())
      .catch(() => '')
    if (!online.includes('<title>Interastra</title>') || !existsSync(resolve(dir, 'manifest.json')))
      throw new Error('Start Interastra with npm run dev in another terminal, then retry.')
  }
  const ctx = await chromium.launchPersistentContext('', {
    headless: false,
    channel: 'chromium',
    colorScheme: null,
    viewport: size || null,
    ...(size ? { deviceScaleFactor: 2 } : {}),
    args: [
      '--disable-extensions-except=' + dir,
      '--load-extension=' + dir,
      ...(hosted ? ['--mute-audio', '--autoplay-policy=no-user-gesture-required'] : []),
    ],
  })
  try {
    const page = ctx.pages()[0]
    const worker = ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker', { timeout: 8000 }))
    if (!worker.url().startsWith('chrome-extension://')) throw Error('Extension unavailable')
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
    if (id) {
      const button = page.locator('#interastra-button')
      await button.waitFor({ timeout: 90000 })
      if (hosted) {
        const stop = Date.now() + 80000
        while (Date.now() < stop && (await page.locator('#movie_player.ad-showing').count())) {
          const skip = page
            .locator('button.ytp-skip-ad-button:visible,.ytp-ad-skip-button:visible')
            .first()
          if (await skip.isVisible()) await skip.click({ timeout: 800 }).catch(() => {})
          await page.waitForTimeout(420)
        }
      }
      if (at !== undefined) {
        await page.waitForFunction(
          ({ id, at }) => {
            const root = document.querySelector('#movie_player')
            const video = root?.querySelector('video.html5-main-video')
            if (
              !root ||
              root.matches('.ad-showing,.ad-interrupting,.ytp-live,.ytp-error') ||
              !video ||
              !Number.isFinite(video.duration) ||
              video.duration <= at ||
              document.querySelector('ytd-watch-flexy')?.getAttribute('video-id') !== id ||
              !document.querySelector('#interastra-button')
            )
              return false
            video.pause()
            if (video.currentTime !== at) video.currentTime = at
            return true
          },
          { id, at },
          { timeout: 20000 },
        )
        await page.waitForFunction(
          (at) => {
            const v = document.querySelector('#movie_player video.html5-main-video')
            return v?.paused && v.readyState >= 2 && !v.seeking && Math.abs(v.currentTime - at) < 0.1
          },
          at,
          { timeout: 25000 },
        )
      }
      if ((await button.count()) !== 1) throw Error('Could not confirm Interastra placement')
    } else await page.locator('.main').waitFor()
    return { ctx, page, at }
  } catch (error) {
    await ctx.close()
    throw error
  }
}

if (import.meta.main) {
  const input = process.argv.slice(2).find((a) => !a.startsWith('--'))
  const { ctx, at } = await preview(input, undefined, process.argv.includes('--hosted'))
  console.log(
    'Interastra is ready in a temporary Chrome profile.' +
      (at !== undefined ? ' Paused at ' + at + 's.' : ''),
  )
  if (process.argv.includes('--check')) await ctx.close()
  else await new Promise((resolve) => ctx.once('close', resolve))
}
