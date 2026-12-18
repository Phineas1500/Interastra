import '../client/app.css'
import '../client/player.css'
import './welcome.css'
import { accountPage } from '../client/account.ts'
import { examples } from '../client/examples.ts'
import { draw } from '../client/draw.ts'
import { btn, el } from '../client/ui.ts'
const app = document.querySelector<HTMLElement>('#app')!
const nav = el('nav')
const brand = el('strong', 'brand', 'Interastra')
const mark = el('span', 'brandmark')
const logo = el('img')
logo.alt = ''
logo.src = 'logo.svg'
mark.append(logo)
brand.prepend(mark)
nav.append(brand)
const spread = el('div', 'welcome')
app.append(nav, spread)
accountPage(spread, nav)

const scene = structuredClone(examples.cone)
const example = el('figure', 'miniLesson')
const board = el('div', 'demoBoard')
const canvas = el('canvas')
canvas.setAttribute('role', 'img')
canvas.setAttribute(
  'aria-label',
  'A plane intersects a double cone. Change the angle to reveal different conic sections.',
)
const header = el('div', 'miniTitle')
const name = el('strong')
header.append(el('span', '', 'Conic sections'), name)
const control = el('div', 'miniAngle')
const range = el('input')
Object.assign(range, { min: '0', max: '80', step: '1', type: 'range', value: '32', id: 'angle' })
const angle = el('label', '', 'Plane tilt')
angle.htmlFor = range.id
const value = el('output')
value.htmlFor.add(range.id)
const presets = el('div', 'miniPresets')
for (const [text, t] of [
  ['Circle', 0],
  ['Ellipse', 32],
  ['Parabola', 45],
  ['Hyperbola', 65],
] as const) {
  presets.append(
    btn(text, () => {
      range.value = String(t)
      paint()
    }),
  )
}
const paint = () => {
  scene.controls[0].value = range.valueAsNumber
  value.textContent = range.value + '°'
  range.setAttribute('aria-valuetext', value.textContent)
  range.style.setProperty('--value', (range.valueAsNumber / 80) * 100 + '%')
  const result = draw(canvas, scene, scene.camera)
  name.textContent = result.name
  presets
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', String(b.textContent === result.name)))
}
range.oninput = paint
control.append(angle, range, value)
board.append(header, canvas, control, presets)
example.append(
  board,
  el('figcaption', '', 'Try the slider. This example runs locally without signing in.'),
)
spread.append(example)
new ResizeObserver(paint).observe(canvas)
void document.fonts.ready.then(paint)
