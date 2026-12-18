// The only persistent copy of the encrypted OAuth record is a user-selected
// local file. This module is bundled solely into the private engine worker.
import { z } from 'zod'
import { issuer, store, type AccountData } from '../core/oauth.ts'
import { preference, records } from './database.ts'
import { fileAccess, handleName, type LocalFile } from './device.ts'

type Profile = AccountData['profiles'][number]
type Tokens = NonNullable<Profile['tokens']>
type Binding = { host: string; profile: Profile }
const secretKey = 'session-key'
const encoder = new TextEncoder()
const maxLength = 128 * 1024
const record = store.shape.profiles.element.shape.tokens.unwrap().strict()
const details = z.strictObject({
  profile: z.uuid(),
  revision: z.uuid(),
  file: z.custom<LocalFile>((f) => f instanceof FileSystemFileHandle && f.name.endsWith('.iasession')),
})
export type DeviceFile = z.infer<typeof details> & { key: CryptoKey }

export function deviceKey() {
  return crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt'])
}
function context(binding: Binding, revision: string) {
  const { host, profile: p } = binding
  if (!p.subject) throw Error('Unverified account')
  // Bind each revision to one verified registration, even with identical
  // email addresses. Older copies cannot replay a rotated refresh token.
  return encoder.encode(
    JSON.stringify(['Interastra v1', issuer, host, p.id, p.client, p.subject, revision]),
  )
}
export async function seal(binding: Binding, key: CryptoKey, revision: string) {
  const values = record.parse(binding.profile.tokens)
  if (!values.refresh || key.extractable) throw Error('Session unavailable')
  const iv = crypto.getRandomValues(new Uint8Array(12))
  const raw = encoder.encode(JSON.stringify(values))
  if (raw.length + 28 > maxLength) throw Error('Session too large')
  const cipher = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: context(binding, revision) },
    key,
    raw,
  )
  const bytes = new Uint8Array(iv.length + cipher.byteLength)
  bytes.set(iv)
  bytes.set(new Uint8Array(cipher), iv.length)
  return bytes
}
export async function unseal(binding: Binding, key: CryptoKey, revision: string, bytes: ArrayBuffer) {
  if (bytes.byteLength <= 28 || bytes.byteLength > maxLength || key.extractable)
    throw Error('Invalid file')
  const raw = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: bytes.slice(0, 12), additionalData: context(binding, revision) },
    key,
    bytes.slice(12),
  )
  const values = record.parse(JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(raw)))
  if (!values.refresh) throw Error('Session unavailable')
  return values
}

export async function savedDevice(): Promise<DeviceFile | undefined> {
  const info = await preference(handleName)
  if (info === undefined) return
  const parsed = details.parse(info)
  const key = await preference(secretKey)
  if (!(key instanceof CryptoKey) || key.extractable || key.algorithm.name !== 'AES-GCM')
    throw Error('Invalid key')
  return { ...parsed, key }
}
export async function forgetDevice() {
  // Destroy the only key and the file reference in one transaction. Never
  // delete or overwrite a user file on sign-out, even if it has been moved.
  await records(
    'preferences',
    'readwrite',
    (s) => {
      s.delete(secretKey)
      return s.delete(handleName)
    },
    'strict',
  )
}
export async function readDevice(binding: Binding, device: DeviceFile): Promise<Tokens> {
  if (binding.profile.id !== device.profile) throw Error('Wrong account')
  const file = await device.file.getFile()
  if (file.size > maxLength) throw Error('Invalid file')
  return unseal(binding, device.key, device.revision, await file.arrayBuffer())
}
export async function writeDevice(
  binding: Binding,
  file: LocalFile,
  previous?: DeviceFile,
): Promise<DeviceFile> {
  const info = details.parse({ profile: binding.profile.id, revision: crypto.randomUUID(), file })
  if ((await file.queryPermission(fileAccess)) !== 'granted') throw Error('Access required')
  const key = previous?.key ?? (await deviceKey())
  const bytes = await seal(binding, key, info.revision)
  // A writer commits its temporary file on close. Check the original
  // contents again before committing a renewal, even if access persisted.
  if (previous && previous.file !== file) throw Error('File changed')
  const writer = await file.createWritable()
  try {
    if (previous) await readDevice(binding, previous)
    else if ((await file.getFile()).size) throw Error('Choose an empty file')
    await writer.write(bytes)
    await writer.close()
  } catch (e) {
    await writer.abort().catch(() => {})
    throw e
  }
  const device = { ...info, key }
  // Verify the committed file before enabling automatic restore.
  await readDevice(binding, device)
  await records(
    'preferences',
    'readwrite',
    (s) => {
      s.put(key, secretKey)
      return s.put(info, handleName)
    },
    'strict',
  )
  return device
}
