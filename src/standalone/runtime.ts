// Trusted, dedicated extension worker. Only this realm holds ChatGPT tokens.
// Every operation is initiated by the bundled service worker, never a web page.
import { z } from 'zod'
import { accountRequest } from '../core/account.ts'
import { request, savedRequest, type RequestData, type Status } from '../core/schema.ts'
import { Paused, Problem } from '../core/errors.ts'
import { pauseUsage } from '../core/responses.ts'
import { BrowserSession } from './session.ts'
import { records, preference, setPreference } from './database.ts'
import { exact, lookup, prune, saveLesson } from './scenes.ts'
import { generate } from './generate.ts'

const budget = z.object({ day: z.string(), calls: z.int().min(0), paused: z.boolean() })
// These actions are exclusive to the trusted account tab in the standalone
// edition. The desktop companion has its own private credential store.
const browserAccount = z.union([
  accountRequest,
  z.strictObject({ action: z.literal('remember'), profile: z.uuid(), selection: z.uuid() }),
  z.strictObject({ action: z.enum(['unlock', 'forget']), profile: z.uuid() }),
])
const today = () => new Date().toISOString().slice(0, 10)
const ready = Promise.all([BrowserSession.open(), preference('budget'), prune()]).then(
  ([account, usage]) => ({
    account,
    usage: budget.parse(usage ?? { day: today(), calls: 0, paused: false }),
  }),
)
type Work = {
  req: RequestData
  status: Status
  abort: AbortController
  waiting: boolean
  expiry?: ReturnType<typeof setTimeout>
  captureTimeout?: ReturnType<typeof setTimeout>
}
const jobs = new Map<string, Work>()
let active: Work | undefined
let changing = false
function error(e: unknown) {
  return e instanceof Problem
    ? e
    : new Problem('Interastra couldn’t verify the result. Try a clearer frame or retry.')
}
function check(usage: z.infer<typeof budget>) {
  if (usage.paused) pauseUsage()
  if (usage.day !== today()) {
    usage.day = today()
    usage.calls = 0
  }
  if (usage.calls >= 48)
    throw new Problem(
      'The local request limit of 48 per UTC day has been reached. Saved scenes are available.',
    )
}
async function execute(work: Work, raw?: unknown) {
  const { account, usage } = await ready
  if (active !== work || work.abort.signal.aborted) return
  work.waiting = false
  clearTimeout(work.captureTimeout)
  const signal = AbortSignal.any([work.abort.signal, AbortSignal.timeout(135000)])
  try {
    const result = await generate(
      work.req,
      raw,
      account,
      signal,
      async () => {
        check(usage)
        usage.calls++
        await setPreference('budget', usage)
      },
      (stage) => {
        work.status.stage = stage
      },
    )
    signal.throwIfAborted()
    work.status = { job: work.status.job, state: 'done', stage: 'Ready', result }
  } catch (e) {
    const issue = signal.aborted ? new Problem('Request stopped. Retry when ready.') : error(e)
    if (e instanceof Paused) {
      usage.paused = true
      await setPreference('budget', usage).catch(() => {})
    }
    work.status = {
      job: work.status.job,
      state: e instanceof Paused ? 'paused' : 'error',
      stage: issue.message,
      action: issue.action,
    }
  } finally {
    if (active === work) active = undefined
  }
}
async function start(data: unknown) {
  const { account, usage } = await ready
  const req = request.parse(data)
  const job = crypto.randomUUID()
  try {
    if (!['edit', 'moment', 'whole'].includes(req.scope))
      throw new Problem('Choose a moment or a lesson.')
    if (req.scope !== 'edit') {
      const hit = await exact(req)
      if (hit) return { job, state: 'done', stage: 'Ready', result: hit }
    }
    if (active || changing || account.changing)
      throw new Problem('Another request is running. Wait for it to finish, then retry.')
    if (account.signingIn) throw new Problem('Finish signing in with ChatGPT, then retry.')
    check(usage)
    account.requirePlan()
    const waiting = req.scope !== 'edit'
    const initial: Status = {
      job,
      state: 'working',
      stage: waiting
        ? req.scope === 'whole'
          ? 'Sampling the lesson'
          : 'Reading the paused frame'
        : 'Considering your change',
    }
    const work: Work = { req, status: initial, abort: new AbortController(), waiting }
    jobs.set(job, work)
    active = work
    if (waiting)
      work.captureTimeout = setTimeout(() => {
        if (work.waiting && active === work) void execute(work)
      }, 55000)
    work.expiry = setTimeout(() => {
      if (jobs.get(job) === work) {
        cancel(job)
      }
    }, 240000)
    if (!waiting) void execute(work)
    return { ...initial, capture: waiting }
  } catch (e) {
    const issue = error(e)
    return {
      job,
      state: e instanceof Paused ? 'paused' : 'error',
      stage: issue.message,
      action: issue.action,
    }
  }
}
function cancel(job: string) {
  const work = jobs.get(job)
  if (work) {
    clearTimeout(work.captureTimeout)
    clearTimeout(work.expiry)
    work.abort.abort()
    jobs.delete(job)
    if (active === work) active = undefined
  }
}

async function handle(op: string, data: any, tab: number) {
  const { account, usage } = await ready
  if (op === 'connection') return { connection: account.connection(false), paused: usage.paused }
  if (op === 'start') return start(data)
  if (op === 'frames') {
    const job = jobs.get(data.job)
    if (job?.waiting && active === job) void execute(job, data.sample)
    return {}
  }
  if (op === 'poll') {
    const job = jobs.get(data.job)
    if (!job) throw new Problem('This request ended. Retry to continue.')
    return job.status
  }
  if (op === 'cancel') {
    cancel(data.job)
    return {}
  }
  if (op === 'saved') return lookup(savedRequest.parse(data))
  if (op === 'closed') {
    account.stop(tab)
    return {}
  }
  if (op === 'account' && data.action === 'read') return account.summary(false, usage.paused)
  if (active || changing || account.changing)
    throw new Problem('Finish or cancel the current request before changing accounts.')
  changing = true
  try {
    if (op === 'import-lesson') return await saveLesson(data)
    if (op === 'return') {
      if (typeof data.query !== 'string' || data.query.length > 16000)
        throw new Problem('Invalid sign-in response.')
      return { outcome: await account.finish(tab, data.query) }
    }
    if (op === 'clear') {
      await records('scenes', 'readwrite', (s) => s.clear())
      return {}
    }
    if (op !== 'account') throw new Problem('Unknown request.')
    const action = browserAccount.parse(data)
    if (account.signingIn && action.action !== 'begin')
      throw new Problem('Finish or close the sign-in tab before changing accounts.')
    let unconfirmed = false
    switch (action.action) {
      case 'begin':
        return await account.begin(tab, action.profile, !!action.consent, (port) =>
          self.postMessage({ expired: port }),
        )
      case 'welcome':
        account.welcome()
        break
      case 'remember':
        await account.remember(action.profile, action.selection)
        break
      case 'unlock':
        await account.unlock(action.profile)
        break
      case 'forget':
        await account.forget(action.profile)
        break
      case 'resume':
        usage.paused = false
        await setPreference('budget', usage)
        break
      case 'signout':
      case 'select':
        if (action.profile === 'codex') throw new Problem('Choose a ChatGPT account.')
        if (action.action === 'select') account.select(action.profile)
        else unconfirmed = !(await account.signout(action.profile))
        break
    }
    await account.flush()
    return { ...account.summary(false, usage.paused), unconfirmed }
  } finally {
    changing = false
  }
}
self.onmessage = (event: MessageEvent) => {
  const { seq, op, data, tab } = event.data
  handle(op, data, tab).then(
    (result) => self.postMessage({ seq, result }),
    (e) =>
      self.postMessage({
        seq,
        result: {
          error:
            e instanceof Problem
              ? e.message
              : 'Could not save or verify this request. Reopen Interastra and retry.',
        },
      }),
  )
}
