import type { Concept, RequestData, Result } from './schema.ts'

// The isolated button needs only suggestion text and the time it applies to.
// Never offer text from private requests, follow-ups or imported experiments.
export type Ideas = Pick<Concept, 'start' | 'end' | 'anchor' | 'suggestions'>[]
export function ideasFrom(req: RequestData, result?: Result): Ideas {
  if (
    !result?.analysis ||
    result.av ||
    req.intent ||
    req.scope === 'edit' ||
    req.selected ||
    result.source === 'imported' ||
    result.source === 'example'
  )
    return []
  return result.analysis.concepts
    .filter((c) => c.suggestions.length)
    .slice(0, 96)
    .map(({ start, end, anchor, suggestions }) => ({ start, end, anchor, suggestions }))
}
export function suggestionsAt(ideas: Ideas, at: number, whole: boolean) {
  const nearby = ideas
    .filter((c) => whole || (at >= c.start && at <= c.end))
    .sort((a, b) => Math.abs(a.anchor - at) - Math.abs(b.anchor - at))
  const choices = new Set<string>()
  // Prefer one suggestion per concept before taking second and third choices.
  for (let i = 0; i < 3; i++) {
    for (const item of nearby) {
      const text = item.suggestions[i]
      if (text) choices.add(text)
      if (choices.size === 3) return [...choices]
    }
  }
  return [...choices]
}
