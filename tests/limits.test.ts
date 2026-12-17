import test from 'node:test'
import assert from 'node:assert/strict'
import { join } from 'node:path'
import { mkdtempSync, rmSync, existsSync } from 'node:fs'
import { tmpdir } from 'node:os'
const temp = mkdtempSync(join(tmpdir(), 'interastra-pause-'))
process.env.INTERASTRA_HOME = temp
const { handleFailure, reserve, pausedFile, modelFlags, limitReported } =
  await import('../src/companion/astra.ts')
const { cache, Paused, settings, save } = await import('../src/companion/process.ts')
test('allowance exhaustion persists the pause without deleting progress or changing provider', async () => {
  const file = join(cache, 'partial.json')
  save(file, { ready: true })
  assert.throws(() => handleFailure('usage_limit_reached'), Paused)
  assert.ok(existsSync(pausedFile))
  assert.throws(() => reserve(), Paused)
  assert.ok(existsSync(file))
  assert.ok(modelFlags.includes('gpt-6.3-astra'))
  rmSync(pausedFile)
  settings.budget = 1
  reserve()
  assert.throws(() => reserve(), Paused)
  assert.ok(existsSync(file))
})
test('key-based login and alternate providers are never accepted', async () => {
  const { isChatGPT } = await import('../src/companion/astra.ts')
  for (const message of [
    'Logged in using an API key',
    'Logged in using ChatGPT\nAPI_KEY configured',
    'Not logged in',
    'Logged in using a third party',
  ])
    assert.equal(isChatGPT(message), false)
})
test('streamed rate limits halt promptly but a lesson about a quota stays data', () => {
  assert.ok(limitReported('{"type":"error","message":"429 too many requests"}'))
  assert.ok(limitReported('ERROR: usage_limit_reached'))
  assert.ok(!limitReported('{"type":"agent_message","text":"Error code 429 is a rate limit."}'))
  assert.ok(!limitReported('{"type":"turn.completed","usage":{"output_tokens":429}}'))
})
test.after(() => rmSync(temp, { recursive: true, force: true }))
