// Operator-only preparation. The service accepts neither arbitrary upload
// paths nor shell commands. Only a validated ID and digest reach SSH.
import { spawn } from 'node:child_process'
import { createReadStream, statSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { pipeline } from 'node:stream/promises'
import { resolve } from 'node:path'
process.env.INTERASTRA_STAGE = '1'
process.env.INTERASTRA_HOME = resolve('.interastra/oracle-staging')
const { maxBytes, source, probe } = await import('../src/companion/media.ts')
function idFrom(input: string) {
  const url = new URL(input)
  const id = url.searchParams.get('v')
  if (
    url.origin !== 'https://www.youtube.com' ||
    url.pathname !== '/watch' ||
    !id ||
    !/^[\w-]{11}$/.test(id)
  )
    throw Error('Pass the authorized watch URL.')
  return id
}
const demo = process.argv.includes('--demo')
const web = process.argv.includes('--web')
if (web && demo) throw Error('Choose one destination.')
const args = process.argv.slice(2).filter((x) => !['--local-only', '--demo', '--web'].includes(x))
if (!args.length) throw Error('Pass an authorized YouTube watch URL.')
for (const raw of args) {
  const id = idFrom(raw)
  const media = await source.resolve(
    { id, at: 0, duration: 0, intent: '', scope: 'prepare' },
    console.log,
    AbortSignal.timeout(630000),
  )
  const { duration, audio } = await probe(media.file)
  if (media.offset !== 0 || statSync(media.file).size > maxBytes)
    throw Error('Use a complete, bounded source.')
  if (process.argv.includes('--local-only')) {
    console.log('Prepared locally', id)
    continue
  }
  const hash = createHash('sha256')
  for await (const bytes of createReadStream(media.file)) hash.update(bytes)
  const digest = hash.digest('hex')
  // Write into work, outside the cache. An incomplete transfer never
  // replaces a working source or invalidates the saved experiments.
  const command =
    'sudo -n setpriv --reuid=11003 --regid=11003 --clear-groups /bin/sh -e -c ' +
    "'" +
    [
      'umask 077',
      web
        ? 'cd /srv/interastra-web/data'
        : demo
          ? 'cd /srv/interastra-demo/data'
          : 'cd /srv/interastra/data',
      'mkdir -p api-cache work',
      'f=$(mktemp work/media.XXXXXXXX)',
      'trap "rm -f -- $f" EXIT',
      'cat > "$f"',
      'echo "' + digest + '  $f" | sha256sum -c - --status',
      'out=api-cache/yt-' + id + '.mp4',
      'if ! cmp -s -- "$f" "$out"; then mv -- "$f" "$out"; fi',
    ].join('\n') +
    "'"
  const ssh = spawn('ssh', ['-o', 'BatchMode=yes', '-o', 'ConnectTimeout=12', 'oracle-vm', command], {
    stdio: ['pipe', 'inherit', 'inherit'],
    shell: false,
  })
  const done = new Promise<void>((ok, no) => {
    ssh.once('error', no)
    ssh.once('close', (c) => (c === 0 ? ok() : no(Error('Could not prepare this source on Oracle.'))))
  })
  await Promise.all([done, pipeline(createReadStream(media.file), ssh.stdin)])
  console.log(
    web
      ? 'Verified on the web service'
      : demo
        ? 'Verified on the judges’ server'
        : 'Verified on private Oracle',
    id,
    Math.round(duration),
    'seconds',
    audio ? 'with audio' : 'silent',
  )
}
