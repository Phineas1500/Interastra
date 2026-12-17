import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
const dir = resolve('dist/extension')
const contents = (name: string) => readFileSync(resolve(dir, name), 'utf8')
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
      'new Function(',
      'eval(',
      'node:child_process',
    ])
      assert.equal(text.includes(token), false, name + ' contained ' + token)
  }
})
