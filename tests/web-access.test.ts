import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { parseLesson, seconds, examples, example, validateExperiment } from '../src/web/model.ts'
import { networkPrefix, WebAccess } from '../src/hosted/web-access.ts'
import { values } from '../src/core/validate.ts'
test('YouTube addresses and precise clocks are canonicalized before acquisition', () => {
  const id = 'aZ_3gJ-6777'
  for (const link of [
    'https://www.youtube.com/watch?v=' + id + '&t=444s',
    'https://youtu.be/' + id + '?t=7m24s',
    'm.youtube.com/watch?v=' + id + '#t=07:24',
    'www.youtube.com/shorts/' + id + '?start=444',
    'https://www.youtube-nocookie.com/embed/' + id + '?start=444',
  ])
    assert.deepEqual(parseLesson(link), { id, at: 444 })
  assert.equal(seconds('1h2m3.4s'), 3723.4)
  assert.equal(seconds('1:02:03.4'), 3723.4)
  assert.equal(parseLesson('youtu.be/' + id).at, 0)
  for (const bad of [
    '//localhost/file',
    'javascript:alert(1)',
    'http://youtube.com.evil.example/watch?v=' + id,
    'https://evil@youtu.be/' + id,
    'https://youtu.be/' + id + '?t=-12',
    'youtu.be/' + id + '?t=25h',
    'https://youtu.be:444/' + id,
    'youtu.be/sample-cone',
    'youtube.com/watch?v=' + id + '&v=' + id,
    'file:///secret',
    'https://youtube.com/playlist?list=' + id,
  ])
    assert.throws(() => parseLesson(bad))
})
test('share only authenticated scene snapshots with bounded control edits', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'interastra-link-'))
  let app = new WebAccess(dir)
  t.after(() => {
    app.close()
    rmSync(dir, { recursive: true, force: true })
  })
  for (const ex of examples) {
    const e = example(ex)
    const ctrl = e.state.controls.find((c) => c.key === ex.focus)!
    ctrl.value = ctrl.min
    assert.equal(values(validateExperiment(e).state)[ctrl.key], ctrl.min)
    assert.equal(app.verify(e).base.id, ex.base.id)
    assert.throws(() => app.verify({ ...e, proof: 'example/impostor' }))
    assert.throws(() => app.verify({ ...e, extra: 'private' }))
  }
  const exp = app.issue(examples[0].base)
  const tamper = structuredClone(exp)
  tamper.state.title = tamper.base.scene.title = 'Injected title'
  assert.throws(() => app.share('me', tamper))
  assert.throws(() => app.share('me', { ...exp, state: { ...exp.state, seen: 'other' } }))
  assert.throws(() => app.share('me', app.issue({ ...examples[0].base, id: 'file-' + '1'.repeat(32) })))
  exp.state.controls[0].value = exp.state.controls[0].min
  const { code, deadline } = app.share('me', exp)
  assert.equal(app.share('me', exp).code, code)
  assert.equal(app.links('outsider').length, 0)
  assert.equal(app.revoke('outsider', code), false)
  app.close()
  app = new WebAccess(dir)
  assert.equal(app.links('me')[0].code, code)
  assert.deepEqual(app.open(code), exp)
  assert.throws(() => app.open(code, deadline))
  assert.equal(app.revoke('me', code), true)
  assert.throws(() => app.open(code))
})
test('signed browser cookies and scoped network identity survive restarts without cross-client access', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'interastra-session-'))
  let app = new WebAccess(dir)
  t.after(() => {
    app.close()
    rmSync(dir, { recursive: true, force: true })
  })
  const s = app.session(undefined, true)!
  assert.match(s.cookie!, /HttpOnly; Secure; SameSite=Strict/)
  assert.equal(app.session(undefined, false), undefined)
  assert.equal(app.session(s.cookie!.replace('=', '=0'), false), undefined)
  assert.notEqual(app.extension('7'.repeat(64)), s.owner)
  assert.throws(() => app.extension(''))
  app.close()
  app = new WebAccess(dir)
  assert.equal(app.session('a=b; ' + s.cookie, false)?.owner, s.owner)
  assert.equal(app.network('2001:0db8::b'), app.network('2001:db8:0:0:5::4'))
  assert.notEqual(app.network('192.0.2.15'), app.network('192.0.2.1'))
  assert.throws(() => networkPrefix('client, spoofed'))
})
