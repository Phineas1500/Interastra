import test, { type TestContext } from 'node:test'
import assert from 'node:assert/strict'
import { diagramView, draw } from '../src/client/draw.ts'
import { examples } from '../src/client/examples.ts'
import { catalog } from '../src/web/examples.ts'
import { validateScene } from '../src/core/validate.ts'
import type { Scene } from '../src/core/schema.ts'

const project = ([x, y]: number[]): [number, number] => [x, -y]
function setPixelRatio(t: TestContext) {
  const dpi = Object.getOwnPropertyDescriptor(globalThis, 'devicePixelRatio')
  Object.defineProperty(globalThis, 'devicePixelRatio', { value: 1, configurable: true })
  t.after(() => {
    if (dpi) Object.defineProperty(globalThis, 'devicePixelRatio', dpi)
    else Reflect.deleteProperty(globalThis, 'devicePixelRatio')
  })
}

test('the wave cursor and plotted sum agree at the current time for both bases', (t) => {
  setPixelRatio(t)
  const source = catalog.find((entry) => entry.base.scene.kind === 'waves')!
  const scene = validateScene(structuredClone(source.base.scene))
  scene.controls.find((c) => c.key === 'mix')!.value = 100
  const read = (basis: string, elapsed: number) => {
    let path: number[] = [],
      sum: number[] = [],
      value = ''
    const ctx = {
      setTransform() {},
      clearRect() {},
      fillRect() {},
      save() {},
      restore() {},
      setLineDash() {},
      beginPath() {
        path = []
      },
      lineTo(_x: number, y: number) {
        path.push(y)
      },
      stroke() {
        if (path.length > 10) sum = path
      },
      fill() {},
      strokeText() {},
      arc(x: number, y: number) {
        assert.equal(x, 300)
        assert.equal(y, sum[(sum.length - 1) / 2])
      },
      fillText(s: string) {
        if (s.startsWith('Sum = ')) value = s
      },
    }
    const canvas = {
      clientWidth: 600,
      clientHeight: 320,
      getContext: () => ctx,
    } as unknown as HTMLCanvasElement
    scene.labels = [basis]
    draw(canvas, scene, scene.camera, elapsed)
    return { sum, value }
  }
  const peak = read('cosine', 0)
  assert.equal(peak.value, 'Sum = 2')
  assert.equal(peak.sum[(peak.sum.length - 1) / 2], Math.min(...peak.sum))
  assert.equal(read('cosine', 0.5).value, 'Sum = -2')
  assert.equal(read('sine', 0).value, 'Sum = 0')
  assert.equal(read('sine', 0.125).value, 'Sum = 1.414')
})

const line: Scene['marks'][number] = {
  type: 'path',
  color: '#56cfff',
  label: 'Signal',
  points: [
    [1, 1, 0],
    [9, 1, 0],
  ],
  target: [
    [1, -1, 0],
    [9, -1, 0],
  ],
  bind: 'offset',
}

test('an offset, wide diagram fills the available width and keeps slider endpoints in view', () => {
  const { x, y, scale } = diagramView([line], project, 660, 320, 1)
  assert.equal(x + 5 * scale, 330)
  assert.equal(y, 160)
  assert.ok(scale * 8 > 520)
  for (const [a, b] of [...line.points, ...line.target]) {
    assert.ok(x + a * scale >= 50 && x + a * scale <= 610)
    assert.ok(y - b * scale >= 30 && y - b * scale <= 290)
  }
  assert.equal(diagramView([line], project, 660, 320, 2).scale, 2 * scale)
})

test('ring bounds include the full radius as the center and rim move', () => {
  const ring = {
    ...line,
    type: 'ring' as const,
    points: [
      [0, 0, 0],
      [0, 2, 0],
    ],
    target: [
      [3, 0, 0],
      [4, 0, 0],
    ],
  }
  const { x, y, scale } = diagramView([ring], project, 300, 280, 1)
  assert.equal(x - 2 * scale, 30)
  assert.equal(x + 4 * scale, 270)
  assert.equal(y, 140)
  assert.ok(y - 2 * scale > 0 && y + 2 * scale < 280)
})

test('an edge-on view stays finite when the projection collapses', () => {
  const view = diagramView([line], () => [0, 0], 180, 110, 1)
  assert.ok(Object.values(view).every(Number.isFinite))
  assert.equal(view.x, 90)
  assert.equal(view.y, 55)
})

test('a point and an arrow sharing a tip keep both captions clear of the tip', (t) => {
  setPixelRatio(t)
  const captions: number[] = []
  let point = NaN
  const ctx = {
    setTransform() {},
    clearRect() {},
    save() {},
    restore() {},
    beginPath() {},
    lineTo() {},
    setLineDash() {},
    stroke() {},
    fill() {},
    strokeText() {},
    measureText: () => ({ width: 36 }),
    arc(_x: number, y: number) {
      point = y
    },
    fillText(_s: string, _x: number, y: number) {
      captions.push(y)
    },
  }
  const canvas = {
    clientWidth: 600,
    clientHeight: 320,
    getContext: () => ctx,
  } as unknown as HTMLCanvasElement
  const scene: Scene = {
    ...examples.cone,
    kind: 'diagram',
    layers: [],
    camera: { azimuth: 0, elevation: 85, zoom: 1 },
    marks: [
      { ...line, type: 'point', label: 'Node', bind: '', points: [[1, 0, 0]], target: [] },
      {
        ...line,
        type: 'arrow',
        label: 'Vector',
        bind: '',
        points: [
          [-1, 0, 0],
          [1, 0, 0],
        ],
        target: [],
      },
    ],
  }
  draw(canvas, scene, scene.camera)
  assert.equal(captions.length, 2)
  assert.ok(captions.every((y) => Math.abs(y - point) >= 13))
  assert.ok(Math.abs(captions[0] - captions[1]) >= 18)
})
