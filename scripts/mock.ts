import { createServer } from 'node:http'
import { randomUUID } from 'node:crypto'
import { examples } from '../src/client/examples.ts'
import { identity } from '../src/companion/identity.ts'
import { snapshot } from '../src/core/schema.ts'
export async function mockCompanion() {
  const pair = identity()
  const server = createServer(async (req, res) => {
    if (
      req.headers.origin !== 'chrome-extension://' + pair.id ||
      req.headers['x-interastra'] !== pair.token ||
      req.method !== 'POST'
    ) {
      res.writeHead(403).end()
      return
    }
    let body = ''
    for await (const c of req) body += c
    if (req.url !== '/start') {
      res.end('{}')
      return
    }
    const q = snapshot.parse(JSON.parse(body))
    const scene = q.id === 'interastra1' ? examples.cone : examples.orbit
    res.setHeader('Content-Type', 'application/json')
    res.end(
      JSON.stringify({
        job: randomUUID(),
        state: 'done',
        stage: 'Ready',
        result: { at: q.at, source: 'example', mode: 'Offline example', scene },
      }),
    )
  })
  await new Promise<void>((ok) => server.listen(47633, '127.0.0.1', ok))
  return server
}
