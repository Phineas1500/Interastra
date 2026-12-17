import { pipeline } from '../src/companion/pipeline.ts'
import { snapshot } from '../src/core/schema.ts'
import { existsSync } from 'node:fs'
import { pausedFile } from '../src/companion/astra.ts'
for (const arg of process.argv.slice(2)) {
  const [id, at, duration, scope = 'moment'] = arg.split(',')
  const req = snapshot.parse({ id, at: +at, duration: +duration, scope, intent: '' })
  if (existsSync(pausedFile)) break
  console.log('Starting ' + at)
  try {
    const data = await pipeline(req, new AbortController().signal, console.log)
    console.log(
      JSON.stringify({
        kind: data.scene?.kind,
        time: at,
        values: data.scene?.controls.map((c) => c.value),
        data: data.scene?.data,
        metrics: data.metrics,
        mode: data.mode,
        count: data.analysis?.concepts.length,
      }),
    )
  } catch (e) {
    console.log((e as Error).message)
  }
}
