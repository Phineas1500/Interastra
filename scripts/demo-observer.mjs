// For the disposable QA profile only. Observe the demo request from this
// freshly installed extension, then verify its own read-only cache and counters.
// No API job may be created through this path.
import { config } from './demo-config.mjs'
export function observeDemo(ctx) {
  const { url, id, token } = config()
  let device
  const origin = 'chrome-extension://' + id
  if (process.argv.includes('--trace-reads')) {
    // Log only timing and dimensions. Never record job IDs or media.
    ctx.on('response', async (res) => {
      if (res.url() !== url + '/poll' || res.request().method() !== 'POST') return
      const step = (await res.json().catch(() => null))?.read?.step
      if (!step) return
      const { type, times, size, start, end } = step
      console.log('Player request', JSON.stringify({ type, times, size, start, end }))
    })
    ctx.on('request', (req) => {
      if (req.url() !== url + '/read' || req.method() !== 'POST') return
      const result = req.postDataJSON()?.result
      console.log('Player answer', result?.frames?.length ?? (result ? 'ok' : 'unavailable'))
    })
  }
  ctx.on('request', (req) => {
    if (req.url() !== url + '/connection' || req.method() !== 'POST') return
    const value = req.headers()['x-interastra-device']
    if (value && /^[a-f0-9]{64}$/.test(value)) device = value
  })
  return async function inspect(op, data = {}) {
    if (!['connection', 'saved'].includes(op) || !device)
      throw Error('The isolated QA profile has no demo connection.')
    const r = await fetch(url + '/' + op, {
      method: 'POST',
      redirect: 'error',
      credentials: 'omit',
      headers: {
        Origin: origin,
        'X-Interastra': token,
        'X-Interastra-Device': device,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(data),
      signal: AbortSignal.timeout(15000),
    })
    if (!r.ok) throw Error('Demo observation failed with HTTP ' + r.status)
    return r.json()
  }
}
