import './server.css'
const state = document.querySelector<HTMLElement>('#state')!
const usage = document.querySelector<HTMLElement>('#usage')!
const check = document.querySelector<HTMLButtonElement>('#refresh')!
async function update() {
  check.disabled = true
  state.dataset.state = 'pending'
  state.textContent = 'Checking the connection…'
  usage.textContent = '—'
  try {
    const r = await chrome.runtime.sendMessage({ op: 'connection' })
    if (r?.connection !== 'api') throw Error()
    state.textContent = r.paused ? 'Oracle connected · API paused' : 'Connected to Oracle'
    state.dataset.state = r.paused ? 'paused' : 'online'
    usage.textContent = r.calls + ' of ' + r.limit
  } catch {
    state.textContent = 'Offline · Check your Tailscale connection'
    state.dataset.state = 'offline'
  } finally {
    check.disabled = false
  }
}
check.onclick = update
void update()
