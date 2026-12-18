import { usageSettings } from '../core/account.ts'
const local = (path: string) => chrome.runtime.getURL(path)
const callbackRule = 13
let creating: Promise<void> | undefined
async function ensure() {
  if (creating) return creating
  if (
    (
      await chrome.runtime.getContexts({
        contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
        documentUrls: [local('offscreen.html')],
      })
    ).length
  )
    return
  if (!creating)
    creating = chrome.offscreen
      .createDocument({
        url: 'offscreen.html',
        reasons: [chrome.offscreen.Reason.WORKERS],
        justification:
          'Run a dedicated worker for local lesson data, protected sign-in and streamed model results.',
      })
      .finally(() => {
        creating = undefined
      })
  return creating
}
async function engine(op: string, data: unknown = {}, tab?: number) {
  await ensure()
  const result = await chrome.runtime.sendMessage({ target: 'engine', op, data, tab })
  if (!result) throw Error()
  return result
}

const captures = new Map<string, { tab: number; nonce: string }>()
export async function browserHttp(op: string, data: any, tab?: number, nonce?: string) {
  if (op === 'cancel' && captures.has(data.job)) {
    const owner = captures.get(data.job)!
    captures.delete(data.job)
    void chrome.tabs
      .sendMessage(owner.tab, { op: 'stopCapture', nonce: owner.nonce, job: data.job }, { frameId: 0 })
      .catch(() => {})
  }
  const result = await engine(op, data, tab)
  if (op === 'start' && result.capture && tab !== undefined && nonce) {
    const job = result.job
    captures.set(job, { tab, nonce })
    const capture = { op: 'frames', nonce, job, id: data.id, at: data.at, whole: data.scope === 'whole' }
    void chrome.tabs
      .sendMessage(tab, capture, { frameId: 0 })
      .catch(() => null)
      .then((sample) => {
        if (!captures.delete(job)) return
        return engine('frames', { job, sample }, tab).catch(() => {})
      })
  }
  return result
}

// This is an HTTP loopback callback for this extension's own OAuth attempt.
// Chrome delivers the navigation to the bundled receiver before network I/O.
// Only the sign-in tab, random port, callback path and top-level GET match.
async function listen(tab: number, port: number) {
  if (!Number.isInteger(port) || port < 49152 || port > 65535) throw Error()
  await chrome.declarativeNetRequest.updateSessionRules({
    removeRuleIds: [callbackRule],
    addRules: [
      {
        id: callbackRule,
        priority: 1,
        condition: {
          tabIds: [tab],
          resourceTypes: [chrome.declarativeNetRequest.ResourceType.MAIN_FRAME],
          requestMethods: [chrome.declarativeNetRequest.RequestMethod.GET],
          regexFilter: '^http://127[.]0[.]0[.]1:' + port + '/auth/callback[?](.*)$',
        },
        action: {
          type: chrome.declarativeNetRequest.RuleActionType.REDIRECT,
          redirect: { regexSubstitution: local('return.html') + '#\\1' },
        },
      },
    ],
  })
}
async function clearListener(tab?: number, port?: number) {
  const current = (await chrome.declarativeNetRequest.getSessionRules()).find(
    (r) => r.id === callbackRule,
  )
  if (
    !current ||
    (tab !== undefined && current.condition.tabIds?.[0] !== tab) ||
    (port !== undefined && !current.condition.regexFilter?.includes(':' + port + '/'))
  )
    return false
  await chrome.declarativeNetRequest.updateSessionRules({ removeRuleIds: [callbackRule] })
  return true
}
const lessonTab = (tab: number) => 'from-' + tab
export async function openBrowserAccount(from?: number) {
  const account = await chrome.tabs.create({ url: local('account.html'), active: true })
  if (account.id && from !== undefined)
    await chrome.storage.session.set({ [lessonTab(account.id)]: from })
}
export function setup() {
  chrome.runtime.onInstalled.addListener(({ reason }) => {
    if (reason !== 'install') return
    // Some unpacked installs report another install at browser startup.
    // A returning user should be able to go straight to their lesson.
    void chrome.storage.local.get('introShown').then(async ({ introShown }) => {
      if (introShown) return
      await openBrowserAccount()
      await chrome.storage.local.set({ introShown: true })
    })
  })
  chrome.tabs.onRemoved.addListener((tab) => {
    void chrome.storage.session.remove(lessonTab(tab))
    void clearListener(tab).then((removed) => {
      if (removed) void engine('closed', {}, tab).catch(() => {})
    })
  })
}
const denied = { error: 'Reopen the Interastra account page to continue.' }
export async function control(msg: any, sender: chrome.runtime.MessageSender) {
  if (sender.id !== chrome.runtime.id) return denied
  if (
    !sender.tab &&
    sender.url === local('offscreen.html') &&
    msg.target === 'expired' &&
    Number.isInteger(msg.port)
  ) {
    await clearListener(undefined, msg.port)
    return {}
  }
  const tab = sender.tab?.id
  if (tab === undefined || sender.frameId !== 0 || !sender.url) return denied
  const url = new URL(sender.url)
  const target = url.origin + url.pathname
  if (target === local('return.html') && msg.op === 'return') {
    if (!(await clearListener(tab))) return denied
    return engine('return', msg.data, tab)
  }
  if (target !== local('account.html')) return denied
  if (msg.op === 'usage') {
    await chrome.tabs.create({ url: usageSettings })
    return {}
  }
  if (msg.op === 'clear') return engine('clear', {}, tab)
  const origin = lessonTab(tab)
  const from = (await chrome.storage.session.get(origin))[origin]
  if (msg.op === 'lesson') {
    if (typeof from === 'number') {
      const old = await chrome.tabs.get(from).catch(() => undefined)
      if (old?.url?.startsWith('https://www.youtube.com/watch?')) {
        await chrome.tabs.update(from, { active: true })
        if (old.windowId !== sender.tab?.windowId)
          await chrome.windows.update(old.windowId, { focused: true })
        await chrome.tabs.remove(tab)
        return {}
      }
    }
    await chrome.tabs.create({ url: 'https://www.youtube.com/' })
    return {}
  }
  if (msg.op !== 'account') return denied
  // Navigating back without completing consent cancels this tab's attempt.
  if (msg.data?.action === 'read' && (await clearListener(tab))) await engine('closed', {}, tab)
  if (msg.data?.action === 'begin') {
    const allowed = await chrome.permissions.contains({
      origins: ['https://auth.openai.com/*', 'https://api.openai.com/*', 'http://127.0.0.1/*'],
    })
    if (!allowed)
      return { error: 'Allow Interastra’s OpenAI and loopback site access in Chrome before signing in.' }
  }
  const answer = await engine(msg.op, msg.data, tab)
  if (answer.error) return answer
  if (msg.data.action !== 'begin') return { ...answer, fromLesson: typeof from === 'number' }
  try {
    const url = new URL(answer.target)
    if (url.origin !== 'https://auth.openai.com' || url.pathname !== '/api/accounts/authorize')
      throw Error()
    await listen(tab, answer.port)
    await chrome.tabs.update(tab, { url: url.href })
    return { started: true }
  } catch {
    await clearListener(tab)
    await engine('closed', {}, tab)
    return { error: 'Chrome could not start sign-in. Check Interastra’s site access and retry.' }
  }
}
