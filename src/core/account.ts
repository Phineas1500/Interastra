import { z } from 'zod'

export const usageSettings = 'https://chatgpt.com/settings/usage'
export const accountChanges = 'interastra-account-changes'
export type AccessAction = 'signin' | 'permission' | 'manage' | 'usage' | 'unlock'
export type Connection = 'codex' | 'plan' | 'permission' | 'signed-out' | 'locked'
export type AccountSummary = {
  connection: Connection
  paused: boolean
}
export type Accounts = AccountSummary & {
  competition?: boolean
  profiles: {
    id: string
    email?: string
    active: boolean
    state: 'connected' | 'permission' | 'signed-out'
  }[]
  codex: boolean
  welcome: boolean
  // Only the trusted extension account page receives device session details.
  device?: {
    profile: string
    state: 'available' | 'saved' | 'locked' | 'unavailable'
  }
  unconfirmed?: boolean
}
export const accountRequest = z.discriminatedUnion('action', [
  z.strictObject({ action: z.literal('read') }),
  z.strictObject({
    action: z.literal('begin'),
    profile: z.uuid().optional(),
    consent: z.boolean().optional(),
  }),
  z.strictObject({ action: z.literal('select'), profile: z.union([z.uuid(), z.literal('codex')]) }),
  z.strictObject({ action: z.literal('signout'), profile: z.union([z.uuid(), z.literal('codex')]) }),
  z.strictObject({ action: z.literal('welcome') }),
  z.strictObject({ action: z.literal('resume') }),
])
