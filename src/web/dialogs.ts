import { el, btn, icon, action } from '../client/ui.ts'
import { fmt } from '../core/format.ts'
import { api, type Link } from './session.ts'
import { isLocal, watchLink, type Experiment } from './model.ts'
import { forget, listItems, type Item } from './library.ts'
import { localSupported } from './source.ts'
export const byId = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
export const button = (id: string) => byId<HTMLButtonElement>(id)
export const input = (id: string) => byId<HTMLInputElement>(id)
const modal = byId<HTMLDialogElement>('modal')
const body = byId('dialogBody')
const note = byId('notice')
let timer = 0
export const message = (e: unknown) =>
  e instanceof Error ? e.message : 'Something interrupted the request. Please try again.'
export function toast(value: string) {
  clearTimeout(timer)
  note.textContent = value
  note.hidden = false
  timer = window.setTimeout(() => (note.hidden = true), 4300)
}
export function dialog(name: string) {
  byId('dialogName').textContent = name
  const panel = el('div', 'dialogContent')
  body.replaceChildren(panel)
  if (!modal.open) modal.showModal()
  else button('close').focus()
  body.scrollTop = 0
  return panel
}
export function close() {
  modal.close()
}
button('close').append(icon('close'))
button('close').onclick = close
modal.onclick = (e) => {
  if (e.target !== modal) return
  const r = modal.getBoundingClientRect()
  if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close()
}
function topic(parent: HTMLElement, heading: string, text: string) {
  parent.append(el('h3', '', heading), el('p', '', text))
}
export function outbound(text: string, url: string) {
  const a = el('a', 'outbound', text)
  a.href = url
  a.rel = 'noreferrer'
  a.target = '_blank'
  a.append(icon('external'))
  return a
}
export function extension() {
  const box = dialog('Interastra for Chrome')
  box.append(
    el(
      'p',
      '',
      'Explore a lesson from its YouTube page. The extension reads permitted playback when the web server can’t retrieve a video.',
    ),
  )
  const a = el('a', 'make', 'Download for Chrome')
  a.download = 'Interastra-for-Chrome.zip'
  a.href = '/Interastra-for-Chrome.zip'
  a.append(icon('download'))
  box.append(a, el('p', 'fine', 'Competition build for desktop Chrome. Install it manually.'))
  const list = el('ol')
  for (const line of [
    'Unzip the download.',
    'Open chrome://extensions and turn on Developer mode.',
    'Click Load unpacked and choose the extracted folder.',
    'Refresh the YouTube tab and click Make interactive.',
  ])
    list.append(el('li', '', line))
  box.append(list)
  topic(
    box,
    'What gets shared',
    'On request, the extension sends the selected lesson or short samples of its frames and sound through Interastra to OpenAI. The microphone stays off. Use only videos you’re allowed to analyze.',
  )
  box.append(
    el(
      'p',
      'fine',
      'The competition allowance is shared and time limited. Previously generated scenes are available during a pause while cached.',
    ),
  )
}
export function upload() {
  const box = dialog('Open a video file')
  box.append(
    el(
      'p',
      '',
      'Choose a video you’re allowed to analyze. Interastra reads it in your browser and sends sampled frames and sound to GPT-6.3 Astra through our server.',
    ),
  )
  topic(
    box,
    'What stays private',
    'Your original file and filename stay on this device. The server can cache the experiment and a reference frame for up to seven days. File experiments cannot be shared by link.',
  )
  if (localSupported())
    box.append(
      btn(
        'Choose video and start',
        () => {
          close()
          input('file').click()
        },
        'make',
      ),
    )
  else box.append(el('p', 'fine', 'To use a local file, open this page in desktop Chrome or Edge.'))
}
export function info() {
  const box = dialog('How Interastra works')
  topic(
    box,
    'Start with a lesson',
    'Paste a YouTube URL you’re authorized to analyze. A link without a timestamp lets Astra survey the lesson and choose a highlight. Include a time to explore a particular example.',
  )
  topic(
    box,
    'Move a control',
    'The diagrams are working models. Move a slider or play the simulation. Compare can show the sampled frame, play the source and explore another moment. You can also describe a change to the available controls.',
  )
  topic(
    box,
    'Check the assumptions',
    'Experiments are generated from sampled evidence and can contain mistakes. Review the source and assumptions before relying on a result.',
  )
  topic(
    box,
    'Available during the competition',
    'No account is required. Up to 50 Astra requests per browser per UTC day are available while shared funds last. One experiment may use several requests. Playing with controls is free.',
  )
  topic(
    box,
    'When a link is unavailable',
    'Some videos can play in an embed but cannot be retrieved by the server. Try the Chrome extension or select a file you’re allowed to use. The four example experiments work without live generation.',
  )
  box.append(btn('About the Chrome extension', extension, 'textAction'))
}
export function privacy() {
  const box = dialog('Privacy')
  topic(
    box,
    'Your videos',
    'When you request an experiment, Interastra sends the video ID and time to our server. It tries to obtain an authorized source. Playback uses YouTube’s privacy-enhanced embed on a separate origin. Opening the four examples alone does not contact YouTube.',
  )
  topic(
    box,
    'Astra requests',
    'Our server sends sampled frames, short audio segments and your requested changes to OpenAI. Only local controls run when you move a slider. Use videos you have permission to analyze. Do not include private information.',
  )
  topic(
    box,
    'Storage',
    'Saved experiments live in this browser. The comparison image stays in the tab’s memory and is left out of browser saves and links. A secure first-party cookie identifies your browser for up to 30 days. Our server caches retrieved sources, reference frames and experiments for up to seven days. It keeps pseudonymous request counts and billing totals to enforce limits and prevent abuse.',
  )
  topic(
    box,
    'Sharing',
    'When you create a link, we store a snapshot of the experiment, its settings, the YouTube video ID and timestamp for 30 days. Anyone with the link can view and copy it. Your edit messages, account information and video files are excluded. Revoke links in Saved before clearing site data.',
  )
  box.append(
    outbound('OpenAI data controls', 'https://platform.openai.com/docs/guides/your-data'),
    outbound('YouTube privacy', 'https://policies.google.com/privacy'),
  )
}
export function details(entry: Experiment, extra?: string) {
  const box = dialog('About this experiment'),
    s = entry.base.scene
  topic(box, 'What’s in the lesson', s.seen)
  topic(box, 'Why it works', s.why)
  topic(box, 'Try this', s.check)
  if (s.assumptions.length) {
    box.append(el('h3', '', 'Assumptions'))
    const ul = el('ul')
    for (const line of s.assumptions) ul.append(el('li', '', line))
    box.append(ul)
  }
  const media = entry.base.audio ? 'sampled frames and original sound' : 'sampled frames only'
  box.append(
    el(
      'p',
      'fine',
      'Astra used ' + media + '. ' + (extra ?? 'Check the model against the original lesson.'),
    ),
  )
  if (!isLocal(entry.base.id))
    box.append(outbound('Open lesson at ' + fmt(entry.base.at), watchLink(entry.base)))
}
const urlFor = (code: string) => location.origin + '/#s=' + code
function copyBox(box: HTMLElement, code: string) {
  const row = el('div', 'copyRow')
  const link = el('input')
  link.value = urlFor(code)
  link.readOnly = true
  link.ariaLabel = 'Shareable experiment link'
  link.onclick = () => link.select()
  const copy = btn(
    'Copy link',
    async () => {
      try {
        await navigator.clipboard.writeText(link.value)
        copy.textContent = 'Copied'
      } catch {
        link.focus()
        link.select()
        copy.textContent = 'Select link'
      }
    },
    'make',
  )
  row.append(link, copy)
  box.append(row)
}
export function share(entry: Experiment) {
  const box = dialog('Share this experiment')
  box.append(
    el('h3', '', entry.state.title),
    el(
      'p',
      '',
      'Anyone with the link can try the current settings and see the YouTube source and timestamp. The snapshot excludes your edit messages and video files.',
    ),
  )
  box.append(el('p', 'fine', 'Links expire in 30 days. You can revoke them from Saved in this browser.'))
  const create = btn(
    'Create link',
    async () => {
      create.disabled = true
      try {
        const r = await api<Link>('share', entry)
        create.remove()
        copyBox(box, r.code)
        box.append(
          el(
            'p',
            'fine',
            'Expires ' +
              new Date(r.deadline).toLocaleDateString() +
              '. Changes after sharing stay private.',
          ),
        )
      } catch (e) {
        create.disabled = false
        box.append(el('p', 'error', message(e)))
      }
    },
    'make',
  )
  box.append(create)
}
export function savedCount() {
  const count = listItems().length
  const node = byId('savedCount')
  node.hidden = !count
  node.textContent = String(count)
}
export function itemButton(item: Item, pick: (item: Item) => void) {
  const open = btn(
    '',
    () => {
      close()
      pick(item)
    },
    'openItem',
  )
  open.append(
    el('span', '', item.entry.state.title),
    el(
      'small',
      '',
      fmt(item.entry.base.at) +
        ' · ' +
        (item.entry.proof.startsWith('example/') ? 'Example' : 'Astra') +
        ' · ' +
        new Date(item.modified).toLocaleDateString(),
    ),
  )
  return open
}
export function library(pick: (item: Item) => void, removed: (key: string) => void) {
  const panel = dialog('Saved experiments')
  const list = el('div', 'saveList')
  panel.append(
    el('p', 'fine', 'Stored in this browser. Open an experiment to continue from your last settings.'),
    list,
  )
  function render() {
    list.replaceChildren()
    const rows = listItems()
    if (!rows.length) list.append(el('p', 'empty', 'Save an example or make your first experiment.'))
    for (const item of rows) {
      const row = el('div', 'saveRow')
      const del = action('bin', 'Remove ' + item.entry.state.title, () => {
        const confirm = btn(
          'Remove',
          () => {
            forget(item.key)
            removed(item.key)
            savedCount()
            render()
          },
          'danger',
        )
        del.replaceWith(confirm)
        confirm.focus()
        confirm.onblur = () => confirm.replaceWith(del)
      })
      row.append(itemButton(item, pick), del)
      list.append(row)
    }
  }
  render()
  const shared = btn(
    'Manage shared links',
    async () => {
      shared.disabled = true
      try {
        const { links } = await api<{ links: Link[] }>('links')
        if (!panel.isConnected) return
        const area = dialog('Shared links')
        if (!links.length) area.append(el('p', '', 'No active links from this browser.'))
        for (const link of links) {
          const row = el('section', 'linkItem')
          row.append(el('h3', '', link.title))
          copyBox(row, link.code)
          const del = btn(
            'Revoke link',
            async () => {
              if (del.textContent === 'Revoke link') {
                del.textContent = 'Confirm removal'
                return
              }
              try {
                const { removed } = await api<{ removed: boolean }>('revoke', { code: link.code })
                if (!removed) throw Error('This link could not be removed.')
                row.replaceChildren(el('p', '', 'Link revoked.'))
              } catch (e) {
                row.append(el('p', 'error', message(e)))
              }
            },
            'danger',
          )
          row.append(del)
          area.append(row)
        }
        area.append(btn('Back to saved experiments', () => library(pick, removed), 'textAction'))
      } catch (e) {
        shared.disabled = false
        panel.append(el('p', 'error', message(e)))
      }
    },
    'textAction',
  )
  panel.append(shared)
}
