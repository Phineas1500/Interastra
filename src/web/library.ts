import { type Experiment, type Position, validateExperiment } from './model.ts'

export type Item = { key: string; entry: Experiment; clicked: number; modified: number }
const prefix = 'interastra.1.'
const name = (key: string) => prefix + key
const id = /^[a-f0-9-]{36}$/
export function saves(store: Storage = localStorage) {
  const items: Item[] = []
  for (let i = 0; i < store.length; i++) {
    const key = store.key(i)
    if (!key?.startsWith(prefix) || !id.test(key.slice(prefix.length))) continue
    try {
      const row = JSON.parse(store.getItem(key) ?? '')
      if (!Number.isFinite(row.modified) || !Number.isFinite(row.clicked)) continue
      items.push({
        key: key.slice(prefix.length),
        entry: validateExperiment(row.entry),
        modified: row.modified,
        clicked: row.clicked,
      })
    } catch {
      /* Only ignore the damaged item. */
    }
  }
  return items.sort((a, b) => b.modified - a.modified)
}
export function listItems() {
  try {
    return saves()
  } catch {
    return []
  }
}
export function save(
  entry: Experiment,
  clicked: number,
  key = crypto.randomUUID() as string,
  store: Storage = localStorage,
) {
  if (!id.test(key)) throw Error('Invalid local save.')
  store.setItem(
    name(key),
    JSON.stringify({ entry: validateExperiment(entry), clicked, modified: Date.now() }),
  )
  return key
}
export function forget(key: string) {
  if (id.test(key)) localStorage.removeItem(name(key))
}
export function matches(position: Position, items: Item[]) {
  return items
    .filter(({ entry }) => entry.base.id === position.id)
    .map((item) => {
      const { base } = item.entry
      const distance = Math.min(Math.abs(item.clicked - position.at), Math.abs(base.at - position.at))
      const start = Math.min(15, base.duration * 0.05)
      const near = distance <= 10 || (position.at <= start && item.clicked <= start)
      return { item, distance, near }
    })
    .filter((r) => r.near)
    .sort((a, b) => a.distance - b.distance)
    .map((r) => r.item)
}
