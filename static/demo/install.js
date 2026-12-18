import { preview } from '../../src/extension/demo-orbit.ts'
preview()
const download = document.querySelector('#download')
const notice = document.querySelector('#notice')
const copy = document.querySelector('#copy')
const label = download.querySelector('span')
// Fragments stay out of HTTP URLs, referrer headers and infrastructure logs.
function invitation() {
  return location.hash.slice(1)
}
function ready() {
  const valid = /^[a-f0-9]{64}$/.test(invitation())
  download.disabled = !valid
  notice.textContent = valid ? '' : 'Open the full link your host shared to download the demo.'
}
window.addEventListener('hashchange', ready)
ready()
copy.onclick = async () => {
  try {
    await navigator.clipboard.writeText('chrome://extensions')
    notice.textContent = 'Copied. Paste the address into a new Chrome tab.'
  } catch {
    notice.textContent = 'Type chrome://extensions into a new Chrome tab.'
  }
}
download.onclick = async () => {
  const code = invitation()
  if (!/^[a-f0-9]{64}$/.test(code)) return ready()
  download.disabled = true
  label.textContent = 'Preparing ZIP…'
  notice.textContent = ''
  try {
    const r = await fetch('/download', {
      method: 'POST',
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      headers: { 'X-Interastra-Invite': code },
    })
    if (r.status === 403) throw Error('This invitation is no longer valid. Ask your host for a new link.')
    if (!r.ok || r.headers.get('Content-Type') !== 'application/zip') throw Error()
    const data = await r.blob()
    const href = URL.createObjectURL(data)
    const a = document.createElement('a')
    a.download = 'Interastra.zip'
    a.href = href
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(href), 30000)
    notice.textContent = 'Next, unzip Interastra.zip and follow the three steps below.'
  } catch (e) {
    notice.textContent = e.message?.startsWith('This invitation')
      ? e.message
      : 'Download interrupted. Check your connection and try again.'
  } finally {
    label.textContent = 'Download for Chrome'
    download.disabled = false
  }
}
