import { build } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  chmodSync,
  utimesSync,
  mkdtempSync,
  renameSync,
  readdirSync,
  rmdirSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import assert from 'node:assert/strict'
const run = (program, args, opts = {}) => execFileSync(program, args, { stdio: 'inherit', ...opts })
const identity = JSON.parse(readFileSync('static/web/identity.json', 'utf8'))
const computed = [
  ...createHash('sha256').update(Buffer.from(identity.key, 'base64')).digest('hex').slice(0, 32),
]
  .map((h) => String.fromCharCode(97 + parseInt(h, 16)))
  .join('')
assert.equal(computed, identity.id)
run(process.execPath, ['scripts/build.mjs', '--web'])
const ext = resolve('dist/web-extension')
const files = [
  'manifest.json',
  'app.js',
  'content.js',
  'worker.js',
  'server.js',
  'server.css',
  'app.css',
  'server.html',
  'index.html',
  'logo.svg',
  ...[16, 32, 48, 128].map((n) => 'icon' + n + '.png'),
  ...['funnel-display', 'hanken-grotesk'].flatMap((name) => [
    name + '-LICENSE.txt',
    name + '-latin-wght-normal.woff2',
  ]),
].sort()
assert.deepEqual(readdirSync(ext).sort(), files)
const manifest = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8'))
assert.equal(manifest.key, identity.key)
assert.deepEqual(manifest.host_permissions, ['https://interastra.dev/*', 'https://www.youtube.com/*'])
function verify(file) {
  const text = readFileSync(file, 'utf8')
  assert.doesNotMatch(
    text,
    /sk-(?:proj-)?[\w-]{36,}|\.workers\.dev|\.ts\.net|[a-f0-9]{64}|\/Users\/|127\.0\.0\.1|OPENAI_API_KEY|\/run\/secrets|[a-z]+-private\.pem/,
  )
  assert.doesNotMatch(
    text,
    /INTERASTRA_SOURCE_DIR|\/run\/interastra-source|signing\.pem|X-Interastra-Source|-----BEGIN .*PRIVATE KEY-----|\b100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.\d{1,3}\.\d{1,3}\b/i,
  )
}
for (const name of files) {
  const f = join(ext, name)
  if (/\.(js|css|json|html|svg)$/.test(f)) verify(f)
  chmodSync(f, 0o644)
  utimesSync(f, 1700000000, 1700000000)
}
const worker = readFileSync(join(ext, 'worker.js'), 'utf8')
assert.ok(worker.includes('https://interastra.dev/api') && worker.includes('X-Interastra-Device'))
assert.doesNotMatch(worker, /X-Interastra"\s*:\s*"[a-z0-9]+"/i)
const temp = mkdtempSync(resolve('dist/web-build-'))
const site = join(temp, 'site')
mkdirSync(site)
const download = join(site, 'Interastra-for-Chrome.zip')
run('zip', ['-Xq', download, ...files], {
  cwd: ext,
  env: { PATH: process.env.PATH, TZ: 'UTC', COPYFILE_DISABLE: '1' },
})
if (process.argv.includes('--extension-only')) {
  renameSync(download, resolve('dist/Interastra-for-Chrome.zip'))
  rmdirSync(site)
  rmdirSync(temp)
  console.log('Verified public Chrome archive. No operator pairing.')
  process.exit(0)
}
const { metafile } = await build({
  entryPoints: { studio: 'src/web/studio.ts', player: 'src/web/player.ts' },
  bundle: true,
  metafile: true,
  platform: 'browser',
  target: ['chrome125', 'safari17.5', 'firefox128'],
  minify: true,
  legalComments: 'eof',
  loader: { '.woff2': 'file' },
  assetNames: 'font-[hash]',
  entryNames: '[name]-[hash]',
  outdir: site,
  define: {
    __DEMO__: 'false',
    __HOSTED__: 'false',
    __COMPETITION__: 'false',
    __STANDALONE__: 'false',
    __CHATGPT_MARK__: 'false',
  },
})
for (const k of Object.keys(metafile.inputs))
  assert.doesNotMatch(k, /src\/(hosted|standalone|companion|source)\/|node_modules\/openai\//)
const list = readdirSync(site)
const file = (suffix) =>
  list.find((s) => s.startsWith('studio-') && s.endsWith(suffix)) ?? assert.fail('Missing ' + suffix)
const html = readFileSync('static/web/index.html', 'utf8')
  .replace('studio.js', file('.js'))
  .replace('studio.css', file('.css'))
writeFileSync(join(site, 'index.html'), html)
writeFileSync(
  join(site, 'player.html'),
  readFileSync('static/web/player.html', 'utf8').replace(
    'player.js',
    list.find((s) => s.startsWith('player-') && s.endsWith('.js')) ?? assert.fail('Missing player'),
  ),
)
for (const f of ['logo.svg', 'social.png', 'robots.txt'])
  if (existsSync('static/web/' + f)) copyFileSync('static/web/' + f, join(site, f))
for (const name of readdirSync(site)) if (/\.(js|css|json|html|svg)$/.test(name)) verify(join(site, name))
await build({
  entryPoints: ['src/hosted/web-server.ts'],
  bundle: true,
  platform: 'node',
  target: 'node24',
  format: 'esm',
  outfile: join(temp, 'service.mjs'),
  legalComments: 'eof',
})
const output = resolve('dist/web')
if (existsSync(output)) renameSync(output, join(mkdtempSync(resolve('dist/previous-web-')), 'release'))
renameSync(temp, output)
console.log('Built website, unpaired Chrome archive and isolated host bundle.')
