import { lookup } from 'node:dns/promises'
import { isIP } from 'node:net'
import { request } from 'node:https'
import { join } from 'node:path'
import { createWriteStream, renameSync } from 'node:fs'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { Problem, cache, digest, temp, clean, settings } from './process.ts'
import { maxBytes, probe, freshFile } from './media.ts'

// Only addresses returned by the configured DNS name are dialled. Do not follow
// redirects through fetch or resolve the host again after the private-IP check.
export function publicIPv4(address: string) {
  if (isIP(address) !== 4) return false
  const [a, b, c] = address.split('.').map(Number)
  return !(
    a === 0 ||
    a === 10 ||
    a === 127 ||
    a >= 224 ||
    (a === 100 && b >= 64 && b <= 127) ||
    (a === 169 && b === 254) ||
    (a === 172 && b >= 16 && b <= 31) ||
    (a === 192 && (b === 0 || b === 168 || (b === 88 && c === 99))) ||
    (a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) ||
    (a === 203 && b === 0 && c === 113)
  )
}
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
async function fetchMedia(url: string, path: string, signal: AbortSignal, depth = 0): Promise<void> {
  if (depth > 3) throw new Problem('Too many redirects.')
  const u = allowedUrl(url, settings.hosts || [])
  const addresses = await lookup(u.hostname, { family: 4, all: true })
  if (!addresses.length || addresses.some((a) => !publicIPv4(a.address)))
    throw new Problem('Source did not resolve to a public IPv4 address.')
  const response = await new Promise<import('node:http').IncomingMessage>((resolve, reject) => {
    const req = request(
      {
        host: addresses[0].address,
        servername: u.hostname,
        headers: { Host: u.hostname, Accept: 'video/*' },
        path: u.pathname + u.search,
        method: 'GET',
        agent: false,
        signal,
      },
      resolve,
    )
    req.on('error', reject)
    req.end()
  })
  const code = response.statusCode || 0
  if ([301, 302, 303, 307, 308].includes(code) && response.headers.location) {
    response.destroy()
    return fetchMedia(new URL(response.headers.location, u).href, path, signal, depth + 1)
  }
  if (
    code !== 200 ||
    !/^video\/(mp4|webm|quicktime|x-matroska)(;|$)/i.test(response.headers['content-type'] || '') ||
    Number(response.headers['content-length']) > maxBytes
  ) {
    response.destroy()
    throw new Problem('The source must return a video within the size limit.')
  }
  let n = 0
  await pipeline(
    response,
    new Transform({
      transform(chunk, _, cb) {
        n += chunk.length
        cb(n > maxBytes ? new Problem('Video is too large.') : null, chunk)
      },
    }),
    createWriteStream(path, { flags: 'wx', mode: 0o600 }),
    { signal },
  )
}
export async function direct(url: string, fresh: boolean, signal: AbortSignal) {
  const target = join(cache, 'direct-' + digest(url))
  allowedUrl(url, settings.hosts || [])
  if (!fresh && freshFile(target)) return target
  const dir = temp(),
    file = join(dir, 'video')
  try {
    await fetchMedia(url, file, AbortSignal.any([signal, AbortSignal.timeout(120000)]))
    await probe(file, signal)
    renameSync(file, target)
    return target
  } catch (e) {
    throw e instanceof Problem ? e : new Problem('Could not retrieve the configured HTTPS media.')
  } finally {
    clean(dir)
  }
}
