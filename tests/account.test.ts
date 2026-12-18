import test from 'node:test'
import assert from 'node:assert/strict'
import { statSync, readFileSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { generateKeyPair } from 'jose'
import { testIdentity } from '../scripts/test-auth.ts'
import { MODEL } from '../src/core/schema.ts'
import { accountRequest } from '../src/core/account.ts'
const dir = mkdtempSync(join(tmpdir(), 'interastra-auth-'))
process.env.INTERASTRA_HOME = dir
const { ChatGPTAccounts } = await import('../src/companion/chatgpt.ts')
const { planBody } = await import('../src/companion/plan.ts')
const { flags, guard } = await import('../src/companion/astra.ts')
let count = 0
const setup = async () => {
  const path = join(dir, 'test-' + ++count + '.json')
  const provider = await testIdentity()
  const accounts = new ChatGPTAccounts(path, provider.request)
  const start = (id?: string, consent = false) => {
    const { ticket } = accounts.begin(id, consent)
    const { binding, target } = accounts.launch(ticket)
    const query = provider.authorize(target).searchParams
    return {
      ticket,
      binding,
      query,
      auth: new URL(target).searchParams,
      done: () => accounts.callback(query, binding),
    }
  }
  return { path, accounts, start, ...provider }
}
test.after(() => rmSync(dir, { recursive: true, force: true }))
test('OAuth state, browser binding, client ID and single-use sign-in are checked before exchange', async () => {
  const { start, state, accounts } = await setup()
  const a = start()
  assert.throws(() => accounts.launch(a.ticket))
  await assert.rejects(accounts.callback(a.query, 'another-browser'))
  const other = new URLSearchParams(a.query)
  other.set('state', 'wrong')
  await assert.rejects(accounts.callback(other, a.binding))
  a.query.delete('client_id')
  await assert.rejects(a.done())
  state.denied = true
  const denied = start()
  assert.equal(await denied.done(), 'declined')
  await assert.rejects(denied.done())
  assert.equal(state.exchanges, 0)
  assert.equal(accounts.summary(false, false).profiles.length, 0)
})
test('a validated grant is private, persists across restarts and has a stable host and client', async () => {
  const { start, state, path, accounts, request } = await setup()
  const first = start()
  assert.equal(await first.done(), 'connected')
  await assert.rejects(first.done())
  assert.equal(statSync(path).mode & 0o777, 0o600)
  const display = accounts.summary(false, false)
  assert.equal(display.profiles[0].email, state.email)
  assert.ok(display.welcome)
  assert.doesNotMatch(
    JSON.stringify(display),
    /test-access|test-refresh|oaiapp_|idToken|urn:uuid|local-account/,
  )
  accounts.welcome()
  const next = new ChatGPTAccounts(path, request)
  const pending = next.launch(next.begin().ticket)
  assert.equal(
    new URL(pending.target).searchParams.get('ext_agent_host_id'),
    first.auth.get('ext_agent_host_id'),
  )
  assert.equal(next.summary(false, false).welcome, false)
  assert.equal(next.connection(true), 'plan')
  const repeat = start(display.profiles[0].id)
  assert.equal(repeat.auth.get('client_id'), state.client)
  assert.equal(repeat.auth.get('ext_agent_host_id'), first.auth.get('ext_agent_host_id'))
  assert.ok(repeat.auth.has('id_token_hint'))
  assert.equal(repeat.auth.has('prompt'), false)
  assert.notEqual(repeat.auth.get('nonce'), first.auth.get('nonce'))
  assert.notEqual(repeat.auth.get('code_challenge'), first.auth.get('code_challenge'))
  repeat.query.set('client_id', 'oaiapp_other')
  await assert.rejects(repeat.done())
  state.subject = 'another-user'
  await assert.rejects(start(display.profiles[0].id).done())
  assert.equal(await accounts.access(), 'test-access-local-account-0')
})
test('wrong signature, issuer, audience, expiration and nonce never activate a registration', async () => {
  const { accounts, start, state } = await setup()
  for (const fault of ['badNonce', 'badIssuer', 'badAudience', 'badExpiry'] as const) {
    state.client = 'oaiapp_' + fault
    state[fault] = true
    await assert.rejects(start().done(), /verify/)
    assert.equal(accounts.connection(false), 'signed-out')
    state[fault] = false
  }
  state.client = 'oaiapp_Signature'
  state.signingKey = (await generateKeyPair('RS256')).privateKey
  await assert.rejects(start().done(), /verify/)
  assert.ok(accounts.summary(true, false).profiles.every((p) => !p.active && p.state === 'signed-out'))
})
test('identity alone never grants usage or causes automatic fallback to Codex', async () => {
  const { accounts, start, state } = await setup()
  state.permission = false
  assert.equal(await start().done(), 'permission')
  const p = accounts.summary(true, false).profiles[0]
  assert.equal(accounts.connection(true), 'permission')
  await assert.rejects(accounts.access(), /Allow Interastra/)
  state.permission = true
  const consent = start(p.id, true)
  assert.equal(consent.auth.get('prompt'), 'consent')
  assert.equal(await consent.done(), 'connected')
  assert.equal(accounts.summary(true, false).profiles.length, 1)
  assert.equal(await accounts.signout(p.id), true)
  assert.equal(state.revokes, 1)
  assert.equal(accounts.connection(true), 'signed-out')
  await assert.rejects(accounts.access(), /Sign in/)
  const again = start(p.id)
  assert.equal(again.auth.get('client_id'), state.client)
  assert.equal(again.auth.has('id_token_hint'), false)
  await again.done()
  assert.equal(accounts.connection(true), 'plan')
})
test('token rotation is serialized and an invalid refresh removes only the failed credential set', async () => {
  const { accounts, start, state, path } = await setup()
  state.lifetime = 10
  await start().done()
  state.lifetime = 3600
  await Promise.all([accounts.access(), accounts.access(), accounts.access()])
  assert.equal(state.refreshes, 1)
  assert.match(readFileSync(path, 'utf8'), /test-refresh-1/)
  assert.doesNotMatch(readFileSync(path, 'utf8'), /test-refresh-0/)
  state.lifetime = 10
  state.client = 'oaiapp_fixture_B'
  state.subject = 'different'
  await start().done()
  state.badRefresh = true
  await assert.rejects(accounts.access(), /Sign in/)
  const profiles = accounts.summary(true, false).profiles
  assert.equal(profiles.length, 2)
  assert.equal(profiles[0].email, profiles[1].email)
  assert.equal(profiles[1].state, 'signed-out')
  assert.equal(accounts.connection(true), 'signed-out')
  accounts.select(profiles[0].id)
  assert.equal(await accounts.access(), 'test-access-local-account-1')
  state.badRevoke = true
  assert.equal(await accounts.signout(profiles[0].id), false)
  assert.doesNotMatch(readFileSync(path, 'utf8'), /test-refresh-|test-access-|idToken/)
  assert.equal(accounts.connection(true), 'signed-out')
})
test('independent companion and CLI instances cannot race one refresh or reuse a signed-out session', async () => {
  const { accounts, start, state, path, request } = await setup()
  state.lifetime = 5
  await start().done()
  const cli = new ChatGPTAccounts(path, request)
  const profile = cli.summary(false, false).profiles[0]
  state.lifetime = 3600
  const renewing = cli.access()
  await assert.rejects(accounts.access(), /updating ChatGPT/)
  await assert.rejects(accounts.signout(profile.id), /updating ChatGPT/)
  await renewing
  assert.equal(await accounts.access(), 'test-access-local-account-1')
  assert.equal(state.refreshes, 1)
  await accounts.signout(profile.id)
  assert.equal(cli.connection(true), 'signed-out')
  await assert.rejects(cli.access(), /Sign in/)
})
test('a second account gets its own plan notice and never overwrites the first registration', async () => {
  const { accounts, start, state } = await setup()
  await start().done()
  accounts.welcome()
  const first = accounts.summary(false, false).profiles[0]
  state.client = 'oaiapp_new_user'
  state.subject = 'another-user'
  await start().done()
  const second = accounts.summary(false, false)
  assert.ok(second.welcome)
  assert.ok(second.profiles[1].active && !second.profiles[0].active)
  accounts.select(first.id)
  assert.equal(accounts.summary(false, false).welcome, false)
  assert.equal(await accounts.access(), 'test-access-local-account-0')
})
test('unreadable account storage and unrecognized account commands fail closed', async () => {
  const { accounts, path } = await setup()
  writeFileSync(path, 'broken')
  assert.throws(() => accounts.connection(true))
  for (const req of [
    { action: 'select', profile: 'anything' },
    { action: 'resume', key: 'hidden' },
    { action: 'begin', callback: 'http://example.com' },
    { action: 'login' },
  ])
    assert.equal(accountRequest.safeParse(req).success, false)
})
test('the ChatGPT plan transport is scoped to one Astra job and removes all CLI tools and paths', () => {
  const options = flags(32221)
  assert.ok(options.includes(MODEL))
  assert.ok(options.includes('model_providers.interastra.base_url="http://127.0.0.1:32221/v1"'))
  assert.ok(!options.includes('model_provider="openai"'))
  assert.match(guard('/codex', 32221)[3], /deny network-outbound/)
  const request = {
    model: MODEL,
    stream: true,
    store: false,
    tools: [{ type: 'function' }],
    client_metadata: { host: '/a/local/path' },
    input: [
      { role: 'developer', content: 'paths' },
      {
        role: 'user',
        content: [
          { type: 'input_text', text: 'cli context' },
          { type: 'input_image', image_url: 'data:image/png;base64,YQ==' },
        ],
      },
    ],
    text: {
      format: {
        type: 'json_schema',
        name: 'output',
        schema: { type: 'object' },
        client_metadata: { host: 'paths' },
      },
    },
  }
  const out = planBody(request, 'Interastra prompt', 1)
  assert.doesNotMatch(JSON.stringify(out), /tool_choice|"tools"|paths|cli context|client_metadata/)
  assert.equal(out.input[0].content.length, 2)
  for (const patch of [
    { model: 'other' },
    { store: true },
    { stream: false },
    { text: { format: { type: 'json_schema', name: 'output', schema: { type: 'array' } } } },
    { input: [] },
    { input: [{ role: 'user', content: [{ type: 'input_image', image_url: 'https://example.com' }] }] },
  ])
    assert.throws(() => planBody({ ...request, ...patch }, 'x', 1))
})
