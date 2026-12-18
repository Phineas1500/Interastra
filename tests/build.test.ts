import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
const dir = resolve('dist/extension')
const contents = (name: string) => readFileSync(resolve(dir, name), 'utf8')
const release = resolve('dist/web-extension')
test(
  'the public competition extension uses only the public API and contains no companion setup',
  { skip: !existsSync(resolve(release, 'manifest.json')) },
  () => {
    const { key } = JSON.parse(readFileSync('static/web/identity.json', 'utf8'))
    const manifest = JSON.parse(readFileSync(resolve(release, 'manifest.json'), 'utf8'))
    assert.equal(manifest.key, key)
    assert.equal(manifest.name, 'Interastra for YouTube')
    assert.deepEqual(manifest.permissions, ['storage'])
    assert.deepEqual(manifest.host_permissions, ['https://interastra.dev/*', 'https://www.youtube.com/*'])
    assert.deepEqual(manifest.content_scripts[0].matches, ['https://www.youtube.com/*'])
    assert.equal(manifest.background.service_worker, 'worker.js')
    const worker = readFileSync(resolve(release, 'worker.js'), 'utf8')
    assert.ok(worker.includes('https://interastra.dev/api'))
    assert.ok(worker.includes('X-Interastra-Device'))
    const privateRoute =
      /Companion unavailable|npm run dev|127\.0\.0\.1|\.ts\.net|\.workers\.dev|(?:api|auth)\.openai\.com|OPENAI_API_KEY|[a-f0-9]{64}/
    for (const name of readdirSync(release).filter((n) => /\.(js|html)$/.test(n))) {
      const text = readFileSync(resolve(release, name), 'utf8')
      assert.equal(privateRoute.test(text), false, 'Unexpected private or local route in ' + name)
    }
  },
)

const oracle = resolve('dist/oracle')
test(
  'private build keeps its pairing in the worker and contains no provider credentials',
  { skip: !existsSync(resolve(oracle, 'manifest.json')) },
  () => {
    const pair = resolve(process.env.INTERASTRA_HOME || '.interastra', 'oracle/pair.json')
    const { token } = JSON.parse(readFileSync(pair, 'utf8'))
    assert.ok(/^[a-f0-9]{64}$/.test(token))
    const manifest = JSON.parse(readFileSync(resolve(oracle, 'manifest.json'), 'utf8'))
    assert.deepEqual(manifest.permissions, ['storage'])
    assert.equal(manifest.host_permissions.length, 2)
    assert.ok(
      manifest.host_permissions.some((host: string) =>
        /^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.ts\.net\/\*$/.test(host),
      ),
    )
    assert.deepEqual(manifest.content_scripts[0].matches, ['https://www.youtube.com/*'])
    assert.deepEqual(manifest.web_accessible_resources[0].resources, ['index.html'])
    assert.equal(manifest.background.service_worker, 'worker.js')
    assert.ok(!manifest.externally_connectable)
    if (process.platform !== 'win32') {
      assert.equal(statSync(oracle).mode & 0o077, 0)
      assert.equal(statSync(resolve(oracle, 'worker.js')).mode & 0o077, 0)
    }
    for (const name of readdirSync(oracle).filter((n) => /\.(js|html|css|json)$/.test(n))) {
      const data = readFileSync(resolve(oracle, name), 'utf8')
      assert.equal(data.includes(token), name === 'worker.js', 'unexpected pairing location in ' + name)
      for (const marker of [
        'OPENAI_API_KEY',
        'sk-proj-',
        'api.openai.com',
        '127.0.0.1',
        'auth.openai.com',
        'refresh_token',
        'eval(',
        'new Function(',
        'node:child_process',
      ])
        assert.equal(data.includes(marker), false, name + ' contained ' + marker)
    }
  },
)
test('MV3 package only injects on YouTube and never exposes worker JS', () => {
  const m = JSON.parse(contents('manifest.json'))
  assert.equal(m.manifest_version, 3)
  assert.equal(m.name, 'Interastra')
  assert.deepEqual(m.permissions, ['storage'])
  assert.deepEqual(m.content_scripts[0].matches, ['https://www.youtube.com/*'])
  assert.deepEqual(m.web_accessible_resources[0].resources, ['index.html'])
  assert.ok(!m.content_security_policy.extension_pages.includes('unsafe-eval'))
  assert.ok(!m.externally_connectable)
  if (process.platform === 'darwin') {
    assert.equal(statSync(dir).mode & 0o077, 0)
    assert.equal(statSync(resolve(dir, 'worker.js')).mode & 0o077, 0)
  }
})
test('no test origin, examples, model backend or dynamic code in distributed extension', () => {
  for (const name of readdirSync(dir).filter((n) => n.endsWith('.js'))) {
    const text = contents(name)
    for (const token of [
      '127.0.0.1:47632',
      '127.0.0.1:47633',
      'Cutting a double cone',
      'api.openai.com',
      'OPENAI_API_KEY',
      'auth.openai.com',
      'chatgpt.tokens.use.direct',
      'INTERASTRA_TICKET',
      'refresh_token',
      'new Function(',
      'eval(',
      'node:child_process',
    ])
      assert.equal(text.includes(token), false, name + ' contained ' + token)
  }
})
