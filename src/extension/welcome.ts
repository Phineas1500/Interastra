import './welcome.css'
import { preview } from './demo-orbit.ts'
import { fmt } from '../core/format.ts'
preview()
const state = document.querySelector<HTMLElement>('#state')!
const usage = document.querySelector<HTMLElement>('#usage')!
const check = document.querySelector<HTMLButtonElement>('#refresh')!
const notice = document.querySelector<HTMLElement>('#notice')!
const watch = document.querySelector<HTMLAnchorElement>('#watch')!
const example = document.querySelector<HTMLElement>('#example')!
async function update() {
  check.disabled = true
  state.dataset.state = 'pending'
  state.textContent = 'Checking demo access…'
  usage.textContent = '—'
  notice.textContent = ''
  example.hidden = true
  watch.href = 'https://www.youtube.com/'
  watch.textContent = 'Open YouTube ↗'
  try {
    const r = await chrome.runtime.sendMessage({ op: 'connection' })
    if (r?.connection !== 'api') throw Error(r?.error || 'Check your connection and try again.')
    state.textContent = r.paused ? 'Demo paused' : 'Demo connected'
    state.dataset.state = r.paused ? 'paused' : 'online'
    usage.textContent = r.calls + ' of ' + r.limit
    if (
      r.example &&
      /^[\w-]{11}$/.test(r.example.id) &&
      Number.isFinite(r.example.at) &&
      r.example.at >= 0 &&
      r.example.at < 86400
    ) {
      watch.href =
        'https://www.youtube.com/watch?v=' + r.example.id + '&t=' + Math.floor(r.example.at) + 's'
      watch.textContent = 'Try a YouTube example ↗'
      example.hidden = false
      example.textContent =
        'A saved experiment is available at ' +
        fmt(r.example.at) +
        '. You can also open any lesson you have permission to analyze.'
    }
    if (r.paused)
      notice.textContent =
        r.reason === 'ended'
          ? 'The demo allowance has ended. You can still open saved scenes.'
          : r.reason === 'provider'
            ? 'New requests are paused. Try a saved scene or contact the host.'
            : 'The daily limit has been reached. Saved scenes are still available.'
  } catch (e) {
    state.textContent = 'Demo unavailable'
    state.dataset.state = 'offline'
    notice.textContent = e instanceof Error ? e.message : 'Check your connection and try again.'
  } finally {
    check.disabled = false
  }
}
check.onclick = update
void update()
