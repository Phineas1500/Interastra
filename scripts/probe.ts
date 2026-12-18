import { join } from 'node:path'
import { z } from 'zod'
import { temp, clean, run } from '../src/companion/process.ts'
import { activeCLI, guard, ask } from '../src/companion/astra.ts'
import { localMedia, prepare, stillFrame, soundClip } from '../src/companion/media.ts'
import { nativeCall, textPart, NoAudioInput } from '../src/companion/native.ts'
const cli = await activeCLI()
const restrict = await run('/usr/bin/sandbox-exec', [
  ...guard(cli).slice(0, -1),
  '/bin/echo',
  'forbidden',
])
if (restrict.code === 0) throw new Error('Shell isolation failed')
console.log('Blocked unrelated executable')
const meter = {},
  cwd = temp()
try {
  const voice = await run(
    'espeak',
    ['-s', '142', '-w', 'voice.wav', 'The secret number is forty seven. The animal is a dolphin.'],
    { cwd },
  )
  if (voice.code) throw Error('Install espeak to create the original probe.')
  const visual =
    'drawbox=x=120:y=100:w=80:h=80:color=orange:t=fill,drawbox=x=325:y=130:w=200:h=60:color=lime:t=fill'
  const output = await run(
    'ffmpeg',
    [
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=navy:s=640x360:r=15:d=7',
      '-i',
      'voice.wav',
      '-vf',
      visual,
      '-c:v',
      'libx264',
      '-c:a',
      'aac',
      '-shortest',
      'test.mp4',
    ],
    { cwd },
  )
  if (output.code) throw Error('Could not make the probe.')
  const native = await run(cli, ['exec', '--help'])
  if (/--(video|audio)\b/.test(native.out))
    console.log(
      'The installed CLI advertises another input. Retest native support before changing the fallback.',
    )
  else
    console.log('This exec interface does not accept MP4 input. Checking Codex image and audio inputs.')
  const signal = new AbortController().signal
  const m = await localMedia(join(cwd, 'test.mp4'), 0, 0)
  const shape = z.strictObject({ shape: z.string(), audioClue: z.string(), number: z.number() })
  let result
  let method = 'FFmpeg frames + native Astra audio'
  try {
    const picture = await stillFrame(m, 2, cwd, signal)
    const sound = await soundClip(m, { start: 0, end: m.duration, times: [2] }, cwd, 0, signal)
    result = await nativeCall(
      shape,
      [
        textPart(
          'Which shape is green? What animal and number did you hear? Use only the attached picture and actual sound.',
        ),
        { type: 'localImage', path: picture },
        { type: 'localAudio', path: sound },
      ],
      signal,
      meter,
    )
  } catch (e) {
    if (!(e instanceof NoAudioInput)) throw e
    method = 'FFmpeg frames + local transcript fallback'
    const p = await prepare(m, [0, m.duration], 2, signal, console.log, meter)
    result = await ask(
      shape,
      'Use the supplied images and local transcript. Which shape is green? What was the animal? What number was spoken? No tools. ' +
        JSON.stringify(p.transcript),
      p.images,
      signal,
      meter,
      () => {},
      console.log,
    )
  }
  if (
    !result ||
    !/rectang/i.test(result.shape) ||
    !/dolphin/i.test(result.audioClue) ||
    result.number !== 47
  )
    throw Error('Input probe failed.')
  console.log(method + ' verified', meter)
} finally {
  clean(cwd)
}
