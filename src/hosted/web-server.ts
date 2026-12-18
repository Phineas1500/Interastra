import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { createReadStream, statSync } from 'node:fs'
import { join, resolve, extname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { z } from 'zod'
import { root, Problem } from '../companion/process.ts'
import { usingSource } from '../companion/source-cache.ts'
import { Scheduler } from '../companion/jobs.ts'
import { savedScenes } from '../companion/saved.ts'
import { request, savedRequest, time, type RequestData, type Status } from '../core/schema.ts'
import { sourceId, youtubeId, isLocal, referenceImage } from '../web/model.ts'
import { web } from './allowance.ts'
import { WebAccess, appOrigin, codePattern } from './web-access.ts'
import { Throttle } from './demo.ts'
import { demo, forVisitor } from './library.ts'
import { processLesson } from './lesson.ts'
import { apiStatus } from './openai.ts'
import { playbackRequest, playbackReply, releasePlayback } from './playback.ts'
import { pruneMedia } from './prune.ts'

// This origin is separate from the private and invitation builds. Every
// accepted operation has an explicit schema. Never accept a URL, upload,
// template, arbitrary model configuration or downstream request headers.
const siteRequest = z.discriminatedUnion('op', [
  z.strictObject({
    op: z.literal('lesson'),
    id: sourceId,
    at: time,
    duration: time.optional(),
    exact: z.boolean().optional(),
    fresh: z.boolean().optional(),
  }),
  z.strictObject({
    op: z.literal('edit'),
    entry: z.unknown(),
    intent: z.string().trim().min(1).max(400),
    elapsed: time,
  }),
])
const bodyWithCode = z.strictObject({ code: z.string().regex(codePattern) })
const routes = new Set([
  'connection',
  'start',
  'cancel',
  'poll',
  'read',
  'saved',
  'share',
  'view',
  'links',
  'revoke',
])
const extensionRoutes = new Set(['connection', 'start', 'poll', 'read', 'saved', 'cancel'])
const mime: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.zip': 'application/zip',
  '.png': 'image/png',
}
const staticName =
  /^\/(?:player\.html|index\.html|logo\.svg|social\.png|robots\.txt|Interastra-for-Chrome\.zip|(?:player|studio|font|asset)-[A-Z0-9]{8}\.(?:css|js|woff2))$/
export function staticResponse(dir: string, req: IncomingMessage, res: ServerResponse) {
  const path = req.url === '/' ? '/index.html' : req.url!
  if (!staticName.test(path)) return false
  const file = join(dir, path)
  const st = statSync(file, { throwIfNoEntry: false })
  if (!st?.isFile()) return false
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'; script-src 'self' https://www.youtube.com https://s.ytimg.com; frame-src https://www.youtube-nocookie.com https://www.youtube.com; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; connect-src 'self'; media-src blob:; object-src 'none'",
  )
  res.setHeader(
    'Cache-Control',
    /^\/(studio|font|asset)-/.test(path) ? 'public,max-age=31536000,immutable' : 'no-cache',
  )
  if (path.endsWith('.zip'))
    res.setHeader('Content-Disposition', 'attachment; filename="Interastra-for-Chrome.zip"')
  res.setHeader('Content-Type', mime[extname(file)])
  res.setHeader('Content-Length', st.size)
  res.writeHead(200)
  if (req.method === 'HEAD') res.end()
  else {
    const stream = createReadStream(file)
    stream.on('error', () => res.destroy())
    res.once('close', () => stream.destroy())
    stream.pipe(res)
  }
  return true
}
function buildRequest(raw: unknown, access: WebAccess, site: boolean): RequestData {
  if (!site) {
    const q = request.parse(raw)
    youtubeId.parse(q.id)
    return q
  }
  const q = siteRequest.parse(raw)
  if (q.op === 'edit') {
    const entry = access.verify(q.entry)
    return {
      scope: 'edit',
      scene: entry.state,
      at: entry.base.at,
      id: entry.base.id,
      intent: q.intent,
      elapsed: q.elapsed,
    }
  }
  const local = isLocal(q.id)
  if (local && (!q.duration || q.at >= q.duration))
    throw new Problem('Choose a moment inside your video.')
  return {
    scope: 'moment',
    intent: '',
    id: q.id,
    at: q.at,
    duration: local ? q.duration! : 0,
    exact: q.exact,
    fresh: q.fresh,
  }
}
function forWeb(status: Status, id: string, access: WebAccess) {
  const { result: r, ...state } = status
  if (!r) return state
  // Never forward the raw result. Only the requesting browser gets the
  // sampled JPEG alongside its signed, media-free experiment.
  const { calls = 0, totalMs = 0 } = r.metrics ?? {}
  if (r.patch) return { ...state, patch: r.patch, calls, totalMs }
  if (!r.scene || !r.total) throw new Problem('No verified experiment was returned.')
  const entry = access.issue({ id, at: r.at, duration: r.total, audio: !!r.nativeAudio, scene: r.scene })
  return {
    ...state,
    entry,
    reference: !isLocal(id) && referenceImage(r.frame) ? r.frame : undefined,
    calls,
    totalMs,
    fromCache: r.source === 'cached',
    limited: !!r.limitedPlayback,
    samples: r.videoReads?.reduce((n, s) => n + (s.frames ?? 0), 0) ?? 0,
  }
}
export function webService(extensionId: string, dir = '/site', run = processLesson) {
  if (!web || !demo || !/^[a-p]{32}$/.test(extensionId)) throw Error('Use an isolated web service.')
  const extension = 'chrome-extension://' + extensionId
  const access = new WebAccess(root)
  const gate = new Throttle()
  const leased: typeof processLesson = (req, signal, stage) =>
    usingSource(req.id, () => run(req, signal, stage))
  const queues = [new Scheduler(leased), new Scheduler(leased)]
  const timer = setInterval(() => {
    for (const q of queues) q.sweep()
    if (!queues.some((q) => q.active || q.comparing)) pruneMedia()
    access.prune()
  }, 30000).unref()
  const server = createServer(
    { requestTimeout: 25000, headersTimeout: 10000, maxHeaderSize: 8192 },
    async (req, res) => {
      res.setHeader('X-Content-Type-Options', 'nosniff')
      res.setHeader('X-Frame-Options', 'DENY')
      res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin')
      res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=(), usb=()')
      res.setHeader('Cache-Control', 'no-store')
      res.setHeader('Content-Type', 'application/json')
      res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'")
      const reply = (value: unknown, status = 200) => res.writeHead(status).end(JSON.stringify(value))
      const reject = () => reply({ error: 'Reconnect to Interastra and try again.' }, 403)
      const slow = () => reply({ error: 'Please wait a minute before trying again.' }, 429)
      try {
        if (req.method === 'GET' || req.method === 'HEAD') {
          if (req.url === '/health') return res.writeHead(204).end()
          if (staticResponse(dir, req, res)) return
          return reply({ error: 'Not found.' }, 404)
        }
        const op = req.url?.match(/^\/api\/([a-z]+)$/)?.[1]
        const site = req.headers.origin === appOrigin
        if (
          req.method !== 'POST' ||
          !op ||
          !routes.has(op) ||
          req.headers['content-type'] !== 'application/json'
        )
          return reject()
        if (!site && (req.headers.origin !== extension || !extensionRoutes.has(op))) return reject()
        const network = access.network(String(req.headers['x-interastra-network'] ?? ''))
        if (!gate.allow('total' + network, 1000)) return slow()
        const session = site
          ? access.session(req.headers.cookie, op === 'connection' || op === 'view')
          : { owner: access.extension(req.headers['x-interastra-device']), cookie: undefined }
        if (!session) return reject()
        if (session.cookie) res.setHeader('Set-Cookie', session.cookie)
        const owner = session.owner
        if (
          op === 'start' &&
          (!gate.allow('generate:' + network, 16) || !gate.allow('generate:' + owner, 6))
        )
          return slow()
        if (['share', 'revoke', 'view', 'links'].includes(op) && !gate.allow('links:' + network, 60))
          return slow()
        if (['connection', 'saved'].includes(op) && !gate.allow('library:' + network, 160)) return slow()
        const limit = op === 'read' ? 6200000 : 64000
        const chunks: Buffer[] = []
        let length = 0
        for await (const chunk of req) {
          length += chunk.length
          if (length > limit) return reply({ error: 'Request too large.' }, 413)
          chunks.push(chunk)
        }
        const raw = JSON.parse(Buffer.concat(chunks).toString())
        return await forVisitor(
          owner,
          async () => {
            if (op === 'connection') return reply(apiStatus())
            if (op === 'view') return reply({ entry: access.open(bodyWithCode.parse(raw).code) })
            if (op === 'share') return reply(access.share(owner, raw))
            if (op === 'links') return reply({ links: access.links(owner) })
            if (op === 'revoke')
              return reply({ removed: access.revoke(owner, bodyWithCode.parse(raw).code) })
            if (op === 'saved') {
              if (site) return reject()
              const data = savedRequest.parse(raw)
              youtubeId.parse(data.id)
              const stop = new AbortController()
              res.on('close', () => stop.abort())
              const q = queues[0]
              const compare = data.op === 'offer' && !q.comparing
              if (compare) q.comparing = true
              try {
                return reply(await savedScenes(data, stop.signal, compare))
              } finally {
                if (compare) q.comparing = false
              }
            }
            if (op === 'start') {
              const data = buildRequest(raw, access, site)
              const limit = site ? 1 : 2
              const active = queues
                .flatMap((q) => [...q.all.values()])
                .filter((w) => w.status.state === 'working')
              if (
                active.filter((w) => w.owner === owner).length >= limit ||
                active.filter((w) => w.origin?.network === network).length >= 3
              )
                return reply({ error: 'Finish or cancel your current experiment first.' }, 429)
              const q = queues.reduce((a, b) => (a.all.size <= b.all.size ? a : b))
              if (q.all.size >= 5 || q.leases.size >= 64)
                return reply({ error: 'All experiments are busy. Please try again shortly.' }, 429)
              const status = q.start(data)
              return reply(site ? forWeb(status, data.id, access) : status)
            }
            const job = z.uuid().parse(raw?.job)
            const q = queues.find((q) => q.leases.has(job))
            const work = q?.leases.get(job)
            if (!q || !work || work.owner !== owner || work.origin?.site !== site) return reject()
            const signal = work.controller.signal
            if (op === 'cancel') {
              releasePlayback(signal, job)
              q.cancel(job)
              return reply({})
            }
            if (op === 'poll') {
              const status = q.get(job)
              return reply({
                ...(site ? forWeb(status, work.req.id, access) : status),
                read: playbackRequest(signal, job),
              })
            }
            if (
              op === 'read' &&
              (!site || isLocal(work.req.id)) &&
              playbackReply(signal, job, raw.ticket, raw.result)
            ) {
              await new Promise<void>((done) => setImmediate(done))
              return reply({ read: playbackRequest(signal, job) })
            }
            return reject()
          },
          { site, network },
        )
      } catch (e) {
        if (res.headersSent) return res.destroy()
        if (e instanceof Problem) return reply({ error: e.message }, 400)
        return reply({ error: 'Invalid request. Check the video or experiment.' }, 400)
      }
    },
  )
  server.on('close', () => {
    clearInterval(timer)
    access.close()
  })
  return server
}
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  webService(process.env.INTERASTRA_ID ?? '').listen(47631, '0.0.0.0', () =>
    console.log('Interastra web ready'),
  )
}
