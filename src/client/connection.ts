import { usageSettings, type AccessAction } from '../core/account.ts'
import { btn, el, ext, rpc } from './ui.ts'

export function openAccount() {
  if (ext) void rpc('account')
  else window.open('/account', '_blank', 'noopener,noreferrer')
}
export function manageUsage() {
  if (ext) void rpc('usage')
  else window.open(usageSettings, '_blank', 'noopener,noreferrer')
}
export function usageNote() {
  if (__HOSTED__) return el('div', 'planUse')
  const note = el('div', 'planUse', 'Using ChatGPT plan')
  note.append(btn('Manage usage', manageUsage))
  return note
}
export class JobError extends Error {
  action?: AccessAction
  constructor(message: string, action?: AccessAction) {
    super(message)
    this.action = action
  }
}
export function recovery(error: unknown, cls = '') {
  if (__HOSTED__ || !(error instanceof JobError) || !error.action) return
  return error.action === 'usage'
    ? btn('Manage usage', manageUsage, cls)
    : btn(
        error.action === 'signin'
          ? 'Sign in with ChatGPT'
          : error.action === 'unlock'
            ? 'Resume session'
            : error.action === 'permission'
              ? 'Enable plan usage'
              : 'ChatGPT account',
        openAccount,
        cls,
      )
}
