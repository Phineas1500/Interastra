// Public, portable extension. No local identity, native helper, keys, or build-time secrets.
import { build } from 'esbuild'
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync,
  mkdtempSync,
  rmSync,
  readdirSync,
  utimesSync,
} from 'node:fs'
import { resolve, join } from 'node:path'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
const test = process.argv.includes('--fixture')
const mark = 'chatgpt-button-black-21.svg'
const withMark = existsSync('static/' + mark)
const out = resolve(test ? 'dist/standalone-test' : 'dist/standalone')
const scratch = mkdtempSync(join(tmpdir(), 'interastra-package-'))
const dir = join(scratch, 'extension')
mkdirSync(dir)
try {
  const config = {
    bundle: true,
    platform: 'browser',
    target: 'chrome125',
    minify: true,
    legalComments: 'eof',
    loader: { '.woff2': 'file' },
    assetNames: '[name]',
    outdir: dir,
    define: {
      __CHATGPT_MARK__: JSON.stringify(withMark),
      __STANDALONE__: 'true',
      __COMPETITION__: 'false',
      __HOSTED__: 'false',
      __DEMO__: 'false',
      __FIXTURE__: 'false',
      __COMPANION__: '""',
      __PAIR__: '""',
    },
  }
  await build({
    ...config,
    entryPoints: {
      app: 'src/extension/panel.ts',
      account: 'src/standalone/welcome.ts',
      offscreen: 'src/standalone/offscreen.ts',
      return: 'src/standalone/return.ts',
      worker: 'src/extension/worker.ts',
    },
  })
  await build({ ...config, loader: { '.css': 'text' }, entryPoints: ['src/extension/content.ts'] })
  // Only the separate browser-test directory can talk to the synthetic issuer.
  const testOrigin = 'http://127.0.0.1:47633'
  const banner = test
    ? {
        js: `{const native=globalThis.fetch;globalThis.fetch=(input,options)=>{const url=new URL(input);if(!["https://auth.openai.com","https://api.openai.com"].includes(url.origin))throw Error("Unexpected host");return native("${testOrigin}/"+url.hostname+url.pathname,options)}}`,
      }
    : undefined
  await build({ ...config, banner, entryPoints: { engine: 'src/standalone/runtime.ts' } })
  for (const name of [
    'index.html',
    'logo.svg',
    ...(withMark ? [mark] : []),
    'offscreen.html',
    'return.html',
  ])
    copyFileSync('static/' + name, join(dir, name))
  writeFileSync(
    join(dir, 'account.html'),
    readFileSync('static/index.html', 'utf8')
      .replace('app.css', 'account.css')
      .replace('app.js', 'account.js'),
  )
  for (const face of ['funnel-display', 'hanken-grotesk'])
    copyFileSync(
      'node_modules/@fontsource-variable/' + face + '/LICENSE',
      join(dir, face + '-LICENSE.txt'),
    )
  for (const dependency of ['jose', 'three', 'zod'])
    copyFileSync(
      join('node_modules', dependency, dependency === 'jose' ? 'LICENSE.md' : 'LICENSE'),
      join(dir, dependency + '-LICENSE.txt'),
    )
  const icons = Object.fromEntries([16, 32, 48, 128].map((n) => [n, 'icon' + n + '.png']))
  for (const file of Object.values(icons)) copyFileSync('static/' + file, join(dir, file))
  const matches = ['https://www.youtube.com/*']
  const callback = ['https://auth.openai.com/*', 'http://127.0.0.1/*']
  const manifest = {
    manifest_version: 3,
    icons,
    name: test ? 'Interastra • isolated tests' : 'Interastra',
    version: '0.5.0',
    minimum_chrome_version: '125',
    description: 'Turn a paused YouTube lesson into an interactive experiment with your ChatGPT plan.',
    permissions: ['storage', 'offscreen', 'declarativeNetRequestWithHostAccess'],
    host_permissions: [...matches, ...callback, 'https://api.openai.com/*'],
    background: { service_worker: 'worker.js' },
    action: { default_title: 'Interastra · ChatGPT account' },
    content_scripts: [{ matches, js: ['content.js'], run_at: 'document_idle' }],
    web_accessible_resources: [
      { resources: ['index.html'], matches },
      { resources: ['return.html'], matches: callback },
    ],
    content_security_policy: {
      extension_pages:
        "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; object-src 'none'; base-uri 'none'; frame-src 'none'; connect-src 'self' https://auth.openai.com https://api.openai.com" +
        (test ? ' ' + testOrigin : '') +
        ';',
    },
  }
  writeFileSync(join(dir, 'manifest.json'), JSON.stringify(manifest, null, 2))
  mkdirSync(out, { recursive: true })
  for (const file of readdirSync(dir)) copyFileSync(join(dir, file), join(out, file))
  if (!test) {
    const zip = join(scratch, 'Interastra-Chrome.zip')
    // Order and timestamps are independent of the machine and build time.
    const files = readdirSync(dir).sort()
    const stamp = new Date('2000-01-01T00:00:00Z')
    for (const file of files) utimesSync(join(dir, file), stamp, stamp)
    execFileSync('/usr/bin/zip', ['-q', '-X', zip, ...files], {
      cwd: dir,
      env: { TZ: 'UTC', COPYFILE_DISABLE: '1' },
    })
    copyFileSync(zip, 'dist/Interastra-Chrome.zip')
    console.log('Standalone build in dist/standalone and dist/Interastra-Chrome.zip')
  }
} finally {
  rmSync(scratch, { recursive: true, force: true })
}
