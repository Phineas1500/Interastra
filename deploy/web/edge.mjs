// Only the public application can use the browser cookie. Playback runs on a
// separate origin. The extension identifies an isolated installation without
// a reusable invitation, key, or shared bearer token.
const site = 'https://interastra.dev'
const player = 'https://player.interastra.dev'
const extension = new Set(['connection', 'start', 'poll', 'cancel', 'read', 'saved'])
const browser = new Set([
  'connection',
  'start',
  'poll',
  'cancel',
  'read',
  'links',
  'share',
  'view',
  'revoke',
])
const error = (status, message) =>
  Response.json(
    { error: message },
    { status, headers: { 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' } },
  )
const offline = () =>
  error(503, 'Live requests are temporarily unavailable. Examples and saved experiments still work.')
const pagePolicy =
  "default-src 'none'; script-src 'self'; style-src 'self' 'unsafe-inline'; font-src 'self'; img-src 'self' data:; media-src blob:; connect-src 'self'; frame-src https://player.interastra.dev; frame-ancestors 'none'; form-action 'none'; base-uri 'none'; object-src 'none'"
const videoPolicy =
  "default-src 'none'; script-src 'self' https://www.youtube.com https://s.ytimg.com; style-src 'self' 'unsafe-inline'; frame-src https://www.youtube.com https://www.youtube-nocookie.com; frame-ancestors https://interastra.dev; form-action 'none'; base-uri 'none'"
async function asset(env, request, path, embedded) {
  const resp = env.ASSETS
    ? await env.ASSETS.fetch(new Request(site + path, { method: request.method, redirect: 'manual' }))
    : await env.API.fetch('http://interastra-web' + path, { method: request.method, redirect: 'manual' })
  if (!resp.ok) return error(404, 'This file is unavailable.')
  const headers = new Headers(resp.headers)
  headers.delete('set-cookie')
  headers.set('Content-Security-Policy', embedded ? videoPolicy : pagePolicy)
  headers.set('Referrer-Policy', 'strict-origin-when-cross-origin')
  headers.set('X-Content-Type-Options', 'nosniff')
  headers.set('Permissions-Policy', 'geolocation=(), microphone=(), camera=(), usb=(), payment=()')
  headers.set('Strict-Transport-Security', 'max-age=2592000')
  headers.set(
    'Cache-Control',
    /-[A-Z0-9]{8}\./.test(path)
      ? 'public, max-age=31536000, immutable'
      : 'public, no-cache, no-transform',
  )
  if (embedded) {
    headers.delete('X-Frame-Options')
    headers.set('X-Robots-Tag', 'noindex')
  } else headers.set('X-Frame-Options', 'DENY')
  if (path.endsWith('.zip'))
    headers.set('Content-Disposition', 'attachment; filename="Interastra-for-Chrome.zip"')
  return new Response(request.method === 'HEAD' ? null : resp.body, { status: resp.status, headers })
}
export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const safe = ['GET', 'HEAD'].includes(request.method)
    if (safe && url.origin === 'https://www.interastra.dev')
      return Response.redirect(site + url.pathname + url.search, 308)
    const embedded = url.origin === player
    if (!embedded && url.origin !== site) return error(404, 'Not found.')
    try {
      if (safe) {
        const file = url.pathname === '/' ? (embedded ? '/player.html' : '/index.html') : url.pathname
        if (
          embedded
            ? /^\/(?:player\.html|player-[A-Z0-9]{8}\.js)$/.test(file)
            : /^\/(?:index\.html|logo\.svg|robots\.txt|social\.png|Interastra-for-Chrome\.zip|(?:studio|font|asset)-[A-Z0-9]{8}\.(?:js|css|woff2))$/.test(
                file,
              )
        )
          return await asset(env, request, file, embedded)
        if (!embedded && file === '/health' && !url.search) {
          const check = await env.API.fetch('http://interastra-web/health', { redirect: 'manual' })
          return check.status === 204
            ? new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } })
            : offline()
        }
        return error(404, 'Not found.')
      }
      const op = url.pathname.match(/^\/api\/([a-z]+)$/)?.[1]
      if (embedded || !op || url.search || request.method !== 'POST') return error(404, 'Not found.')
      const origin = request.headers.get('Origin')
      const headers = new Headers()
      const blocked = () => error(403, 'Open Interastra to continue.')
      if (origin === site && browser.has(op)) {
        const same = request.headers.get('Sec-Fetch-Site')
        if (same && same !== 'same-origin') return blocked()
        const session = request.headers
          .get('cookie')
          ?.match(/(?:^|;\s*)(__Host-interastra=[a-f0-9]{64}\.[a-f0-9]{64})(?:;|$)/)
        if (session) headers.set('Cookie', session[1])
      } else if (origin === 'chrome-extension://' + env.EXTENSION_ID && extension.has(op)) {
        const device = request.headers.get('X-Interastra-Device')
        if (!device || !/^[a-f0-9]{64}$/.test(device)) return blocked()
        headers.set('X-Interastra-Device', device)
      } else return blocked()
      const network = request.headers.get('CF-Connecting-IP')
      if (!network) return blocked()
      if (
        request.headers.get('Content-Type') !== 'application/json' ||
        request.headers.has('Content-Encoding')
      )
        return error(415, 'JSON required.')
      if (Number(request.headers.get('Content-Length')) > (op === 'read' ? 6200000 : 64000))
        return error(413, 'Request too large.')
      headers.set('Content-Type', 'application/json')
      headers.set('X-Interastra-Network', network)
      headers.set('Origin', origin)
      const r = await env.API.fetch('http://interastra-web/api/' + op, {
        method: 'POST',
        headers,
        body: request.body,
        redirect: 'manual',
      })
      if (r.status >= 500 || (r.status >= 300 && r.status < 400)) return offline()
      return r
    } catch {
      return offline()
    }
  },
}
