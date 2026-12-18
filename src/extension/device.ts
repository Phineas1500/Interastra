// This identifier belongs to a single installation. It never goes to the watch
// page or the downloaded ZIP. IndexedDB here is the extension's own origin.
let pending: Promise<string> | undefined
export function device() {
  if (!pending) {
    pending = new Promise<string>((resolve, reject) => {
      const open = indexedDB.open('interastra-demo', 1)
      open.onupgradeneeded = () => open.result.createObjectStore('device')
      open.onerror = () => reject(open.error)
      open.onblocked = () => reject(Error('Browser storage blocked'))
      open.onsuccess = () => {
        const db = open.result
        const tx = db.transaction('device', 'readwrite')
        const store = tx.objectStore('device')
        const req = store.get('id')
        let value: string
        req.onsuccess = () => {
          if (typeof req.result === 'string' && /^[0-9a-f]{64}$/.test(req.result)) value = req.result
          else {
            value = Array.from(crypto.getRandomValues(new Uint8Array(32)), (b) =>
              b.toString(16).padStart(2, '0'),
            ).join('')
            store.put(value, 'id')
          }
        }
        tx.oncomplete = () => {
          db.close()
          resolve(value)
        }
        tx.onabort = () => {
          db.close()
          reject(tx.error)
        }
      }
    }).catch((e) => {
      pending = undefined
      throw e
    })
  }
  return pending
}
