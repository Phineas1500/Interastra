import { build } from 'esbuild'
import { mkdirSync, readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { identity } from '../src/companion/identity.ts'
import { root, save } from '../src/companion/process.ts'
import { join } from 'node:path'

const value = process.env.OPENAI_API_KEY?.trim()
delete process.env.OPENAI_API_KEY
const local = join(root, 'oracle')
mkdirSync(local, { recursive: true, mode: 0o700 })
const { id, token } = identity(local)
const hash = createHash('sha256').update(token).digest('hex')
const ssh = (cmd, input) =>
  execFileSync('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=12', 'oracle-vm', cmd], {
    input,
    stdio: ['pipe', 'pipe', 'inherit'],
    encoding: 'utf8',
  }).trim()
const service = 'dist/oracle-server/service.mjs'
await build({
  entryPoints: ['src/hosted/server.ts'],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  outfile: service,
  legalComments: 'eof',
})
if (process.argv.includes('--bundle-only')) process.exit(0)
const origin = ssh(
  'tailscale status --json | python3 -c \'import sys,json;print(json.load(sys.stdin)["Self"]["DNSName"].rstrip("."))\'',
)
if (!/^[a-z0-9-]+\.[a-z0-9-]+\.ts\.net$/.test(origin))
  throw Error('Enable private HTTPS in this tailnet first.')
const url = 'https://' + origin + ':10443'
save(join(local, 'host.json'), { url })
if (process.argv.includes('--init')) {
  console.log('Preparing isolated runtime')
  ssh(
    'set -eu; sudo -n install -d -m 0755 /srv/interastra /srv/interastra/app; sudo -n install -d -o 11003 -g 11003 -m 0700 /srv/interastra/data; sudo -n docker build -q -t interastra-media:20261212 -',
    readFileSync('deploy/oracle/Dockerfile'),
  )
}
if (process.argv.includes('--provision')) {
  if (!value || !/^sk-[\w-]{30,}$/.test(value))
    throw Error('Set OPENAI_API_KEY privately in your terminal first.')
  // Standard input over SSH only. The key is never an argument or in the bundle.
  ssh(
    'set -eu; sudo -n install -d -m 0700 /srv/interastra/secrets; sudo -n install -o 11003 -g 11003 -m 0400 /dev/stdin /srv/interastra/secrets/provider.next; sudo -n mv /srv/interastra/secrets/provider.next /srv/interastra/secrets/provider',
    value,
  )
}
console.log('Sending service bundle')
ssh(
  'set -eu; sudo -n test -s /srv/interastra/secrets/provider; sudo -n install -m 0644 /dev/stdin /srv/interastra/app/service.next; sudo -n mv /srv/interastra/app/service.next /srv/interastra/app/service.mjs',
  readFileSync(service),
)
console.log(ssh('sudo -n sh -s -- ' + id + ' ' + hash, readFileSync('deploy/oracle/start.sh')))
execFileSync(process.execPath, ['scripts/build.mjs', '--hosted'], { stdio: 'inherit' })
console.log('Private extension ready in dist/oracle')
