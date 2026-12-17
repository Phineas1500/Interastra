import { pipeline } from '../src/companion/pipeline.ts'
import { snapshot } from '../src/core/schema.ts'
import { pausedFile } from '../src/companion/astra.ts'
import { rmSync } from 'node:fs'
const [id, at = '0', duration = '0', scope = 'moment', intent = ''] = process.argv
  .slice(2)
  .filter((arg) => arg !== '--fresh')
if (id === 'resume') {
  rmSync(pausedFile, { force: true })
  console.log('Local pause cleared. Retry the saved request.')
} else {
  const result = await pipeline(
    snapshot.parse({
      id,
      at: +at,
      duration: +duration,
      scope,
      intent,
      fresh: process.argv.includes('--fresh'),
    }),
    new AbortController().signal,
    console.log,
  )
  const { at: time, mode, source, metrics } = result
  console.log(
    JSON.stringify(
      {
        at: time,
        mode,
        source,
        metrics,
        validated: !!result.scene,
        conceptCount: result.analysis?.concepts.length,
      },
      null,
      2,
    ),
  )
}
