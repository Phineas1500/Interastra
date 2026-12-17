import '../client/app.css'
import { workspace } from '../client/workspace.ts'
import { rpc, el } from '../client/ui.ts'
const app = document.querySelector<HTMLElement>('#app')!
async function embedded() {
  document.body.className = 'embedded'
  const { req: initial, clickedAt } = await rpc('init')
  const close = workspace(
    app,
    initial,
    (at) => {
      close()
      void rpc('back', { at })
    },
    () => rpc('expand'),
    undefined,
    clickedAt,
  )
  addEventListener('pagehide', close, { once: true })
}
embedded().catch((e) => app.append(el('p', 'notice', (e as Error).message)))
