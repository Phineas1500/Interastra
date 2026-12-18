import assert from 'node:assert/strict'
import { test } from 'node:test'
import { examples } from '../src/client/examples.ts'
import { rotation, traceTurns } from '../src/core/math.ts'
import { validateScene, validateAnalysis } from '../src/core/validate.ts'
import { expandOpening, openingReply } from '../src/hosted/opening.ts'
import { isOpening } from '../src/hosted/selection.ts'
import type { Snapshot } from '../src/core/schema.ts'
import { ground } from '../src/hosted/lesson.ts'

const base: Snapshot = { id: 'abcdefghijk', at: 0, duration: 350, intent: '', scope: 'moment' }
const { version: _v, marks: _m, camera: _c, controls, ...cone } = examples.cone
const example = {
  ...cone,
  controls: controls.map(({ min, max, step, value, ...fields }) => ({
    ...fields,
    range: [min, max, step, value],
  })),
  at: 12,
  audio: { at: 12.125, detail: 'A plane intersects both halves.' },
  drawing: [],
  suggestions: ['Set the plane tilt to 45°'],
}
const decode = (raw: unknown) => expandOpening(openingReply.parse({ experiment: raw }))

test('the opening path leaves exact, custom, selected, middle and indexing requests alone', () => {
  const item = decode(example).analysis.concepts[0]
  assert.equal(isOpening(base), true)
  assert.equal(isOpening({ ...base, at: 15 }), true)
  assert.equal(isOpening({ ...base, at: 2, duration: 30 }), false)
  for (const q of [{ at: 16 }, { intent: 'Keep this frame' }, { exact: true }, { selected: item }])
    assert.equal(isOpening({ ...base, ...q }), false)
  for (const scope of ['prepare', 'whole', 'index'] as const)
    assert.equal(isOpening({ ...base, scope }), false)
})

test('polar openings trace the complete curve, including negative radii and fractional turns', () => {
  const polar = {
    ...example,
    kind: 'polar',
    controls: [
      { key: 'time', label: 'Time', unit: 's', range: [0, 12, 0.01, 1] },
      { key: 'frequency', label: 'Frequency', unit: 'Hz', range: [0.1, 1, 0.01, 0.5] },
      { key: 'radius', label: 'Offset', unit: '', range: [0.1, 3, 0.01, 1.5] },
    ],
    data: [1.2, 0.5, 0, -2, 1 / 3, 60, 0.7, 2, -90],
    labels: ['x', 'y'],
    layers: ['grid', 'vectors'],
  }
  const { scene, analysis } = decode(polar)
  const s = validateScene(scene)
  assert.equal(s.kind, 'rotation')
  assert.equal(validateAnalysis(analysis, 0, 350, true).concepts[0].representation, s.kind)
  assert.equal(traceTurns(s.data), 6)
  for (const f of [-0.5, 0.25]) {
    for (let i = 0; i <= 240; i++) {
      const t = ((i / 40) * 1) / Math.abs(f)
      const angle = 2 * Math.PI * t * f
      const radius =
        1.5 +
        1.2 * Math.cos(angle / 2) -
        2 * Math.cos(angle / 3 + Math.PI / 3) +
        0.7 * Math.sin(2 * angle)
      const [x, y] = rotation(t, f, 1.5, s.data).at(-1)!
      assert.ok(Math.hypot(x - radius * Math.cos(angle), y - radius * Math.sin(angle)) < 1e-10)
    }
  }
  for (const data of [[], [2, 1], [0, 2, 30], [1, 33, 0], [1, 2, 490], [21, 2, 0], Array(12).fill(1)])
    assert.throws(() => decode({ ...polar, data }))
})
test('compact answers keep evidence, units and numeric ranges, with no invented section span', () => {
  const result = decode(example)
  const scene = validateScene(result.scene)
  assert.deepEqual(scene.controls, controls)
  assert.equal(scene.why, example.why)
  assert.equal(scene.check, example.check)
  assert.equal(scene.assumptions[0], example.assumptions[0])
  const a = validateAnalysis(result.analysis, 0, 350, true)
  const c = a.concepts[0]
  assert.deepEqual([c.start, c.anchor, c.end, c.visual.at], [12, 12, 12, 12])
  assert.deepEqual(c.audio, example.audio)
  assert.deepEqual(c.suggestions, example.suggestions)
  assert.deepEqual(
    c.variables,
    controls.map((c) => c.label),
  )
  ground(a, { times: [12], audio: [[10, 16]], reads: [] }, 350)
  assert.throws(() => ground(a, { times: [10], audio: [[10, 16]], reads: [] }, 350))
  assert.throws(() => ground(a, { times: [12], audio: [[1, 4]], reads: [] }, 350))
  assert.throws(() => validateAnalysis(a, 0, 350, false))
  assert.equal(decode(null).scene, null)
  assert.equal(decode(null).analysis.concepts.length, 0)
})

test('opening diagrams expand fixed and moving geometry and retain normal safety checks', () => {
  const diagram = {
    ...example,
    kind: 'diagram',
    colors: null,
    controls: [{ key: 'distance', label: 'Distance', unit: 'm', range: [0, 5, 0.1, 2] }],
    drawing: [
      { type: 'point', label: 'Origin', ink: 0, xy: [-2, 0], to: [] },
      { type: 'arrow', label: 'Position', ink: 1, xy: [-2, 0, -1, 0], to: [-2, 0, 3, 0] },
    ],
  }
  const scene = validateScene(decode(diagram).scene)
  assert.equal(scene.marks[0].bind, '')
  assert.equal(scene.marks[1].bind, 'distance')
  assert.deepEqual(scene.marks[1].target, [
    [-2, 0, 0],
    [3, 0, 0],
  ])
  assert.ok(scene.colors.includes(scene.marks[1].color))
  for (const invalid of [
    { drawing: diagram.drawing.map((d) => ({ ...d, to: [] })) },
    { drawing: diagram.drawing.map((d) => ({ ...d, xy: [0, 1, 2] })) },
    { drawing: diagram.drawing.map((d) => ({ ...d, ink: 4 })) },
    { controls: [{ ...diagram.controls[0], range: [0, 1, 0.01, 5] }] },
    { controls: [{ ...diagram.controls[0], key: 'constructor' }] },
    { html: '<script>' },
  ])
    assert.throws(() => validateScene(decode({ ...diagram, ...invalid }).scene))
})
