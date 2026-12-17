import { matrix, rad } from './math.ts'
import type { Scene } from './schema.ts'
import { values } from './validate.ts'

function hue(r: number, g: number, b: number) {
  const hi = Math.max(r, g, b),
    lo = Math.min(r, g, b),
    span = hi - lo
  if (hi < 90 || span < 32) return NaN
  return (
    (60 * ((hi === r ? (g - b) / span : hi === g ? 2 + (b - r) / span : 4 + (r - g) / span) + 6)) % 360
  )
}
const distance = (a: number, b: number) => Math.min(Math.abs(a - b), 360 - Math.abs(a - b))
// Estimate three independently colored shafts with principal component analysis.
// Return to the supplied camera whenever the evidence is weak or inconsistent.
export function alignBasis(scene: Scene, w: number, h: number, rgba: Uint8ClampedArray) {
  const colors = scene.colors
    .slice(0, 3)
    .map((c) => hue(parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5), 16)))
  if (colors.some((a, i) => !Number.isFinite(a) || colors.some((b, j) => i !== j && distance(a, b) < 25)))
    return
  const groups: number[][][] = colors.map(() => [])
  for (let y = 0; y < h; y++)
    for (let x = 0; x < w; x++) {
      if ((x - w / 2) ** 2 + (y - h / 2) ** 2 > (h * 0.32) ** 2) continue
      const offset = (x + y * w) * 4
      const angle = hue(rgba[offset], rgba[offset + 1], rgba[offset + 2])
      if (!Number.isFinite(angle)) continue
      const diff = colors.map((a) => distance(angle, a)),
        best = Math.min(...diff)
      if (best < 24) groups[diff.indexOf(best)].push([x, h - y])
    }
  const lines = groups.map((pts) => {
    const n = pts.length,
      x = pts.reduce((s, p) => s + p[0], 0) / n,
      y = pts.reduce((s, p) => s + p[1], 0) / n
    let a = 0,
      b = 0,
      d = 0
    for (const [u, v] of pts) {
      a += (u - x) ** 2
      b += (u - x) * (v - y)
      d += (v - y) ** 2
    }
    const angle = 0.5 * Math.atan2(2 * b, a - d),
      nx = Math.sin(angle),
      ny = -Math.cos(angle)
    return { n, x, y, nx, ny, rhs: nx * x + ny * y, quality: Math.hypot(a - d, 2 * b) / (a + d) }
  })
  if (lines.some((l) => l.n < 12 || l.quality < 0.48)) return
  let xx = 0,
    xy = 0,
    yy = 0,
    tx = 0,
    ty = 0
  for (const { nx, ny, rhs } of lines) {
    xx += nx * nx
    xy += nx * ny
    yy += ny * ny
    tx += nx * rhs
    ty += ny * rhs
  }
  const det = xx * yy - xy * xy
  if (det < 0.18) return
  const cx = (yy * tx - xy * ty) / det,
    cy = (xx * ty - xy * tx) / det
  if (Math.hypot(cx - w / 2, cy - h / 2) > h * 0.17) return
  const directions = lines.map((l) => Math.atan2(l.y - cy, l.x - cx))
  const v = values(scene),
    m = matrix(scene.data, v.progress / 100, v.scale)
  function error(az: number, el: number) {
    const ca = Math.cos(az * rad),
      sa = Math.sin(az * rad),
      ce = Math.cos(el * rad),
      se = Math.sin(el * rad)
    let loss = 0
    for (let i = 0; i < 3; i++) {
      const x = m[3 * i],
        y = m[3 * i + 1],
        z = m[3 * i + 2]
      const u = x * ca + y * sa,
        q = (-x * sa + y * ca) * se + z * ce
      if (Math.hypot(u, q) < 0.12) return 10
      loss += 1 - Math.cos(Math.atan2(q, u) - directions[i])
    }
    return loss
  }
  let best = error(scene.camera.azimuth, scene.camera.elevation),
    camera = scene.camera
  if (best < 0.04) return
  for (let az = -180; az <= 180; az += 2)
    for (let el = -76; el <= 76; el += 2) {
      const loss = error(az, el)
      if (loss < best) {
        best = loss
        camera = { ...scene.camera, azimuth: az, elevation: el }
      }
    }
  if (best < 0.045) return camera
}
