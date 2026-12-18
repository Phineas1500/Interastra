import { chromium } from 'playwright'
import { existsSync, mkdirSync, realpathSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { join, resolve } from 'node:path'
import { identity } from '../src/companion/identity.ts'
import { root } from '../src/companion/process.ts'
import { target } from './preview.mjs'

if (process.platform !== 'darwin')
  throw Error('Load dist/oracle as an unpacked Chrome extension on this device.')
const ext = resolve('dist/oracle')
const dir = join(root, 'oracle')
const profile = join(dir, 'profile')
if (!existsSync(join(ext, 'manifest.json')) || !existsSync(join(dir, 'pair.json')))
  throw Error('Build your private extension with npm run build:oracle first.')
const app = realpathSync(chromium.executablePath()).split('.app/Contents/')[0] + '.app'
const { id } = identity(dir)
const url = process.argv[2] ? target(process.argv[2]).url : 'chrome-extension://' + id + '/server.html'
mkdirSync(profile, { recursive: true, mode: 0o700 })
execFileSync(
  '/usr/bin/open',
  [
    '-n',
    '-a',
    app,
    '--args',
    '--no-first-run',
    '--no-default-browser-check',
    '--user-data-dir=' + profile,
    '--disable-extensions-except=' + ext,
    '--load-extension=' + ext,
    url,
  ],
  { env: { PATH: '/usr/bin:/bin', HOME: process.env.HOME } },
)
console.log('Opened Interastra in a dedicated Chrome profile. You can close this Terminal window.')
