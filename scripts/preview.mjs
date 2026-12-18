import { chromium } from 'playwright'
import { resolve } from 'node:path'
import { existsSync, readFileSync } from 'node:fs'

const player = 'http://127.0.0.1:47631/'
const site = 'https://interastra.dev/'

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

async function waitForLesson(page, skipWhenOffered) {
  const button = page.locator('#interastra-button')
  const player = page.locator('#movie_player')
  const ad = player.and(page.locator('.ad-showing,.ad-interrupting'))
  const skip = ad.locator('button.ytp-skip-ad-button:visible,.ytp-ad-skip-button:visible').first()
  const until = Date.now() + 90000
  let previous
  while (Date.now() < until) {
    if (await page.locator('#movie_player.ytp-error').isVisible())
      throw Error('YouTube reported a playback error before the lesson was available.')
    const advertising = await ad.isVisible()
    if (!advertising && (await button.isVisible())) return button
    const ready = await player
      .locator('video.html5-main-video')
      .evaluateAll(([v]) => v?.readyState > 0 && Number.isFinite(v.duration) && v.duration > 0)
    const status = advertising
      ? 'Waiting for the YouTube ad to finish'
      : ready
        ? 'Waiting for the Interastra button'
        : 'Waiting for the YouTube player to load the lesson'
    if (status !== previous) console.log(status)
    previous = status
    if (advertising && skipWhenOffered && (await skip.isVisible()))
      await skip.click({ timeout: 1000 }).catch(() => {})
    await page.waitForTimeout(350)
  }
  throw Error(previous + ' timed out. No experiment was requested.')
}

// Only the public demo keeps a profile between launches. Checks are disposable.
// Opening the browser never submits a lesson or starts a model request.
export async function preview(input, size, { edition = 'local', check = false } = {}) {
  const release = edition === 'public'
  const hosted = edition === 'oracle'
  if (!release && !hosted && edition !== 'local') throw Error('Unknown Interastra edition.')
  const { url, id, at } = release && input === undefined ? { url: site } : target(input)
  const dir = resolve(release ? 'dist/web-extension' : hosted ? 'dist/oracle' : 'dist/extension')
  let welcomeUrl
  if (release) {
    const identity = JSON.parse(readFileSync('static/web/identity.json', 'utf8'))
    const manifest = JSON.parse(readFileSync(resolve(dir, 'manifest.json'), 'utf8'))
    if (
      manifest.key !== identity.key ||
      manifest.host_permissions.length !== 2 ||
      !manifest.host_permissions.includes(site + '*') ||
      !manifest.host_permissions.includes('https://www.youtube.com/*')
    )
      throw Error('Build the public extension with npm run build:web first.')
    console.log(manifest.name, manifest.version, '·', site)
    welcomeUrl = 'chrome-extension://' + identity.id + '/server.html'
  } else if (hosted) {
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
  const profile =
    release && !check ? resolve(process.env.INTERASTRA_HOME || '.interastra', 'public-chrome') : ''
  const ctx = await chromium.launchPersistentContext(profile, {
    headless: release && check,
    channel: 'chromium',
    colorScheme: null,
    viewport: size || (release && check ? { width: 1365, height: 854 } : null),
    ...(size ? { deviceScaleFactor: 2 } : {}),
    args: [
      '--disable-extensions-except=' + dir,
      '--load-extension=' + dir,
      ...(hosted || (release && check)
        ? ['--mute-audio', '--autoplay-policy=no-user-gesture-required']
        : []),
    ],
  })
  try {
    const page = ctx.pages().find((p) => p.url() === 'about:blank') ?? (await ctx.newPage())
    let submitted = false
    if (release && check) {
      ctx.on('request', (req) => {
        if (req.url() === site + 'api/start') submitted = true
      })
      // Verify the real first-run tab. Do not create a second welcome page
      // or require a new install event when reopening the persistent profile.
      const isWelcome = (p) => p.url() === welcomeUrl
      const welcome =
        ctx.pages().find(isWelcome) ??
        (await ctx.waitForEvent('page', {
          predicate: isWelcome,
          timeout: 15000,
        }))
      const state = welcome.locator('#state:not([data-state=pending])')
      await state.waitFor({ timeout: 30000 })
      const status = await state.getAttribute('data-state')
      console.log('Interastra for YouTube ·', await state.innerText())
      if (status !== 'online' && status !== 'paused') throw Error('Public API unavailable.')
      await welcome.close()
    } else if (!release) {
      const worker =
        ctx.serviceWorkers()[0] || (await ctx.waitForEvent('serviceworker', { timeout: 8000 }))
      if (!worker.url().startsWith('chrome-extension://')) throw Error('Extension unavailable')
    }
    await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 })
    if (release) await page.bringToFront()
    if (id) {
      const button = await waitForLesson(page, hosted || (release && check))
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
    } else await page.locator(release ? '#link' : '.main').waitFor()
    if (submitted) throw Error('Opening Interastra unexpectedly started a job.')
    return { ctx, page, at }
  } catch (error) {
    await ctx.close()
    throw error
  }
}

if (import.meta.main) {
  const input = process.argv.slice(2).find((a) => !a.startsWith('--'))
  const release = process.argv.includes('--public')
  const hosted = process.argv.includes('--hosted')
  if (release && hosted) throw Error('Choose either the public release or the private Oracle build.')
  const check = process.argv.includes('--check')
  const { ctx, at } = await preview(input, undefined, {
    edition: release ? 'public' : hosted ? 'oracle' : 'local',
    check,
  })
  console.log(
    (release
      ? 'Public build loaded in Chrome for Testing.'
      : 'Interastra is ready in a temporary Chrome profile.') +
      (at !== undefined ? ' Paused at ' + at + 's.' : ''),
  )
  if (check) await ctx.close()
  else await new Promise((resolve) => ctx.once('close', resolve))
}
