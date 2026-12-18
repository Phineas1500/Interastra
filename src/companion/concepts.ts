import {
  savedPageSize,
  type Concept,
  type SavedRequest,
  type SavedReply,
  type SavedScene,
} from '../core/schema.ts'
import { Problem } from '../core/errors.ts'

export const nearbySeconds = 10
export type Entry = {
  item: SavedScene
  primary?: Concept
  context?: Concept[]
  versionOf?: string
}
type Group = { original: Entry; versions: Entry[] }
type Lookup = Exclude<SavedRequest, { op: 'open' }>

const covers = (c: Concept, at: number) => c.start <= at && at <= c.end
const label = (text: string) =>
  text
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[\s.,!?;:]+/gu, ' ')
    .trim()

// A solver, thumbnail, chapter or similar scene title alone is not an identity.
// Titles here describe the underlying concept, before any tab-local edits.
function sameConcept(a: Concept, b: Concept) {
  const sameTitle = label(a.title) === label(b.title)
  if (a.id === b.id && sameTitle) return true
  if (a.representation !== b.representation) return false
  const overlap = Math.max(a.start, b.start) < Math.min(a.end, b.end)
  if (sameTitle && (overlap || label(a.objective) === label(b.objective))) return true
  if (a.id !== b.id || !overlap) return false
  // A reused short ID can mean two different ideas. Require corroboration.
  const words = new Set(
    label(a.title)
      .split(' ')
      .filter((w) => w.length > 2),
  )
  const common = new Set(
    label(b.title)
      .split(' ')
      .filter((w) => words.has(w)),
  )
  return common.size >= 2 || label(a.objective) === label(b.objective)
}

function groupScenes(entries: Entry[]) {
  const groups: Group[] = []
  const available = new Map(entries.map((entry) => [entry.item.key, entry]))
  const owners = new Map<string, Group>()
  for (const entry of entries) {
    // Resolve deliberate variations before comparing titles. A newly worded
    // version must not pull in an unrelated group with a similar label.
    let original = entry
    const path = new Set<string>()
    while (original.versionOf && !owners.has(original.item.key)) {
      const parent = available.get(original.versionOf)
      if (!parent || path.has(parent.item.key)) break
      path.add(original.item.key)
      original = parent
    }
    const c = original.primary
    let group =
      owners.get(original.item.key) ??
      (c && groups.find((g) => g.original.primary && sameConcept(c, g.original.primary)))
    if (!group) {
      group = { original, versions: [] }
      groups.push(group)
    }
    owners.set(original.item.key, group)
    for (const key of path) owners.set(key, group)
    group.versions.push(entry)
  }
  for (const group of groups)
    group.versions.sort((a, b) => a.item.at - b.item.at || a.item.key.localeCompare(b.item.key))
  return groups.sort((a, b) => a.versions[0].item.at - b.versions[0].item.at)
}

function groupTitle(group: Group) {
  return group.original.primary?.title ?? group.original.item.scene.title
}
function preview(group: Group, item = group.versions.at(-1)!.item): SavedScene {
  const { versions } = group
  if (versions.length === 1) return item
  return {
    ...item,
    group: {
      title: groupTitle(group),
      count: versions.length,
      first: versions[0].item.at,
      last: versions.at(-1)!.item.at,
    },
  }
}
function sectionAt(sections: Concept[], at: number) {
  return sections
    .filter((c) => covers(c, at))
    .sort(
      (a, b) =>
        Number(a.end === at) - Number(b.end === at) || Math.abs(a.anchor - at) - Math.abs(b.anchor - at),
    )[0]
}

// Segment evidence can prompt a choice. It can never auto-open a different
// timestamp or merge two independently identified concepts in history.
function offer(groups: Group[], req: Extract<Lookup, { op: 'offer' }>, sections: Concept[]): SavedReply {
  const { at, selected } = req
  const indexed = sectionAt(sections, at)
  const target = selected ?? indexed
  let best: { item: SavedScene; score: number; distance: number; group: Group } | undefined
  const context = target
    ? []
    : groups.flatMap((g) => g.versions.flatMap((e) => e.context ?? [])).filter((c) => covers(c, at))
  for (const group of groups) {
    // Score the concept once, then recommend its closest version. A deliberate
    // variation may have newer wording than the original indexed analysis.
    let score = 0
    let closest = group.versions[0].item
    for (const { item, primary } of group.versions) {
      if (Math.abs(at - item.at) < Math.abs(at - closest.at)) closest = item
      const shared = indexed && sectionAt(sections, item.at) === indexed
      if (target && primary && sameConcept(target, primary)) score = 4
      else if (shared && (!selected || sameConcept(selected, indexed))) score = Math.max(score, 3)
      else if (
        !target &&
        primary &&
        (covers(primary, at) || context.some((c) => sameConcept(c, primary)))
      )
        score = 3
    }
    const distance = Math.abs(at - closest.at)
    if (!score && !selected && distance <= nearbySeconds) score = 1
    if (
      score &&
      (!best ||
        score > best.score ||
        (score === best.score &&
          (distance < best.distance || (distance === best.distance && closest.at < best.item.at))))
    )
      best = { item: closest, group, score, distance }
  }
  if (!best) return { count: groups.length, items: [] }
  return {
    count: groups.length,
    items: [preview(best.group, best.item)],
    match: best.score > 1 ? 'concept' : 'nearby',
    title: best.score > 1 ? (target?.title ?? groupTitle(best.group)) : undefined,
  }
}

export function browseScenes(entries: Entry[], req: Lookup, sections: Concept[] = []): SavedReply {
  const groups = groupScenes(entries)
  if (req.op === 'count') return { count: groups.length }
  if (req.op === 'offer') return offer(groups, req, sections)
  const end = req.offset + savedPageSize
  if (req.op === 'versions') {
    const group = groups.find((g) => g.versions.some((e) => e.item.key === req.key))
    if (!group) throw new Problem('That group is no longer available. View saved scenes to refresh.')
    return {
      count: group.versions.length,
      title: groupTitle(group),
      items: group.versions.slice(req.offset, end).map((e) => e.item),
    }
  }
  return { count: groups.length, items: groups.slice(req.offset, end).map((g) => preview(g)) }
}
