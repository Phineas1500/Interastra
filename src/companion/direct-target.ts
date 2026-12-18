import { isIP } from 'node:net'
import { join } from 'node:path'
import { Problem, cache, digest, settings } from './process.ts'
export function allowedUrl(url: string, hosts: string[]) {
  const u = new URL(url)
  if (
    u.protocol !== 'https:' ||
    u.port ||
    u.username ||
    u.password ||
    isIP(u.hostname) ||
    !hosts.includes(u.hostname) ||
    u.hostname.endsWith('.') ||
    !u.hostname.includes('.')
  )
    throw new Problem('Source host is not allowed.')
  return u
}
export function directTarget(url: string) {
  allowedUrl(url, settings.hosts || [])
  return join(cache, 'direct-' + digest(url))
}
