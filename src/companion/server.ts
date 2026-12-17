import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { join, resolve } from 'node:path'
import { randomUUID, timingSafeEqual } from 'node:crypto'
import { statSync, createReadStream, readdirSync, rmSync, createWriteStream, renameSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import { identity } from './identity.ts'
import { Scheduler } from './jobs.ts'
import { cache, save, settings, Problem, temp, clean, exists } from './process.ts'
import { request } from '../core/schema.ts'
import { maxBytes, probe, freshFile } from './media.ts'
import { pausedFile } from './astra.ts'
const pair = identity(),
  queue = new Scheduler()
const address = '127.0.0.1:47631'
const ext = 'chrome-extension://' + pair.id,
  local = 'http://' + address
function prune(clear = false) {
  if (queue.active || queue.comparing) return
  let size = 0
  for (const { file, stat } of readdirSync(cache)
    .map((n) => ({ file: join(cache, n), stat: statSync(join(cache, n)) }))
    .sort((a, b) => b.stat.mtimeMs - a.stat.mtimeMs)) {
    if (clear || !freshFile(file) || size + stat.size > (settings.cacheMB || 1200) * 1048576)
      rmSync(file, { force: true })
    else size += stat.size
  }
}
const assets: Record<string, string> = {
  '/': 'text/html',
  '/app.js': 'text/javascript',
  '/app.css': 'text/css',
  '/logo.svg': 'image/svg+xml',
}
function serve(req: IncomingMessage, res: ServerResponse, file: string, type: string) {
  if (!exists(file)) return res.writeHead(404).end()
  const size = statSync(file).size
  const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '')
  const start = range ? Number(range[1]) : 0,
    end = range?.[2] ? Math.min(+range[2], size - 1) : size - 1
  if (start > end) return res.writeHead(416).end()
  if (range) res.setHeader('Content-Range', 'bytes ' + start + '-' + end + '/' + size)
  res.writeHead(range ? 206 : 200, {
    'Content-Type': type,
    'Accept-Ranges': 'bytes',
    'Content-Length': end - start + 1,
  })
  const stream = createReadStream(file, { start, end })
  res.on('close', () => stream.destroy())
  stream.pipe(res)
}
let uploads = 0
async function upload(req: IncomingMessage) {
  if (uploads || !req.headers['content-length'] || Number(req.headers['content-length']) > maxBytes)
    throw new Problem('Choose a smaller file or wait for the current upload.')
  const cwd = temp(),
    path = join(cwd, 'video')
  uploads++
  try {
    let total = 0
    await pipeline(
      req,
      new Transform({
        transform(chunk, _, cb) {
          total += chunk.length
          cb(total > maxBytes ? new Error() : null, chunk)
        },
      }),
      createWriteStream(path, { mode: 0o600 }),
    )
    const meta = await probe(path)
    const id = 'file-' + randomUUID().replaceAll('-', '')
    renameSync(path, join(cache, id))
    const remember = req.headers['x-interastra-remember']
    if (typeof remember === 'string' && /^[a-zA-Z0-9_-]{11}$/.test(remember))
      save(join(cache, 'link-' + remember + '.json'), { file: id, offset: 0 })
    return { id, duration: meta.duration }
  } finally {
    uploads--
    clean(cwd)
  }
}
export const server = createServer(async (req, res) => {
  const h = req.headers,
    u = (req.url || '').split('?')[0]
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  )
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  const fail = (status: number, msg = 'Request denied') =>
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: msg }))
  const ok = (data: unknown) =>
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
  try {
    if (h.host !== address) return fail(403)
    if (req.method === 'GET') {
      if (Object.hasOwn(assets, u))
        return serve(req, res, resolve('dist/player', u === '/' ? 'index.html' : u.slice(1)), assets[u])
      const match = /^\/lesson\/(sample-(?:cone|orbit|network)|file-[a-f0-9]{32})$/.exec(u)
      if (match && h['sec-fetch-site'] === 'same-origin')
        return serve(
          req,
          res,
          match[1].startsWith('sample-')
            ? resolve('samples/' + match[1].slice(7) + '.mp4')
            : join(cache, match[1]),
          'video/mp4',
        )
      return fail(404)
    }
    const token = String(h['x-interastra'] || '')
    const demo = h.origin === local && h['sec-fetch-site'] === 'same-origin' && token === 'player'
    const trusted =
      h.origin === ext &&
      /^[a-f0-9]{64}$/.test(token) &&
      timingSafeEqual(Buffer.from(token), Buffer.from(pair.token))
    if (req.method !== 'POST' || (!demo && !trusted)) return fail(403)
    if (u === '/upload') return ok(await upload(req))
    if (h['content-type'] !== 'application/json') return fail(400)
    let raw = ''
    for await (const chunk of req) {
      raw += chunk
      if (raw.length > 64000) return fail(413)
    }
    const data = JSON.parse(raw)
    if (u === '/status') return ok({ paused: exists(pausedFile), limit: settings.budget ?? 48 })
    if (u === '/clear') {
      if (queue.active || queue.comparing || uploads)
        return fail(409, 'Finish active jobs before clearing.')
      prune(true)
      return ok({ cleared: true })
    }
    if (u === '/start') {
      if (queue.leases.size > 60) return fail(429, 'Too many jobs.')
      const parsed = request.safeParse(data)
      if (!parsed.success) return fail(400, 'Invalid request. Refresh the video and retry.')
      return ok(queue.start(parsed.data))
    }
    if (typeof data.job === 'string' && u === '/poll') return ok(queue.get(data.job))
    if (typeof data.job === 'string' && u === '/cancel') {
      queue.cancel(data.job)
      return ok({})
    }
    return fail(404)
  } catch (e) {
    return fail(400, e instanceof Problem ? e.message : 'Check the request and try again.')
  }
})
prune()
setInterval(() => {
  queue.sweep()
  prune()
}, 60000).unref()
server.listen(47631, '127.0.0.1', () => console.log('Interastra ready at ' + local))
