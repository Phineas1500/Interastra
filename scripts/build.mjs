import { build } from 'esbuild'
import { copyFileSync, writeFileSync, mkdirSync, chmodSync, existsSync } from 'node:fs'
import { identity } from '../src/companion/identity.ts'
import { root, read } from '../src/companion/process.ts'
import { join } from 'node:path'
const web = process.argv.includes('--web')
if (web && process.argv.some((a) => ['--demo', '--hosted', '--competition'].includes(a)))
  throw Error('Choose one release.')
const demo = web || process.argv.includes('--demo')
const hosted = demo || process.argv.includes('--hosted')
const envDir = join(root, demo ? 'demo' : 'oracle')
const url = web ? 'https://interastra.dev/api' : hosted ? read(join(envDir, 'host.json'))?.url : null
if (
  !web &&
  demo &&
  (typeof url !== 'string' || !/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.workers\.dev$/.test(url))
)
  throw Error('Set the tester origin with npm run build:demo -- https://<worker>.<account>.workers.dev.')
if (
  !demo &&
  hosted &&
  (typeof url !== 'string' || !/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.ts\.net:10443$/.test(url))
)
  throw Error('Run npm run deploy:oracle to configure the private server first.')
// Unpaired public build. The manifest key is a public, stable Chrome ID.
const { key, token } = web
  ? { key: read('static/web/identity.json').key, token: '' }
  : identity(hosted ? envDir : root)
const mock = process.argv.includes('--mock')
const competition = hosted || process.argv.includes('--competition')
const test = process.argv.includes('--fixture') || mock
if (hosted && test) throw Error('Cannot combine hosted and test extensions.')
const dir = web
  ? 'dist/web-extension'
  : demo
    ? 'dist/demo'
    : hosted
      ? 'dist/oracle'
      : mock
        ? 'dist/mock'
        : test
          ? 'dist/testing'
          : 'dist/extension'
// The worker is private to this install. Never publish a paired build.
mkdirSync(dir, { recursive: true, mode: 0o700 })
chmodSync(dir, 0o700)
if (!hosted) mkdirSync('dist/player', { recursive: true })
const mark = 'static/chatgpt-button-black-21.svg'
const common = {
  bundle: true,
  platform: 'browser',
  target: 'chrome125',
  loader: { '.woff2': 'file' },
  assetNames: '[name]',
  minify: true,
  legalComments: 'eof',
  define: {
    __CHATGPT_MARK__: JSON.stringify(!hosted && existsSync(mark)),
    __HOSTED__: JSON.stringify(hosted),
    __DEMO__: JSON.stringify(demo),
    __STANDALONE__: 'false',
    __COMPETITION__: JSON.stringify(competition),
  },
}
if (!hosted) {
  await build({ ...common, entryPoints: ['src/client/app.ts'], outdir: 'dist/player' })
  for (const name of ['index.html', 'logo.svg']) copyFileSync('static/' + name, 'dist/player/' + name)
  if (existsSync(mark)) copyFileSync(mark, 'dist/player/chatgpt-button-black-21.svg')
}
await build({ ...common, entryPoints: { app: 'src/extension/panel.ts' }, outdir: dir })
for (const name of ['index.html', 'logo.svg']) copyFileSync('static/' + name, dir + '/' + name)
if (hosted) {
  copyFileSync(demo ? 'static/demo/welcome.html' : 'static/server.html', dir + '/server.html')
  await build({
    ...common,
    entryPoints: { server: demo ? 'src/extension/welcome.ts' : 'src/extension/server.ts' },
    outdir: dir,
  })
}
for (const name of ['funnel-display', 'hanken-grotesk']) {
  for (const output of hosted ? [dir] : [dir, 'dist/player'])
    copyFileSync(
      'node_modules/@fontsource-variable/' + name + '/LICENSE',
      output + '/' + name + '-LICENSE.txt',
    )
}
{
  const matches = ['https://www.youtube.com/*', ...(test ? ['http://127.0.0.1/*'] : [])]
  await build({
    ...common,
    entryPoints: ['src/extension/content.ts', 'src/extension/worker.ts'],
    loader: { '.css': 'text' },
    outdir: dir,
    define: {
      __HOSTED__: JSON.stringify(hosted),
      __DEMO__: JSON.stringify(demo),
      __STANDALONE__: 'false',
      __COMPETITION__: JSON.stringify(competition),
      __COMPANION__: JSON.stringify(
        hosted ? url : mock ? 'http://127.0.0.1:47633' : 'http://127.0.0.1:47631',
      ),
      __PAIR__: JSON.stringify(token),
      __FIXTURE__: JSON.stringify(test),
    },
  })
  chmodSync(dir + '/worker.js', 0o600)
  const icons = Object.fromEntries([16, 32, 48, 128].map((n) => [n, 'icon' + n + '.png']))
  for (const file of Object.values(icons)) copyFileSync('static/' + file, dir + '/' + file)
  const manifest = {
    icons,
    manifest_version: 3,
    name: web
      ? 'Interastra for YouTube'
      : demo
        ? 'Interastra · Demo'
        : hosted
          ? 'Interastra · Astra API'
          : 'Interastra',
    version: web ? '0.7.0' : demo ? '0.6.4' : hosted ? '0.5.4' : '0.5.0',
    key,
    description: 'Turn a moment in a lesson into a hands-on experiment.',
    permissions: ['storage'],
    host_permissions: [
      hosted ? new URL(url).origin.split(':10443')[0] + '/*' : 'http://127.0.0.1/*',
      'https://www.youtube.com/*',
    ],
    background: { service_worker: 'worker.js' },
    action: {
      default_title: demo
        ? 'Interastra · Demo access'
        : hosted
          ? 'Interastra · Private server'
          : 'Interastra · Open local player',
    },
    content_scripts: [{ matches, js: ['content.js'], run_at: 'document_idle' }],
    web_accessible_resources: [{ resources: ['index.html'], matches }],
    content_security_policy: { extension_pages: "script-src 'self'; object-src 'none'; base-uri 'none'" },
  }
  writeFileSync(dir + '/manifest.json', JSON.stringify(manifest, null, 2))
}
