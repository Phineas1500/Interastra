import { test } from 'node:test'
import assert from 'node:assert/strict'
import { deviceKey, seal, unseal } from '../src/standalone/vault.ts'

function example() {
  return {
    host: 'urn:uuid:' + crypto.randomUUID(),
    profile: {
      id: crypto.randomUUID(),
      email: 'example@example.org',
      client: 'oaiapp_fixture_A',
      subject: 'local-account',
      tokens: {
        access: 'test-access-local-account',
        refresh: 'test-refresh-example',
        idToken: 'test-identity',
        scope: 'resource.invoke chatgpt.tokens.use.direct offline_access',
        expires: Date.now() + 999999,
      },
    },
  }
}
test('a local session needs the non-exportable profile key and a matching registration', async () => {
  const binding = example()
  const key = await deviceKey()
  const revision = crypto.randomUUID()
  assert.equal(key.extractable, false)
  await assert.rejects(crypto.subtle.exportKey('raw', key))
  const a = await seal(binding, key, revision)
  const b = await seal(binding, key, revision)
  assert.notDeepEqual(a.slice(0, 12), b.slice(0, 12))
  for (const text of ['local-account', 'test-', 'oaiapp', '@example.org', 'resource.invoke']) {
    assert.equal(Buffer.from(a).includes(text), false)
  }
  assert.deepEqual(await unseal(binding, key, revision, a.buffer), binding.profile.tokens)
  await assert.rejects(unseal(binding, await deviceKey(), revision, a.buffer))
  await assert.rejects(unseal(binding, key, crypto.randomUUID(), a.buffer))
  await assert.rejects(unseal({ ...binding, host: example().host }, key, revision, a.buffer))
  for (const field of ['id', 'subject', 'client']) {
    const changed = { ...binding, profile: { ...binding.profile, [field]: crypto.randomUUID() } }
    await assert.rejects(unseal(changed, key, revision, a.buffer))
  }
  for (const index of [0, 12, a.length - 1]) {
    const corrupted = a.slice()
    corrupted[index] ^= 1
    await assert.rejects(unseal(binding, key, revision, corrupted.buffer))
  }
  await assert.rejects(unseal(binding, key, revision, new ArrayBuffer(16)))
  await assert.rejects(unseal(binding, key, revision, new ArrayBuffer(128 * 1024 + 1)))
})
test('refuse to remember a session without renewable access or verified identity', async () => {
  const binding = example(),
    key = await deviceKey(),
    revision = crypto.randomUUID()
  for (const field of ['refresh', 'access', 'idToken']) {
    const tokens = { ...binding.profile.tokens, [field]: undefined }
    await assert.rejects(seal({ ...binding, profile: { ...binding.profile, tokens } }, key, revision))
  }
  await assert.rejects(
    seal({ ...binding, profile: { ...binding.profile, subject: undefined } }, key, revision),
  )
  const unsafe = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, true, [
    'encrypt',
    'decrypt',
  ])
  await assert.rejects(seal(binding, unsafe, revision))
})
