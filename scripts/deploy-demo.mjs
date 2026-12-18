import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { config, hash, home } from './demo-config.mjs'

delete process.env.OPENAI_API_KEY
const { id, token, invite, url } = config()
if (!/^[a-p]{32}$/.test(id)) throw Error('Invalid demo identity')
const ssh = (command, input) =>
  execFileSync('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', 'oracle-vm', command], {
    input,
    stdio: ['pipe', 'pipe', 'inherit'],
    encoding: 'utf8',
  }).trim()
execFileSync(process.execPath, ['scripts/build-demo.mjs'], { stdio: 'inherit' })
await build({
  entryPoints: ['src/hosted/server.ts'],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  outfile: join(home, 'service.mjs'),
  legalComments: 'eof',
})
const files = [
  'index.html',
  'install.css',
  'install.js',
  'text.woff2',
  'title.woff2',
  'logo.svg',
  'Interastra.zip',
]
const bundle = execFileSync(
  'tar',
  [
    ...(process.platform === 'darwin' ? ['--no-xattrs', '--no-mac-metadata'] : []),
    '-czf',
    '-',
    'service.mjs',
    ...files.map((f) => 'site/' + f),
  ],
  {
    cwd: home,
    env: { PATH: '/usr/bin:/bin', COPYFILE_DISABLE: '1' },
    maxBuffer: 10 * 1024 * 1024,
  },
)
const release = hash(bundle)
if (process.argv.includes('--check')) {
  console.log('Demo bundle verified without deployment.')
  process.exit(0)
}
const dir = '/srv/interastra-demo/releases/' + release
console.log('Sending the demo application and installation files.')
ssh(
  'set -eu; sudo -n install -m 0755 -d ' +
    dir +
    '; sudo -n tar --no-same-owner -xzf - -C ' +
    dir +
    '; sudo -n chmod 0755 ' +
    dir +
    '/site; sudo -n chmod 0644 ' +
    dir +
    '/site/* ' +
    dir +
    '/service.mjs',
  bundle,
)
console.log(
  ssh(
    'sudo -n sh -s -- ' + [id, hash(token), hash(invite), url, release].join(' '),
    readFileSync('deploy/demo/start.sh'),
  ),
)
console.log('Public URL', url)
