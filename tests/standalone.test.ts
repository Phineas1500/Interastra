import { test } from 'node:test'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { registry } from '../src/standalone/session.ts'
import { sceneKey } from '../src/standalone/scenes.ts'
import { readLessonOutput, generate } from '../src/standalone/generate.ts'
import type { BrowserSession } from '../src/standalone/session.ts'
import type { Snapshot } from '../src/core/schema.ts'
import { completed, checkAstra } from '../src/core/responses.ts'
import { Paused } from '../src/core/errors.ts'
import { MODEL } from '../src/core/schema.ts'
import { examples } from '../src/client/examples.ts'
import { validateScene } from '../src/core/validate.ts'

const dist = 'dist/standalone'
const read = (name: string) => readFileSync(join(dist, name), 'utf8')

test('portable manifest is limited to YouTube, ChatGPT plan and loopback sign-in', () => {
  const m = JSON.parse(read('manifest.json'))
  assert.equal(m.manifest_version, 3)
  assert.equal(m.version, '0.5.0')
  assert.equal(m.name, 'Interastra')
  assert.equal(m.minimum_chrome_version, '125')
  assert.equal(m.key, undefined)
  assert.equal(m.externally_connectable, undefined)
  assert.equal(m.update_url, undefined)
  assert.deepEqual(m.permissions, ['storage', 'offscreen', 'declarativeNetRequestWithHostAccess'])
  const match = ['https://www.youtube.com/*']
  const callback = ['https://auth.openai.com/*', 'http://127.0.0.1/*']
  assert.deepEqual(m.host_permissions, [...match, ...callback, 'https://api.openai.com/*'])
  assert.deepEqual(m.content_scripts, [{ matches: match, js: ['content.js'], run_at: 'document_idle' }])
  assert.deepEqual(m.web_accessible_resources, [
    { resources: ['index.html'], matches: match },
    { resources: ['return.html'], matches: callback },
  ])
  const policy = m.content_security_policy.extension_pages
  assert.ok(policy.includes("script-src 'self';"))
  assert.ok(policy.includes("connect-src 'self' https://auth.openai.com https://api.openai.com;"))
  assert.doesNotMatch(policy, /unsafe-eval|127\.0\.0\.1/)
})

test('Chrome ZIP matches the portable folder and excludes all machine-specific or test content', () => {
  const archive = 'dist/Interastra-Chrome.zip'
  const files = execFileSync('unzip', ['-Z1', archive], { encoding: 'utf8' }).trim().split('\n')
  assert.deepEqual(
    files.sort(),
    readdirSync(dist)
      .filter((n) => n !== '.DS_Store')
      .sort(),
  )
  for (const dependency of ['three', 'zod', 'jose', 'hanken-grotesk', 'funnel-display'])
    assert.ok(files.includes(dependency + '-LICENSE.txt'))
  for (const name of files) {
    assert.match(name, /^[\w-]+\.(?:css|html|js|svg|woff2|txt|png)$|^manifest\.json$/)
    const bytes = execFileSync('unzip', ['-p', archive, name], { maxBuffer: 8_000_000 })
    assert.ok(bytes.equals(readFileSync(join(dist, name))), name)
    if (!/\.(?:html|json|js|css)$/.test(name)) continue
    const content = bytes.toString()
    for (const token of [
      '47631',
      '47632',
      '47633',
      'X-Interastra',
      'INTERASTRA_TICKET',
      'Codex on this Mac',
      'OPENAI_API_KEY',
      'node:child_process',
      'new Function(',
      'eval(',
      'codex exec',
      '/Users/',
      'test-access-',
      'test-refresh-',
      'test-authorization',
      'example.org',
      'sensitive-player-text',
      'storage.getDirectory(',
    ])
      assert.ok(!content.includes(token), name + ' included ' + token)
    if (name !== 'engine.js')
      assert.doesNotMatch(
        content,
        /refresh_token|chatgpt\.tokens\.use\.direct|id_token_hint|session-key|AES-GCM/,
      )
    if (name !== 'account.js') assert.doesNotMatch(content, /showSaveFilePicker|\.requestPermission\(/)
  }
  assert.ok(read('engine.js').includes(MODEL))
})

test('the browser registration never contains any session tokens', () => {
  const host = 'urn:uuid:' + crypto.randomUUID()
  const profile = {
    id: crypto.randomUUID(),
    client: 'oaiapp_example',
    email: 'learner@example.org',
    subject: 'account-subject',
    welcomed: true,
  }
  const tokens = {
    access: 'secret',
    refresh: 'token',
    idToken: 'token',
    scope: 'resource.invoke',
    expires: Date.now() + 30000,
  }
  assert.deepEqual(registry({ host, active: profile.id, profiles: [{ ...profile, tokens }] }), {
    host,
    profiles: [profile],
  })
})

test('scene keys separate video, time and lesson index without keeping a prompt', async () => {
  const id = 'interastra1'
  const k = await sceneKey(id, 123.45)
  assert.match(k, /^[a-f0-9]{64}$/)
  assert.notEqual(k, await sceneKey('interastra2', 123.45))
  assert.notEqual(k, await sceneKey(id, 123.46))
  assert.notEqual(k, await sceneKey(id, 123.45, undefined, true))
  assert.equal(await sceneKey(id, 123.45, undefined, true), await sceneKey(id, 0, undefined, true))
})

test('untrusted output cannot request tools or substitute executable code for scene data', () => {
  const item = {
    type: 'message',
    role: 'assistant',
    content: [{ type: 'output_text', text: JSON.stringify(examples.cone) }],
  }
  assert.deepEqual(validateScene(readLessonOutput([{ type: 'reasoning' }, item])), examples.cone)
  for (const other of [
    { type: 'function_call' },
    { type: 'shell_call' },
    { type: 'web_search_call' },
    item,
  ])
    assert.throws(() => readLessonOutput([other, item]))
  for (const reply of [
    { ...item, role: 'user' },
    { ...item, content: [...item.content, ...item.content] },
    { ...item, content: [{ type: 'refusal' }] },
    { ...item, content: [{ type: 'output_text', text: 'invalid' }] },
    { ...item, content: [{ type: 'output_text', text: ' '.repeat(51_000) }] },
  ])
    assert.throws(() => readLessonOutput([reply]))
  assert.throws(() => validateScene({ ...examples.cone, command: 'unexpected' }))
})

test('missing evidence, mismatched timestamps, injected URLs and audio fail before any model access', async () => {
  const req: Snapshot = { scope: 'moment', id: 'interastra1', at: 30, duration: 120, intent: '' }
  const image = 'data:image/jpeg;base64,' + 'x'.repeat(200)
  const here = { image, at: 30 }
  let accessed = false
  const account = {
    async access() {
      accessed = true
      throw Error()
    },
  } as unknown as BrowserSession
  for (const frames of [
    [],
    [{ image, at: 31 }],
    [here, { image, at: 20 }],
    [{ ...here, image: 'https://invalid.example/still.jpg' }],
    [{ ...here, image: 'data:audio/mp3;base64,' + 'x'.repeat(200) }],
  ]) {
    await assert.rejects(
      generate(
        req,
        { frames, transcript: [] },
        account,
        new AbortController().signal,
        async () => {},
        () => {},
      ),
      /read this video frame/,
    )
  }
  assert.equal(accessed, false)
})

test('only a listed Astra model can run and a terminal quota error pauses the browser client', async (t) => {
  const response = t.mock.method(globalThis, 'fetch', async (url: unknown, options?: RequestInit) => {
    assert.equal(url, 'https://api.openai.com/v1/models')
    assert.equal(options?.credentials, 'omit')
    assert.equal(options?.cache, 'no-store')
    assert.equal(options?.redirect, 'error')
    return Response.json({
      models: [
        { slug: MODEL, visibility: 'hide' },
        { slug: 'other', visibility: 'list' },
      ],
    })
  })
  await assert.rejects(checkAstra('synthetic', new AbortController().signal), /unavailable/)
  assert.equal(response.mock.callCount(), 1)
  const stream = (event: unknown) =>
    new Response('data: ' + JSON.stringify(event) + '\r\n\r\n', {
      headers: { 'Content-Type': 'text/event-stream' },
    })
  await assert.rejects(
    completed(
      stream({
        type: 'response.failed',
        response: { error: { code: 'subscription_sharing_usage_limit_exceeded' } },
      }),
    ),
    Paused,
  )
  await assert.rejects(completed(stream({ type: 'response.created' })), /could not finish/)
})
