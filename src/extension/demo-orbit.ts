// A small, local interactive illustration for the two onboarding pages. It
// never contacts the backend, loads a lesson, or impersonates a generated one.
export function preview() {
  const panel = document.querySelector<HTMLElement>('.sample')!
  const row = document.createElement('div')
  row.className = 'sampleHead'
  const heading = document.createElement('h2')
  heading.textContent = 'Satellite orbit'
  const caption = document.createElement('span')
  caption.textContent = 'Interactive preview'
  row.append(heading, caption)
  const canvas = document.createElement('canvas')
  canvas.setAttribute('role', 'img')
  canvas.setAttribute(
    'aria-label',
    'A satellite moves more quickly near Earth and more slowly farther away. Adjust the eccentricity to change the orbit.',
  )
  const controls = document.createElement('div')
  controls.className = 'sampleControls'
  const play = document.createElement('button')
  play.className = 'play'
  const slider = document.createElement('input')
  slider.type = 'range'
  slider.id = 'eccentricity'
  slider.min = '0'
  slider.max = '0.8'
  slider.step = '0.01'
  slider.value = '0.53'
  const label = document.createElement('label')
  label.htmlFor = slider.id
  label.textContent = 'Eccentricity'
  const output = document.createElement('output')
  output.htmlFor.add(slider.id)
  controls.append(play, label, output, slider)
  panel.append(row, canvas, controls)
  const ctx = canvas.getContext('2d')!
  const tau = 2 * Math.PI
  let time = 0.57,
    last = 0,
    frame = 0
  let running = !matchMedia('(prefers-reduced-motion: reduce)').matches
  function draw() {
    const width = canvas.clientWidth
    const height = canvas.clientHeight
    const ratio = Math.min(devicePixelRatio, 2)
    if (!width || !height) return
    if (canvas.width !== Math.round(width * ratio) || canvas.height !== Math.round(height * ratio)) {
      canvas.width = Math.round(width * ratio)
      canvas.height = Math.round(height * ratio)
    }
    ctx.setTransform(canvas.width / 500, 0, 0, canvas.height / 360, 0, 0)
    ctx.clearRect(0, 0, 500, 360)
    const a = 200,
      e = Number(slider.value)
    const b = 157 * Math.sqrt(1 - e * e)
    const focus = a * e
    const point = (mean: number) => {
      let E = mean
      for (let i = 0; i < 8; i++) E -= (E - e * Math.sin(E) - mean) / (1 - e * Math.cos(E))
      return [a * Math.cos(E), -b * Math.sin(E)] as const
    }
    ctx.save()
    ctx.translate(250, 180)
    ctx.rotate(-0.22)
    ctx.beginPath()
    ctx.ellipse(0, 0, a, b, 0, 0, tau)
    ctx.strokeStyle = '#ffdc73'
    ctx.lineWidth = 2
    ctx.stroke()
    for (let i = 0; i < 12; i++) {
      const angle = (i * tau) / 12
      ctx.beginPath()
      ctx.moveTo(focus, 0)
      for (let j = 0; j <= 36; j++) ctx.lineTo(...point(angle + (tau * j) / 432))
      ctx.closePath()
      ctx.fillStyle = i % 2 === 0 ? '#ffda6230' : '#ffdf6908'
      ctx.fill()
      ctx.strokeStyle = '#ffdf6960'
      ctx.lineWidth = 0.55
      ctx.stroke()
    }
    ctx.save()
    ctx.translate(focus, 0)
    const r = 33
    const light = ctx.createRadialGradient(-12, -13, 2, 3, 5, 36)
    light.addColorStop(0, '#a7e3ff')
    light.addColorStop(0.33, '#3e9bea')
    light.addColorStop(0.84, '#17427e')
    light.addColorStop(1, '#0e2a51')
    ctx.beginPath()
    ctx.arc(0, 0, r, 0, tau)
    ctx.fillStyle = light
    ctx.shadowColor = '#55bdff99'
    ctx.shadowBlur = 22
    ctx.fill()
    ctx.shadowBlur = 0
    ctx.lineWidth = 1.3
    ctx.strokeStyle = '#9bdbff'
    ctx.stroke()
    ctx.clip()
    ctx.rotate(0.54)
    ctx.strokeStyle = '#cff4ff75'
    ctx.lineWidth = 0.8
    for (let i = 0; i < 4; i++) {
      ctx.beginPath()
      ctx.ellipse(0, 0, Math.max(0.2, Math.sin((i * Math.PI) / 8) * r), r, 0, 0, tau)
      ctx.stroke()
    }
    for (let i = -3; i <= 3; i++) {
      const y = Math.sin((i * Math.PI) / 8)
      ctx.beginPath()
      ctx.ellipse(0, r * y, r * Math.sqrt(1 - y * y), 3 * Math.sqrt(1 - y * y), 0, 0, tau)
      ctx.stroke()
    }
    ctx.restore()
    const [x, y] = point(time)
    ctx.beginPath()
    ctx.moveTo(focus, 0)
    ctx.lineTo(x, y)
    ctx.strokeStyle = '#fff1a4'
    ctx.lineWidth = 1
    ctx.stroke()
    ctx.beginPath()
    ctx.arc(x, y, 6.4, 0, tau)
    ctx.fillStyle = '#fff8b1'
    ctx.shadowColor = '#f9ce64'
    ctx.shadowBlur = 14
    ctx.fill()
    ctx.restore()
  }
  function update() {
    output.value = Number(slider.value).toFixed(2)
    draw()
  }
  function tick(now: number) {
    if (last) time = (time + (Math.min(64, now - last) * tau) / 13800) % tau
    last = now
    draw()
    if (running && !document.hidden) frame = requestAnimationFrame(tick)
  }
  function sync() {
    cancelAnimationFrame(frame)
    last = 0
    play.setAttribute('aria-label', running ? 'Pause preview' : 'Play preview')
    play.dataset.playing = String(running)
    if (running && !document.hidden) frame = requestAnimationFrame(tick)
  }
  play.onclick = () => {
    running = !running
    sync()
  }
  slider.oninput = update
  document.addEventListener('visibilitychange', sync)
  new ResizeObserver(draw).observe(canvas)
  update()
  sync()
}
