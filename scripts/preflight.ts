import { run, exists, settings } from '../src/companion/process.ts'
import { model } from '../src/companion/media.ts'
import { login, guard, pausedFile } from '../src/companion/astra.ts'
import { join } from 'node:path'
import { homedir } from 'node:os'
let failed = false
async function check(label: string, fn: () => Promise<boolean>) {
  let result = false
  try {
    result = await fn()
  } catch {}
  if (!result) failed = true
  console.log(result ? '✓' : '✗', label)
}
await check('Node 24 or newer', async () => +process.versions.node.split('.')[0] >= 24)
for (const [name, arg] of [
  ['ffmpeg', '-version'],
  ['ffprobe', '-version'],
  [exists('.venv/bin/yt-dlp') ? '.venv/bin/yt-dlp' : 'yt-dlp', '--version'],
  ['deno', '--version'],
]) {
  await check(name, async () => !(await run(name, [arg], { ms: 12000 })).code)
}
await check(
  'Local Whisper and ' + model + ' weights',
  async () =>
    exists(join(homedir(), '.cache', 'whisper', model + '.pt')) &&
    !(await run('.venv/bin/python', ['-I', '-c', 'import whisper'])).code,
)
await check('codex login status confirms ChatGPT', async () => !!(await login()))
await check('macOS sandbox denies unrelated program execution', async () => {
  const cli = await login()
  const args = guard(cli)
  const good = await run('/usr/bin/sandbox-exec', [...args, '--version'])
  const bad = await run('/usr/bin/sandbox-exec', [...args.slice(0, -1), '/bin/echo', 'blocked'])
  return !good.code && !!bad.code
})
await check(
  'Unpacked extension and player',
  async () => exists('dist/extension/manifest.json') && exists('dist/player/app.js'),
)
if (exists(pausedFile)) console.log('Model jobs paused. Retry only after your allowance resets.')
console.log(
  'Live mode uses GPT-6.3 Astra through ChatGPT Codex · FFmpeg frames and local Whisper · request cap ' +
    (settings.budget ?? 48) +
    ' per UTC day.',
)
if (failed) process.exitCode = 1
