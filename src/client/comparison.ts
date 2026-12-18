import { choice, el, icon } from './ui.ts'
import { fmt } from '../core/format.ts'

// Local samples use the paused player itself. No watch-page pixels or paths
// ever cross the extension boundary. Live frames come from the validated job.
export function still(video: HTMLVideoElement) {
  if (!video.videoWidth || !video.videoHeight || video.readyState < 2) return
  const preview = el('canvas')
  preview.width = Math.min(video.videoWidth, 1440)
  preview.height = Math.max(1, Math.round((preview.width * video.videoHeight) / video.videoWidth))
  const ctx = preview.getContext('2d')
  if (!ctx) return
  ctx.drawImage(video, 0, 0, preview.width, preview.height)
  return preview.toDataURL('image/jpeg', 0.94)
}

export function comparison(bar: HTMLElement, viewport: HTMLElement, source: string, at: number) {
  const frame = el('img')
  frame.alt = 'Lesson frame at ' + fmt(at)
  frame.draggable = false
  frame.src = source
  const button = choice('compare', 'Compare', () => toggle(overlay.hidden), 'compare')
  button.setAttribute('aria-pressed', 'false')
  button.title = 'Compare the lesson frame with the experiment'
  const overlay = el('div', 'comparison')
  const divider = el('div', 'divider')
  const handle = el('span', 'handle')
  handle.append(icon('drag'))
  const range = el('input')
  range.type = 'range'
  range.min = '0'
  range.max = '100'
  range.value = '50'
  range.setAttribute('aria-label', 'Reveal original lesson frame')
  const update = () => {
    overlay.style.setProperty('--split', range.value + '%')
    range.setAttribute(
      'aria-valuetext',
      range.value + '% lesson, ' + (100 - range.valueAsNumber) + '% experiment',
    )
  }
  range.oninput = update
  // A drag can start anywhere on the image.
  // Keep pointer capture across both sides of the divider and the iframe edge.
  const reveal = (event: PointerEvent) => {
    if (!range.hasPointerCapture(event.pointerId)) return
    const bounds = overlay.getBoundingClientRect()
    if (!bounds.width) return
    range.valueAsNumber = Math.round(((event.clientX - bounds.left) * 100) / bounds.width)
    update()
  }
  range.onpointerdown = (event) => {
    if (!event.isPrimary || event.button !== 0) return
    event.preventDefault()
    range.focus({ preventScroll: true })
    range.setPointerCapture(event.pointerId)
    overlay.classList.add('dragging')
    reveal(event)
  }
  range.onlostpointercapture = () => overlay.classList.remove('dragging')
  range.onpointermove = range.onpointerup = reveal
  update()
  overlay.append(frame, divider, handle, range)
  overlay.hidden = true
  const key = el('div', 'compareKey')
  key.append(el('span', '', 'Lesson ' + fmt(at)), icon('compare'), el('span', '', 'Experiment'))
  bar.append(key, button)
  viewport.append(overlay)
  frame.onerror = () => {
    toggle(false)
    button.hidden = true
  }
  function toggle(on: boolean) {
    bar.classList.toggle('comparing', on)
    overlay.classList.remove('dragging')
    overlay.hidden = !on
    button.setAttribute('aria-pressed', String(on))
    if (on) range.focus({ preventScroll: true })
    else if (button.isConnected) button.focus({ preventScroll: true })
  }
  return () => {
    if (overlay.hidden) return false
    toggle(false)
    return true
  }
}
