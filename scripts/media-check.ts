import { source, prepare, windowAt } from '../src/companion/media.ts'
const req = {
  id: process.argv[2] || 'sample-cone',
  at: Number(process.argv[3] || 17),
  duration: Number(process.argv[4] || 40),
  scope: 'moment' as const,
  intent: '',
}
const signal = new AbortController().signal
const m = await source.resolve(req, console.log, signal)
const metrics = {}
const p = await prepare(m, windowAt(req.at, m.offset, m.duration), req.at, signal, console.log, metrics)
console.log(p.times, p.transcript.slice(-3), metrics)
