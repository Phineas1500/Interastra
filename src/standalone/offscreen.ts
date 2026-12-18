// The worker handles images, account verification and streaming while the
// MV3 service worker sleeps. Only an opted-in local session can be restored.
const engine = new Worker('engine.js', { name: 'Interastra' })
const calls = new Map<number, (result: unknown) => void>()
let counter = 0
engine.onmessage = (event) => {
  const { seq, result, expired } = event.data
  if (expired) {
    void chrome.runtime.sendMessage({ target: 'expired', port: expired })
    return
  }
  const reply = calls.get(seq)
  if (reply) {
    calls.delete(seq)
    reply(result)
  }
}
engine.onerror = () => {
  for (const reply of calls.values()) reply({ error: 'The browser session ended. Reopen Interastra.' })
  calls.clear()
}
chrome.runtime.onMessage.addListener((msg, sender, reply) => {
  if (
    msg?.target !== 'engine' ||
    sender.id !== chrome.runtime.id ||
    sender.tab ||
    (sender.url && sender.url !== chrome.runtime.getURL('worker.js'))
  )
    return
  const seq = ++counter
  calls.set(seq, reply)
  engine.postMessage({ seq, op: msg.op, data: msg.data, tab: msg.tab })
  return true
})
