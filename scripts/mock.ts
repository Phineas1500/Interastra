import { createServer } from 'node:http'
import { randomUUID, randomBytes } from 'node:crypto'
import { examples } from '../src/client/examples.ts'
import { identity } from '../src/companion/identity.ts'
import {
  savedRequest,
  snapshot,
  type Concept,
  type SavedScene,
  type Snapshot,
} from '../src/core/schema.ts'
import { browseScenes } from '../src/companion/concepts.ts'
export function savedFixture() {
  const moments: SavedScene[] = [13.25, 16].map((at) => ({
    at,
    key: randomBytes(32).toString('hex'),
    scene: examples.cone,
  }))
  const section: Concept = {
    id: 'plane-tilt',
    start: 1,
    end: 22,
    anchor: 20,
    title: 'Cutting a double cone',
    objective: 'Find out how the tilt changes the curve.',
    representation: 'cone',
    visual: { at: 20, detail: 'Plane and a cone' },
    audio: null,
    observed: [],
    unknowns: [],
    variables: ['Tilt'],
    suggestions: [],
  }
  return {
    moments,
    section,
    versions: new Map<string, string>(),
    starts: [] as Snapshot[],
    stale: false,
    offline: false,
  }
}
export async function mockCompanion(fixture?: ReturnType<typeof savedFixture>) {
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
    if (req.url === '/connection') {
      res.end(JSON.stringify({ connection: 'signed-out', paused: false }))
      return
    }
    if (req.url === '/saved') {
      const q = savedRequest.parse(JSON.parse(body))
      const items = q.id === 'interastra1' && fixture ? fixture.moments : []
      if (fixture?.offline) res.end(JSON.stringify({ error: 'Companion offline.' }))
      else {
        const match =
          (q.op === 'offer' || q.op === 'open') &&
          items.find((m) => m.at === q.at && (q.op === 'offer' || m.key === q.key))
        if (q.op === 'open' && (fixture?.stale || !match))
          res.end(JSON.stringify({ error: 'That scene is no longer available.' }))
        else if (match)
          res.end(
            JSON.stringify({
              result: { ...match, mode: 'Test fixture', source: 'cached', metrics: { calls: 0 } },
            }),
          )
        else if (q.op !== 'open') {
          const entries = items.map((item, i) => ({
            item,
            primary: i < 2 ? fixture?.section : undefined,
            versionOf: fixture?.versions.get(item.key),
          }))
          try {
            res.end(JSON.stringify(browseScenes(entries, q, fixture ? [fixture.section] : [])))
          } catch {
            res.end(JSON.stringify({ error: 'Group no longer available.' }))
          }
        }
      }
      return
    }
    if (req.url !== '/start') {
      res.end('{}')
      return
    }
    const q = snapshot.parse(JSON.parse(body))
    const scene = q.id === 'interastra1' ? examples.cone : examples.orbit
    let key
    if (fixture) {
      fixture.starts.push(q)
      if (q.id === 'interastra1' && q.scope === 'moment' && !q.intent) {
        key = randomBytes(32).toString('hex')
        fixture.moments.push({ at: q.at, key, scene })
        if (q.versionOf) fixture.versions.set(key, q.versionOf)
      }
    }
    res.setHeader('Content-Type', 'application/json')
    res.end(
      JSON.stringify({
        job: randomUUID(),
        state: 'done',
        stage: 'Ready',
        result: {
          at: q.at,
          key,
          source: fixture ? 'live' : 'example',
          mode: 'Offline example',
          ...(fixture && q.scope === 'whole'
            ? { analysis: { topic: 'Sections', concepts: [fixture.section] } }
            : { scene }),
        },
      }),
    )
  })
  await new Promise<void>((ok) => server.listen(47633, '127.0.0.1', ok))
  return server
}
