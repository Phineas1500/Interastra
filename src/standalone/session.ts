import { base64url } from 'jose'
import { z } from 'zod'
import { AccountSession, store, unavailable, type AccountData } from '../core/oauth.ts'
import { accountChanges, type Accounts, type Connection } from '../core/account.ts'
import { deletePreference, preference, setPreference } from './database.ts'
import { fileAccess, pendingName, type LocalFile } from './device.ts'
import { forgetDevice, readDevice, savedDevice, writeDevice, type DeviceFile } from './vault.ts'
import { Problem } from '../core/errors.ts'

const locked = () =>
  new Problem('Allow access to the saved session on this device to continue.', 'unlock')

// Deliberately allowlist public registration fields both ways. A browser
// registration retains issued client and host IDs, never a bearer or ID token.
const registration = store
  .pick({ host: true })
  .extend({
    profiles: z.array(store.shape.profiles.element.omit({ tokens: true }).strict()),
  })
  .strict()
export function registry(data: AccountData) {
  return registration.parse({
    host: data.host,
    profiles: data.profiles.map(({ id, client, email, subject, welcomed }) => ({
      id,
      client,
      email,
      subject,
      welcomed,
    })),
  })
}
export class BrowserSession extends AccountSession {
  private data: AccountData
  private device?: DeviceFile
  private savedTokens?: AccountData['profiles'][number]['tokens']
  private failed?: string
  private pendingWrite: Promise<unknown> = Promise.resolve()
  private writes = 0
  private flow?: { tab: number; binding: string; port: number }
  private expiry?: ReturnType<typeof setTimeout>
  private constructor(data: AccountData) {
    super()
    this.data = data
  }
  static async open() {
    const saved = await preference('registration')
    const data =
      saved === undefined
        ? { host: 'urn:uuid:' + crypto.randomUUID(), profiles: [] }
        : registration.parse(saved)
    const session = new BrowserSession({ ...data, active: 'none' })
    try {
      session.device = await savedDevice()
      if (session.device) await session.restore(session.device.profile)
    } catch {
      // A missing key, stale registration or unreadable file must not block
      // saved experiments, ordinary sign-in, or other account registrations.
      await session.discard(session.device?.profile).catch(() => {})
    }
    return session
  }
  override get changing() {
    // Canceling a scene frees the job slot while an in-flight renewal may
    // still be committing. Never let a late write resurrect a signed-out key.
    return super.changing || this.writes > 0
  }
  override connection(codex: boolean): Connection {
    if (this.device && !this.savedTokens && this.data.active === 'none') return 'locked'
    return super.connection(codex)
  }
  override requirePlan() {
    if (this.connection(false) === 'locked') throw locked()
    return super.requirePlan()
  }
  private lock() {
    if (!this.device || !this.savedTokens || this.data.active !== this.device.profile) return
    const profile = this.data.profiles.find((p) => p.id === this.data.active)
    if (!profile || profile.tokens !== this.savedTokens) return
    profile.tokens = undefined
    this.data.active = 'none'
    this.savedTokens = undefined
  }
  protected override async beforeRefresh() {
    // A one-visit file grant can lapse while the extension is idle. Keep
    // the renewable session intact until Chrome can write the new tokens.
    if (!this.device || !this.savedTokens) return
    const permission = await this.device.file.queryPermission(fileAccess).catch(() => 'prompt')
    if (permission === 'granted') return
    this.lock()
    throw new Problem(
      'Chrome needs permission to update your encrypted session file. Resume your session to continue.',
      'unlock',
    )
  }
  override summary(codex: boolean, paused: boolean): Accounts {
    const result = super.summary(codex, paused)
    const active = this.data.profiles.find((p) => p.id === this.data.active)
    if (this.device)
      result.device = {
        profile: this.device.profile,
        state: this.savedTokens ? 'saved' : 'locked',
      }
    else if (this.failed && (!active || active.id === this.failed))
      result.device = { profile: this.failed, state: 'unavailable' }
    else if (active?.tokens?.refresh && result.connection === 'plan')
      result.device = { profile: active.id, state: 'available' }
    return result
  }
  private async discard(failed?: string) {
    await forgetDevice()
    this.device = undefined
    this.savedTokens = undefined
    this.failed = failed
  }
  async forget(profile: string) {
    if (profile !== this.device?.profile && profile !== this.failed) throw unavailable()
    await this.discard()
  }
  async remember(id: string, selection: string) {
    const profile = this.requirePlan()
    if (profile.id !== id || !profile.tokens?.refresh || this.device) throw unavailable()
    const key = pendingName(selection)
    const file = (await preference(key)) as LocalFile
    await deletePreference(key)
    try {
      this.device = await writeDevice({ host: this.data.host, profile }, file)
      this.savedTokens = profile.tokens
      this.failed = undefined
    } catch {
      throw new Problem(
        'Could not save your session. Choose a new file in a private folder. You’re still signed in for now.',
      )
    }
  }
  async unlock(id: string) {
    await this.restore(id)
    if (this.connection(false) !== 'plan') return
    // On explicit consent, renew only if due while the account tab still
    // holds Chrome's one-visit grant. Returning to a lesson closes that tab.
    // No model catalog check, generation, or retry is started here.
    try {
      await this.access()
    } catch (e) {
      // A temporary network problem leaves the file intact and Resume
      // available. Terminal failures have already removed the local key.
      this.lock()
      throw e
    }
  }
  private async restore(id: string) {
    const device = this.device
    const profile = this.data.profiles.find((p) => p.id === id)
    // Another trusted account tab may have finished the same consent.
    if (device?.profile === id && this.data.active === id && this.savedTokens) return
    if (!device || device.profile !== id || !profile || this.data.active !== 'none') throw unavailable()
    // Never prompt for file access or call OpenAI during startup.
    if ((await device.file.queryPermission(fileAccess)) !== 'granted') return
    try {
      const tokens = await readDevice({ host: this.data.host, profile }, device)
      this.savedTokens = profile.tokens = tokens
      this.data.active = id
    } catch {
      await this.discard(id)
    }
  }
  private async syncDevice() {
    const device = this.device
    if (!device) return
    const profile = this.data.profiles.find((p) => p.id === this.data.active)
    if (!profile && !this.savedTokens) return
    if (!profile || profile.id !== device.profile || !profile.tokens?.refresh) {
      // A different account must never silently revert to the previous plan.
      await this.discard()
      return
    }
    if (profile.tokens === this.savedTokens) return
    if (!this.savedTokens) {
      // Reauthorization while locked cannot safely replace the earlier file.
      await this.discard()
      return
    }
    try {
      this.device = await writeDevice({ host: this.data.host, profile }, device.file, device)
      this.savedTokens = profile.tokens
    } catch {
      // A rotated refresh token makes the previous credentials obsolete.
      await this.discard(profile.id)
    }
  }
  override async access() {
    const wasSaved = !!this.device
    try {
      return await super.access()
    } finally {
      await this.flush()
      if ((wasSaved && !this.device) || this.connection(false) !== 'plan') {
        const changes = new BroadcastChannel(accountChanges)
        changes.postMessage('changed')
        changes.close()
      }
    }
  }
  override async signout(id: string) {
    // Drop the persisted key first. Quitting Chrome during a slow network
    // revocation must not sign the user back in on the next launch.
    if (this.device?.profile === id || this.failed === id) await this.discard()
    return super.signout(id)
  }
  protected state() {
    return this.data
  }
  protected claim() {
    // The single dedicated worker owns all mutable credentials.
    return () => {}
  }
  protected persist() {
    const info = registry(this.data)
    this.writes++
    this.pendingWrite = this.pendingWrite
      .catch(() => {})
      .then(async () => {
        await this.syncDevice()
        await setPreference('registration', info)
      })
      .finally(() => {
        this.writes--
      })
    void this.pendingWrite.catch(() => {})
  }
  async flush() {
    await this.pendingWrite
  }
  get signingIn() {
    return !!this.flow
  }
  async begin(tab: number, id: string | undefined, consent: boolean, expire: (port: number) => void) {
    if (this.flow && this.flow.tab !== tab)
      throw new Problem('Finish or close the other Interastra sign-in tab first.')
    this.stop()
    const port = 49152 + (crypto.getRandomValues(new Uint16Array(1))[0] % 16384)
    const verifier = base64url.encode(crypto.getRandomValues(new Uint8Array(32)))
    const challenge = base64url.encode(
      new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))),
    )
    const { ticket } = this.prepare(id, consent, port, verifier, challenge)
    await this.flush()
    // Never put a retained ID token in a browser navigation.
    const { binding, target } = this.launch(ticket, false)
    this.flow = { tab, binding, port }
    this.expiry = setTimeout(() => {
      this.stop()
      expire(port)
    }, 600000)
    return { target, port }
  }
  stop(tab?: number) {
    if (tab !== undefined && this.flow?.tab !== tab) return
    clearTimeout(this.expiry)
    this.flow = undefined
    this.abandon()
  }
  async finish(tab: number, query: string) {
    const current = this.flow
    if (!current || current.tab !== tab) throw unavailable()
    try {
      const outcome = await this.callback(new URLSearchParams(query), current.binding)
      if (outcome === 'connected' || outcome === 'permission') this.failed = undefined
      return outcome
    } finally {
      this.stop()
      await this.flush()
    }
  }
}
