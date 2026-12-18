import { createHash, timingSafeEqual } from 'node:crypto'
import { createReadStream, statSync } from 'node:fs'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { join } from 'node:path'
import { demo } from './library.ts'

export const sha = (s: string) => createHash('sha256').update(s).digest('hex')
export function matches(token: unknown, hash: string) {
  return (
    typeof token === 'string' &&
    /^[a-f0-9]{64}$/.test(token) &&
    /^[a-f0-9]{64}$/.test(hash) &&
    timingSafeEqual(createHash('sha256').update(token).digest(), Buffer.from(hash, 'hex'))
  )
}

// A bounded, process-local burst allowance for the public route. The hard
// spending limits live in the persistent ledger, independent of IP and restarts.
export class Throttle {
  windows = new Map<string, { end: number; count: number }>()
  allow(key: string, maximum: number, now = Date.now()) {
    let w = this.windows.get(key)
    if (!w || w.end <= now) {
      if (this.windows.size >= 4096) {
        for (const [k, item] of this.windows) if (item.end <= now) this.windows.delete(k)
        if (this.windows.size >= 4096) return false
      }
      w = { end: now + 60000, count: 0 }
      this.windows.set(key, w)
    }
    return ++w.count <= maximum
  }
}
const siteFiles = new Map([
  ['/', ['index.html', 'text/html; charset=utf-8']],
  ['/install.js', ['install.js', 'text/javascript; charset=utf-8']],
  ['/install.css', ['install.css', 'text/css; charset=utf-8']],
  ['/logo.svg', ['logo.svg', 'image/svg+xml']],
  ['/text.woff2', ['text.woff2', 'font/woff2']],
  ['/title.woff2', ['title.woff2', 'font/woff2']],
  ['/download', ['Interastra.zip', 'application/zip']],
])
export function site(req: IncomingMessage, res: ServerResponse) {
  if (!demo) return false
  const path = req.url ?? ''
  const file = siteFiles.get(path)
  if (!file) return false
  const download = path === '/download'
  res.setHeader('X-Robots-Tag', 'noindex, nofollow')
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()')
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; img-src 'self'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'",
  )
  if (
    download
      ? req.method !== 'POST' ||
        req.headers.origin !== process.env.INTERASTRA_SITE ||
        !matches(req.headers['x-interastra-invite'], process.env.INTERASTRA_INVITE_HASH ?? '')
      : !['GET', 'HEAD'].includes(req.method ?? '')
  ) {
    res.writeHead(403).end()
    return true
  }
  const name = join('/site', file[0])
  const stat = statSync(name, { throwIfNoEntry: false })
  if (!stat?.isFile()) {
    res.writeHead(404).end()
    return true
  }
  if (download) res.setHeader('Content-Disposition', 'attachment; filename="Interastra.zip"')
  res.setHeader('Content-Length', stat.size)
  res.setHeader('Content-Type', file[1])
  res.writeHead(200)
  if (req.method === 'HEAD') res.end()
  else {
    const stream = createReadStream(name)
    stream.on('error', () => res.destroy())
    res.once('close', () => stream.destroy())
    stream.pipe(res)
  }
  return true
}
