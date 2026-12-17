import { alignBasis } from '../src/core/orientation.ts'
import { readdirSync, readFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
for (const file of readdirSync('.interastra/cache').filter((n) => n.startsWith('scene-'))) {
  const r = JSON.parse(readFileSync('.interastra/cache/' + file, 'utf8'))
  if (r.scene?.kind !== 'matrix') continue
  const rgb = execFileSync(
    'ffmpeg',
    [
      '-v',
      'error',
      '-f',
      'image2pipe',
      '-i',
      '-',
      '-vf',
      'scale=480:270',
      '-pix_fmt',
      'rgba',
      '-f',
      'rawvideo',
      '-',
    ],
    { input: Buffer.from(r.frame.split(',')[1], 'base64') },
  )
  console.log(r.at, alignBasis(r.scene, 480, 270, new Uint8ClampedArray(rgb)))
}
