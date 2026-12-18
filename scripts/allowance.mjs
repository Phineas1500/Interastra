// One-time, operator-only setup. The isolated helper has neither network
// access nor a provider key. No policy values or identities are in the repo.
import { execFileSync } from 'node:child_process'
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
const [target, file, ...rest] = process.argv.slice(2)
const locations = new Map([
  ['web', '/srv/interastra-web'],
  ['testing', '/srv/interastra-competition'],
])
const folder = locations.get(target)
if (!folder || rest.length)
  throw Error('Choose web or testing. Supply a policy file only for first-time setup.')
const policy = file ? JSON.parse(readFileSync(file, 'utf8')) : undefined
const command = file ? '--init-allowance' : '--report-allowance'
const bundled = await build({
  stdin: {
    contents: `import {manageAllowance} from './src/hosted/allowance.ts'; manageAllowance(${JSON.stringify(command)},${JSON.stringify(JSON.stringify(policy))})`,
    resolveDir: resolve('.'),
  },
  write: false,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  bundle: true,
})
const result = execFileSync(
  'ssh',
  [
    '-o',
    'BatchMode=yes',
    '-o',
    'ConnectTimeout=12',
    'oracle-vm',
    'sudo -n docker run -i --rm --network none --cap-drop=ALL --security-opt=no-new-privileges --read-only --user 11003:11003 ' +
      '--mount type=bind,source=' +
      folder +
      '/data,target=/data interastra-media:20261212 node --input-type=module -',
  ],
  { input: bundled.outputFiles[0].contents, encoding: 'utf8', stdio: ['pipe', 'pipe', 'inherit'] },
)
console.log(JSON.stringify(JSON.parse(result), null, 2))
