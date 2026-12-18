import assert from 'node:assert/strict'
import { test, after, type TestContext } from 'node:test'
import { createHash, generateKeyPairSync } from 'node:crypto'
import { createServer, request as httpRequest, type Server } from 'node:http'
import { once } from 'node:events'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import {
  mkdirSync,
  mkdtempSync,
  copyFileSync,
  writeFileSync,
  existsSync,
  readdirSync,
  rmSync,
  statSync,
  utimesSync,
  readFileSync,
} from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import type { Snapshot } from '../src/core/schema.ts'
import type { Peer } from '../src/source/client.ts'

const dir = mkdtempSync(join(tmpdir(), 'interastra-fallback-'))
process.env.INTERASTRA_HOME = dir
process.env.INTERASTRA_WEB = '1'
process.env.INTERASTRA_HOSTED = '1'
delete process.env.INTERASTRA_SOURCE_DIR
const { sourceWorker } = await import('../src/source/worker.ts')
const { checkSource, privateSource } = await import('../src/source/client.ts')
const { tailAddress, authorize, SourceAuth, sourceLimit, maxAge, verificationKey, signingKey } =
  await import('../src/source/protocol.ts')
const { SourceUnavailable, canRetryDownload, boundedFormat } = await import('../src/companion/youtube.ts')
const { WebSources, reserveDownload } = await import('../src/hosted/web-media.ts')
const { cache, settings, scratch } = await import('../src/companion/process.ts')
const { preparedMedia, source } = await import('../src/companion/media.ts')
const { openingSamples } = await import('../src/hosted/file-reader.ts')
const { fullSource, pruneSources, incoming, usingSource, publishSource } =
  await import('../src/companion/source-cache.ts')
const { privateKey, publicKey } = generateKeyPairSync('ed25519')
const query: Snapshot = {
  id: 'abcdefghijk',
  at: 1,
  scope: 'moment',
  intent: 'do not forward',
  duration: 4,
}
const silent = () => {}
const signal = new AbortController().signal
const blocker = {
  resolve: async () => {
    throw new SourceUnavailable('unavailable')
  },
}
const local = '127.0.0.1'
const demo = 'samples/orbit.mp4'
const free = () => false
const auth = () => new SourceAuth(publicKey)
after(() => rmSync(dir, { recursive: true, force: true }))
async function serve(t: TestContext, server: Server): Promise<Peer> {
  server.listen(0, local)
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  const a = server.address()
  assert.ok(a && typeof a === 'object')
  return { address: local, port: a.port, key: privateKey }
}
async function until(check: () => boolean) {
  for (let k = 0; k < 200 && !check(); k++) await wait(10)
  assert.ok(check())
}

test('source address, key type, signed ID, clock and one-time authorization are pinned', () => {
  assert.equal(privateSource(), undefined)
  for (const bad of [
    '127.0.0.1',
    '100.63.255.255',
    '100.128.0.1',
    '100.66.77.1:90',
    'localhost',
    '::1',
    'https://example.org',
    '100.64.0.001',
  ])
    assert.throws(() => tailAddress(bad))
  assert.equal(tailAddress('100.64.0.1'), '100.64.0.1')
  const wrong = generateKeyPairSync('ed448')
  assert.throws(() => signingKey(Buffer.from(wrong.privateKey.export({ format: 'pem', type: 'pkcs8' }))))
  assert.throws(() =>
    verificationKey(Buffer.from(wrong.publicKey.export({ format: 'pem', type: 'spki' }))),
  )
  const k = auth(),
    now = Date.now(),
    signed = authorize(privateKey, query.id, now)
  assert.ok(!k.accept('bbbbbbbbbbb', signed, now))
  assert.ok(!k.accept(query.id, signed, now + maxAge + 1))
  assert.ok(!k.accept(query.id, signed, now - maxAge - 1))
  assert.ok(k.accept(query.id, signed, now))
  assert.ok(!k.accept(query.id, signed, now))
  assert.ok(!k.accept(query.id, authorize(generateKeyPairSync('ed25519').privateKey, query.id)))
  for (const s of [
    'https://example.test',
    'sample-cone',
    'file-' + 'a'.repeat(32),
    'abc;rm',
    '../abcdefghijk',
    'abcdefghijk?x=1',
  ])
    assert.throws(() => authorize(privateKey, s))
})

test('only network failures and human checks get one automatic fallback', () => {
  for (const s of [
    'ERROR: Sign in to confirm you’re not a bot.',
    "Sign in to confirm you're not a bot.",
    'Connection reset by peer',
    'HTTP Error 503',
  ])
    assert.ok(canRetryDownload(s))
  for (const s of [
    'Private video',
    'Sign in to confirm your age',
    'members-only',
    'Video unavailable',
    'Unknown error',
    'HTTP Error 429: Too many requests',
    'not available in your country',
    'copyright',
    'format is not available',
    'rate limited',
    'larger than max',
  ])
    assert.ok(!canRetryDownload(s))
  assert.ok(!canRetryDownload('private video: connection reset'))
  for (const f of boundedFormat(sourceLimit, true).split(/[+/]/)) assert.match(f, /\[protocol=https\]/)
})

test('worker rejects arbitrary clients, malformed requests and replays without launching yt-dlp', async (t) => {
  let calls = 0
  const peer = await serve(
    t,
    sourceWorker(
      local,
      auth(),
      async () => {
        calls++
        throw Error('private diagnostic')
      },
      free,
    ),
  )
  assert.equal(await checkSource(peer), true)
  const url = 'http://' + local + ':' + peer.port + '/v1/' + query.id
  const headers = { 'X-Interastra-Source': authorize(privateKey, query.id) }
  assert.equal((await fetch(url, { method: 'POST' })).status, 403)
  assert.equal((await fetch(url + '?proxy=localhost', { method: 'POST', headers })).status, 403)
  assert.equal((await fetch(url, { method: 'POST', headers, body: 'arbitrary command' })).status, 403)
  assert.equal((await fetch(url, { method: 'GET', headers })).status, 403)
  const bad = await fetch(url, { method: 'POST', headers })
  assert.equal(bad.status, 502)
  assert.equal(await bad.text(), '')
  assert.equal((await fetch(url, { method: 'POST', headers })).status, 403)
  assert.equal(calls, 1)
  const other = await serve(t, sourceWorker('100.64.0.2', auth(), undefined, free))
  assert.equal(await checkSource(other), false)
  assert.equal(readdirSync(scratch).length, 0)
})

test('the worker itself refuses simultaneous downloads and a thirteenth attempt, even after failures', async (t) => {
  let calls = 0
  let release!: () => void
  const gate = new Promise<void>((ok) => {
    release = ok
  })
  const peer = await serve(
    t,
    sourceWorker(
      local,
      auth(),
      async () => {
        if (++calls === 1) await gate
        throw Error('simulated failure')
      },
      free,
    ),
  )
  const attempt = async () => {
    const r = await fetch('http://' + local + ':' + peer.port + '/v1/' + query.id, {
      method: 'POST',
      headers: { 'X-Interastra-Source': authorize(privateKey, query.id) },
    })
    assert.equal(await r.text(), '')
    return r.status
  }
  const first = attempt()
  try {
    await until(() => calls === 1)
    assert.equal(await attempt(), 429)
    assert.ok(await checkSource(peer))
  } finally {
    release()
  }
  assert.equal(await first, 502)
  for (let i = 1; i < 12; i++) assert.equal(await attempt(), 502)
  assert.equal(await attempt(), 429)
  assert.ok(await checkSource(peer))
  assert.equal(calls, 12)
  assert.deepEqual(readdirSync(scratch), [])
})

test('Unix socket accepts only signed requests from the restricted listener', async (t) => {
  const server = sourceWorker(
    undefined,
    auth(),
    async () => {
      throw Error('no download')
    },
    free,
  )
  const socketPath = join(dir, 'worker.sock')
  server.listen(socketPath)
  await once(server, 'listening')
  t.after(() => {
    server.close()
    server.closeAllConnections()
  })
  function health(header: string) {
    return new Promise<number | undefined>((ok, fail) => {
      const req = httpRequest(
        {
          socketPath,
          method: 'POST',
          path: '/v1/health',
          headers: { 'Content-Length': '0', 'X-Interastra-Source': header },
        },
        (res) => {
          res.resume()
          ok(res.statusCode)
        },
      )
      req.once('error', fail)
      req.end()
    })
  }
  assert.equal(await health('invalid'), 403)
  const signed = authorize(privateKey, 'health')
  assert.equal(await health(signed), 204)
  assert.equal(await health(signed), 403)
  const tcp = await serve(t, sourceWorker(undefined, auth(), undefined, free))
  assert.equal(await checkSource(tcp), false)
})

test('direct and cached sources require no fallback even on a new generation', async () => {
  let fallback = 0
  const primary = new WebSources(source, () => {
    fallback++
    return undefined
  })
  const file = join(cache, 'yt-' + query.id + '.mp4')
  copyFileSync(demo, file)
  try {
    const r = await primary.acquire({ ...query, fresh: true }, silent, signal)
    assert.equal(r.file, file)
    assert.equal(fallback, 0)
    assert.equal(preparedMedia(query)?.signature, r.signature)
  } finally {
    rmSync(file)
  }
  const unsupported = new WebSources(
    {
      resolve: async () => {
        throw Error('private video')
      },
    },
    () => {
      fallback++
      return undefined
    },
  )
  await assert.rejects(unsupported.acquire(query, silent, signal), /private video/)
  await assert.rejects(
    unsupported.acquire({ ...query, id: 'file-' + 'a'.repeat(32) }, silent, signal),
    /Invalid/,
  )
  assert.equal(fallback, 0)
})

test('a shared signed fallback survives a cancellation and publishes one complete, reusable source', async (t) => {
  let hits = 0,
    reservations = 0,
    direct = 0
  const peer = await serve(
    t,
    sourceWorker(
      local,
      auth(),
      async (id, path) => {
        hits++
        assert.equal(id, query.id)
        await wait(55)
        const file = join(path, 'source.mp4')
        copyFileSync(demo, file)
        return file
      },
      free,
    ),
  )
  const manager = new WebSources(
    {
      resolve: async (input) => {
        direct++
        assert.deepEqual(input, {
          id: query.id,
          at: 0,
          duration: 0,
          intent: '',
          scope: 'prepare',
          fresh: false,
        })
        throw new SourceUnavailable('origin refused')
      },
    },
    () => {
      reservations++
      return peer
    },
  )
  const first = new AbortController()
  const stages: string[] = []
  const a = manager.acquire(query, silent, first.signal)
  const b = manager.acquire({ ...query, at: 2, intent: 'separate' }, (s) => stages.push(s), signal)
  await until(() => hits > 0)
  assert.equal(existsSync(fullSource(query.id)), false)
  first.abort()
  await assert.rejects(a, { name: 'AbortError' })
  const result = await b
  assert.equal(result.file, join(incoming, 'yt-' + query.id + '.mp4'))
  assert.ok(result.acquired)
  assert.ok(openingSamples(result))
  assert.ok(stages.some((s) => s.includes('100%')))
  assert.deepEqual([hits, reservations, direct], [1, 1, 1])
  assert.equal(manager.jobs.size, 0)
  assert.equal(statSync(result.file).mode & 0o777, 0o600)
  assert.equal(preparedMedia({ ...query, at: 2 })?.signature, result.signature)
  const cached = await new WebSources(source, () => {
    throw Error('worker should not run')
  }).acquire({ ...query, at: 2, fresh: true }, silent, signal)
  assert.equal(cached.signature, result.signature)
  assert.equal(cached.acquired, undefined)
  assert.deepEqual(readdirSync(scratch), [])
  rmSync(result.file)
})

test('last cancellation stops the worker, removes both temporary copies and does not poison a retry', async (t) => {
  let started = 0,
    aborted = false
  const peer = await serve(
    t,
    sourceWorker(
      local,
      auth(),
      async (_id, _dir, stop) => {
        started++
        return new Promise<string>((_resolve, reject) =>
          stop.addEventListener(
            'abort',
            () => {
              aborted = true
              reject(Error('cancelled'))
            },
            { once: true },
          ),
        )
      },
      free,
    ),
  )
  const manager = new WebSources(blocker, () => peer)
  const controller = new AbortController()
  const pending = manager.acquire(query, silent, controller.signal)
  await until(() => started > 0)
  controller.abort()
  await assert.rejects(pending, { name: 'AbortError' })
  await until(() => aborted && !readdirSync(scratch).length)
  assert.equal(manager.jobs.size, 0)
  assert.equal(manager.failed.size, 0)
  assert.equal(existsSync(fullSource(query.id)), false)
})

test('truncated, oversized, redirected, corrupt and undecodable results never enter the cache', async (t) => {
  const bytes = Buffer.from('invalid media')
  const sum = createHash('sha256').update(bytes).digest('hex')
  for (const mode of ['short', 'large', 'redirect', 'hash', 'decode', 'type']) {
    let count = 0
    const peer = await serve(
      t,
      createServer((_req, res) => {
        count++
        res.writeHead(mode === 'redirect' ? 302 : 200, {
          'Content-Length':
            mode === 'large' ? sourceLimit + 1 : mode === 'short' ? bytes.length + 1 : bytes.length,
          'Content-Type': mode === 'type' ? 'text/html' : 'video/mp4',
          'X-Source-SHA256': mode === 'hash' ? '0'.repeat(64) : sum,
          Location: 'http://localhost:1/',
        })
        res.end(bytes)
      }),
    )
    const manager = new WebSources(blocker, () => peer)
    await assert.rejects(manager.acquire(query, silent, signal))
    await assert.rejects(manager.acquire(query, silent, signal))
    assert.equal(count, 1)
    assert.equal(existsSync(fullSource(query.id)), false)
    assert.deepEqual(readdirSync(scratch), [])
  }
})

test('the private fallback stops on memory pressure or outage', async (t) => {
  let count = 0
  const peer = await serve(
    t,
    sourceWorker(
      local,
      auth(),
      async () => {
        count++
        return ''
      },
      () => true,
    ),
  )
  await assert.rejects(new WebSources(blocker, () => peer).acquire(query, silent, signal))
  assert.equal(count, 0)
  await assert.rejects(
    new WebSources(blocker, () => undefined).acquire(query, silent, signal),
    SourceUnavailable,
  )
  await assert.rejects(
    new WebSources(blocker, () => ({ ...peer, port: 1 })).acquire(query, silent, signal),
  )
  assert.deepEqual(readdirSync(scratch), [])
})

test('rolling download allowances survive reload and do not log IDs', () => {
  const record = join(dir, 'attempts.json')
  const base = Date.now(),
    hour = 3600000
  for (let i = 0; i < 50; i++) {
    assert.ok(
      reserveDownload((i % 12 < 6 ? 'a' : 'b').repeat(64), record, base + Math.floor(i / 12) * hour),
    )
    if (i === 5) assert.equal(reserveDownload('a'.repeat(64), record, base), false)
    if (i === 11) assert.equal(reserveDownload('c'.repeat(64), record, base), false)
  }
  assert.equal(reserveDownload('d'.repeat(64), record, base + 6 * hour), false)
  assert.ok(reserveDownload('d'.repeat(64), record, base + 24 * hour))
  assert.ok(!readFileSync(record, 'utf8').includes(query.id))
  writeFileSync(record, 'corrupt')
  assert.throws(() => reserveDownload('d'.repeat(64), record, base))
})

test('the media TTL starts at publication even if the download has an old modification time', async () => {
  const file = join(dir, 'original-with-remote-mtime')
  const path = fullSource(query.id)
  copyFileSync(demo, file)
  utimesSync(file, new Date(0), new Date(0))
  const before = Date.now()
  publishSource(file, path)
  try {
    assert.ok(statSync(path).mtimeMs >= before - 1)
    pruneSources()
    assert.ok(existsSync(path))
    utimesSync(path, new Date(), new Date(0))
    pruneSources()
    assert.ok(!existsSync(path), 'recent access cannot extend retention')
  } finally {
    rmSync(path, { force: true })
  }
})

test('acquired cache enforces age and size without evicting staged or in-use files', async () => {
  const staged = join(cache, 'yt-abcd1234567.mp4')
  const one = fullSource(query.id)
  const two = fullSource('a2345678910')
  const old = fullSource('b2345678910')
  const candidate = join(dir, 'pending')
  mkdirSync(incoming, { recursive: true, mode: 0o700 })
  settings.sourceCacheMB = 1
  try {
    const data = Buffer.alloc(700000)
    for (const f of [staged, one, two, old, candidate]) writeFileSync(f, data)
    utimesSync(old, new Date(0), new Date(0))
    await usingSource(query.id, async () => {
      pruneSources()
      assert.ok(existsSync(one))
      assert.ok(!existsSync(old) && !existsSync(two))
      assert.throws(() => publishSource(candidate, two))
      assert.ok(existsSync(candidate))
    })
    publishSource(candidate, two)
    assert.ok(existsSync(two) && !existsSync(one) && existsSync(staged))
  } finally {
    delete settings.sourceCacheMB
    for (const f of [staged, one, two, old, candidate]) rmSync(f, { force: true })
  }
})

test('different videos run one at a time and a cancelled waiter never reaches the worker', async (t) => {
  let concurrent = 0,
    peak = 0
  const ids: string[] = []
  let release!: () => void
  const waiting = new Promise<void>((ok) => {
    release = ok
  })
  const peer = await serve(
    t,
    sourceWorker(
      local,
      auth(),
      async (id, path) => {
        ids.push(id)
        peak = Math.max(peak, ++concurrent)
        if (ids.length === 1) await waiting
        const file = join(path, 'source.mp4')
        copyFileSync(demo, file)
        concurrent--
        return file
      },
      free,
    ),
  )
  const manager = new WebSources(blocker, () => peer)
  const second = { ...query, id: 'bbbbbbbbbb2' }
  const cancelled = { ...query, id: 'cccccccccc3' }
  const first = manager.acquire(query, silent, signal)
  await until(() => ids.length === 1)
  const stop = new AbortController()
  const mid = manager.acquire(cancelled, silent, stop.signal)
  const last = manager.acquire(second, silent, signal)
  await wait(10)
  stop.abort()
  await assert.rejects(mid, { name: 'AbortError' })
  release()
  await Promise.all([first, last])
  assert.deepEqual(ids, [query.id, second.id])
  assert.equal(peak, 1)
  for (const id of ids) rmSync(fullSource(id), { force: true })
})

test('operator disable marker takes effect between requests and private addresses stay server-side', () => {
  const path = mkdtempSync(join(dir, 'mount-'))
  process.env.INTERASTRA_SOURCE_DIR = path
  try {
    writeFileSync(join(path, 'address'), '100.64.1.2')
    writeFileSync(join(path, 'signing.pem'), privateKey.export({ type: 'pkcs8', format: 'pem' }), {
      mode: 0o600,
    })
    assert.equal(privateSource()?.address, '100.64.1.2')
    writeFileSync(join(path, 'disabled'), '')
    assert.equal(privateSource(), undefined)
    rmSync(join(path, 'disabled'))
    writeFileSync(join(path, 'address'), '127.0.0.1')
    assert.throws(() => privateSource())
  } finally {
    delete process.env.INTERASTRA_SOURCE_DIR
  }
})
