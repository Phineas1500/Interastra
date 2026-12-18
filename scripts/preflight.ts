import { run, exists, settings } from '../src/companion/process.ts'
import { model } from '../src/companion/media.ts'
import { binary, codexConnected, guard, pausedFile } from '../src/companion/astra.ts'
import { accounts } from '../src/companion/chatgpt.ts'
import { checkCodexPlan, NoAudioInput } from '../src/companion/native.ts'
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
const connection = accounts.connection(accounts.usesCodex && (await codexConnected()))
console.log(
  connection === 'codex'
    ? '✓ codex login status confirms ChatGPT'
    : connection === 'plan'
      ? '✓ ChatGPT plan permission saved'
      : 'Sign in with ChatGPT in Interastra to use live analysis. Offline examples still work.',
)
await check('macOS sandbox denies unrelated program execution', async () => {
  const cli = binary()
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
else if (connection === 'codex') {
  try {
    await checkCodexPlan(new AbortController().signal, true)
    console.log(
      '✓ GPT-6.3 Astra · verified included allowance and native audio capability. Run npm run probe for a live sound check.',
    )
  } catch (e) {
    if (e instanceof NoAudioInput)
      console.log('Codex does not advertise audio. The local transcript fallback will be labeled.')
    else {
      console.log('Could not confirm included usage or model access. No model request was sent.')
      failed = true
    }
  }
}
console.log('Local request cap ' + (settings.budget ?? 48) + ' per UTC day.')
if (failed) process.exitCode = 1
