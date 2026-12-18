import { createServer, type IncomingHttpHeaders } from 'node:http'
import { readdirSync, rmdirSync, rmSync, statSync } from 'node:fs'
import { matches, sha, site, Throttle } from './demo.ts'
import { demo, forVisitor, exampleLink, pruneExamples } from './library.ts'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { resolve } from 'node:path'
import { request, savedRequest } from '../core/schema.ts'
import { Problem, cache, hosted, settings, scratch } from '../companion/process.ts'
import { freshFile } from '../companion/media.ts'
import { Scheduler } from '../companion/jobs.ts'
import { savedScenes } from '../companion/saved.ts'
import { processLesson } from './lesson.ts'
import { apiStatus } from './openai.ts'
import { playbackRequest, playbackReply, releasePlayback } from './playback.ts'

export function trusted(h: IncomingHttpHeaders, id: string, hash: string) {
  return (
    /^[a-p]{32}$/.test(id) && h.origin === 'chrome-extension://' + id && matches(h['x-interastra'], hash)
  )
}
const allowed = /^(?!sample-cone$)[\w-]{11}$/
export function service(id: string, hash: string, queue = new Scheduler(processLesson)) {
  if (!hosted || !/^[a-p]{32}$/.test(id) || !/^[a-f0-9]{64}$/.test(hash))
    throw Error('The private extension pairing is missing.')
  const bursts = new Throttle()
  const server = createServer(
    { requestTimeout: 15000, headersTimeout: 10000, maxHeaderSize: 8192 },
    async (req, res) => {
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Content-Type', 'application/json')
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
      const reply = (data: unknown, status = 200) => res.writeHead(status).end(JSON.stringify(data))
      const denied = () =>
        reply(
          {
            error: demo
              ? 'Demo access unavailable. Install the current extension from your invitation.'
              : 'This private extension is not paired with this server.',
          },
          403,
        )
      const invalid = () => reply({ error: 'Invalid request.' }, 400)
      if (req.method === 'GET' && req.url === '/health') return res.writeHead(204).end()
      const network = demo ? sha(String(req.headers['x-interastra-network'] ?? 'local')) : ''
      const slow = () => reply({ error: 'Please wait a minute before trying again.' }, 429)
      if (
        demo &&
        (!bursts.allow('all:' + network, 1200) ||
          (req.url === '/download' && !bursts.allow('downloads:' + network, 32)))
      )
        return slow()
      if (site(req, res)) return
      if (req.method !== 'POST' || !trusted(req.headers, id, hash)) return denied()
      const client = req.headers['x-interastra-device']
      if (demo && (typeof client !== 'string' || !/^[a-f0-9]{64}$/.test(client))) return denied()
      const owner = demo ? sha(String(client)) : undefined
      if (
        owner &&
        req.url === '/start' &&
        (!bursts.allow('start:' + network, 48) || !bursts.allow('device:' + owner, 12))
      )
        return slow()
      if (owner && req.url === '/saved' && !bursts.allow('saved:' + network, 240)) return slow()
      if (req.headers['content-type'] !== 'application/json') return invalid()
      try {
        const chunks: Buffer[] = []
        let bytes = 0
        for await (const chunk of req) {
          bytes += chunk.length
          if (bytes > (req.url === '/read' ? 6200000 : 64000))
            return reply({ error: 'Request too large.' }, 413)
          chunks.push(chunk)
        }
        const data = JSON.parse(Buffer.concat(chunks).toString())
        return await forVisitor(
          owner,
          async () => {
            if (req.url === '/connection') return reply({ ...apiStatus(), example: exampleLink() })
            if (req.url === '/saved') {
              const q = savedRequest.safeParse(data)
              if (!q.success || !allowed.test(q.data.id)) return invalid()
              const ac = new AbortController()
              res.on('close', () => ac.abort())
              const compare = q.data.op === 'offer' && !queue.comparing
              if (compare) queue.comparing = true
              try {
                return reply(await savedScenes(q.data, ac.signal, compare))
              } finally {
                if (compare) queue.comparing = false
              }
            }
            if (req.url === '/start') {
              const q = request.safeParse(data)
              if (!q.success || !allowed.test(q.data.id)) return invalid()
              if (
                owner &&
                [...queue.leases.values()].filter(
                  (w) => w.owner === owner && w.status.state === 'working',
                ).length >= 2
              )
                return reply({ error: 'Finish an active experiment or pause preparation first.' }, 429)
              if (queue.leases.size >= 24 || queue.all.size >= 6)
                return reply({ error: 'Too many jobs. Finish or cancel a request first.' }, 429)
              return reply(queue.start(q.data))
            }
            if (typeof data?.job === 'string' && data.job.length === 36) {
              const work = queue.leases.get(data.job)
              if (owner && work?.owner !== owner) return denied()
              const signal = work?.controller.signal
              if (req.url === '/poll')
                return reply({
                  ...queue.get(data.job),
                  read: signal && playbackRequest(signal, data.job),
                })
              if (req.url === '/read') {
                if (!signal || !playbackReply(signal, data.job, data.ticket, data.result))
                  return invalid()
                // The next sample is often ready in the same turn. Hand it
                // back on this response, still bound to this exact lease.
                // Older clients can ignore it and poll again as before.
                await new Promise<void>((resolve) => setImmediate(resolve))
                return reply({ read: playbackRequest(signal, data.job) })
              }
              if (req.url === '/cancel') {
                if (signal) releasePlayback(signal, data.job)
                queue.cancel(data.job)
                return reply({})
              }
            }
            return denied()
          },
          { network },
        )
      } catch (e) {
        return e instanceof Problem ? reply({ error: e.message }, 400) : invalid()
      }
    },
  )
  function prune() {
    queue.sweep()
    if (queue.active || queue.comparing) return
    pruneExamples()
    let size = 0
    const profiles: string[] = []
    const files = readdirSync(cache, { withFileTypes: true }).flatMap((entry) => {
      const dir = join(cache, entry.name)
      if (entry.isFile()) return [dir]
      if (!demo || !entry.isDirectory() || !/^profile-[a-f0-9]{64}$/.test(entry.name)) return []
      profiles.push(dir)
      return readdirSync(dir).map((n) => join(dir, n))
    })
    for (const item of files
      .map((file) => ({ file, st: statSync(file) }))
      .sort((a, b) => b.st.mtimeMs - a.st.mtimeMs)) {
      if (!item.st.isFile()) continue
      if (!freshFile(item.file) || size + item.st.size > (settings.cacheMB ?? 1600) * 1048576)
        rmSync(item.file, { force: true })
      else size += item.st.size
    }
    for (const path of profiles) if (!readdirSync(path).length) rmdirSync(path)
    for (const n of readdirSync(scratch)) {
      if (!/^run-[\w-]{6}$/.test(n)) continue
      const p = join(scratch, n)
      if (Date.now() - statSync(p).mtimeMs > 3600000) rmSync(p, { recursive: true, force: true })
    }
  }
  const timer = setInterval(prune, 30000).unref()
  server.on('close', () => clearInterval(timer))
  return server
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const server = service(process.env.INTERASTRA_ID ?? '', process.env.INTERASTRA_HASH ?? '')
  server.listen(47631, '0.0.0.0', () =>
    console.log(demo ? 'Demo service ready' : 'Private Astra service ready'),
  )
}
