export function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', text = '') {
  const node = document.createElement(tag)
  if (cls) node.className = cls
  if (text) node.textContent = text
  return node
}
export function btn(label: string, action: () => void, cls = '') {
  const b = el('button', cls, label)
  b.type = 'button'
  b.onclick = action
  return b
}
const paths = {
  back: 'M20 12H4m7-7-7 7 7 7',
  reset: 'M3 12a9 9 0 1 0 3-6L3 9m0-6v6h6',
  view: 'M8 4H4v4m12-4h4v4M4 16v4h4m8 0h4v-4M8 12h8m-4-4v8',
  more: 'M5 12h.01M12 12h.01M19 12h.01',
  expand: 'M9 4H4v5M15 4h5v5M4 15v5h5m6 0h5v-5',
  close: 'M6 6l12 12M6 18 18 6',
  send: 'M12 20V4m-7 7 7-7 7 7',
  drop: 'M6 9l6 6 6-6',
  minus: 'M5 12h14',
  plus: 'M5 12h14M12 5v14',
  undo: 'M4 10h11a6 6 0 0 1 0 12M9 5l-5 5 5 5',
  cube: 'M12 2 21 7v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
  source: 'M4 4h16v16H4zM9 9l6 3-6 3z',
  play: 'M7 4l12 8-12 8z',
  pause: 'M8 5v14m8-14v14',
  step: 'M5 5l11 7-11 7zM19 5v14',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  refresh: 'M20 9a8 8 0 0 0-14-3L3 9m0-6v6h6M4 15a8 8 0 0 0 14 3l3-3m0 6v-6h-6',
}
export function icon(name: keyof typeof paths) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
    p = document.createElementNS(svg.namespaceURI, 'path')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  p.setAttribute('d', paths[name])
  if (name === 'more') p.setAttribute('stroke-width', '4')
  svg.append(p)
  return svg
}
export function action(name: keyof typeof paths, label: string, fn: () => void, cls = 'tool') {
  const b = btn('', fn, cls)
  b.title = label
  b.setAttribute('aria-label', label)
  b.append(icon(name))
  return b
}
export const ext = location.protocol === 'chrome-extension:'
export async function rpc(op: string, data: unknown = {}) {
  try {
    const response = ext
      ? await chrome.runtime.sendMessage({ op, data, nonce: location.hash.slice(1) })
      : await (
          await fetch('/' + op, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'X-Interastra': 'player' },
            body: JSON.stringify(data),
          })
        ).json()
    if (!response) throw Error()
    if (response.error) throw new RemoteError(response.error)
    return response
  } catch (e) {
    throw e instanceof RemoteError
      ? e
      : Error('Companion offline. Run npm run dev in Interastra, then retry.')
  }
}
class RemoteError extends Error {}
export function choose(accept: string, done: (f: File) => void) {
  const input = el('input')
  input.type = 'file'
  input.accept = accept
  input.onchange = () => {
    if (input.files?.[0]) done(input.files[0])
  }
  input.click()
}
