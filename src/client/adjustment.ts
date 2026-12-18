import { clamp, type Control } from '../core/schema.ts'
import { pretty } from './draw.ts'
import { el, btn } from './ui.ts'

export function adjustment(
  ctrl: Control,
  caption: string,
  original: number,
  record: () => void,
  change: (n: number) => void,
) {
  const group = el('div', 'range')
  const input = el('input')
  const text = el('label', '', caption)
  input.type = 'range'
  input.id = 'adjust-' + ctrl.key
  input.min = String(ctrl.min)
  input.max = String(ctrl.max)
  input.step = 'any'
  text.htmlFor = input.id
  const valueButton = btn('', () => edit(), 'readout')
  valueButton.setAttribute('aria-label', 'Enter ' + caption)
  const output = el('output')
  output.setAttribute('aria-live', 'off')
  valueButton.append(output)
  const number = el('input', 'numeric')
  number.type = 'number'
  number.min = input.min
  number.max = input.max
  number.step = String(ctrl.step)
  number.setAttribute('aria-label', caption + ' value' + (ctrl.unit ? ' in ' + ctrl.unit : ''))
  number.hidden = true
  const scale = el('div', 'scale')
  const origin = el('button', 'origin')
  const percent = (n: number) => (100 * (n - ctrl.min)) / (ctrl.max - ctrl.min) + '%'
  scale.style.setProperty('--initial', percent(original))
  const suffix = (ctrl.unit && !['°', '%', '×'].includes(ctrl.unit) ? ' ' : '') + ctrl.unit
  const decimals = Math.min(10, Math.max(3, Math.ceil(-Math.log10(ctrl.step)) + 1))
  const format = (n: number) => pretty(n, decimals) + suffix
  let last: number | undefined,
    initialEntry = ''
  const restore = () => {
    if (last === original) return
    record()
    change(original)
    input.focus({ preventScroll: true })
  }
  origin.type = 'button'
  origin.title = 'Restore ' + caption + ' to ' + format(original)
  origin.setAttribute('aria-label', origin.title)
  origin.onclick = restore
  valueButton.title = 'Enter a value from ' + format(ctrl.min) + ' to ' + format(ctrl.max)
  scale.append(input, origin)
  group.append(text, valueButton, number, scale)
  function edit() {
    number.value = initialEntry = String(Number(input.valueAsNumber.toFixed(decimals)))
    number.hidden = false
    valueButton.hidden = true
    number.focus({ preventScroll: true })
    number.select()
  }
  function finish(save: boolean, focus: boolean) {
    if (number.hidden) return
    const n = number.valueAsNumber
    number.hidden = true
    valueButton.hidden = false
    if (focus) valueButton.focus({ preventScroll: true })
    if (!save || number.value === initialEntry || !Number.isFinite(n)) return
    const next = clamp(n, ctrl.min, ctrl.max)
    if (next !== input.valueAsNumber) {
      record()
      change(next)
    }
  }
  number.onkeydown = (e) => {
    if (e.key === 'Enter' || e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      finish(e.key === 'Enter', true)
    }
  }
  number.onblur = () => finish(true, false)
  let recording = false
  input.onpointerdown = () => {
    recording = false
  }
  input.onpointerup = input.onpointercancel = () => {
    recording = false
  }
  input.onkeydown = (e) => {
    let value = input.valueAsNumber
    const delta = ctrl.step * (e.shiftKey ? 10 : 1)
    switch (e.key) {
      case 'ArrowRight':
      case 'ArrowUp':
        value += delta
        break
      case 'ArrowLeft':
      case 'ArrowDown':
        value -= delta
        break
      case 'PageUp':
        value += ctrl.step * 10
        break
      case 'PageDown':
        value -= ctrl.step * 10
        break
      case 'Home':
        value = ctrl.min
        break
      case 'End':
        value = ctrl.max
        break
      default:
        return
    }
    e.preventDefault()
    value = clamp(value, ctrl.min, ctrl.max)
    if (value === last) return
    if (!e.repeat || !recording) record()
    recording = true
    change(value)
  }
  input.oninput = () => {
    const n = input.valueAsNumber
    const next =
      n === ctrl.max || n === ctrl.min
        ? n
        : clamp(ctrl.min + Math.round((n - ctrl.min) / ctrl.step) * ctrl.step, ctrl.min, ctrl.max)
    if (next === last) {
      input.valueAsNumber = next
      return
    }
    if (!recording) {
      record()
      recording = true
    }
    change(next)
  }
  function update(n: number) {
    if (n === last && input.valueAsNumber === n) return
    last = n
    input.value = String(n)
    input.style.setProperty('--value', percent(n))
    output.value = format(n)
    input.setAttribute('aria-valuetext', output.value)
    origin.disabled = Math.abs(original - n) < 1e-9
    valueButton.setAttribute('aria-label', 'Enter ' + caption + ', currently ' + output.value)
  }
  return { input, group, update }
}
