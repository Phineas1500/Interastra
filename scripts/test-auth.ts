// Local-only identity provider for the sign-in tests. No network delegation.
import { createHash } from 'node:crypto'
import assert from 'node:assert/strict'
import { generateKeyPair, exportJWK, SignJWT } from 'jose'
const issuer = 'https://auth.openai.com'
export async function testIdentity() {
  const pair = await generateKeyPair('RS256')
  const jwk = await exportJWK(pair.publicKey)
  const state = {
    signingKey: pair.privateKey,
    exchanges: 0,
    refreshes: 0,
    revokes: 0,
    subject: 'local-account',
    email: 'learner@example.org',
    lifetime: 3600,
    denied: false,
    permission: true,
    badRefresh: false,
    offlineRefresh: false,
    checkRotation: false,
    badIssuer: false,
    badAudience: false,
    badNonce: false,
    badExpiry: false,
    badRevoke: false,
    auth: new URL(issuer),
    client: 'oaiapp_fixture_A',
  }
  const authorize = (target: string) => {
    state.auth = new URL(target)
    assert.equal(state.auth.origin + state.auth.pathname, issuer + '/api/accounts/authorize')
    const params = state.auth.searchParams
    assert.equal(params.get('response_type'), 'code')
    assert.equal(params.get('code_challenge_method'), 'S256')
    assert.match(params.get('ext_agent_host_id')!, /^urn:uuid:/)
    assert.equal(params.get('resource'), 'https://api.openai.com/v1')
    assert.ok(params.get('scope')!.includes('chatgpt.tokens.use.direct'))
    const fresh = params.get('client_id') === 'dynamic_agent_client'
    assert.equal(params.get('agent_name_hint'), fresh ? 'Interastra' : null)
    const callback = new URL(params.get('redirect_uri')!)
    assert.equal(callback.hostname, '127.0.0.1')
    assert.equal(callback.pathname, '/auth/callback')
    callback.searchParams.set('state', params.get('state')!)
    if (state.denied) callback.searchParams.set('error', 'access_denied')
    else {
      callback.searchParams.set('code', 'test-authorization')
      if (fresh) callback.searchParams.set('client_id', state.client)
    }
    return callback
  }
  const request: typeof fetch = async (url, options) => {
    const route = String(url)
    assert.equal(options?.redirect, 'error')
    if (route === issuer + '/.well-known/jwks.json')
      return Response.json({ keys: [{ ...jwk, alg: 'RS256', use: 'sig', kid: 'test' }] })
    if (route === issuer + '/.well-known/openid-configuration')
      return Response.json({ issuer, revocation_endpoint: issuer + '/revoke' })
    const form = options?.body
    assert.ok(form instanceof URLSearchParams)
    if (route === issuer + '/revoke') {
      state.revokes++
      assert.equal(form.get('token_type_hint'), 'refresh_token')
      assert.match(form.get('token')!, /^test-refresh-/)
      return new Response('', { status: state.badRevoke ? 400 : 200 })
    }
    assert.equal(route, issuer + '/api/accounts/oauth/token')
    assert.equal(form.get('resource'), 'https://api.openai.com/v1')
    assert.equal(form.has('client_secret'), false)
    const params = state.auth.searchParams
    const renewing = form.get('grant_type') === 'refresh_token'
    if (renewing) {
      if (state.checkRotation) assert.equal(form.get('refresh_token'), 'test-refresh-' + state.refreshes)
      if (state.offlineRefresh)
        return Response.json({ error: 'temporarily_unavailable' }, { status: 503 })
      state.refreshes++
      assert.match(form.get('refresh_token')!, /^test-refresh-/)
      assert.equal(form.has('scope'), false)
      if (state.badRefresh) return Response.json({ error: 'invalid_grant' }, { status: 400 })
    } else {
      state.exchanges++
      assert.equal(form.get('code'), 'test-authorization')
      assert.equal(form.get('redirect_uri'), params.get('redirect_uri'))
      assert.equal(
        form.get('client_id'),
        params.get('client_id') === 'dynamic_agent_client' ? state.client : params.get('client_id'),
      )
      assert.equal(
        createHash('sha256').update(form.get('code_verifier')!).digest('base64url'),
        params.get('code_challenge'),
      )
    }
    const id = await new SignJWT({
      nonce: state.badNonce ? 'incorrect' : params.get('nonce'),
      email: state.email,
    })
      .setProtectedHeader({ alg: 'RS256', kid: 'test' })
      .setIssuedAt()
      .setIssuer(state.badIssuer ? 'https://wrong.invalid' : issuer)
      .setSubject(state.subject)
      .setAudience(state.badAudience ? 'different' : form.get('client_id')!)
      .setExpirationTime(state.badExpiry ? '1 second ago' : '15m')
      .sign(state.signingKey)
    return Response.json({
      access_token: 'test-access-' + state.subject + '-' + state.refreshes,
      refresh_token: 'test-refresh-' + state.refreshes,
      id_token: id,
      token_type: 'Bearer',
      expires_in: state.lifetime,
      scope: state.permission ? params.get('scope') : 'openid profile email offline_access',
    })
  }
  return { state, authorize, request }
}
