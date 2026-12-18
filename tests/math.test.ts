import test from 'node:test'
import assert from 'node:assert/strict'
import {
  section,
  orbit,
  equalTimeSectors,
  forward,
  matrix,
  determinant,
  transform,
  rad,
  rotation,
  traceTurns,
  waveBasis,
  projectedRatio,
} from '../src/core/math.ts'
const near = (a: number, b: number, eps = 1e-8) =>
  assert.ok(Math.abs(a - b) < eps, 'Expected ' + b + ' got ' + a)
test('wave basis is explicit and legacy scenes retain their original sine phase', () => {
  near(waveBasis([])(0), 0)
  near(waveBasis(['sine'])(Math.PI / 2), 1)
  near(waveBasis(['cosine'])(0), 1)
  near(waveBasis(['cosine'])(Math.PI / 2), 0)
  near(waveBasis(['unrelated lesson text'])(0), 0)
})
test('Fourier traces span the joint period of all signed components when bounded', () => {
  assert.equal(traceTurns([1, -3, 0]), 1)
  assert.equal(traceTurns([1, 0.5, 90]), 2)
  const terms = [0.4, -1.5, 30, 0.1, 2 / 3, -45]
  const turns = traceTurns(terms)
  assert.equal(turns, 6)
  for (const f of [-2, 1, 2.5]) {
    const first = rotation(0.14, f, 1.8, terms).at(-1)!
    const last = rotation(0.14 + turns / Math.abs(f), f, 1.8, terms).at(-1)!
    first.forEach((v, i) => near(v, last[i]))
  }
  assert.equal(traceTurns([1, Math.SQRT2, 90]), 1)
})
test('cone points lie on both surfaces within the finite cone, and plot is isometric', () => {
  for (const h of [0.25, 0.65, 1.15]) {
    for (const tilt of [0, 0.001, 32, 44.999999, 45, 45.00001, 50, 67, 80]) {
      const { curves, plots } = section(tilt, h)
      assert.ok(curves.length)
      if (tilt === 67)
        assert.deepEqual(
          curves.map((c) => Math.sign(c[200][2])),
          [1, -1],
        )
      for (const [i, c] of curves.entries())
        for (const [j, [x, y, z]] of c.entries()) {
          near(x * x + y * y, z * z)
          near(z, h + x * Math.tan(tilt * rad))
          assert.ok(Math.abs(z) <= 2.600001)
          near(Math.hypot(x, y, z - h), Math.hypot(...plots[i][j]))
        }
    }
  }
  assert.deepEqual(
    [0, 32, 45, 67].map((t) => section(t, 0.6).name),
    ['Circle', 'Ellipse', 'Parabola', 'Hyperbola'],
  )
})
test('orbit has correct boundaries, period, impact and escape', () => {
  const m = orbit(7000, 7.5, 398600.44, 6371)
  near(m.v0, 7.546053, 1e-5)
  near(m.escape, 10.67173, 1e-4)
  const circ = orbit(7000, m.v0, 398600.44, 6371)
  assert.equal(circ.type, 'Circular')
  near(circ.period, 5828.51, 0.02)
  const impact = orbit(7000, 5, 398600.44, 6371)
  assert.equal(impact.type, 'Impact')
  assert.ok(impact.state(10000).ended)
  near(Math.hypot(...impact.state(10000).position), 6371)
  for (const f of [1, 1.1, 2]) {
    const esc = orbit(7000, m.escape * f, 398600.44, 6371)
    assert.equal(esc.type, 'Escape')
    assert.ok(Math.hypot(...esc.state(100000).position) > 100000)
  }
})
test('energy and angular momentum conserved over 1000 periods and symmetric time sectors', () => {
  const mu = 398600.44,
    r = 10000
  for (const speed of [5.8, 6.31, 8.18, 8.92861, Math.sqrt((2 * mu) / r), 10, 18]) {
    const model = orbit(r, speed, mu, 6371)
    for (let i = 0; i < 101; i++) {
      const t = ((isFinite(model.period) ? model.period * 1000.05 : 1e5) * i) / 100
      const { position: p, velocity: v } = model.state(t)
      near(0.5 * Math.hypot(...v) ** 2 - mu / Math.hypot(...p), 0.5 * speed ** 2 - mu / r, 1e-6)
      near(p[0] * v[1] - p[1] * v[0], r * speed, 1e-4)
    }
    if (isFinite(model.period) && model.e < 0.9) {
      const delta = model.period / 12
      const areas = [0, 5, 9].map((i) => {
        let prev = model.state(i * delta).position,
          sum = 0
        for (let j = 1; j <= 500; j++) {
          const q = model.state(i * delta + (j * delta) / 500).position
          sum += (prev[0] * q[1] - prev[1] * q[0]) / 2
          prev = q
        }
        return sum
      })
      for (const x of areas) near(x / ((r * speed * delta) / 2), 1, 0.00005)
    }
  }
})
test('distance bars integrate true arc length and agree with independent speed samples', () => {
  const r = 10000,
    mu = 398600.44,
    v0 = Math.sqrt(mu / r)
  for (const f of [0.92, 1, 1.18, 1.35]) {
    const model = orbit(r, v0 * f, mu, 3000)
    const result = equalTimeSectors(model, 900)!
    assert.ok(result)
    const { first, other, seconds, arcAKm, arcBKm } = result
    near(seconds, 900)
    near(result.areaKm2, (r * v0 * f * seconds) / 2, 1e-7)
    for (const [index, km] of [
      [first, arcAKm],
      [other, arcBKm],
    ]) {
      let distance = 0
      for (let i = 0; i < 500; i++) {
        const t = seconds * (index + (i + 0.5) / 500)
        distance += (Math.hypot(...model.state(t).velocity) * seconds) / 500
      }
      near(km / distance, 1, 1e-6)
    }
    if (f === 1) {
      near(arcAKm, arcBKm, 1e-7)
      near(arcAKm, v0 * seconds, 1e-7)
    } else assert.ok(Math.abs(arcAKm - arcBKm) > 1)
  }
  assert.equal(equalTimeSectors(orbit(r, v0 * Math.SQRT2, mu, 3000)), undefined)
  assert.equal(equalTimeSectors(orbit(r, v0 * 0.2, mu, 3000)), undefined)
})
test('sigmoid forward pass, finite difference gradient and loss descent', () => {
  const data = [0.4, -0.6, 0.8, 0.4, -0.8, 2, -1, -0.6],
    x = 0.8,
    w = 1.2,
    b = -0.3
  const s = forward(x, w, b, 1, data)
  near(s.h1, 0.60348324986)
  near(s.h2, 0.5)
  near(s.out, 1 / (1 + Math.exp(0.6 + 0.5 - 2 * 0.60348324986)))
  const grad = (forward(x, w + 1e-6, b, 1, data).loss - forward(x, w - 1e-6, b, 1, data).loss) / 2e-6
  near(grad, s.grad * x)
  assert.ok(forward(x, w - 2 * x * s.grad, b - 2 * s.grad, 1, data).loss < s.loss)
})
test('column vectors, interpolation and determinant', () => {
  const m = [1, 0, -1, 1, 1, 0, 1, 0, 1]
  assert.deepEqual(transform(matrix(m, 1, 1), 1, 0, 0), [1, 0, -1])
  assert.deepEqual(transform(matrix(m, 0, 1), 2, 3, 4), [2, 3, 4])
  near(determinant(m), 2)
  near(determinant(matrix(m, 1, 2)), 16)
  near(determinant([0, 3, 6, 1, 4, 7, 2, 5, 8]), 0)
})
test('phasor is a rotation, including signed frequencies, and projected diameters obey ratios', () => {
  for (let i = -100; i <= 100; i++) near(Math.hypot(...rotation(i / 97, -1, 1, [])[1]), 1)
  near(rotation(0.25, 1, 1, [])[1][1], 1)
  near(rotation(0.25, -1, 1, [])[1][1], -1)
  near(rotation(0, 1, 1, [1, 2, 0])[2][0], 2)
  near(projectedRatio(100 / 3.67, 3.67), 1)
})
