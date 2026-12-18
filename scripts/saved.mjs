// Exercise the packaged extension in a disposable Chrome profile. Live checks
// use only known saved scenes. Explicit creation is covered by the mock alone.
import assert from 'node:assert/strict'
import { fmt } from '../src/core/format.ts'
import { read } from '../src/companion/process.ts'
import { ledger } from '../src/companion/astra.ts'
import { savedScenes } from '../src/companion/saved.ts'
import { browseScenes } from '../src/companion/concepts.ts'

const short = (t) => fmt(t).replace(/^0(?=\d:)/, '')
export async function exerciseSaved({ p, v, button, shot, at, id, mock, real }) {
  const calls = () => read(ledger)?.calls ?? 0
  const before = calls()
  const tag = (real ? 'saved-youtube-' : mock ? 'saved-mock-' : 'saved-local-') + at + '-'
  const signal = new AbortController().signal
  const lookup = async (req) =>
    mock
      ? browseScenes(
          mock.moments.map((item) => ({ item, primary: mock.section })),
          req,
          [mock.section],
        )
      : savedScenes(req, signal)
  const { items: groups, count } = await lookup({ op: 'list', id, offset: 0 })
  const offer = await lookup({ op: 'offer', id, at })
  const nearest = offer.items?.[0]
  assert.ok(nearest, 'Choose a nearby, unsaved playhead position. Stopped before clicking.')
  const items = nearest.group
    ? (await lookup({ op: 'versions', id, key: nearest.key, offset: 0 })).items
    : groups
  assert.ok(items?.length >= 2, 'This test needs two existing scenes in the same video.')
  if (process.argv.includes('--expect-concept')) assert.equal(offer.match, 'concept')
  if (process.argv.includes('--expect-groups'))
    assert.equal(count, Number(process.argv[process.argv.indexOf('--expect-groups') + 1]))
  if (process.argv.includes('--expect-at'))
    assert.equal(nearest.at, Number(process.argv[process.argv.indexOf('--expect-at') + 1]))
  console.log(
    'Verified before click:',
    count,
    'history entries.',
    offer.match,
    'at',
    nearest.at,
    'for',
    at,
    'seconds.',
  )
  const other = items.find((item) => item.at !== nearest.at)
  assert.ok(other)
  const far = Math.min(at + 29, Math.floor(await v.evaluate((v) => v.duration)) - 2)
  const errors = []
  p.on('pageerror', (e) => {
    if (!real || e.stack?.includes('chrome-extension://')) errors.push(e.message)
  })
  p.setDefaultTimeout(5000)
  let f
  const get = (name) => f.getByRole('button', { name, exact: true })
  const seek = async (t) => {
    await v.evaluate((v, t) => {
      v.pause()
      v.currentTime = t
      v.playbackRate = 1.25
    }, t)
    await p
      .waitForFunction(
        (t) => {
          const video = document.querySelector('#movie_player video.html5-main-video')
          return (
            video?.paused &&
            Math.abs(video.currentTime - t) < 0.05 &&
            !video.seeking &&
            video.readyState >= 2
          )
        },
        t,
        { timeout: 15000 },
      )
      .catch(async (error) => {
        console.error(
          'Seek to',
          t,
          'failed',
          await v.evaluate((v) => ({
            currentTime: v.currentTime,
            paused: v.paused,
            seeking: v.seeking,
            readyState: v.readyState,
            networkState: v.networkState,
            error: v.error?.code,
          })),
        )
        throw error
      })
  }
  const begin = async (kind = 'primary', selector = '.savedPicker') => {
    await button.scrollIntoViewIfNeeded()
    const box = await button.boundingBox()
    const started = performance.now()
    await button.click({
      position: { x: kind === 'history' ? box.width - 60 : kind === 'menu' ? box.width - 14 : 60, y: 18 },
    })
    if (kind === 'menu') {
      for (let n = 0; n < 4; n++) await p.keyboard.press('ArrowDown')
      await p.keyboard.press('Enter')
    }
    await p.locator('#interastra-view').waitFor()
    for (let i = 0; i < 70; i++) {
      f = p.frames().find((frame) => frame.url().startsWith('chrome-extension://'))
      if (f) break
      await p.waitForTimeout(35)
    }
    assert.ok(f)
    await f.locator(selector).first().waitFor()
    return Math.round(performance.now() - started)
  }
  const painted = async (name) => {
    await f.evaluate(async () => {
      await document.fonts.ready
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)))
    })
    const fit = await f.evaluate(() =>
      [
        ...document.querySelectorAll(
          '#app,.savedPicker,.savedRow,.savedActions,.savedMeta,.workspace,.bar,.controls',
        ),
      ]
        .filter((x) => x.scrollWidth > x.clientWidth + 2)
        .map((x) => x.className),
    )
    assert.deepEqual(fit, [])
    await p.mouse.move(1, 1)
    await shot(tag + name)
  }
  const restored = async (t) => {
    await p.locator('#interastra-view').waitFor({ state: 'detached' })
    const pos = await v.evaluate((v) => [v.currentTime, v.paused, v.playbackRate])
    assert.ok(
      Math.abs(pos[0] - t) < 0.05 && pos[1] && pos[2] === 1.25,
      'Restore failed at ' + t + ' ' + JSON.stringify(pos),
    )
  }
  const inspect = async (item, playhead) => {
    await f.locator('.workspace[data-ready="cached"]').waitFor()
    assert.ok((await f.locator('.status').innerText()).includes(fmt(item.at)))
    assert.equal(await f.locator('.back').innerText(), 'Back to ' + fmt(playhead))
    await get('Lesson evidence').click()
    assert.ok((await f.locator('.drawer').innerText()).includes('0 model calls'))
    await get('Go to ' + fmt(item.at)).waitFor()
    await get('Close').click()
  }
  const leave = async (t) => {
    await get('Back to ' + fmt(t)).click()
    await restored(t)
  }
  const directVersions = offer.match === 'concept' && nearest.group
  const all = directVersions
    ? 'View ' + nearest.group.count + ' versions'
    : (offer.match === 'concept' ? 'All scenes (' : 'All saved scenes (') + count + ')'
  const open = 'Reopen ' + short(nearest.at)
  const create = offer.match === 'concept' ? 'Create another version' : 'Create at ' + short(at)
  const byTime = (t) => f.getByRole('button', { name: new RegExp('^Reopen ' + short(t) + ' ') })
  const expandGroup = async () => {
    if (!nearest.group) return
    await f.locator('.savedGroup').first().waitFor()
    assert.equal(await f.locator('.savedLink').count(), groups.length)
    await f
      .getByRole('button', {
        name: 'Show ' + nearest.group.count + ' versions of ' + nearest.group.title,
      })
      .click()
    await byTime(nearest.at).waitFor()
    assert.equal(await f.locator('.savedLink').count(), items.length)
  }
  const showTime = await begin()
  await get(open).waitFor()
  await get(create).waitFor()
  assert.equal(await v.evaluate((v) => v.paused), true)
  await painted('offer')
  await get(all).click()
  await f.locator('.savedLink').last().waitFor()
  assert.equal(await f.locator('.savedLink').count(), directVersions ? items.length : groups.length)
  await painted(directVersions ? 'versions' : 'list')
  await p.keyboard.press('Escape')
  await get(open).waitFor()
  for (let i = 0; i < 3; i++) {
    await get(all).click()
    await get('Previous').click()
  }
  const start = performance.now()
  await get(open).click()
  await f.locator('.workspace[data-ready="cached"]').waitFor()
  const elapsed = Math.round(performance.now() - start)
  console.log(
    offer.match + ' picker',
    showTime + 'ms',
    'Reopen',
    elapsed + 'ms',
    'In app',
    (await f.locator('.workspace').getAttribute('data-elapsed')) + 'ms',
  )
  await inspect(nearest, at)
  await painted('workspace')
  const slider = f.locator('.range input[type=range]').first()
  const original = await slider.inputValue()
  await slider.press('ArrowLeft')
  const changed = await slider.inputValue()
  assert.notEqual(changed, original)
  // An accessible menu can still be completely covered by the scene. Test
  // real pointer targets in the closed shadow, including the nested screens.
  const tools = await p.context().newCDPSession(p)
  const point = async (name) => {
    let item
    for (let i = 0; i < 20; i++) {
      const tree = (await tools.send('Accessibility.getFullAXTree')).nodes
      item = tree.find((n) => !n.ignored && n.role?.value === 'button' && name.test(n.name?.value))
      if (item) break
      await p.waitForTimeout(30)
    }
    assert.ok(item, 'Missing button ' + name)
    const { model } = await tools.send('DOM.getBoxModel', { backendNodeId: item.backendDOMNodeId })
    const [left, top, , , right, bottom] = model.border
    const x = (left + right) / 2,
      y = (top + bottom) / 2
    assert.equal(
      await p.evaluate(([x, y]) => document.elementFromPoint(x, y)?.id, [x, y]),
      'interastra-button',
      'Covered toolbar action ' + name,
    )
    return [x, y]
  }
  const click = async (name) => p.mouse.click(...(await point(name)))
  const menuRows = [
    /^Explore this moment/,
    /^Explore entire video$/,
    /^Custom request$/,
    /^Saved scenes$/,
    /^Prepare while watching$/,
    /^(ChatGPT account|Sign in with ChatGPT|Enable ChatGPT plan|ChatGPT usage paused)$/,
  ]
  const draft = f.locator('.change input')
  await draft.fill('Unsent draft')
  await click(/^More ways to explore$/)
  await p.mouse.move(1, 1)
  await p.waitForTimeout(140)
  await shot(tag + 'scene-menu')
  for (const row of menuRows) await point(row)
  await point(/^Import reviewed lesson$/)
  await click(menuRows[2])
  await point(/^Explore at /)
  await click(/^Back to exploration options$/)
  await click(menuRows[4])
  await point(/^Cache media locally$/)
  await p.keyboard.press('Escape')
  await click(/^More ways to explore$/)
  await point(menuRows[0])
  await f.locator('.keyBar').click({ position: { x: 15, y: 13 } })
  const closed = async () => {
    const tree = (await tools.send('Accessibility.getFullAXTree')).nodes
    assert.ok(!tree.some((n) => !n.ignored && n.name?.value === 'Custom request'))
  }
  await closed()
  await click(/^More ways to explore$/)
  await click(menuRows[3])
  await f.locator('.savedLink').last().waitFor()
  await painted('scene-history')
  if (nearest.group) {
    await expandGroup()
    assert.equal(await byTime(nearest.at).getAttribute('aria-current'), 'true')
    await painted('scene-versions')
    await p.keyboard.press('Escape')
    await f.locator('.savedGroup').first().waitFor()
  }
  await p.keyboard.press('Escape')
  await f.locator('.savedPicker').waitFor({ state: 'detached' })
  assert.equal(await slider.inputValue(), changed)
  assert.equal(await draft.inputValue(), 'Unsent draft')
  await click(/^Make interactive$/)
  await get(open).waitFor()
  await get(open).click()
  await f.locator('.savedPicker').waitFor({ state: 'detached' })
  assert.equal(await slider.inputValue(), changed)
  assert.equal(await draft.inputValue(), 'Unsent draft')
  assert.ok(await get('Undo').isEnabled())
  await click(/^Saved scenes \(\d+\)$/)
  await f.locator('.savedLink').first().waitFor()
  const view = await p.locator('#interastra-view').boundingBox()
  await p.mouse.click(view.x + 45, view.y + 90)
  await f.locator('.savedPicker').waitFor({ state: 'detached' })
  assert.equal(await draft.inputValue(), 'Unsent draft')
  await click(/^Saved scenes \(\d+\)$/)
  await f.locator('.savedLink').first().waitFor()
  await click(/^More ways to explore$/)
  await f.locator('.savedPicker').waitFor({ state: 'detached' })
  await point(menuRows[0])
  await p.keyboard.press('Escape')
  await closed()
  await click(/^Saved scenes \(\d+\)$/)
  await f.locator('.savedLink').last().waitFor()
  await expandGroup()
  await byTime(other.at).click()
  await f
    .locator('.status')
    .filter({ hasText: fmt(other.at) })
    .waitFor()
  await inspect(other, at)
  console.log(
    'All seven menu rows, submenus, Escape, nearby choices and history worked over a live workspace.',
  )
  await leave(at)
  await seek(far)
  await begin('history', '.savedLink')
  await painted('history')
  await expandGroup()
  await byTime(nearest.at).click()
  await inspect(nearest, far)
  assert.equal(
    await f.locator('.range input[type=range]').first().inputValue(),
    changed,
    'Session edit lost on reopen',
  )
  await leave(far)
  await begin('menu', '.savedLink')
  await expandGroup()
  await byTime(other.at).click()
  await inspect(other, far)
  await leave(far)
  console.log(
    'History shortcut and menu passed at',
    far,
    'seconds. Both scenes reopened. Adjustment retained.',
  )
  await seek(nearest.at)
  const exact = await begin('primary', '.workspace[data-ready="cached"]')
  assert.equal(await f.locator('.savedPicker').count(), 0)
  await inspect(nearest, nearest.at)
  if (!mock && process.argv.includes('--check-index')) {
    const { indexChunks } = await import('../src/companion/pipeline.ts')
    const { cached, preparedMedia } = await import('../src/companion/media.ts')
    const { validateAnalysis } = await import('../src/core/validate.ts')
    const media = preparedMedia({ id, at, scope: 'whole', duration: 0, intent: '' })
    assert.ok(
      media && !media.offset && Math.abs(media.duration - (await v.evaluate((v) => v.duration))) < 1,
    )
    const choices = []
    // Stop before clicking if even one chunk would require a model call.
    for (const { file, start, end } of indexChunks(media, id)) {
      const index = validateAnalysis(cached(file), start, end, media.audio)
      for (const selected of index.concepts) {
        const proposal = await lookup({ op: 'offer', id, at: selected.anchor, selected })
        if (proposal.match === 'concept' && proposal.items?.[0])
          choices.push({ selected, item: proposal.items[0] })
      }
    }
    assert.ok(choices.length >= 2)
    await get('More options').click()
    await get('Explore entire video').click()
    const concepts = f.locator('.concept')
    await concepts.first().waitFor()
    const total = await concepts.count()
    for (const [i, { selected, item }] of choices.entries()) {
      if (i) await f.locator('.title').click()
      const rows = i ? f.locator('.drawer .concept') : concepts
      assert.equal(await rows.count(), total)
      await rows.filter({ hasText: selected.title }).click()
      await get('Create another version').waitFor()
      await painted('index-choice-' + i)
      await get('Reopen ' + short(item.at)).click()
      await f
        .locator('.status')
        .filter({ hasText: fmt(item.at) })
        .waitFor()
      await inspect(item, nearest.at)
    }
    console.log(
      'Switched via',
      choices.length,
      'saved concepts in a cached index of',
      total,
      'with no generation.',
    )
  }
  await leave(nearest.at)
  console.log('Direct cached hit', exact + 'ms')
  await seek(at)
  await begin()
  await get(open).waitFor()
  await p.keyboard.press('Escape')
  await restored(at)
  assert.equal(calls(), before, 'Unexpected allowance usage')
  if (mock) {
    await v.evaluate((v) => v.play())
    await begin()
    const held = await v.evaluate((v) => v.currentTime)
    assert.equal(await v.evaluate((v) => v.paused), true)
    await p.keyboard.press('Enter')
    await f.locator('.workspace[data-ready="cached"]').waitFor()
    await get('Back to ' + fmt(held)).click()
    await p.locator('#interastra-view').waitFor({ state: 'detached' })
    await p.waitForFunction(() => !document.querySelector('video').paused)
    const resumed = await v.evaluate((v) => {
      v.pause()
      return [v.currentTime, v.playbackRate]
    })
    assert.ok(resumed[0] >= held - 0.05 && resumed[0] - held < 0.8 && resumed[1] === 1.25)
    await seek(at)
    await p.setViewportSize({ width: 360, height: 660 })
    await p.evaluate(() => document.documentElement.removeAttribute('dark'))
    await begin()
    await painted('narrow')
    await get(all).click()
    await f.locator('.savedLink').last().waitFor()
    await painted('narrow-list')
    await get('Close').click()
    await restored(at)
    await p.setViewportSize({ width: 1360, height: 940 })
    await begin()
    mock.stale = true
    await get(open).click()
    await get('View saved scenes').waitFor()
    await get('Close').click()
    await restored(at)
    mock.stale = false
    mock.offline = true
    await begin()
    await get('Retry').waitFor()
    mock.offline = false
    await get('Retry').click()
    await get(open).waitFor()
    assert.equal(mock.starts.length, 0, 'A lookup, expired result or outage started a model job')
    await get(create).click()
    await f.locator('.workspace[data-ready="live"]').waitFor()
    assert.equal(mock.starts.length, 1)
    assert.equal(mock.starts[0].at, at)
    assert.ok(mock.starts[0].exact && !mock.starts[0].fresh)
    assert.equal(mock.starts[0].versionOf, nearest.key)
    // The count is visible on the original watch page even while the new
    // experiment is open. Inspect its accessible label in the closed shadow.
    const cdp = await p.context().newCDPSession(p)
    let updated = false
    for (let attempt = 0; attempt < 20 && !updated; attempt++) {
      updated = (await cdp.send('Accessibility.getFullAXTree')).nodes.some(
        (node) => node.name?.value === 'Saved scenes (1)',
      )
      if (!updated) await p.waitForTimeout(30)
    }
    await cdp.detach()
    assert.ok(updated, 'An intentional version should not add a second group')
    await click(/^Saved scenes \(1\)$/)
    await f.getByRole('button', { name: /^Show 3 versions/ }).click()
    await byTime(at).waitFor()
    assert.equal(await f.locator('.savedLink').count(), 3)
    await painted('new-version')
    await get('Close').click()
    await leave(at)
    await begin('primary', '.workspace[data-ready="cached"]')
    await leave(at)
    assert.equal(mock.starts.length, 1)
    await seek(far)
    await begin('primary', '.workspace[data-ready="live"]')
    assert.equal(mock.starts.length, 2)
    assert.equal(mock.starts[1].at, far)
    await click(/^More ways to explore$/)
    await click(menuRows[2])
    await p.keyboard.insertText('Test in-place switch')
    assert.equal(mock.starts.length, 2)
    await click(/^Explore at /)
    for (let i = 0; i < 40 && mock.starts.length < 3; i++) await p.waitForTimeout(25)
    assert.equal(mock.starts.length, 3)
    assert.equal(mock.starts[2].intent, 'Test in-place switch')
    assert.equal(mock.starts[2].at, far)
    await click(/^More ways to explore$/)
    await click(menuRows[1])
    for (let i = 0; i < 40 && mock.starts.length < 4; i++) await p.waitForTimeout(25)
    assert.equal(mock.starts.length, 4)
    assert.equal(mock.starts[3].scope, 'whole')
    assert.equal(mock.starts[3].intent, '')
    assert.equal(mock.starts[3].at, far)
    await f.locator('.concept').first().click()
    await get('Create another version').waitFor()
    await get('Reopen ' + short(at)).click()
    await inspect({ at }, far)
    assert.equal(mock.starts.length, 4, 'Selecting an existing concept should not start another job')
    await click(/^More ways to explore$/)
    await click(menuRows[0])
    await f
      .locator('.status')
      .filter({ hasText: fmt(far) })
      .waitFor()
    assert.equal(mock.starts.length, 4)
    assert.equal(await p.locator('#interastra-view').count(), 1)
    console.log('In-scene custom request, whole-video action and return to cached moment passed.')
    await leave(far)
    await p.evaluate(() => window.load('interastra2'))
    await button.waitFor()
    await seek(12)
    await begin('history')
    await f.getByText('No saved scenes', { exact: false }).waitFor()
    await p.evaluate(() => window.load('interastra1'))
    await p.locator('#interastra-view').waitFor({ state: 'detached' })
    assert.equal(mock.starts.length, 4)
    console.log(
      'Narrow layout, expiry, offline retry, explicit create, exact repeat, distant generation, empty state and navigation passed.',
    )
  }
  await tools.detach()
  assert.deepEqual(errors, [])
  console.log('Saved scene checks passed. No live model calls.')
}
