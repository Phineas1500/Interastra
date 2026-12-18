import { request, savedRequest, snapshot, time, type Snapshot, type Status } from '../core/schema.ts'
import { ideasFrom } from '../core/suggestions.ts'
import { usageSettings } from '../core/account.ts'
import { browserHttp, control, openBrowserAccount, setup } from '../standalone/bridge.ts'
import { device } from './device.ts'
declare const __PAIR__: string, __FIXTURE__: boolean
declare const __COMPANION__: string
const base = __COMPANION__
const session = chrome.storage.session
async function http(
  op: 'start' | 'poll' | 'cancel' | 'read' | 'saved' | 'connection' | 'import-lesson' | 'prepared-lesson',
  data: unknown,
  tab?: number,
  nonce?: string,
) {
  if (__STANDALONE__) return browserHttp(op, data, tab, nonce)
  // A lost poll never authorizes another job. Only observational calls
  // can be retried, with the original job lease and a bounded timeout.
  const retries = __HOSTED__ && (op === 'poll' || op === 'saved' || op === 'connection') ? 2 : 0
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(base + '/' + op, {
        method: 'POST',
        headers: {
          'X-Interastra': __PAIR__,
          'Content-Type': 'application/json',
          ...(__DEMO__ ? { 'X-Interastra-Device': await device() } : {}),
        },
        body: JSON.stringify(data),
        signal: AbortSignal.timeout(op === 'read' ? 25000 : 8000),
        redirect: 'error',
        credentials: 'omit',
      })
      if (res.status >= 500 && attempt < retries) throw Error('Retry read')
      if (__HOSTED__ && !res.ok) {
        const reply = await res.json().catch(() => null)
        return {
          error:
            reply?.error ||
            (__DEMO__
              ? 'Demo unavailable. Check your connection and retry.'
              : 'Private server unavailable. Check Tailscale and retry.'),
        }
      }
      return await res.json()
    } catch (e) {
      if (attempt >= retries) throw e
      await new Promise((ok) => setTimeout(ok, 350 * (attempt + 1)))
    }
  }
}
function video(url?: string) {
  if (!url) return
  const u = new URL(url)
  const id = u.searchParams.get('v')
  if (
    (u.origin === 'https://www.youtube.com' || (__FIXTURE__ && u.origin === 'http://127.0.0.1:47632')) &&
    u.pathname === '/watch' &&
    id &&
    /^[\w-]{11}$/.test(id)
  )
    return id
}
const denied = { error: 'This video has changed. Reopen Interastra.' }
async function release(key: string) {
  const entry = (await session.get(key))[key] as any
  if (!entry) return
  await session.remove(key)
  if (entry.job) await http('cancel', { job: entry.job }).catch(() => {})
  if (entry.mediaJob) await http('cancel', { job: entry.mediaJob }).catch(() => {})
}
const serverPage = () => chrome.runtime.getURL('server.html')
async function route(msg: any, sender: chrome.runtime.MessageSender) {
  if (
    __HOSTED__ &&
    msg?.op === 'connection' &&
    sender.id === chrome.runtime.id &&
    sender.frameId === 0 &&
    sender.url === serverPage()
  )
    return http('connection', {})
  if (
    __STANDALONE__ &&
    msg &&
    sender.url?.startsWith(chrome.runtime.getURL('')) &&
    sender.url.split('#')[0] !== chrome.runtime.getURL('index.html')
  )
    return control(msg, sender)
  const tab = sender.tab?.id,
    id = video(sender.tab?.url)
  if (sender.id !== chrome.runtime.id || tab === undefined || !msg) return denied
  const key = 'active' + tab,
    prep = 'warm' + tab
  const { op, data } = msg
  // In a watch-page navigation Chrome retains the original document URL in
  // sender.url. The active tab URL carries the new video ID. Require a
  // same-origin top document and validate every request against the latter.
  const top =
    sender.frameId === 0 &&
    !!sender.tab?.url &&
    !!sender.url &&
    sender.origin === new URL(sender.tab.url).origin &&
    new URL(sender.url).origin === sender.origin &&
    (!sender.documentLifecycle || sender.documentLifecycle === 'active')
  const account = async () => {
    if (op === 'connection') {
      const { connection, paused } = await http('connection', {})
      return { connection, paused }
    }
    if (__HOSTED__) await chrome.tabs.create({ url: serverPage() })
    else if (__STANDALONE__ && op === 'account') await openBrowserAccount(tab)
    else await chrome.tabs.create({ url: op === 'usage' ? usageSettings : base + '/account' })
    return {}
  }
  if (sender.frameId === 0 && op === 'leave') {
    await Promise.all([release(key), release(prep)])
    return {}
  }
  if (!id) return denied
  if (top) {
    if (op === 'account' || op === 'connection') return account()
    if (op === 'dismiss') {
      const active = (await session.get(key))[key] as { nonce: string } | undefined
      if (active?.nonce && active.nonce === data.nonce) await release(key)
      return {}
    }
    if (op === 'count' && data.id === id) {
      // New watch pages must not upload a person's viewing history to Oracle.
      if (__HOSTED__ && !(await chrome.storage.local.get('seen-' + id))['seen-' + id]) return { count: 0 }
      // Only a number reaches the isolated button. Titles, parameters and
      // saved scenes are confined to the authenticated extension document.
      const { count } = await http('saved', { op: 'count', id })
      return { count }
    }
    if (op === 'toolbar') {
      // Keep the existing playback snapshot, job and extension frame alive
      // until the user actually chooses another experiment.
      const active = (await session.get(key))[key] as
        { doc?: string; nonce: string; req: Snapshot } | undefined
      if (!active?.doc || active.nonce !== data.nonce || active.req.id !== id) return denied
      const req = snapshot.parse({
        id,
        at: active.req.at,
        duration: active.req.duration,
        scope: data.scope,
        intent: data.intent,
        exact: data.method === 'exact' ? true : undefined,
      })
      if (req.scope !== 'moment' && req.scope !== 'whole') return denied
      return chrome.tabs.sendMessage(
        tab,
        { op, req, nonce: active.nonce, browse: data.browse === true, av: data.method === 'av' },
        { documentId: active.doc },
      )
    }
    if (op === 'begin') {
      const req = snapshot.parse(data)
      if (req.id !== id || !['moment', 'whole'].includes(req.scope)) return denied
      if (__HOSTED__) await chrome.storage.local.set({ ['seen-' + id]: true })
      await release(key)
      const nonce = crypto.randomUUID()
      const clickedAt =
        Number.isFinite(msg.clickedAt) && Math.abs(msg.clickedAt - Date.now()) < 60000
          ? msg.clickedAt
          : Date.now()
      await session.set({
        [key]: { req, nonce, clickedAt, browse: msg.browse === true, av: msg.av === true },
      })
      return { nonce }
    }
    if (op === 'prepare') {
      if (__STANDALONE__) return denied
      const req = snapshot.parse(data)
      const setting = (await chrome.storage.local.get('prep-' + id))['prep-' + id]
      if (req.id !== id || !['prepare', 'index'].includes(req.scope) || setting !== req.scope)
        return denied
      await release(prep)
      const r = await http('start', req)
      if (r.job) await session.set({ [prep]: { id, job: r.job, req } })
      return { working: !!r.job, error: r.error }
    }
    if (op === 'progress') {
      const x = (await session.get(prep))[prep] as any
      if (x?.id !== id) return {}
      const r = await http('poll', { job: x.job })
      if (r.state !== 'working') await release(prep)
      return {
        working: r.state === 'working',
        state: r.state,
        stage: r.stage || r.error,
        more: r.result?.more,
        end: r.result?.ranges?.at(-1)?.[1],
        ideas: x.req ? ideasFrom(x.req, r.result) : [],
      }
    }
    if (op === 'stop') {
      await release(prep)
      return {}
    }
    return denied
  }
  const x = (await session.get(key))[key] as any
  if (
    !x ||
    x.nonce !== msg.nonce ||
    x.req.id !== id ||
    sender.frameId === 0 ||
    sender.url?.split('#')[0] !== chrome.runtime.getURL('index.html')
  )
    return denied
  if (op === 'init') {
    if (x.doc && x.doc !== sender.documentId) return denied
    x.doc = sender.documentId
    await session.set({ [key]: x })
    return { req: x.req, clickedAt: x.clickedAt, browse: x.browse, av: x.av }
  }
  if (x.doc !== sender.documentId) return denied
  const stillActive = async () =>
    ((await session.get(key))[key] as { nonce: string } | undefined)?.nonce === x.nonce
  if (op === 'import-lesson') {
    if (__COMPETITION__) return denied
    // Only the nonce-bound extension document can submit a reviewed lesson.
    // The watch page never sees the response, local media path or instructions.
    const reply = await http(op, { id, at: x.req.at, duration: x.req.duration, data }, tab, x.nonce)
    if (!(await stillActive())) return denied
    if (reply.result)
      void chrome.tabs.sendMessage(tab, { op: 'recount', nonce: x.nonce }, { frameId: 0 }).catch(() => {})
    return reply
  }
  if (op === 'prepared-lesson' || op === 'prepare-lesson') {
    if (__STANDALONE__ || __COMPETITION__) return denied
    const target = { id, at: 0, scope: 'prepare', duration: x.req.duration, intent: '' }
    if (op === 'prepared-lesson') return http(op, target)
    const r = await http('start', target)
    if (!(await stillActive())) {
      if (r.job) await http('cancel', { job: r.job })
      return denied
    }
    if (r.job) await session.set({ [key]: { ...x, mediaJob: r.job } })
    return r
  }
  if ((op === 'poll' || op === 'cancel') && x.mediaJob && data.job === x.mediaJob)
    return http(op, { job: x.mediaJob })
  if (op === 'account' || op === 'usage' || op === 'connection') return account()
  function sendIdeas(result: Status['result']) {
    const items = ideasFrom(x.req, result)
    if (items.length)
      void chrome.tabs
        .sendMessage(
          tab!,
          {
            op: 'ideas',
            nonce: x.nonce,
            items,
          },
          { frameId: 0 },
        )
        .catch(() => {})
  }
  function completed(status: Status) {
    if (status.state !== 'done') return
    if (x.allowIdeas) sendIdeas(status.result)
    if (x.countScene && status.result?.scene && status.result.source !== 'cached')
      void chrome.tabs
        .sendMessage(tab!, { op: 'recount', nonce: x.nonce }, { frameId: 0 })
        .catch(() => {})
  }
  if (op === 'layout') {
    if (!Number.isFinite(data.height) || data.height < 0 || data.height > 10000) return denied
    await chrome.tabs.sendMessage(tab, { op, height: data.height, nonce: x.nonce }, { frameId: 0 })
    return {}
  }
  if (op === 'saved') {
    const lookup = savedRequest.parse(data)
    if (
      lookup.id !== id ||
      (lookup.op === 'offer' &&
        (lookup.at !== (lookup.selected?.anchor ?? x.req.at) ||
          (lookup.duration !== undefined && lookup.duration !== x.req.duration)))
    )
      return denied
    const reply = await http('saved', lookup)
    const active = (await session.get(key))[key] as { nonce: string } | undefined
    if (active?.nonce !== x.nonce) return denied
    if (reply.result && !reply.selected) sendIdeas(reply.result)
    return reply
  }
  if (op === 'back' || op === 'expand') {
    const at = time.optional().parse(data.at)
    await chrome.tabs.sendMessage(tab, { op, at, nonce: x.nonce }, { frameId: 0 })
    if (op === 'back') await release(key)
    return {}
  }
  if (op === 'file') {
    if (__STANDALONE__ || __HOSTED__) return denied
    await chrome.tabs.create({ url: base + '/?remember=' + id })
    return {}
  }
  if (op === 'start') {
    const req = request.parse(data)
    if (req.id !== id) return denied
    if (!['moment', 'whole', 'edit'].includes(req.scope)) return denied
    if (
      __STANDALONE__ &&
      req.scope !== 'edit' &&
      (req.duration !== x.req.duration ||
        (req.at !== x.req.at && req.at !== req.selected?.anchor && !req.fresh))
    )
      return denied
    const r = await http('start', req, tab, x.nonce)
    const now = (await session.get(key))[key] as any
    if (now?.nonce !== x.nonce) {
      if (r.job) await http('cancel', { job: r.job })
      return denied
    }
    if (r.job) {
      x.job = r.job
      x.allowIdeas = req.scope !== 'edit' && !req.intent && !req.selected
      x.countScene = req.scope === 'moment' && !req.intent
      await session.set({ [key]: x })
      completed(r)
    }
    return r
  }
  if ((op === 'poll' || op === 'cancel') && x.job && data.job === x.job) {
    if (__HOSTED__ && op === 'cancel')
      void chrome.tabs
        .sendMessage(tab, { op: 'stopRead', nonce: x.nonce }, { frameId: 0 })
        .catch(() => {})
    const status = await http(op, { job: x.job })
    // Combine adjacent reads. Yield for progress updates and cancellation
    // between pairs, and never retry a lost media submission.
    for (
      let reads = 0;
      __HOSTED__ &&
      op === 'poll' &&
      status.read &&
      status.state === 'working' &&
      reads < 2 &&
      x.req?.id === id &&
      (await stillActive());
      reads++
    ) {
      const { ticket, step } = status.read
      const result = await chrome.tabs
        .sendMessage(tab, { op: 'readPlayer', id, step, nonce: x.nonce }, { frameId: 0 })
        .catch(() => null)
      const active = (await session.get(key))[key] as { job?: string; nonce?: string } | undefined
      if (!active || active.nonce !== x.nonce || active.job !== x.job) return denied
      const answer = await http('read', { job: x.job, ticket, result: result ?? null })
      if (answer.error) return answer
      status.read = answer.read
    }
    if (__HOSTED__ && status.read) delete status.read
    if (op === 'poll') completed(status)
    return status
  }
  return denied
}
chrome.runtime.onMessage.addListener((msg, sender, send) => {
  if (__STANDALONE__ && msg?.target === 'engine') return
  route(msg, sender).then(send, () =>
    send({
      error: __DEMO__
        ? 'Demo unavailable. Check your connection and try again.'
        : __HOSTED__
          ? 'Private server unavailable. Connect to Tailscale and retry.'
          : __STANDALONE__
            ? 'The browser session is unavailable. Reopen Interastra and retry.'
            : 'Companion unavailable. Run npm run dev, then retry.',
    }),
  )
  return true
})
chrome.tabs.onRemoved.addListener((tab) => {
  void release('active' + tab)
  void release('warm' + tab)
})
chrome.action.onClicked.addListener(() => {
  if (__HOSTED__) return void chrome.tabs.create({ url: serverPage() })
  if (__STANDALONE__) return void openBrowserAccount()
  void chrome.tabs.create({ url: base })
})
if (__STANDALONE__) setup()
if (__DEMO__)
  chrome.runtime.onInstalled.addListener(({ reason }) => {
    if (reason === 'install') void chrome.tabs.create({ url: serverPage() })
  })
