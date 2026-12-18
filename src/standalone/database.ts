// Browser data includes public registrations, usage, scenes and an optional
// local file reference and non-exportable key. Never put OAuth tokens here.
type Table = 'preferences' | 'scenes'
let opening: Promise<IDBDatabase> | undefined
export function database() {
  if (!opening)
    opening = new Promise<IDBDatabase>((ok, fail) => {
      const req = indexedDB.open('interastra-local', 1)
      req.onupgradeneeded = () => {
        const db = req.result
        db.createObjectStore('preferences')
        const scenes = db.createObjectStore('scenes', { keyPath: 'key' })
        scenes.createIndex('lesson', 'id')
        scenes.createIndex('created', 'created')
      }
      req.onsuccess = () => ok(req.result)
      req.onerror = () => fail(Error('Storage unavailable'))
    })
  return opening
}
export async function records<T>(
  table: Table,
  mode: IDBTransactionMode,
  query: (store: IDBObjectStore) => IDBRequest<T>,
  durability: IDBTransactionDurability = 'default',
) {
  const db = await database()
  return new Promise<T>((ok, fail) => {
    const tx = db.transaction(table, mode, { durability })
    const result = query(tx.objectStore(table))
    tx.oncomplete = () => ok(result.result)
    tx.onabort = () => fail(Error('Storage unavailable'))
  })
}
export function preference(key: string) {
  return records('preferences', 'readonly', (s) => s.get(key)) as Promise<unknown>
}
export function setPreference(key: string, value: unknown) {
  return records('preferences', 'readwrite', (s) => s.put(value, key))
}
export function deletePreference(key: string) {
  return records('preferences', 'readwrite', (s) => s.delete(key))
}
