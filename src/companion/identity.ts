import { join } from 'node:path'
import { randomBytes, generateKeyPairSync, createHash } from 'node:crypto'
import { read, root, save } from './process.ts'
export function identity(base = root) {
  const file = join(base, 'pair.json')
  let pair = read<{ token: string; key: string }>(file)
  if (!pair) {
    const { publicKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
    pair = {
      token: randomBytes(32).toString('hex'),
      key: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    }
    save(file, pair)
  }
  const id = createHash('sha256')
    .update(Buffer.from(pair.key, 'base64'))
    .digest('hex')
    .slice(0, 32)
    .split('')
    .map((n) => String.fromCharCode(97 + parseInt(n, 16)))
    .join('')
  return { ...pair, id }
}
