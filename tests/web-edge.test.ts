import { test } from 'node:test'
import assert from 'node:assert/strict'
const { default: edge } = await import(new URL('../deploy/web/edge.mjs', import.meta.url).href)
const site = 'https://interastra.dev'
const third = 'https://player.interastra.dev'
const requests: Request[] = []
const env = {
  EXTENSION_ID: 'a'.repeat(32),
  API: {
    fetch(url: string, init: RequestInit) {
      const r = new Request(url, { ...init, duplex: 'half' } as RequestInit)
      requests.push(r)
      return Response.json({ ok: true })
    },
  },
  ASSETS: {
    fetch(r: Request) {
      return new Response(new URL(r.url).pathname, { headers: { 'Set-Cookie': 'untrusted=1' } })
    },
  },
}
function call(path: string, origin = site, headers: Record<string, string> = {}, base = site) {
  return edge.fetch(
    new Request(base + path, {
      method: 'POST',
      body: '{}',
      headers: {
        Origin: origin,
        'Content-Type': 'application/json',
        'CF-Connecting-IP': '192.0.2.3',
        ...headers,
      },
    }),
    env,
  )
}
test('edge only passes the session and the true network to a fixed destination', async () => {
  const token = '__Host-interastra=' + 'a'.repeat(64) + '.' + 'b'.repeat(64)
  assert.equal(
    (
      await call('/api/start', site, {
        Cookie: 'ignored=1; ' + token + '; unrelated=1',
        Authorization: 'no',
        'X-Interastra-Network': 'bad',
        'X-Interastra-Device': 'c'.repeat(64),
      })
    ).status,
    200,
  )
  const sent = requests.pop()!
  assert.equal(sent.url, 'http://interastra-web/api/start')
  assert.equal(sent.headers.get('cookie'), token)
  assert.equal(sent.headers.get('authorization'), null)
  assert.equal(sent.headers.get('X-Interastra-Network'), '192.0.2.3')
  assert.equal(sent.headers.get('X-Interastra-Device'), null)
  for (const origin of ['null', third, 'https://example.org', 'chrome-extension://' + 'b'.repeat(32)])
    assert.equal((await call('/api/start', origin)).status, 403)
  for (const path of [
    '/download',
    '/api/account',
    '/api/saved',
    '/api/prepare',
    '/api/connection?url=anything',
  ])
    assert.ok((await call(path)).status >= 400)
  assert.ok((await call('/api/start', site, {}, third)).status >= 400)
  assert.equal(requests.length, 0)
  assert.equal(
    (
      await call('/api/start', 'chrome-extension://' + env.EXTENSION_ID, {
        Cookie: token,
        'X-Interastra-Device': 'c'.repeat(64),
      })
    ).status,
    200,
  )
  const extension = requests.pop()!
  assert.equal(extension.headers.get('cookie'), null)
  assert.equal(extension.headers.get('X-Interastra-Device'), 'c'.repeat(64))
  assert.equal((await call('/api/read', site, { 'Content-Length': '6400000' })).status, 413)
})
test('the public landing works without the backend and the embedded player gets an isolated origin', async () => {
  const get = (url: string) => edge.fetch(new Request(url), { ...env, API: undefined })
  const page = await get(site + '/?utm_source=example')
  assert.equal(await page.text(), '/index.html')
  assert.equal(page.headers.get('set-cookie'), null)
  assert.doesNotMatch(page.headers.get('Content-Security-Policy'), /youtube/)
  assert.equal((await get(site + '/player.html')).status, 404)
  const player = await get(third + '/?v=example')
  assert.equal(await player.text(), '/player.html')
  assert.match(player.headers.get('Content-Security-Policy'), /frame-ancestors https:\/\/interastra.dev/)
  assert.equal((await get(third + '/index.html')).status, 404)
  for (const path of [
    '/site-key',
    '/Interastra.zip',
    '/service.mjs',
    '/config.json',
    '/allowance.sqlite',
  ])
    assert.equal((await get(site + path)).status, 404)
})
