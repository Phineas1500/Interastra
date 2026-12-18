// Bind DEMO to the single HTTP VPC service. Never forward caller-supplied
// destinations, cookies, redirects or credentials to any other service.
const files = new Set([
  '/',
  '/install.css',
  '/install.js',
  '/logo.svg',
  '/title.woff2',
  '/text.woff2',
  '/health',
])
const api = new Set(['/connection', '/start', '/saved', '/read', '/poll', '/cancel'])
const error = (status, message) =>
  Response.json(
    { error: message },
    { status, headers: { 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' } },
  )
const unavailable = () => error(503, 'The demo server is temporarily unavailable. Try again shortly.')

export default {
  async fetch(request, env) {
    const url = new URL(request.url)
    const path = url.pathname
    if (url.origin !== env.SITE || url.search) return error(404, 'Not found.')
    const origin = request.headers.get('Origin')
    const headers = new Headers()
    const network = request.headers.get('CF-Connecting-IP')
    if (network) headers.set('X-Interastra-Network', network)
    const pass = (key) => {
      const value = request.headers.get(key)
      if (!value || !/^[0-9a-f]{64}$/.test(value)) return false
      headers.set(key, value)
      return true
    }
    if (files.has(path) && ['GET', 'HEAD'].includes(request.method)) {
      // Public files contain neither the invitation nor the extension ZIP.
    } else if (request.method === 'POST' && path === '/download') {
      if (origin !== env.SITE || !pass('X-Interastra-Invite'))
        return error(403, 'Open the invitation from your host.')
      headers.set('Origin', origin)
    } else if (request.method === 'POST' && api.has(path)) {
      if (
        origin !== 'chrome-extension://' + env.EXTENSION_ID ||
        !pass('X-Interastra') ||
        !pass('X-Interastra-Device')
      )
        return error(403, 'Install the current Interastra demo to connect.')
      if (request.headers.get('Content-Type') !== 'application/json') return error(415, 'JSON required.')
      const size = Number(request.headers.get('Content-Length'))
      if (size > (path === '/read' ? 6200000 : 64000)) return error(413, 'Request too large.')
      headers.set('Origin', origin)
      headers.set('Content-Type', 'application/json')
    } else return error(404, 'Not found.')
    try {
      const response = await env.DEMO.fetch('http://interastra-demo' + path, {
        method: request.method,
        headers,
        redirect: 'manual',
        ...(api.has(path) ? { body: request.body } : {}),
      })
      if (response.status >= 500 || (response.status >= 300 && response.status < 400))
        return unavailable()
      return response
    } catch {
      return unavailable()
    }
  },
}
