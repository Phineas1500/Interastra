import { fmt } from '../core/format.ts'
import { action, el, icon } from './ui.ts'

// The controls sit below the frame so they never hide a lecturer's annotations.
export function deck(video: HTMLVideoElement) {
  const shell = el('div', 'deck')
  const controls = el('div', 'mediaControls')
  const readout = el('time')
  const seek = el('input', 'seek')
  const toggle = () => {
    if (video.paused) void video.play().catch(() => {})
    else video.pause()
  }
  const play = action('play', 'Play lesson', toggle)
  const updatePlay = () => {
    const paused = video.paused
    play.title = paused ? 'Play lesson' : 'Pause lesson'
    play.setAttribute('aria-label', play.title)
    play.replaceChildren(icon(paused ? 'play' : 'pause'))
  }
  const sound = action('volume', 'Mute lesson', () => {
    video.muted = !video.muted
    if (!video.volume) video.volume = 1
  })
  const volume = el('input', 'volume')
  volume.type = 'range'
  volume.min = '0'
  volume.max = '1'
  volume.step = '0.01'
  volume.setAttribute('aria-label', 'Volume')
  volume.oninput = () => {
    video.volume = volume.valueAsNumber
    video.muted = !video.volume
  }
  const updateVolume = () => {
    const silent = video.muted || !video.volume
    sound.title = silent ? 'Unmute lesson' : 'Mute lesson'
    sound.setAttribute('aria-label', sound.title)
    sound.replaceChildren(icon(silent ? 'mute' : 'volume'))
    volume.valueAsNumber = video.muted ? 0 : video.volume
    volume.style.setProperty('--value', Number(volume.value) * 100 + '%')
  }
  const speed = el('select', 'speed')
  speed.setAttribute('aria-label', 'Playback speed')
  for (const n of [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2]) speed.append(new Option(n + '×', String(n)))
  speed.value = '1'
  speed.onchange = () => {
    video.playbackRate = Number(speed.value)
  }
  video.onratechange = () => {
    speed.value = String(video.playbackRate)
  }
  const full = action('expand', 'Full screen', async () => {
    if (document.fullscreenElement) await document.exitFullscreen()
    else await shell.requestFullscreen()
  })
  shell.onfullscreenchange = () => {
    const expanded = !!document.fullscreenElement
    full.replaceChildren(icon(expanded ? 'shrink' : 'expand'))
    full.title = expanded ? 'Exit full screen' : 'Full screen'
    full.setAttribute('aria-label', full.title)
  }
  seek.type = 'range'
  seek.step = '0.01'
  seek.min = '0'
  seek.setAttribute('aria-label', 'Seek in lesson')
  seek.oninput = () => {
    if (Number.isFinite(video.duration)) video.currentTime = seek.valueAsNumber
  }
  seek.onkeydown = (e) => {
    if (!['ArrowLeft', 'ArrowRight'].includes(e.key)) return
    e.preventDefault()
    video.currentTime += (e.key === 'ArrowLeft' ? -1 : 1) * (e.shiftKey ? 5 : 1)
  }
  function progress() {
    const t = video.currentTime
    const end = Number.isFinite(video.duration) ? video.duration : 0
    seek.disabled = !end
    seek.max = String(end)
    seek.value = String(t)
    seek.style.setProperty('--value', (end ? (t / end) * 100 : 0) + '%')
    seek.setAttribute('aria-valuetext', fmt(t) + ' of ' + fmt(end))
    readout.replaceChildren(el('b', '', fmt(t)), ' / ' + fmt(end))
  }
  video.onclick = toggle
  video.addEventListener('play', updatePlay)
  video.addEventListener('pause', updatePlay)
  video.addEventListener('volumechange', updateVolume)
  for (const event of ['timeupdate', 'loadedmetadata', 'durationchange', 'emptied'])
    video.addEventListener(event, progress)
  updateVolume()
  progress()
  const loud = el('div', 'loud')
  loud.append(sound, volume)
  controls.append(play, readout, seek, loud, speed, full)
  shell.append(video, controls)
  return shell
}

// Each sample gets a small illustration built from the geometry of its subject.
export function plate(kind: string) {
  const canvas = el('canvas', 'plate')
  canvas.width = 320
  canvas.height = 208
  canvas.setAttribute('aria-hidden', 'true')
  const c = canvas.getContext('2d')!
  c.scale(2, 2)
  const path = (x: number, y: number, u: number, v: number) => {
    c.beginPath()
    c.moveTo(x, y)
    c.lineTo(u, v)
    c.stroke()
  }
  function ellipse(x: number, y: number, rx: number, ry: number, fill = '', angle = 0) {
    c.beginPath()
    c.ellipse(x, y, rx, ry, angle, 0, 2 * Math.PI)
    if (fill) {
      c.fillStyle = fill
      c.fill()
    }
    c.stroke()
  }
  c.lineWidth = 1.6
  if (kind === 'cone') {
    c.strokeStyle = '#3453b9'
    for (const q of [-1, 1]) {
      const y = 52 + q * 37
      c.fillStyle = '#b0c4ff'
      c.beginPath()
      c.moveTo(80, 52)
      c.lineTo(44, y)
      c.lineTo(116, y)
      c.fill()
      for (let a = 0; a <= Math.PI; a += Math.PI / 10) {
        c.lineWidth = a === 0 || a > 3 ? 1.7 : 0.72
        path(80, 52, 80 + 36 * Math.cos(a), y + 8 * Math.sin(a))
      }
      ellipse(80, y, 36, 8, q === 1 ? '#94abff' : '#dfe6ff')
    }
    c.beginPath()
    c.moveTo(21, 35)
    c.lineTo(117, 14)
    c.lineTo(139, 38)
    c.lineTo(41, 58)
    c.closePath()
    c.fillStyle = '#fdfdffe0'
    c.fill()
    c.stroke()
    c.lineWidth = 3
    ellipse(84, 35, 20, 6, '#6e89ef', -0.23)
  } else if (kind === 'orbit') {
    c.strokeStyle = '#944820'
    for (let i = 0; i < 3; i++) ellipse(80, 52, 49 + 10 * i, 18 + 6 * i, '', -0.46)
    ellipse(80, 52, 23, 23, '#ee9a59')
    c.save()
    c.translate(80, 52)
    c.rotate(0.4)
    c.lineWidth = 1
    ellipse(0, 0, 11, 23)
    ellipse(0, 0, 23, 8)
    path(-23, 0, 23, 0)
    c.restore()
    c.lineWidth = 2.6
    c.beginPath()
    c.ellipse(80, 52, 59, 24, -0.46, 0, Math.PI)
    c.stroke()
    ellipse(130, 23, 6, 6, '#fff9f0')
  } else {
    c.strokeStyle = '#215e58'
    for (const start of [25, 79]) for (const end of [28, 76]) path(29, start, 80, end)
    for (const end of [28, 76]) path(80, end, 131, 52)
    for (const y of [25, 79]) ellipse(29, y, 8, 8, '#f6fffd')
    for (const y of [28, 76]) ellipse(80, y, 12, 12, '#79c8b7')
    ellipse(131, 52, 11, 11, '#1b7268')
    ellipse(131, 52, 5, 5, 'white')
  }
  return canvas
}
