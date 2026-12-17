import { read, root, save } from '../src/companion/process.ts'
import { resolve, join } from 'node:path'
import { probe } from '../src/companion/media.ts'
import { allowedUrl } from '../src/companion/direct.ts'
import { time } from '../src/core/schema.ts'
const [id, source, offset = '0'] = process.argv.slice(2)
if (!/^[a-zA-Z0-9_-]{11}$/.test(id) || !source)
  throw Error('Use npm run map -- VIDEO_ID FILE_OR_HTTPS_URL OFFSET_SECONDS')
const file = join(root, 'config.json')
const config = read<{ hosts?: string[]; sources?: Record<string, unknown> }>(file) ?? {}
config.sources ??= {}
if (source === '--remove') delete config.sources[id]
else if (source.startsWith('https://')) {
  const url = allowedUrl(source, config.hosts || [])
  config.sources[id] = { url: url.href, offset: time.parse(+offset) }
} else {
  const path = resolve(source)
  await probe(path)
  config.sources[id] = { path, offset: time.parse(+offset) }
}
save(file, config)
console.log('Updated local configuration. Restart npm run dev.')
