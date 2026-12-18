import assert from 'node:assert/strict'
import { join } from 'node:path'
import { test } from 'node:test'
import { cache } from '../src/companion/process.ts'
import { SampleCache, openingSamples } from '../src/hosted/file-reader.ts'

test('only full server YouTube sources qualify for decoded samples', () => {
  const source = {
    file: join(cache, 'yt-abcdefghijk.mp4'),
    duration: 160,
    total: 160,
    offset: 0,
    audio: true,
    signature: 'source',
  }
  assert.ok(openingSamples(source))
  for (const variant of [
    { offset: 10 },
    { playback: true },
    { file: '' },
    { file: join(cache, 'file-' + 'a'.repeat(32)) },
    { file: join(cache, 'yt-abcdefghijk-0-74.mp4') },
    { file: join(cache, 'profile-1', 'yt-abcdefghijk.mp4') },
    { file: join(cache + '-other', 'yt-abcdefghijk.mp4') },
  ])
    assert.equal(openingSamples({ ...source, ...variant }), undefined)
})

test('sample reuse is bounded by size, recency, item count and absolute age', (t) => {
  t.mock.timers.enable({ apis: ['setTimeout'] })
  const clips = new SampleCache(5)
  clips.set('a', Buffer.from('AB'))
  clips.set('b', Buffer.from('CDE'))
  assert.equal(clips.get('a')?.toString(), 'AB')
  clips.set('a', Buffer.from('XXX'))
  clips.set('c', Buffer.from('FGH'))
  assert.equal(clips.get('b'), undefined)
  assert.equal(clips.get('c')?.toString(), 'FGH')
  clips.set('huge', Buffer.alloc(6))
  assert.equal(clips.get('huge'), undefined)
  t.mock.timers.tick(899999)
  assert.equal(clips.get('a')?.toString(), 'AB')
  t.mock.timers.tick(1)
  assert.equal(clips.get('a'), undefined)
  const tiny = new SampleCache()
  for (let i = 0; i <= 512; i++) tiny.set(String(i), Buffer.from([1]))
  assert.equal(tiny.get('0'), undefined)
  assert.ok(tiny.get('1'))
})
