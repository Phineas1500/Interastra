import { createHash, randomBytes } from 'node:crypto'
import { existsSync, mkdirSync } from 'node:fs'
import { join } from 'node:path'
import { identity } from '../src/companion/identity.ts'
import { read, root, save } from '../src/companion/process.ts'

export const home = join(root, 'demo')
export const site = join(home, 'site')
export const zip = 'dist/Interastra.zip'
export const hash = (value) => createHash('sha256').update(value).digest('hex')
const local = join(home, 'host.json')
export function config(origin, rotate = false) {
  mkdirSync(home, { recursive: true, mode: 0o700 })
  mkdirSync(site, { recursive: true, mode: 0o700 })
  const current = read(local)
  const url = origin ?? current?.url
  if (typeof url !== 'string' || !/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(url))
    throw Error('Configure the demo with npm run build:demo -- https://<worker>.<account>.workers.dev')
  if (current && current.url !== url)
    throw Error('Use a separate INTERASTRA_HOME for a different origin.')
  if (!origin && !existsSync(join(home, 'pair.json')))
    throw Error('Initialize the tester build with its public origin first.')
  const pair = identity(home)
  if (rotate) {
    pair.token = randomBytes(32).toString('hex')
    save(join(home, 'pair.json'), { key: pair.key, token: pair.token })
  }
  const invite = current?.invite && !rotate ? current.invite : randomBytes(32).toString('hex')
  if (!/^[0-9a-f]{64}$/.test(invite) || !/^[0-9a-f]{64}$/.test(pair.token))
    throw Error('Invalid demo configuration.')
  if (!current || rotate) save(local, { url, invite })
  return { ...pair, url, invite }
}
