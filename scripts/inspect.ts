import { source } from '../src/companion/media.ts'
import { run, cache } from '../src/companion/process.ts'
import { join } from 'node:path'
import { videoId } from '../src/core/schema.ts'
for (const raw of process.argv.slice(2)) {
  const id = videoId.parse(raw)
  const start = Date.now()
  const m = await source.resolve(
    { id, scope: 'prepare', at: 0, intent: '', duration: 0 },
    console.log,
    new AbortController().signal,
  )
  console.log('Prepared', m.duration, Date.now() - start)
  const r = await run('ffmpeg', [
    '-loglevel',
    'error',
    '-y',
    '-i',
    m.file,
    '-vf',
    'fps=1/10,scale=235:-2,tile=5x6',
    '-frames:v',
    '1',
    join(cache, id + '.jpg'),
  ])
  if (r.code) throw Error('Could not sample frames')
}
