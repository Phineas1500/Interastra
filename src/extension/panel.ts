import '../client/app.css'
import type { Snapshot, Result } from '../core/schema.ts'
import { workspace } from '../client/workspace.ts'
import { rpc, el } from '../client/ui.ts'
import { picker } from './picker.ts'
import { audioVideo as renderHandoff } from './audio-video.ts'
const audioVideo = __COMPETITION__ ? undefined : renderHandoff
const app = document.querySelector<HTMLElement>('#app')!
async function embedded() {
  document.body.className = 'embedded'
  const {
    req: initial,
    clickedAt,
    browse,
    av,
  } = (await rpc('init')) as { req: Snapshot; clickedAt: number; browse: boolean; av: boolean }
  let dispose: (() => void) | undefined
  let scene: ReturnType<typeof workspace> | undefined
  let dismissPicker: (() => void) | undefined
  let leaving = false
  const finish = () => {
    leaving = true
    dismissPicker?.()
    dispose?.()
  }
  addEventListener('pagehide', finish, { once: true })
  const back = (at?: number) => {
    finish()
    void rpc('back', { at }).catch(() => {})
  }
  // Resizes and the transition into the workspace must arrive in order.
  let pending = Promise.resolve()
  const layout = (height: number) => {
    pending = pending
      .then(async () => {
        if (!leaving) await rpc('layout', { height })
      })
      .catch(() => {
        back()
      })
    return pending
  }
  const wantsVideo = async (req: Snapshot) => {
    if (!__STANDALONE__) return false
    if (req.scope !== 'moment' || req.selected || req.fresh || req.intent || req.exact) return false
    // If settings cannot be read, don't silently run a different analysis.
    try {
      return (await chrome.storage.local.get('preferAV')).preferAV === true
    } catch {
      return true
    }
  }
  async function review(req: Snapshot) {
    if (!audioVideo || leaving) return
    if (!scene) {
      await layout(0)
      if (leaving) return
      dispose = audioVideo(app, req, back, (result, started) => {
        dispose?.()
        void enter(req, started, { request: req, result })
      })
      return
    }
    dismissPicker?.()
    const dialog = el('dialog', 'avDialog')
    app.append(dialog)
    dialog.showModal()
    const close = () => {
      stop()
      dismissPicker = undefined
      dialog.close()
      dialog.remove()
    }
    const stop = audioVideo(
      dialog,
      req,
      close,
      (result, started) => {
        close()
        void scene?.load(req, started - performance.timeOrigin, result, false)
      },
      true,
    )
    dismissPicker = close
    dialog.oncancel = close
  }
  const enter = async (req: Snapshot, start: number, cached?: { result: Result; request: Snapshot }) => {
    if (!cached && (await wantsVideo(initial))) return review(req)
    await layout(0)
    // Let Chrome apply the change from chooser to player dimensions before
    // drawing, so the first hit targets match the rendered scene.
    if (!document.hidden) await new Promise<void>((done) => requestAnimationFrame(() => done()))
    if (leaving) return
    scene = workspace(
      app,
      req,
      back,
      () => rpc('expand'),
      undefined,
      start,
      undefined,
      cached,
      explore,
      __COMPETITION__ ? undefined : () => void review(initial),
    )
    dispose = scene.dispose
  }
  // While an experiment is open, keep its controls, drafts and playback
  // snapshot mounted underneath the same picker used for the first click.
  function explore(req: Snapshot, history = false) {
    if (!scene || leaving || req.id !== initial.id) return
    dismissPicker?.()
    if (history || (req.scope === 'moment' && !req.intent)) {
      const dialog = el('dialog', 'scenePicker')
      app.append(dialog)
      dialog.showModal()
      const close = () => {
        dismissPicker = undefined
        window.removeEventListener('blur', close)
        stop()
        dialog.close()
        dialog.remove()
      }
      const stop = picker(
        dialog,
        req,
        history,
        performance.timeOrigin + performance.now(),
        undefined,
        async (next, start, cached) => {
          close()
          if (!cached && (await wantsVideo(req))) return review(next)
          void scene?.load(
            cached?.request ?? next,
            start - performance.timeOrigin,
            cached?.result,
            !!req.selected,
          )
        },
        close,
        scene.key,
      )
      dismissPicker = close
      window.addEventListener('blur', close)
      dialog.onclick = (e) => {
        if (e.target === dialog) close()
      }
      dialog.oncancel = close
    } else void scene.load(req)
  }
  chrome.runtime.onMessage.addListener((msg, sender, reply) => {
    if (sender.id !== chrome.runtime.id || msg.op !== 'toolbar' || msg.nonce !== location.hash.slice(1))
      return
    if (msg.av && scene) void review(msg.req)
    else explore(msg.req, msg.browse)
    reply({})
  })
  if (av) await review(initial)
  else if (
    browse ||
    (initial.scope === 'moment' && !initial.intent && !initial.selected && !initial.fresh)
  )
    dispose = picker(app, initial, browse, clickedAt, layout, enter, back)
  else await enter(initial, clickedAt)
}
embedded().catch((e) => {
  app.append(el('p', 'notice', (e as Error).message))
  void rpc('layout', { height: 120 }).catch(() => {})
})
