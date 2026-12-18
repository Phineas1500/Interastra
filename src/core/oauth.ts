// Shared OAuth protocol. Only the runtime-specific store can persist data.
import { base64url, createRemoteJWKSet, customFetch, jwtVerify } from 'jose'
import { z } from 'zod'
import type { Accounts, Connection } from './account.ts'
import { Problem } from './errors.ts'

export const issuer = 'https://auth.openai.com'
export const resource = 'https://api.openai.com/v1'
const firstClient = 'dynamic_agent_client'
const scopes = 'openid profile email offline_access resource.invoke chatgpt.tokens.use.direct'
const secret = () => base64url.encode(crypto.getRandomValues(new Uint8Array(32)))
const clientID = z
  .string()
  .regex(/^[a-zA-Z0-9._:-]{1,256}$/)
  .refine((id) => id !== firstClient)
const bearer = z
  .string()
  .min(1)
  .max(32768)
  .regex(/^[A-Za-z0-9._~+\/=-]+$/)
  .refine((t) => !/^sk-/i.test(t))
const tokens = z.object({
  access: bearer,
  refresh: bearer.optional(),
  idToken: bearer,
  scope: z.string(),
  expires: z.number().positive(),
})
const profile = z.object({
  id: z.uuid(),
  client: clientID,
  subject: z.string().min(1).optional(),
  email: z.string().max(320).optional(),
  tokens: tokens.optional(),
  welcomed: z.boolean().optional(),
})
export const store = z.object({
  host: z.string().regex(/^urn:uuid:[a-f0-9-]{36}$/),
  active: z.union([z.uuid(), z.literal('codex'), z.literal('none')]),
  profiles: z.array(profile),
})
type Profile = z.infer<typeof profile>
export type AccountData = z.infer<typeof store>
type Attempt = {
  ticket?: string
  expires: number
  verifier: string
  challenge: string
  state: string
  nonce: string
  binding: string
  callback: string
  profile?: Profile
  consent: boolean
}
const exchange = z.object({
  access_token: bearer,
  token_type: z.string().regex(/^bearer$/i),
  id_token: bearer.optional(),
  refresh_token: bearer.optional(),
  expires_in: z.number().positive(),
  scope: z.string().optional(),
})
const enabled = (p?: Profile) => {
  const granted = new Set(p?.tokens?.scope.split(/\s+/))
  return !!p?.subject && granted.has('resource.invoke') && granted.has('chatgpt.tokens.use.direct')
}
const expired = () =>
  new Problem('Sign in with ChatGPT to use Astra. Saved scenes are still available.', 'signin')
export const unavailable = () =>
  new Problem('Could not verify your ChatGPT connection. Try again.', 'manage')
const permission = () =>
  new Problem('Allow Interastra to use your ChatGPT plan to create scenes and make edits.', 'permission')

export abstract class AccountSession {
  protected abstract state(): AccountData
  protected abstract persist(): void
  protected abstract claim(): () => void
  protected async beforeRefresh() {}
  private request: typeof fetch
  private keys: ReturnType<typeof createRemoteJWKSet>
  private pending?: Attempt
  private renewing?: Promise<string>
  private updating = false
  constructor(request: typeof fetch = fetch) {
    this.request = (url, options) =>
      request(url, { ...options, credentials: 'omit', cache: 'no-store', referrerPolicy: 'no-referrer' })
    this.keys = createRemoteJWKSet(new URL(issuer + '/.well-known/jwks.json'), {
      [customFetch]: (url, options) => this.request(url, { ...options, redirect: 'error' }),
      timeoutDuration: 8000,
    })
  }

  private find(id: string) {
    const p = this.state().profiles.find((p) => p.id === id)
    if (!p) throw new Problem('That account is unavailable. Refresh the account page.', 'manage')
    return p
  }
  get usesCodex() {
    return this.state().active === 'codex'
  }
  get changing() {
    return this.updating || !!this.renewing
  }
  connection(codex: boolean): Connection {
    const { active } = this.state()
    if (active === 'codex') return codex ? 'codex' : 'signed-out'
    if (active === 'none') return 'signed-out'
    const p = this.find(active)
    return !p.tokens ? 'signed-out' : enabled(p) ? 'plan' : 'permission'
  }
  summary(codex: boolean, paused: boolean): Accounts {
    const db = this.state()
    const connection = this.connection(codex)
    return {
      connection,
      codex,
      paused,
      welcome: connection === 'plan' && !this.find(db.active).welcomed,
      profiles: db.profiles.map((p) => ({
        id: p.id,
        active: p.id === db.active,
        email: p.email,
        state: !p.tokens ? 'signed-out' : enabled(p) ? 'connected' : 'permission',
      })),
    }
  }
  welcome() {
    if (this.changing) throw unavailable()
    if (this.connection(false) !== 'plan') return
    this.find(this.state().active).welcomed = true
    this.persist()
  }
  protected prepare(
    id: string | undefined,
    consent: boolean,
    port: number,
    verifier: string,
    challenge: string,
  ) {
    if (this.changing) throw unavailable()
    this.state()
    const p = id ? this.find(id) : undefined
    this.persist() // Persist the host before the first authorization.
    const ticket = secret()
    this.pending = {
      ticket,
      profile: p,
      consent: consent && !!p && !enabled(p),
      expires: Date.now() + 10 * 60 * 1000,
      verifier,
      challenge,
      state: secret(),
      nonce: secret(),
      binding: secret(),
      callback: 'http://127.0.0.1:' + port + '/auth/callback',
    }
    return { ticket }
  }
  launch(ticket: string, sendHint = true) {
    const a = this.pending
    if (!a || !ticket || ticket !== a.ticket || Date.now() >= a.expires) throw expired()
    a.ticket = undefined
    const params = new URLSearchParams({
      client_id: a.profile?.client ?? firstClient,
      ext_agent_host_id: this.state().host,
      redirect_uri: a.callback,
      response_type: 'code',
      scope: scopes,
      resource,
      state: a.state,
      nonce: a.nonce,
      code_challenge_method: 'S256',
      code_challenge: a.challenge,
    })
    if (!a.profile) params.set('agent_name_hint', 'Interastra')
    if (sendHint && a.profile?.tokens) params.set('id_token_hint', a.profile.tokens.idToken)
    if (a.consent) params.set('prompt', 'consent')
    return { target: issuer + '/api/accounts/authorize?' + params, binding: a.binding }
  }
  abandon() {
    this.pending = undefined
  }
  async callback(query: URLSearchParams, binding?: string) {
    const a = this.pending
    if (
      this.changing ||
      !a ||
      a.ticket ||
      a.binding !== binding ||
      Date.now() >= a.expires ||
      query.getAll('state').length !== 1 ||
      query.get('state') !== a.state
    )
      throw expired()
    this.pending = undefined
    if (query.has('error')) return 'declined'
    const code = query.get('code')
    if (!code || query.getAll('code').length !== 1 || query.getAll('client_id').length > 1)
      throw unavailable()
    const client = clientID.safeParse(query.get('client_id') ?? a.profile?.client)
    if (!client.success || (a.profile && client.data !== a.profile.client)) throw unavailable()
    const db = this.state()
    let p = a.profile && this.find(a.profile.id)
    if (!p) {
      if (db.profiles.some((p) => p.client === client.data)) throw unavailable()
      // Keep the issued client ID even on a failed exchange. Only activate it
      // after checking the signed identity and this attempt's nonce.
      p = { client: client.data, id: crypto.randomUUID() }
      db.profiles.push(p)
      this.persist()
    }
    const release = this.claim()
    this.updating = true
    try {
      await this.obtain(
        p,
        { grant_type: 'authorization_code', code, code_verifier: a.verifier, redirect_uri: a.callback },
        a.nonce,
      )
      db.active = p.id
      this.persist()
      return enabled(p) ? 'connected' : 'permission'
    } finally {
      this.updating = false
      release()
    }
  }
  private async obtain(p: Profile, form: Record<string, string>, nonce?: string) {
    const res = await this.request(issuer + '/api/accounts/oauth/token', {
      method: 'POST',
      body: new URLSearchParams({ ...form, client_id: p.client, resource }),
      signal: AbortSignal.timeout(12000),
      redirect: 'error',
    }).catch(() => {
      throw unavailable()
    })
    const raw = await res.json().catch(() => null)
    if (!res.ok) {
      const code = typeof raw?.error === 'string' ? raw.error : raw?.error?.code
      if (
        !nonce &&
        [
          'invalid_grant',
          'invalid_refresh_token',
          'token_expired',
          'refresh_token_expired',
          'refresh_token_invalidated',
          'refresh_token_reused',
        ].includes(code)
      ) {
        p.tokens = undefined
        this.persist()
        throw expired()
      }
      throw unavailable()
    }
    const response = exchange.safeParse(raw)
    if (!response.success) throw unavailable()
    const token = response.data
    const previous = nonce ? undefined : p.tokens
    const idToken = token.id_token ?? previous?.idToken
    if (!idToken || (!nonce && !token.refresh_token)) throw unavailable()
    if (token.id_token) {
      const verified = await jwtVerify(token.id_token, this.keys, {
        issuer,
        audience: p.client,
        algorithms: ['RS256'],
        requiredClaims: ['sub', 'exp', 'iat'],
      }).catch(() => {
        throw unavailable()
      })
      const claims = verified.payload
      if (
        !claims.sub ||
        (nonce && claims.nonce !== nonce) ||
        (p.subject && p.subject !== claims.sub) ||
        (claims.azp !== undefined && claims.azp !== p.client) ||
        (Array.isArray(claims.aud) && claims.aud.length > 1 && claims.azp !== p.client)
      )
        throw unavailable()
      p.subject = claims.sub
      if (typeof claims.email === 'string' && claims.email.length <= 320) p.email = claims.email
    }
    p.tokens = {
      access: token.access_token,
      refresh: token.refresh_token,
      idToken,
      scope: token.scope ?? previous?.scope ?? '',
      expires: Date.now() + token.expires_in * 1000,
    }
  }
  select(id: string) {
    if (this.changing) throw unavailable()
    if (id !== 'codex' && !this.find(id).tokens) throw expired()
    this.pending = undefined
    this.state().active = id
    this.persist()
  }
  requirePlan() {
    if (this.updating) throw unavailable()
    const state = this.connection(false)
    if (state === 'permission') throw permission()
    if (state !== 'plan') throw expired()
    return this.find(this.state().active)
  }
  // Requests in the same process share a single token refresh.
  async access() {
    if (this.renewing) return this.renewing
    const p = this.requirePlan()
    const current = p.tokens!
    if (current.expires > Date.now() + 90000) return current.access
    if (!current.refresh) {
      p.tokens = undefined
      this.persist()
      throw expired()
    }
    const release = this.claim()
    const refresh = current.refresh
    this.renewing = this.beforeRefresh()
      .then(() => this.obtain(p, { grant_type: 'refresh_token', refresh_token: refresh }))
      .then(() => {
        this.persist()
        return this.requirePlan().tokens!.access
      })
      .finally(() => {
        this.renewing = undefined
        release()
      })
    return this.renewing
  }
  async signout(id: string) {
    if (this.changing) throw unavailable()
    const db = this.state()
    this.pending = undefined
    if (id === 'codex') {
      if (db.active !== id) throw unavailable()
      db.active = 'none'
      this.persist()
      return true
    }
    const p = this.find(id)
    const release = this.claim()
    if (db.active === id) db.active = 'none'
    const refresh = p.tokens?.refresh
    this.updating = true
    try {
      if (!refresh) return true
      const metadata = await this.request(issuer + '/.well-known/openid-configuration', {
        signal: AbortSignal.timeout(5000),
        redirect: 'error',
      }).then((r) => r.json())
      const url = new URL(metadata.revocation_endpoint)
      if (metadata.issuer !== issuer || url.origin !== issuer) return false
      for (let n = 0; n < 2; n++) {
        const r = await this.request(url, {
          method: 'POST',
          body: new URLSearchParams({
            token: refresh,
            token_type_hint: 'refresh_token',
            client_id: p.client,
          }),
          signal: AbortSignal.timeout(5000),
          redirect: 'error',
        }).catch(() => null)
        if (r) {
          await r.body?.cancel()
          if (r.status === 200) return true
          if (r.status < 500) return false
        }
        if (!n) await new Promise((resolve) => setTimeout(resolve, 350))
      }
      return false
    } catch {
      return false
    } finally {
      p.tokens = undefined
      this.updating = false
      try {
        this.persist()
      } finally {
        release()
      }
    }
  }
}
