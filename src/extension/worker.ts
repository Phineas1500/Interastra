import { request, snapshot, time, type Status } from '../core/schema.ts'
import { ideasFrom } from '../core/suggestions.ts'
declare const __PAIR__: string, __FIXTURE__: boolean
declare const __COMPANION__: string
const base = __COMPANION__
const session = chrome.storage.session
async function http(op: 'start' | 'poll' | 'cancel', data: unknown) {
  const res = await fetch(base + '/' + op, {
    method: 'POST',
    headers: { 'X-Interastra': __PAIR__, 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(8000),
    redirect: 'error',
    credentials: 'omit',
  })
  return res.json()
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
}
async function route(msg: any, sender: chrome.runtime.MessageSender) {
  const tab = sender.tab?.id,
    id = video(sender.tab?.url)
  if (sender.id !== chrome.runtime.id || tab === undefined || !msg) return denied
  const key = 'active' + tab,
    prep = 'warm' + tab
  const { op, data } = msg
  const top = sender.frameId === 0 && !!video(sender.url)
  if (sender.frameId === 0 && op === 'leave') {
    await Promise.all([release(key), release(prep)])
    return {}
  }
  if (!id) return denied
  if (top && video(sender.url) === id) {
    if (op === 'begin') {
      const req = snapshot.parse(data)
      if (req.id !== id || !['moment', 'whole'].includes(req.scope)) return denied
      await release(key)
      const nonce = crypto.randomUUID()
      const clickedAt =
        Number.isFinite(msg.clickedAt) && Math.abs(msg.clickedAt - Date.now()) < 60000
          ? msg.clickedAt
          : Date.now()
      await session.set({ [key]: { req, nonce, clickedAt } })
      return { nonce }
    }
    if (op === 'prepare') {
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
    return { req: x.req, clickedAt: x.clickedAt }
  }
  if (x.doc !== sender.documentId) return denied
  function offerSuggestions(status: Status) {
    if (status.state !== 'done' || !x.allowIdeas) return
    const items = ideasFrom(x.req, status.result)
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
  if (op === 'back' || op === 'expand') {
    const at = time.optional().parse(data.at)
    await chrome.tabs.sendMessage(tab, { op, at, nonce: x.nonce }, { frameId: 0 })
    if (op === 'back') await release(key)
    return {}
  }
  if (op === 'file') {
    await chrome.tabs.create({ url: base + '/?remember=' + id })
    return {}
  }
  if (op === 'start') {
    const req = request.parse(data)
    if (req.id !== id) return denied
    if (!['moment', 'whole', 'edit'].includes(req.scope)) return denied
    const r = await http('start', req)
    const now = (await session.get(key))[key] as any
    if (now?.nonce !== x.nonce) {
      if (r.job) await http('cancel', { job: r.job })
      return denied
    }
    if (r.job) {
      x.job = r.job
      x.allowIdeas = req.scope !== 'edit' && !req.intent && !req.selected
      await session.set({ [key]: x })
      offerSuggestions(r)
    }
    return r
  }
  if ((op === 'poll' || op === 'cancel') && x.job && data.job === x.job) {
    const status = await http(op, { job: x.job })
    if (op === 'poll') offerSuggestions(status)
    return status
  }
  return denied
}
chrome.runtime.onMessage.addListener((msg, sender, send) => {
  route(msg, sender).then(send, () =>
    send({ error: 'Companion unavailable. Run npm run dev, then retry.' }),
  )
  return true
})
chrome.tabs.onRemoved.addListener((tab) => {
  void release('active' + tab)
  void release('warm' + tab)
})
chrome.action.onClicked.addListener(() => {
  void chrome.tabs.create({ url: base })
})
