// No addresses or keys are read from the browser or built into a release.
// Deploy only to a preconfigured SSH alias with a verified host key.
import { spawnSync } from 'node:child_process'
import { createHash, createPublicKey } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { isIPv4 } from 'node:net'
import { build } from 'esbuild'
import { setTimeout as wait } from 'node:timers/promises'

const [command, alias, ...extra] = process.argv.slice(2)
const oracle = 'oracle-vm'
const service = '/srv/interastra-source'
const client = '/srv/interastra-web/source/client'
const options = {
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  write: false,
  legalComments: 'eof',
}
const app = await build({ ...options, entryPoints: ['src/source/worker.ts'], metafile: true })
for (const name of Object.keys(app.metafile.inputs)) {
  if (
    !/^src\/(?:source\/(?:worker|protocol)|companion\/(?:process|youtube)|core\/errors)\.ts$/.test(name)
  )
    throw Error('Unexpected source worker dependency.')
}
const worker = app.outputFiles[0].contents
const unit = readFileSync('deploy/source/interastra-source.service')
const link = readFileSync('deploy/source/interastra-source-link.service')
const probe = (
  await build({
    ...options,
    stdin: {
      resolveDir: resolve('.'),
      contents: `
  import {checkSource,privateSource} from './src/source/client.ts'
  try {
    const peer=privateSource()
    if(!peer||!await checkSource(peer)) process.exitCode=1
  } catch {process.exitCode=1}
`,
    },
  })
).outputFiles[0].contents
if (command === '--check' && !alias) {
  console.log('Verified worker dependency list and signed health client.')
  process.exit(0)
}
if (
  extra.length ||
  !(
    (command === '--install' &&
      alias &&
      /^[a-zA-Z0-9][a-zA-Z0-9._-]*$/.test(alias) &&
      alias !== oracle) ||
    (['--health', '--status'].includes(command) && !alias)
  )
)
  throw Error('Use --check, --health, --status, or --install <source-SSH-alias>.')

function ssh(host, cmd, input) {
  // Never interpolate process output or captured SSH arguments into errors.
  const out = spawnSync(
    'ssh',
    [
      '-T',
      '-o',
      'BatchMode=yes',
      '-o',
      'StrictHostKeyChecking=yes',
      '-o',
      'ForwardAgent=no',
      '-o',
      'ConnectTimeout=10',
      '-o',
      'ServerAliveInterval=10',
      '-o',
      'ServerAliveCountMax=2',
      host,
      cmd,
    ],
    { input, timeout: 90000, encoding: 'utf8', maxBuffer: 1048576 },
  )
  if (out.status !== 0)
    throw Error('Remote operation failed on ' + (host === oracle ? 'the web host.' : 'the media worker.'))
  return out.stdout.trim()
}
function address(host) {
  const addr = ssh(host, 'tailscale ip -4')
  if (!isIPv4(addr) || !/^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(addr))
    throw Error('Expected a Tailscale address.')
  return addr
}
function health() {
  ssh(
    oracle,
    'sudo -n docker run -i --rm --pull=never --label app=interastra-source-check ' +
      '--network interastra-demo --user 11003:11003 --cap-drop=ALL --security-opt=no-new-privileges ' +
      '--read-only --tmpfs /tmp:rw,nosuid,nodev,noexec,size=8m --memory=128m --pids-limit=48 ' +
      '--env INTERASTRA_HOME=/tmp/check --env INTERASTRA_SOURCE_DIR=/run/interastra-source ' +
      '--mount type=bind,source=' +
      client +
      ',target=/run/interastra-source,readonly ' +
      'interastra-media:20261212 node --input-type=module -',
    probe,
  )
}
if (command === '--status') {
  // Count files and attempts on the web host. Keep addresses, network hashes,
  // video IDs and the signing key there, even when troubleshooting an outage.
  const summary = ssh(
    oracle,
    'sudo -n docker exec -i --user 11003:11003 interastra-web-api node --input-type=module -',
    String.raw`
      import { existsSync, readdirSync, statSync, readFileSync } from 'node:fs'
      const folder = '/data/api-cache/acquired'
      const files = existsSync(folder) ? readdirSync(folder, {withFileTypes:true})
        .filter(e => e.isFile() && /^yt-[\w-]{11}\.mp4$/.test(e.name)) : []
      const total = files.reduce((n, e) => n + statSync(folder + '/' + e.name).size, 0)
      const log = '/data/source-attempts.json'
      const events = existsSync(log) ? JSON.parse(readFileSync(log, 'utf8')) : []
      const now = Date.now()
      const attempts = (hours) => events.filter(e => e.time > now - hours * 3600000).length
      const dir = process.env.INTERASTRA_SOURCE_DIR
      const source = !dir ? 'unconfigured' : existsSync(dir + '/disabled') ? 'paused' : 'enabled'
      console.log(JSON.stringify({source, files:files.length, bytes:total, attempts1h:attempts(1), attempts24h:attempts(24)}))
    `,
  )
  const state = JSON.parse(summary)
  console.log('Oracle media cache and fallback attempts', state)
  if (state.source !== 'enabled') process.exit(0)
}
if (command === '--health' || command === '--status') {
  health()
  console.log('Signed source health check passed from Oracle.')
  process.exit(0)
}
const from = address(oracle),
  to = address(alias)
if (from === to) throw Error('Choose a different worker device.')
const runtime =
  'sudo -n docker image inspect --format "{{json .RootFS.Layers}}" interastra-media:20261212'
const layers = ssh(oracle, runtime)
if (!JSON.parse(layers).length || layers !== ssh(alias, runtime))
  throw Error('Use the same media runtime on both machines.')
const publicKey = ssh(oracle, 'sudo -n sh -s', readFileSync('deploy/source/key.sh'))
if (
  !publicKey.startsWith('-----BEGIN PUBLIC KEY-----') ||
  createPublicKey(publicKey).asymmetricKeyType !== 'ed25519'
)
  throw Error('Could not verify the public signing key.')
const env = 'PI_ADDRESS=' + to + '\nINTERASTRA_ORACLE=' + from + '\n'
const id = createHash('sha256')
  .update(worker)
  .update(unit)
  .update(link)
  .update(env)
  .update(publicKey)
  .digest('hex')
const release = service + '/releases/' + id
ssh(alias, 'sudo -n install -d -m 0755 ' + release)
for (const [name, data, mode] of [
  ['worker.mjs', worker, '0644'],
  ['peer.env', env, '0600'],
  ['verify.pub', publicKey + '\n', '0644'],
  ['interastra-source.service', unit, '0644'],
  ['interastra-source-link.service', link, '0644'],
]) {
  const path = release + '/' + name
  const checksum = createHash('sha256').update(data).digest('hex')
  ssh(
    alias,
    'set -eu; sudo -n install -m ' +
      mode +
      ' /dev/stdin ' +
      path +
      '.new; test "$(sudo -n sha256sum ' +
      path +
      '.new | cut -d " " -f1)" = ' +
      checksum +
      '; sudo -n mv ' +
      path +
      '.new ' +
      path,
    data,
  )
}
// The test client runs as the web container user, with no API key or cache.
const previous = ssh(
  oracle,
  "sudo -n sh -c 'if test -f " + client + '/address; then cat ' + client + "/address; fi'",
)
if (previous && previous !== to)
  throw Error('Unexpected source address change. Review the existing deployment.')
if (!previous)
  ssh(oracle, 'sudo -n install -m 0440 -o root -g 11003 /dev/stdin ' + client + '/address', to + '\n')
const start = readFileSync('deploy/source/start.sh')
console.log('Starting isolated media worker.')
ssh(alias, 'sudo -n sh -s -- ' + id, start)
let passed = false
try {
  for (let i = 0; i < 4 && !passed; i++) {
    await wait(1500)
    try {
      health()
      passed = true
    } catch {}
  }
  if (!passed) throw Error('Signed health check failed. Check the tailnet path and worker status.')
  ssh(oracle, 'sudo -n touch /srv/interastra-web/source/ready')
  ssh(alias, 'sudo -n sh -s -- confirm', start)
  console.log('Signed source health check passed. Web mounting enabled for the next release.')
} catch (error) {
  ssh(alias, 'sudo -n sh -s -- rollback', start)
  throw error
}
