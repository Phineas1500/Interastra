import { createServer, type IncomingMessage, type ServerResponse } from 'node:http'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { randomUUID, timingSafeEqual } from 'node:crypto'
import { statSync, createReadStream, readdirSync, rmSync, createWriteStream, renameSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { Transform } from 'node:stream'
import { identity } from './identity.ts'
import { Scheduler } from './jobs.ts'
import { cache, save, settings, Problem, temp, clean, exists, competition } from './process.ts'
import { request, savedRequest, snapshot } from '../core/schema.ts'
import { savedScenes, saveLesson } from './saved.ts'
import { maxBytes, probe, freshFile, preparedMedia } from './media.ts'
import { codexConnected, pausedFile } from './astra.ts'
import { accounts } from './chatgpt.ts'
import { accountRequest } from '../core/account.ts'
import { signingIn, signInWithCodex } from './signin.ts'
const pair = identity(),
  queue = new Scheduler()
const ext = 'chrome-extension://' + pair.id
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
  '/chatgpt-button-black-21.svg': 'image/svg+xml',
  '/hanken-grotesk-latin-wght-normal.woff2': 'font/woff2',
  '/funnel-display-latin-wght-normal.woff2': 'font/woff2',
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
  const address = '127.0.0.1:' + req.socket.localPort
  const local = 'http://' + address
  const h = req.headers,
    u = (req.url || '').split('?')[0]
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'",
  )
  res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('Cache-Control', 'no-store')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin')
  const fail = (status: number, msg = 'Request denied') =>
    res.writeHead(status, { 'Content-Type': 'application/json' }).end(JSON.stringify({ error: msg }))
  const ok = (data: unknown) =>
    res.writeHead(200, { 'Content-Type': 'application/json' }).end(JSON.stringify(data))
  try {
    if (h.host !== address) return fail(403)
    if (req.method === 'GET') {
      if (u === '/account') return serve(req, res, resolve('dist/player/index.html'), assets['/'])
      if (u === '/auth/launch') {
        const link = new URL(req.url!, local)
        let launch
        try {
          launch = accounts.launch(link.searchParams.get('ticket') || '')
        } catch {
          return res.writeHead(303, { Location: '/account?outcome=failed' }).end()
        }
        const { target, binding } = launch
        res.setHeader(
          'Set-Cookie',
          'ia-login=' + binding + '; HttpOnly; SameSite=Lax; Max-Age=600; Path=/auth/callback',
        )
        return res.writeHead(303, { Location: target }).end()
      }
      if (u === '/auth/callback') {
        // Neither the code nor the provider's error message reaches app JS.
        const binding = h.cookie?.match(/(?:^|;\s*)ia-login=([A-Za-z0-9_-]{43})(?:;|$)/)?.[1]
        let outcome = 'failed'
        try {
          outcome =
            queue.active || queue.comparing
              ? 'busy'
              : await accounts.callback(new URL(req.url!, local).searchParams, binding)
        } catch {
          /* Generic, credential-free recovery page. */
        }
        if (outcome === 'connected' || outcome === 'permission' || outcome === 'declined')
          res.setHeader('Set-Cookie', 'ia-login=; HttpOnly; SameSite=Lax; Max-Age=0; Path=/auth/callback')
        return res.writeHead(303, { Location: '/account?outcome=' + outcome }).end()
      }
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
    if (u === '/import-lesson' && trusted && !competition) return ok(await saveLesson(data))
    if (u === '/prepared-lesson' && trusted && !competition) {
      const q = snapshot.parse(data)
      if (!/^[\w-]{11}$/.test(q.id) || q.scope !== 'prepare' || !q.duration) return fail(400)
      const media = preparedMedia(q)
      // Never put custom source paths, signed URLs or arbitrary input in a deep link.
      if (
        !media ||
        media.offset ||
        Math.abs(media.duration - q.duration) > 1 ||
        media.file !== join(cache, 'yt-' + q.id + '.mp4')
      )
        return fail(
          400,
          'No complete YouTube download is ready. You can still attach your own authorized MP4.',
        )
      if (!media.audio) return fail(400, 'The prepared video has no audio track.')
      if (statSync(media.file).size > 512 * 1024 * 1024)
        return fail(400, 'This video is too large for a single attachment.')
      return ok({ path: media.file })
    }
    if (u === '/connection') {
      const native = accounts.usesCodex && (await codexConnected())
      return ok({ connection: accounts.connection(native), paused: exists(pausedFile) })
    }
    if (u === '/account') {
      // Only the local top-level player can manage or name accounts. Even
      // a paired extension can only open this page or read /connection.
      if (!demo) return fail(403)
      const parsed = accountRequest.safeParse(data)
      if (!parsed.success) return fail(400, 'Unknown account action.')
      const q = parsed.data
      const checkIdle = () => {
        if (queue.active || queue.comparing || accounts.changing)
          throw new Problem('Finish or cancel the current request before changing accounts.')
      }
      let unconfirmed = false
      if (competition) {
        if (q.action === 'begin') {
          checkIdle()
          if (q.profile || q.consent || !accounts.usesCodex)
            return fail(400, 'Use the Codex connection on this Mac.')
          await signInWithCodex()
        } else if (q.action === 'resume') {
          checkIdle()
          rmSync(pausedFile, { force: true })
        } else if (q.action !== 'read') return fail(403)
        const connected = accounts.usesCodex && (await codexConnected())
        return ok({
          competition: true,
          profiles: [],
          connection: connected ? 'codex' : 'signed-out',
          codex: connected,
          paused: exists(pausedFile),
          welcome: false,
        })
      }
      if (q.action === 'begin') {
        checkIdle()
        return ok(accounts.begin(q.profile, q.consent, req.socket.localPort))
      }
      if (q.action === 'select') {
        if (q.profile === 'codex' && !(await codexConnected()))
          return fail(400, 'Codex is signed out. Continue with ChatGPT.')
        checkIdle()
        accounts.select(q.profile)
      }
      if (q.action === 'signout') {
        checkIdle()
        unconfirmed = !(await accounts.signout(q.profile))
      }
      if (q.action === 'welcome') accounts.welcome()
      if (q.action === 'resume') {
        checkIdle()
        rmSync(pausedFile, { force: true })
      }
      return ok({ ...accounts.summary(await codexConnected(), exists(pausedFile)), unconfirmed })
    }
    if (u === '/status')
      return ok({
        competition,
        paused: exists(pausedFile),
        limit: settings.budget ?? 48,
        busy: !!queue.active || queue.comparing || !!uploads,
      })
    if (u === '/saved') {
      const lookup = savedRequest.safeParse(data)
      if (!lookup.success) return fail(400, 'Invalid saved scene request.')
      const ac = new AbortController()
      res.on('close', () => ac.abort())
      const compare = lookup.data.op === 'offer' && !queue.comparing
      if (compare) queue.comparing = true
      try {
        return ok(await savedScenes(lookup.data, ac.signal, compare))
      } finally {
        if (compare) queue.comparing = false
      }
    }
    if (u === '/clear') {
      if (queue.active || queue.comparing || uploads)
        return fail(409, 'Finish active jobs before clearing.')
      prune(true)
      return ok({ cleared: true })
    }
    if (u === '/start') {
      if (accounts.changing || signingIn())
        return fail(409, 'ChatGPT is updating the connection. Retry in a moment.')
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
if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url))
  server.listen(47631, '127.0.0.1', () => console.log('Interastra ready at http://127.0.0.1:47631'))
