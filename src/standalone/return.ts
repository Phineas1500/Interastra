// This web-accessible page has no privileges to read account information.
// Discard the one-use callback fragment before rendering or making requests.
const query = location.hash.slice(1)
history.replaceState(null, '', 'return.html')
async function finish() {
  let outcome = 'failed'
  try {
    if (query && window.top === window) {
      const r = await chrome.runtime.sendMessage({ op: 'return', data: { query } })
      if (['failed', 'declined', 'permission', 'connected', 'busy'].includes(r?.outcome))
        outcome = r.outcome
    }
  } catch {
    /* Never display provider errors or callback data. */
  }
  if (window.top === window) location.replace(chrome.runtime.getURL('account.html?outcome=' + outcome))
}
void finish()
