import { build } from 'esbuild'
import { copyFileSync, writeFileSync, mkdirSync, chmodSync } from 'node:fs'
import { identity } from '../src/companion/identity.ts'
const { key, token } = identity()
const mock = process.argv.includes('--mock')
const test = process.argv.includes('--fixture') || mock
const dir = mock ? 'dist/mock' : test ? 'dist/testing' : 'dist/extension'
// This install's extension worker contains the loopback pairing secret.
mkdirSync(dir, { recursive: true, mode: 0o700 })
chmodSync(dir, 0o700)
mkdirSync('dist/player', { recursive: true })
const common = {
  bundle: true,
  platform: 'browser',
  target: 'chrome125',
  minify: true,
  legalComments: 'eof',
}
await build({ ...common, entryPoints: ['src/client/app.ts'], outdir: 'dist/player' })
for (const name of ['index.html', 'logo.svg']) copyFileSync('static/' + name, 'dist/player/' + name)
await build({ ...common, entryPoints: { app: 'src/extension/panel.ts' }, outdir: dir })
for (const name of ['index.html', 'logo.svg']) copyFileSync('dist/player/' + name, dir + '/' + name)
{
  const matches = ['https://www.youtube.com/*', ...(test ? ['http://127.0.0.1/*'] : [])]
  await build({
    ...common,
    entryPoints: ['src/extension/content.ts', 'src/extension/worker.ts'],
    outdir: dir,
    define: {
      __COMPANION__: JSON.stringify(mock ? 'http://127.0.0.1:47633' : 'http://127.0.0.1:47631'),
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
    name: 'Interastra',
    version: '0.1.0',
    key,
    description: 'Turn a moment in a lesson into a hands-on experiment.',
    permissions: ['storage'],
    host_permissions: ['http://127.0.0.1/*', 'https://www.youtube.com/*'],
    background: { service_worker: 'worker.js' },
    action: { default_title: 'Interastra · Open local player' },
    content_scripts: [{ matches, js: ['content.js'], run_at: 'document_idle' }],
    web_accessible_resources: [{ resources: ['index.html'], matches }],
    content_security_policy: { extension_pages: "script-src 'self'; object-src 'none'; base-uri 'none'" },
  }
  writeFileSync(dir + '/manifest.json', JSON.stringify(manifest, null, 2))
}
