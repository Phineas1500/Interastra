import { createHash } from 'node:crypto'
import { createReadStream, readFileSync, readdirSync, statSync } from 'node:fs'
import { createServer } from 'node:http'
import { resolve } from 'node:path'
import { pipeline } from 'node:stream/promises'
import { fileURLToPath } from 'node:url'
import { fetchYouTube } from '../companion/youtube.ts'
import { clean, hosted, temp } from '../companion/process.ts'
import { SourceAuth, sourceLimit, verificationKey } from './protocol.ts'

type FetchFile = (id: string, dir: string, signal: AbortSignal) => Promise<string>
const fetchFile: FetchFile = (id, dir, signal) => fetchYouTube(id, dir, signal, undefined, true)

// The Pi kernel may lack a memory controller. Docker gives this process a
// private PID namespace. Stop its child group if the job starts exhausting RAM.
export function overMemory() {
  let rss = 0
  for (const pid of readdirSync('/proc')) {
    if (!/^\d+$/.test(pid)) continue
    try {
      rss += Number(readFileSync('/proc/' + pid + '/status', 'utf8').match(/^VmRSS:\s+(\d+)/m)?.[1] ?? 0)
    } catch {
      /* A child exited between readdir and readFile. */
    }
  }
  const free = readFileSync('/proc/meminfo', 'utf8').match(/^MemAvailable:\s+(\d+)/m)
  return rss > 1024 * 1024 || !!(free && Number(free[1]) < 768 * 1024)
}

export function sourceWorker(
  peer: string | undefined,
  auth: SourceAuth,
  fetch: FetchFile = fetchFile,
  pressure = overMemory,
) {
  let active = false
  const jobs: number[] = []
  const server = createServer(
    { maxHeaderSize: 2048, headersTimeout: 5000, requestTimeout: 6000, keepAliveTimeout: 1000 },
    async (req, res) => {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Connection', 'close')
      const finish = (code: number) => {
        res.writeHead(code, { 'Content-Length': 0 })
        res.end()
      }
      const id = req.url?.match(/^\/v1\/(health|[\w-]{11})$/)?.[1]
      const signature = req.headers['x-interastra-source']
      if (
        req.socket.remoteAddress !== peer ||
        req.method !== 'POST' ||
        !id ||
        req.headers['transfer-encoding'] !== undefined ||
        req.headers['content-length'] !== '0' ||
        typeof signature !== 'string' ||
        !auth.accept(id, signature)
      )
        return finish(403)
      if (id === 'health') return finish(204)
      const now = Date.now()
      while (jobs.length && now - jobs[0] >= 3600000) jobs.shift()
      if (active || jobs.length >= 12) return finish(429)
      jobs.push(now)
      active = true
      let dir: string | undefined
      const controller = new AbortController()
      const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(208000)])
      res.once('close', () => {
        if (!res.writableFinished) controller.abort()
      })
      const check = () => {
        try {
          if (pressure()) controller.abort()
        } catch {
          controller.abort()
        }
      }
      const watch = setInterval(check, 700)
      try {
        check()
        signal.throwIfAborted()
        dir = temp()
        const file = await fetch(id, dir, signal)
        signal.throwIfAborted()
        const st = statSync(file)
        if (!st.isFile() || !st.size || st.size > sourceLimit) throw Error('Invalid size')
        const hash = createHash('sha256')
        for await (const chunk of createReadStream(file, { signal })) hash.update(chunk)
        signal.throwIfAborted()
        res.writeHead(200, {
          'Content-Type': 'video/mp4',
          'Content-Length': st.size,
          'X-Source-SHA256': hash.digest('hex'),
        })
        await pipeline(createReadStream(file), res, { signal })
      } catch {
        if (res.headersSent) res.destroy()
        else if (!res.destroyed) finish(502)
      } finally {
        clearInterval(watch)
        if (dir) clean(dir)
        active = false
      }
    },
  )
  server.maxConnections = 8
  server.maxRequestsPerSocket = 1
  return server
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (!hosted || process.env.INTERASTRA_HOME !== '/tmp/worker' || process.getuid?.() === 0)
    throw Error('Use the isolated source container.')
  const auth = new SourceAuth(verificationKey(readFileSync('/run/verify.pub')))
  // Only the restricted Tailscale listener can open the owner-only socket.
  process.umask(0o077)
  sourceWorker(undefined, auth).listen('/run/interastra-source/worker.sock', () =>
    console.log('Interastra source ready'),
  )
}
