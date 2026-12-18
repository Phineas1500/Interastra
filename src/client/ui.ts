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
export type SymbolName = keyof typeof paths
const paths = {
  account: 'M16 8a4 4 0 1 1-8 0 4 4 0 1 1 8 0M4 20v-1a6 6 0 0 1 6-5h4a6 6 0 0 1 6 5v1',
  external: 'M13 5h6v6m0-6L9 15M8 5H5v14h14v-3',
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
  undo: 'M3 9h11a6 6 0 0 1 0 12M8 4l-5 5 5 5',
  cube: 'M12 2 21 7v10l-9 5-9-5V7zM3 7l9 5 9-5M12 12v10',
  source: 'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2zM10 9l5 3-5 3z',
  play: 'M7 4l12 8-12 8z',
  pause: 'M8 5v14m8-14v14',
  step: 'M5 5l11 7-11 7zM19 5v14',
  download: 'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',
  refresh: 'M20 9a8 8 0 0 0-14-3L3 9m0-6v6h6M4 15a8 8 0 0 0 14 3l3-3m0 6v-6h-6',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 14v5q0 2 2 2h12q2 0 2-2v-5',
  settings:
    'M3 6h3m6 0h9M3 18h9m6 0h3M12 6a3 3 0 1 1-6 0 3 3 0 1 1 6 0M18 18a3 3 0 1 1-6 0 3 3 0 1 1 6 0',
  volume: 'M3 9h4l5-5v16l-5-5H3zM16 8q3 4 0 8m3-11q6 7 0 14',
  mute: 'M3 9h4l5-5v16l-5-5H3zM16 9l6 6m-6 0 6-6',
  shrink: 'M4 9h5V4M20 9h-5V4M4 15h5v5M20 15h-5v5',
  history: 'M3 11a9 9 0 1 1 2 7M3 5v6h6m3-4v5l3 2',
  next: 'M9 5l7 7-7 7',
  tick: 'M4 12l5 5L20 6',
  compare: 'M9 4H5Q3 4 3 6v12q0 2 2 2h4M15 4h4q2 0 2 2v12q0 2-2 2h-4M12 2v20',
  drag: 'M7 8l-4 4 4 4m10-8 4 4-4 4',
  circle: 'M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0',
  ellipse: 'M22 12a10 6 0 1 1-20 0 10 6 0 1 1 20 0',
  parabola: 'M3 4Q12 36 21 4',
  hyperbola: 'M3 3Q17 12 3 21M21 3Q7 12 21 21',
  escape: 'M2 19Q10 19 18 4M13 4h5l1 5',
  rotate: 'M2 12a10 5 0 1 1 5 4.3M2 8v4h4M12 2v20',
  scope: 'M12 2v4m0 12v4M2 12h4m12 0h4M20 12a8 8 0 1 1-16 0 8 8 0 1 1 16 0M12 12h.01',
  chapters: 'M3 5h4v3H3zm8 1.5h10M3 11h4v3H3zm8 1.5h10M3 17h4v3H3zm8 1.5h10',
  pencil: 'M4 16 17 3q1-1 2 0l2 2q1 1 0 2L8 20l-5 1zM15 5l4 4',
  bin: 'M3 6h18m-16 0 1 14q0 1 1 1h10q1 0 1-1l1-14M9 6V3h6v3M10 10v7m4-7v7',
  info: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 11v5m0-9v.5',
  trace: 'M4 6h4q4 0 4 4v4q0 4 4 4h5M3 18h2m12-12h4M18 15l3 3-3 3',
  clock: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',
}
export function icon(name: SymbolName) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'),
    p = document.createElementNS(svg.namespaceURI, 'path')
  svg.setAttribute('viewBox', '0 0 24 24')
  svg.setAttribute('aria-hidden', 'true')
  svg.setAttribute('class', 'icon-' + name)
  p.setAttribute('d', paths[name])
  if (name === 'more') p.setAttribute('stroke-width', '4')
  svg.append(p)
  if (name === 'cube') {
    const slice = document.createElementNS(svg.namespaceURI, 'path')
    slice.setAttribute('d', 'M3 12 12 7 21 12 12 17Z')
    slice.setAttribute('class', 'section')
    slice.setAttribute('fill', 'currentColor')
    slice.setAttribute('stroke', 'none')
    svg.append(slice)
  }
  return svg
}
export function action(name: SymbolName, label: string, fn: () => void, cls = 'tool') {
  const b = btn('', fn, cls)
  b.title = label
  b.setAttribute('aria-label', label)
  b.append(icon(name))
  return b
}
export function choice(name: SymbolName, label: string, fn: () => void, cls = '') {
  const b = btn(label, fn, cls)
  b.prepend(icon(name))
  return b
}
export const ext = location.protocol === 'chrome-extension:'
export async function rpc(op: string, data: unknown = {}) {
  try {
    const response =
      __STANDALONE__ || ext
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
      : Error(
          __DEMO__
            ? 'Demo unavailable. Check your connection and retry.'
            : __HOSTED__
              ? 'Private server unavailable. Connect to Tailscale and retry.'
              : __STANDALONE__
                ? 'Interastra could not reach its browser session. Refresh this tab and retry.'
                : 'Companion offline. Run npm run dev in Interastra, then retry.',
        )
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
