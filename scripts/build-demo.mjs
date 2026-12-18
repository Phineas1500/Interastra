import { execFileSync } from 'node:child_process'
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  mkdtempSync,
  rmSync,
  utimesSync,
  writeFileSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import { tmpdir } from 'node:os'
import { build } from 'esbuild'
import { config, hash, site, zip } from './demo-config.mjs'

delete process.env.OPENAI_API_KEY
const { invite, url, token } = config(
  process.argv.slice(2).find((x) => x.startsWith('https://')),
  process.argv.includes('--rotate'),
)
const out = resolve('dist/demo')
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
  ...[16, 32, 48, 128].map((size) => 'icon' + size + '.png'),
  ...['funnel-display', 'hanken-grotesk'].flatMap((name) => [
    name + '-LICENSE.txt',
    name + '-latin-wght-normal.woff2',
  ]),
].sort()
execFileSync(process.execPath, ['scripts/build.mjs', '--demo'], { stdio: 'inherit' })
if (JSON.stringify(readdirSync(out).sort()) !== JSON.stringify(files))
  throw Error('Unexpected file in the demo output. Inspect dist/demo before packaging.')
const stamp = new Date('2000-01-01T00:00:00Z')
const tmp = mkdtempSync(join(tmpdir(), 'interastra-demo-'))
try {
  for (const file of files) {
    const path = join(out, file)
    const data = readFileSync(path)
    for (const marker of [
      'sk-proj-',
      'api.openai.com',
      'OPENAI_API_KEY',
      '127.0.0.1',
      '.ts.net',
      'Tailscale',
      invite,
      'auth.openai.com',
      'refresh_token',
    ]) {
      if (data.includes(marker)) throw Error('Unexpected private content in ' + file)
    }
    if (data.includes(token) !== (file === 'worker.js'))
      throw Error('Unexpected demo access scope in ' + file)
    utimesSync(path, stamp, stamp)
  }
  const archive = join(tmp, 'Interastra.zip')
  execFileSync('zip', ['-q', '-X', archive, ...files], {
    cwd: out,
    env: { TZ: 'UTC', COPYFILE_DISABLE: '1', PATH: '/usr/bin:/bin:/usr/local/bin' },
  })
  chmodSync(archive, 0o600)
  copyFileSync(archive, zip)
  copyFileSync(archive, join(site, 'Interastra.zip'))
  writeFileSync('dist/Interastra-invitation.txt', url + '/#' + invite + '\n', { mode: 0o600 })
  console.log('Tester ZIP built. SHA-256', hash(readFileSync(zip)))
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
mkdirSync(site, { recursive: true, mode: 0o700 })
copyFileSync('static/logo.svg', join(site, 'logo.svg'))
copyFileSync('static/demo/index.html', join(site, 'index.html'))
copyFileSync(join(out, 'funnel-display-latin-wght-normal.woff2'), join(site, 'title.woff2'))
copyFileSync(join(out, 'hanken-grotesk-latin-wght-normal.woff2'), join(site, 'text.woff2'))
const css = readFileSync(join(out, 'server.css'), 'utf8')
  .replaceAll('funnel-display-latin-wght-normal.woff2', 'title.woff2')
  .replaceAll('hanken-grotesk-latin-wght-normal.woff2', 'text.woff2')
writeFileSync(join(site, 'install.css'), css)
await build({
  entryPoints: ['static/demo/install.js'],
  bundle: true,
  platform: 'browser',
  target: 'chrome125',
  minify: true,
  outfile: join(site, 'install.js'),
})
console.log('Share the unlisted link in dist/Interastra-invitation.txt or send dist/Interastra.zip.')
