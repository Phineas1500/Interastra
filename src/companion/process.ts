import { spawn } from 'node:child_process'
import { homedir, tmpdir } from 'node:os'
import {
  mkdirSync,
  readFileSync,
  writeFileSync,
  renameSync,
  existsSync,
  mkdtempSync,
  rmSync,
} from 'node:fs'
import { join, resolve } from 'node:path'
import { createHash, randomUUID } from 'node:crypto'
import { Problem } from '../core/errors.ts'
export { Problem, Paused } from '../core/errors.ts'
export const root = resolve(process.env.INTERASTRA_HOME || '.interastra')
// A demo uses the same pairing, usage limits and sign-in with its own small
// library. Imported development lessons cannot stand in for live generation.
export const competition = process.env.INTERASTRA_COMPETITION === '1'
export const hosted = process.env.INTERASTRA_HOSTED === '1'
export const cache = join(root, hosted ? 'api-cache' : competition ? 'competition-cache' : 'cache')
export const scratch = join(root, 'work')
for (const path of [root, cache, scratch]) mkdirSync(path, { recursive: true, mode: 0o700 })
export const digest = (data: unknown) => createHash('sha256').update(JSON.stringify(data)).digest('hex')
export const temp = () => mkdtempSync(join(scratch, 'run-'))
export const clean = (dir: string) => rmSync(dir, { recursive: true, force: true })
export function save(file: string, data: unknown) {
  const t = file + '.' + randomUUID()
  writeFileSync(t, JSON.stringify(data), { mode: 0o600 })
  renameSync(t, file)
}
export function read<T>(file: string): T | undefined {
  try {
    return JSON.parse(readFileSync(file, 'utf8'))
  } catch {
    return undefined
  }
}
export const settings =
  read<{
    sources?: Record<string, { path?: string; url?: string; offset: number }>
    hosts?: string[]
    hours?: number
    cacheMB?: number
    sourceCacheMB?: number
    mediaMB?: number
    budget?: number
    installBudget?: number
    demoBudget?: number
    chunkLimit?: number
    modelSeconds?: number
    whisper?: string
  }>(join(root, 'config.json')) || {}
export const exists = existsSync
export const baseEnv = {
  HOME: homedir(),
  TMPDIR: tmpdir(),
  LANG: 'en_US.UTF-8',
  PATH: process.env.PATH || '/opt/homebrew/bin:/usr/bin:/bin',
}
export function run(
  cmd: string,
  args: string[],
  opts: {
    signal?: AbortSignal
    ms?: number
    cwd?: string
    input?: string
    planSession?: { home: string; ticket: string }
    limit?: number
    check?: (s: string) => boolean
  } = {},
) {
  return new Promise<{ out: string; err: string; code: number }>((ok, no) => {
    if (opts.signal?.aborted) return no(new Problem('Cancelled'))
    const p = spawn(cmd, args, {
      env: opts.planSession
        ? {
            ...baseEnv,
            HOME: opts.planSession.home,
            CODEX_HOME: opts.planSession.home,
            INTERASTRA_TICKET: opts.planSession.ticket,
          }
        : baseEnv,
      cwd: opts.cwd,
      stdio: 'pipe',
      detached: true,
      shell: false,
    })
    let out = '',
      err = '',
      stopped = ''
    function kill(reason: string) {
      stopped = reason
      if (p.pid)
        try {
          process.kill(-p.pid, 'SIGKILL')
        } catch {
          p.kill('SIGKILL')
        }
    }
    const timeout = setTimeout(
      () => kill('Operation timed out. Retry or try a shorter selection.'),
      opts.ms || 90000,
    )
    const cancel = () => kill('Cancelled')
    opts.signal?.addEventListener('abort', cancel, { once: true })
    function finish() {
      clearTimeout(timeout)
      opts.signal?.removeEventListener('abort', cancel)
    }
    p.once('error', () => {
      finish()
      no(new Problem('A required program is unavailable. Run npm run preflight.'))
    })
    p.once('close', (code) => {
      finish()
      if (stopped) no(new Problem(stopped))
      else ok({ out, err, code: code ?? 1 })
    })
    function append(data: string, isErr = false) {
      if (out.length + err.length + data.length > (opts.limit || 1024 * 1024))
        return kill('Output exceeded safety limit')
      if (isErr) err += data
      else out += data
      if (opts.check?.(out + '\n' + err)) kill('Tool execution is disabled')
    }
    p.stdout.setEncoding('utf8').on('data', (s) => append(s))
    p.stderr.setEncoding('utf8').on('data', (s) => append(s, true))
    p.stdin.on('error', () => {})
    p.stdin.end(opts.input)
  })
}
