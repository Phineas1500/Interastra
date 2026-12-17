import { build } from 'esbuild'
import { chromium } from 'playwright'
import { resolve, join } from 'node:path'
import { run, temp, clean } from '../src/companion/process.ts'
import { examples } from '../src/client/examples.ts'

const bundle = await build({
  stdin: {
    contents: "import {draw} from './src/client/draw.ts'; window.render=draw",
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  bundle: true,
  write: false,
})
const browser = await chromium.launch({ channel: 'chromium', headless: true })
const page = await browser.newPage({ viewport: { width: 1280, height: 720 } })
await page.setContent(
  '<body style="margin:0;background:#0a101c"><canvas style="width:1280px;height:720px"></canvas>',
)
await page.addScriptTag({ content: bundle.outputFiles[0].text })
const narrations: Record<string, string[]> = {
  cone: [
    'Take a double cone. The angle from its axis to either side is forty five degrees. A level cut gives a circle.',
    'Now tilt the cutting plane. Look at the closed curve in yellow. It is an ellipse.',
    'The plane is now parallel to one side. At this boundary, we get a parabola.',
    'Tip it even further. The plane reaches both halves, producing two branches of a hyperbola.',
  ],
  orbit: [
    'A satellite is launched sideways ten thousand kilometers from the center of the Earth. The circular speed depends on the mass.',
    'Adding a little more speed gives an ellipse. The Earth sits at one focus, away from the center.',
    'Equal areas take equal times. The satellite moves more quickly when it is closer to Earth.',
    'Give it enough speed, and the satellite escapes. There is no longer a closed orbit.',
  ],
  network: [
    'Start with two inputs, then follow the connections to a pair of hidden neurons.',
    'Multiply by a weight and add a bias. Apply the sigmoid to get an activation between zero and one.',
    'Two hidden signals are combined to give a single prediction. Compare it to the target value of one.',
    'To learn, adjust the first weight and bias against the gradient. That lowers our squared error.',
  ],
}
try {
  for (const [kind, s] of Object.entries(examples)) {
    if (process.argv[2] && process.argv[2] !== kind) continue
    const cwd = temp()
    try {
      const args: string[] = []
      for (let i = 0; i < 4; i++) {
        const value = (
          {
            cone: [0, 32, 45, 67],
            orbit: [6.31, 7.2, 7.2, 9.5],
            network: [0.8, 0.8, 0.8, 0.8],
          } as Record<string, number[]>
        )[kind][i]
        s.controls[0].value = value
        if (kind === 'orbit' && i === 2) s.layers.push('areas')
        await page.evaluate(
          ({ s, i }) => {
            const el = document.querySelector('canvas')!,
              c = el.getContext('2d')!
            const r = (window as any).render(el, s, s.camera, i === 2 ? 650 : 0, s, i + 1)
            c.textAlign = 'left'
            c.fillStyle = '#dceaff'
            c.font = '500 29px Helvetica Neue'
            c.fillText(s.title, 52, 66)
            c.fillStyle = s.colors[2]
            c.font = '600 42px Helvetica Neue'
            c.fillText(r.name, 52, 122)
            c.font = '28px Helvetica Neue'
            c.fillStyle = s.colors[1]
            c.fillText(s.controls[0].label + '  ' + s.controls[0].value + s.controls[0].unit, 52, 665)
            c.textAlign = 'right'
            c.fillStyle = '#87a5bf'
            c.font = '23px Helvetica Neue'
            c.fillText('Interastra    /    ' + (i + 1) + ' of 4', 1220, 665)
          },
          { s, i },
        )
        await page.screenshot({ path: join(cwd, i + '.png') })
        const voice = await run('espeak', ['-s', '150', '-w', i + '.wav', narrations[kind][i]], { cwd })
        if (voice.code) throw Error(voice.err)
        args.push('-i', i + '.wav')
      }
      const r = await run(
        'ffmpeg',
        [
          '-v',
          'error',
          '-y',
          '-framerate',
          '1/10',
          '-i',
          '%d.png',
          ...args,
          '-filter_complex',
          [1, 2, 3, 4].map((i) => '[' + i + ':a]apad,atrim=0:10[a' + i + ']').join(';') +
            ';[a1][a2][a3][a4]concat=n=4:v=0:a=1[a]',
          '-map',
          '0:v',
          '-map',
          '[a]',
          '-vf',
          'fps=12,format=yuv420p',
          '-c:v',
          'libx264',
          '-crf',
          '15',
          '-c:a',
          'aac',
          '-movflags',
          '+faststart',
          resolve('samples/' + kind + '.mp4'),
        ],
        { cwd },
      )
      if (r.code) throw Error(r.err)
      console.log('Created ' + kind)
    } finally {
      clean(cwd)
    }
  }
} finally {
  await browser.close()
}
