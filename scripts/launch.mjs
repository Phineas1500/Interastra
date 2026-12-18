// Desktop-only competition launcher. The browser gets the private paired
// extension, never the Codex session. Signing in does not submit any media.
import { resolve } from 'node:path'
import { preview } from './preview.mjs'

process.env.INTERASTRA_COMPETITION = '1'
const { login, pausedFile } = await import('../src/companion/astra.ts')
const { signInWithCodex } = await import('../src/companion/signin.ts')
const { exists, Problem, Paused, run } = await import('../src/companion/process.ts')
const { checkCodexPlan, NoAudioInput } = await import('../src/companion/native.ts')
const { accounts } = await import('../src/companion/chatgpt.ts')
const flags = process.argv.slice(2)
const check = flags.includes('--check')
const chrome = flags.includes('--chrome')
const video = flags.find((arg) => !arg.startsWith('--'))

async function start() {
  if (!accounts.usesCodex)
    throw new Problem(
      'Select Codex on this Mac in the Interastra account page before starting the demo. Your current account selection was preserved.',
    )
  try {
    await login()
  } catch (e) {
    if (check || !(e instanceof Problem) || e.action !== 'signin') throw e
    console.log(
      'Sign in with ChatGPT in the browser. Interastra will wait for Codex to confirm the login.',
    )
    await signInWithCodex()
  }
  console.log('ChatGPT sign-in confirmed by Codex.')
  for (const tool of [
    'ffmpeg',
    'ffprobe',
    exists('.venv/bin/yt-dlp') ? resolve('.venv/bin/yt-dlp') : 'yt-dlp',
  ]) {
    const result = await run(tool, [tool.endsWith('yt-dlp') ? '--version' : '-version'], { ms: 10000 })
    if (result.code !== 0) throw new Problem('Install yt-dlp, FFmpeg and FFprobe first. See README.md.')
  }
  if (!exists(resolve('dist/extension/manifest.json')))
    throw new Problem('Build Interastra before starting the competition player.')
  if (exists(pausedFile)) console.log('Model jobs remain paused. Saved experiments are available.')
  else
    try {
      await checkCodexPlan(new AbortController().signal, true)
      console.log('GPT-6.3 Astra is available with image and audio inputs. No model requests were made.')
    } catch (e) {
      if (e instanceof NoAudioInput)
        console.log(
          'Native audio is unavailable. This Mac will use the labeled FFmpeg and local Whisper fallback.',
        )
      else if (e instanceof Paused || (e instanceof Problem && e.action === 'usage'))
        console.log('Included usage is unavailable. Saved experiments still work.')
      else throw e
    }
  if (check && !chrome) return
  const { server } = await import('../src/companion/server.ts')
  await new Promise((ok, no) => server.once('error', no).listen(47631, '127.0.0.1', ok))
  console.log('Interastra is ready. Keep this window open while using it. Press Control-C to stop.')
  if (!chrome) return
  let ctx
  try {
    const session = await preview(video)
    ctx = session.ctx
    if (!video && !check)
      await session.page.goto('https://www.youtube.com/', {
        waitUntil: 'domcontentloaded',
        timeout: 45000,
      })
    console.log(
      'Chrome for Testing loaded the paired extension. Open an authorized YouTube lesson and click Make interactive.',
    )
    if (!check) await new Promise((ok) => ctx.once('close', ok))
  } finally {
    await ctx?.close()
    await new Promise((ok) => server.close(ok))
  }
}
try {
  await start()
} catch (e) {
  console.error(
    e?.code === 'EADDRINUSE'
      ? 'Another companion is using port 47631. Stop that companion before launching this one.'
      : e instanceof Problem
        ? e.message
        : 'Could not start the local demo. Check npm run preflight and try again.',
  )
  process.exitCode = 1
}
