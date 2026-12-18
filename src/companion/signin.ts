import { spawn } from 'node:child_process'
import { binary, codexConnected, login } from './astra.ts'
import { baseEnv, Problem, root } from './process.ts'

// Called by the local launcher or an explicit click on the local account
// page only. The Codex login flow owns its own browser and callback. Never
// expose an authorization URL or token to the extension or the watch page.
let pending: Promise<void> | undefined
export const signingIn = () => !!pending
export function signInWithCodex() {
  if (pending) return pending
  pending = (async () => {
    if (await codexConnected()) return
    const cli = binary()
    const result = await new Promise<number | null>((done, fail) => {
      const p = spawn(cli, ['-c', 'forced_login_method="chatgpt"', 'login'], {
        env: baseEnv,
        cwd: root,
        shell: false,
        stdio: 'ignore',
        timeout: 300000,
      })
      p.once('error', () => fail(new Problem('Could not start Codex sign-in.')))
      p.once('close', done)
    })
    if (result !== 0) throw new Problem('ChatGPT sign-in did not complete. Try again when ready.')
    await login()
  })().finally(() => {
    pending = undefined
  })
  return pending
}
