import { MODEL } from './schema.ts'
import { resource } from './oauth.ts'
import { Paused, Problem } from './errors.ts'
export function pauseUsage(): never {
  throw new Paused(
    'ChatGPT usage limit reached. Progress saved. Check your usage and resume after the limit resets.',
    'usage',
  )
}

export const interrupted = () =>
  new Problem('ChatGPT could not finish this request. Progress is saved. Try again later.')
function failure(status: number, code?: string): never {
  if (
    code === 'subscription_sharing_usage_unavailable' ||
    code === 'subscription_sharing_user_unavailable'
  )
    throw interrupted()
  if (
    status === 429 ||
    code === 'subscription_sharing_usage_limit_exceeded' ||
    code === 'rate_limit_exceeded'
  )
    pauseUsage()
  if (status === 401 || code === 'subscription_sharing_invalid_user')
    throw new Problem(
      'ChatGPT could not verify plan access. Check the selected account and reconnect if needed.',
      'manage',
    )
  if (code === 'subscription_sharing_unsupported_capability' || code === 'model_not_found')
    throw new Problem('This plan does not support the requested Astra feature.', 'manage')
  if (status === 403 || code === 'subscription_sharing_user_not_eligible')
    throw new Problem('This account or workspace cannot use its ChatGPT plan for Interastra.', 'manage')
  throw interrupted()
}

export async function authorized(
  path: 'models' | 'responses',
  token: string,
  signal: AbortSignal,
  body?: string,
) {
  const response = await fetch(resource + '/' + path, {
    method: body ? 'POST' : 'GET',
    headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
    body,
    signal,
    redirect: 'error',
    credentials: 'omit',
    cache: 'no-store',
    referrerPolicy: 'no-referrer',
  }).catch(() => {
    throw interrupted()
  })
  if (!response.ok) {
    const data = await response.json().catch(() => null)
    failure(response.status, data?.error?.code)
  }
  return response
}
export async function checkAstra(token: string, signal: AbortSignal) {
  const res = await authorized('models', token, AbortSignal.any([signal, AbortSignal.timeout(12000)]))
  const data = await res.json().catch(() => null)
  if (
    !Array.isArray(data?.models) ||
    !data.models.some(
      (m: { slug: string; visibility: string }) => m?.slug === MODEL && m.visibility === 'list',
    )
  )
    throw new Problem(
      'GPT-6.3 Astra is unavailable for this ChatGPT account. No other model was used.',
      'manage',
    )
}

// A 200 response may still end with a plan-limit error. Validate through the
// terminal event before returning any output. Never log this stream.
export async function completed(response: Response) {
  if (!response.body || !response.headers.get('content-type')?.startsWith('text/event-stream'))
    throw interrupted()
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let data = '',
    offset = 0
  try {
    for (;;) {
      const { value, done } = await reader.read()
      if (done) throw interrupted()
      data += decoder.decode(value, { stream: true })
      if (data.length > 4_000_000) throw interrupted()
      let end
      while ((end = data.indexOf('\n', offset)) >= 0) {
        const line = data.slice(offset, end).trimEnd()
        offset = end + 1
        if (!line.startsWith('data:')) continue
        const event = JSON.parse(line.slice(5))
        if (
          event.type === 'response.failed' ||
          event.type === 'response.incomplete' ||
          event.type === 'error'
        )
          failure(event.status ?? 0, event.response?.error?.code ?? event.error?.code ?? event.code)
        if (event.type === 'response.completed') {
          if (event.response?.status !== 'completed') throw interrupted()
          return { stream: data.slice(0, offset) + '\n', output: event.response.output as unknown }
        }
      }
    }
  } finally {
    await reader.cancel().catch(() => {})
  }
}
