import { createPrivateKey, createPublicKey, randomBytes, sign, verify, type KeyObject } from 'node:crypto'
import { isIPv4 } from 'node:net'
import { youtubeKey } from '../companion/youtube.ts'

// The endpoint is operator configuration. A visitor supplies only a validated
// video ID, never a host, path, HTTP header, credentials or downloader options.
export const sourcePort = 47639
export const sourceLimit = 320 * 1024 * 1024
export const maxAge = 60_000
export function tailAddress(raw: string | undefined) {
  const addr = raw ?? ''
  if (!isIPv4(addr) || !/^100\.(?:6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./.test(addr))
    throw Error('Expected a private Tailscale IPv4 address.')
  return addr
}
export function signingKey(data: Buffer) {
  const key = createPrivateKey(data)
  if (key.asymmetricKeyType !== 'ed25519') throw Error('Incorrect source key type.')
  return key
}
export function verificationKey(data: Buffer) {
  const key = createPublicKey(data)
  if (key.asymmetricKeyType !== 'ed25519') throw Error('Incorrect verification key type.')
  return key
}
function text(id: string, token: string) {
  return Buffer.from(['interastra-media-v1', id, token].join('\n'))
}
export function authorize(key: KeyObject, id: string, now = Date.now()) {
  if (id !== 'health' && !youtubeKey(id)) throw Error('Invalid source identifier.')
  const token = now.toString() + '.' + randomBytes(16).toString('hex')
  return token + '.' + sign(null, text(id, token), key).toString('base64url')
}

// The replay window is longer than the allowed clock skew in either direction.
export class SourceAuth {
  readonly key: KeyObject
  readonly seen = new Map<string, number>()
  constructor(key: KeyObject) {
    this.key = key
  }
  accept(id: string, header: string | undefined, now = Date.now()) {
    if (id !== 'health' && !youtubeKey(id)) return false
    const match = /^(\d{13})\.([0-9a-f]{32})\.([\w-]{86})$/.exec(header ?? '')
    if (!match || Math.abs(now - Number(match[1])) > maxAge || this.seen.has(match[2])) return false
    const token = match[1] + '.' + match[2]
    if (!verify(null, text(id, token), this.key, Buffer.from(match[3], 'base64url'))) return false
    for (const [nonce, expiry] of this.seen) if (expiry < now) this.seen.delete(nonce)
    if (this.seen.size >= 512) return false
    this.seen.set(match[2], Number(match[1]) + maxAge)
    return true
  }
}
