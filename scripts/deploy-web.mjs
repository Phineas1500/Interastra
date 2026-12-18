import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { readFileSync, readdirSync } from 'node:fs'
delete process.env.OPENAI_API_KEY
execFileSync(process.execPath, ['scripts/build-web.mjs'], { stdio: 'inherit' })
const { id } = JSON.parse(readFileSync('static/web/identity.json', 'utf8'))
if (!/^[a-p]{32}$/.test(id)) throw Error('Check the public Chrome ID')
const files = readdirSync('dist/web/site')
if (
  !files.every((file) =>
    /^(?:player\.html|index\.html|logo\.svg|robots\.txt|social\.png|Interastra-for-Chrome\.zip|(?:player|studio|font|asset)-[A-Z0-9]{8}\.(?:js|css|woff2))$/.test(
      file,
    ),
  )
)
  throw Error('Unexpected release asset')
const archive = execFileSync(
  'tar',
  [
    ...(process.platform === 'darwin' ? ['--no-xattrs', '--no-mac-metadata'] : []),
    '-czf',
    '-',
    'service.mjs',
    ...files.map((f) => 'site/' + f),
  ],
  { cwd: 'dist/web', env: { PATH: '/usr/bin:/bin', COPYFILE_DISABLE: '1' }, maxBuffer: 10 * 1024 * 1024 },
)
const hash = createHash('sha256').update(archive).digest('hex')
console.log('Web release', hash, files.length, 'public assets')
if (process.argv.includes('--check')) process.exit(0)
const ssh = (cmd, input) =>
  execFileSync('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', 'oracle-vm', cmd], {
    input,
    stdio: ['pipe', 'pipe', 'inherit'],
    encoding: 'utf8',
  }).trim()
const dir = '/srv/interastra-web/releases/' + hash
ssh(
  'set -eu; sudo -n install -d -m 0755 ' +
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
  archive,
)
console.log(ssh('sudo -n sh -s -- ' + hash + ' ' + id, readFileSync('deploy/web/start.sh')))
