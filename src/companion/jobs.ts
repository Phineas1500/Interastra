import { randomUUID } from 'node:crypto'
import type { Status, RequestData } from '../core/schema.ts'
import { digest, hosted, Problem, Paused } from './process.ts'
import { pipeline, sceneHit, nearbyHit } from './pipeline.ts'
import { visitor, forVisitor, visitorOrigin, type RequestOrigin } from '../hosted/library.ts'
type Work = {
  key: string
  owner?: string
  origin?: RequestOrigin
  req: RequestData
  controller: AbortController
  priority: number
  status: Omit<Status, 'job'>
  leases: Map<string, number>
  running: boolean
  checkedFrames?: boolean
}
export class Scheduler {
  all = new Map<string, Work>()
  leases = new Map<string, Work>()
  active?: Work
  comparing = false
  execute: typeof pipeline
  constructor(execute = pipeline) {
    this.execute = execute
  }
  start(req: RequestData): Status {
    const hit = this.execute === pipeline ? sceneHit(req) : undefined
    if (hit) return { job: randomUUID(), state: 'done', stage: 'Ready', result: hit }
    const owner = visitor()
    const background = req.scope === 'prepare' || req.scope === 'index',
      key = digest([owner, req])
    let w = this.all.get(key)
    if (!w || w.status.state !== 'working' || w.controller.signal.aborted) {
      w = {
        key,
        owner,
        origin: visitorOrigin(),
        req,
        controller: new AbortController(),
        priority: background ? 1 : 0,
        status: {
          state: 'working',
          stage: hosted ? 'Waiting for the server' : 'Waiting for the companion',
        },
        running: false,
        leases: new Map(),
      }
      this.all.set(key, w)
      if (
        this.execute === pipeline &&
        this.active &&
        !this.comparing &&
        req.scope === 'moment' &&
        !req.fresh &&
        !req.exact &&
        !req.intent &&
        !req.selected
      )
        void this.compare(w)
    }
    const job = randomUUID()
    this.leases.set(job, w)
    w.leases.set(job, Date.now())
    this.pump()
    return this.get(job)
  }
  // Allow one local frame comparison alongside the running job. Reserve the
  // main queue for the expensive source, speech and model work on a miss.
  private async compare(w: Work) {
    this.comparing = w.running = true
    w.status.stage = 'Checking saved frames'
    try {
      const result = await nearbyHit(w.req, w.controller.signal)
      if (result) {
        w.status = { state: 'done', stage: 'Ready', result }
        if (this.all.get(w.key) === w) this.all.delete(w.key)
      }
    } catch {
      // A lookup failure must never prevent the source from being prepared.
    } finally {
      this.comparing = w.running = false
      w.checkedFrames = true
      if (w.status.state === 'working') w.status.stage = 'Waiting for the companion'
      this.pump()
    }
  }
  get(job: string) {
    const w = this.leases.get(job)
    if (!w) throw new Problem('This job has ended. Retry to reuse saved progress.')
    w.leases.set(job, Date.now())
    return { job, ...w.status }
  }
  cancel(job: string) {
    const w = this.leases.get(job)
    if (!w) return
    w.leases.delete(job)
    this.leases.delete(job)
    if (!w.leases.size) {
      if (this.all.get(w.key) === w) this.all.delete(w.key)
      w.controller.abort()
    }
  }
  sweep() {
    for (const [job, w] of this.leases)
      if (Date.now() - w.leases.get(job)! > (w.running ? 90000 : 300000)) this.cancel(job)
  }
  pump() {
    if (this.active) return
    const w = [...this.all.values()]
      .filter((w) => !w.running && w.status.state === 'working' && w.leases.size)
      .sort((a, b) => a.priority - b.priority)[0]
    if (!w) return
    this.active = w
    w.running = true
    // pump() can be called from another installation's completion callback.
    forVisitor(
      w.owner,
      () =>
        this.execute(
          w.req,
          w.controller.signal,
          (stage) => {
            w.status.stage = stage
          },
          () => [...this.all.values()].some((x) => !x.running && x.priority < w.priority),
          w.checkedFrames,
        ),
      w.origin,
    )
      .then((result) => {
        w.status = { state: 'done', stage: 'Ready', result }
      })
      .catch((e) => {
        w.status = {
          state: e instanceof Paused ? 'paused' : 'error',
          ...(e instanceof Problem && e.action ? { action: e.action } : {}),
          stage:
            e instanceof Problem
              ? e.message
              : hosted
                ? 'This experiment could not be built. Check the server or try a nearby moment.'
                : 'This experiment could not be built. Try another time or check the local setup.',
        }
      })
      .finally(() => {
        w.running = false
        this.active = undefined
        if (this.all.get(w.key) === w) this.all.delete(w.key)
        this.pump()
      })
  }
}
