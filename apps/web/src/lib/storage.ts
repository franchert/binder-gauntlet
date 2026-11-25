// Persistence. Small, frequently-changing state (profile, active run) is written synchronously to
// localStorage so nothing is lost if the page is closed right after an action; the larger local
// ghost pool lives in IndexedDB. Every call is wrapped so the game still runs (in memory only) in
// private windows or when storage is blocked.

const LS_PREFIX = 'bg:'

export function loadLocal<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(LS_PREFIX + key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}

export function saveLocal(key: string, value: unknown): void {
  try {
    localStorage.setItem(LS_PREFIX + key, JSON.stringify(value))
  } catch {
    // quota / blocked: the in-memory store still has it
  }
}

export function removeLocal(key: string): void {
  try {
    localStorage.removeItem(LS_PREFIX + key)
  } catch {
    // ignore
  }
}

const DB_NAME = 'binder-gauntlet'
const STORE = 'kv'
const memory = new Map<string, string>()

let dbPromise: Promise<IDBDatabase | null> | null = null

function openDb(): Promise<IDBDatabase | null> {
  if (dbPromise) return dbPromise
  dbPromise = new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1)
      req.onupgradeneeded = () => req.result.createObjectStore(STORE)
      req.onsuccess = () => resolve(req.result)
      req.onerror = () => resolve(null)
      req.onblocked = () => resolve(null)
    } catch {
      resolve(null)
    }
  })
  return dbPromise
}

export async function loadJson<T>(key: string): Promise<T | null> {
  try {
    const db = await openDb()
    const raw = db
      ? await new Promise<string | undefined>((resolve, reject) => {
          const req = db.transaction(STORE, 'readonly').objectStore(STORE).get(key)
          req.onsuccess = () => resolve(req.result as string | undefined)
          req.onerror = () => reject(req.error)
        })
      : memory.get(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    const raw = memory.get(key)
    return raw ? (JSON.parse(raw) as T) : null
  }
}

export async function saveJson(key: string, value: unknown): Promise<void> {
  const raw = JSON.stringify(value)
  memory.set(key, raw)
  try {
    const db = await openDb()
    if (!db) return
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite')
      tx.objectStore(STORE).put(raw, key)
      tx.oncomplete = () => resolve()
      tx.onerror = () => reject(tx.error)
    })
  } catch {
    // in-memory copy already updated
  }
}

export async function removeKey(key: string): Promise<void> {
  memory.delete(key)
  try {
    const db = await openDb()
    if (!db) return
    db.transaction(STORE, 'readwrite').objectStore(STORE).delete(key)
  } catch {
    // ignore
  }
}
