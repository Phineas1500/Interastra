import { createHash, type KeyObject } from 'node:crypto'
import { createWriteStream, existsSync, readFileSync } from 'node:fs'
import { request, type IncomingMessage } from 'node:http'
import { Transform } from 'node:stream'
import { pipeline } from 'node:stream/promises'
import { join } from 'node:path'
import { authorize, sourcePort, sourceLimit, signingKey, tailAddress } from './protocol.ts'
import { maxBytes, youtubeKey } from '../companion/youtube.ts'

export type Peer = { address: string; port: number; key: KeyObject }
export function privateSource(): Peer | undefined {
  const directory = process.env.INTERASTRA_SOURCE_DIR
  if (!directory || existsSync(join(directory, 'disabled'))) return
  return {
    address: tailAddress(readFileSync(join(directory, 'address'), 'utf8').trim()),
    port: sourcePort,
    key: signingKey(readFileSync(join(directory, 'signing.pem'))),
  }
}

function connect(peer: Peer, id: string, signal: AbortSignal) {
  return new Promise<IncomingMessage>((ok, fail) => {
    const message = request(
      {
        host: peer.address,
        port: peer.port,
        path: '/v1/' + id,
        method: 'POST',
        agent: false,
        signal,
        maxHeaderSize: 2048,
        headers: { 'Content-Length': '0', 'X-Interastra-Source': authorize(peer.key, id) },
      },
      ok,
    )
    const timer = setTimeout(() => message.destroy(Error('Source unavailable')), 4500)
    const connected = () => clearTimeout(timer)
    message.once('socket', (s) => {
      if (s.connecting) s.once('connect', connected)
      else connected()
    })
    message.once('close', connected)
    message.once('error', fail)
    message.end()
  })
}
export async function checkSource(peer: Peer) {
  const r = await connect(peer, 'health', AbortSignal.timeout(6500))
  r.destroy()
  return r.statusCode === 204
}
export async function receiveVideo(
  peer: Peer,
  id: string,
  dir: string,
  signal: AbortSignal,
  progress: (percent: number) => void,
) {
  if (!youtubeKey(id)) throw Error('Invalid source identifier')
  const res = await connect(peer, id, signal)
  try {
    const size = Number(res.headers['content-length'])
    const expected = res.headers['x-source-sha256']
    if (
      res.statusCode !== 200 ||
      res.headers['content-type'] !== 'video/mp4' ||
      res.headers['content-encoding'] ||
      !Number.isSafeInteger(size) ||
      size <= 0 ||
      size > Math.min(sourceLimit, maxBytes) ||
      typeof expected !== 'string' ||
      !/^[a-f0-9]{64}$/.test(expected)
    )
      throw Error('Unexpected source response')
    const file = join(dir, 'lesson.mp4')
    let bytes = 0,
      reported = -1
    const digest = createHash('sha256')
    const check = new Transform({
      transform(chunk: Buffer, _encoding, callback) {
        bytes += chunk.byteLength
        if (bytes > size) return callback(Error('Source exceeded size limit'))
        digest.update(chunk)
        const percent = Math.floor((bytes * 100) / size)
        if (percent !== reported) {
          reported = percent
          progress(percent)
        }
        callback(null, chunk)
      },
    })
    await pipeline(res, check, createWriteStream(file, { flags: 'wx', mode: 0o600 }), { signal })
    if (bytes !== size || digest.digest('hex') !== expected) throw Error('Incomplete source')
    return file
  } finally {
    res.destroy()
  }
}
