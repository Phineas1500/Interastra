// QA-only client, never part of the extension. No OpenAI credentials here.
import { join } from 'node:path'
import { root, read } from '../src/companion/process.ts'
import { identity } from '../src/companion/identity.ts'
const dir = join(root, 'oracle')
const { url } = read(join(dir, 'host.json')) ?? {}
if (!/^https:\/\/[a-z0-9-]+\.[a-z0-9-]+\.ts\.net:10443$/.test(url))
  throw Error('Deploy the private backend first.')
const { id, token } = identity(dir)
export async function remote(op, data = {}, custom = {}) {
  if (
    !['saved', 'connection', 'start', 'poll', 'cancel', 'account', 'upload', 'import-lesson'].includes(op)
  )
    throw Error('Unknown request.')
  const response = await fetch(url + '/' + op, {
    method: 'POST',
    redirect: 'error',
    credentials: 'omit',
    headers: {
      Origin: 'chrome-extension://' + id,
      'X-Interastra': token,
      'Content-Type': 'application/json',
      ...custom,
    },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(15000),
  })
  if (!response.ok) throw Error('Oracle returned ' + response.status)
  return response.json()
}
if (import.meta.main) {
  const assert = (await import('node:assert/strict')).default
  const state = await remote('connection')
  assert.equal(state.connection, 'api')
  console.log('Private server connected', state)
  await assert.rejects(remote('connection', {}, { Origin: 'https://www.youtube.com' }), /403/)
  await assert.rejects(remote('connection', {}, { 'X-Interastra': '0'.repeat(64) }), /403/)
  for (const op of ['account', 'upload', 'import-lesson']) await assert.rejects(remote(op), /403/)
  for (const local of ['file-' + '1'.repeat(32), 'sample-cone', 'sample-orbit', 'sample-network'])
    await assert.rejects(
      remote('start', { scope: 'prepare', id: local, at: 0, duration: 1, intent: '' }),
      /400/,
    )
  console.log('Unpaired clients, web pages and local-only routes rejected.')
}
