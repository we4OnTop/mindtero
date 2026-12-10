import { del, get, set } from 'idb-keyval'
import type { PersistStorage, StateStorage, StorageValue } from 'zustand/middleware'

/**
 * Boards hold whole graphs, which outgrow localStorage's ~5 MB quota quickly.
 * IndexedDB also keeps the (potentially large) write off the main thread.
 */
export const idbStorage: StateStorage = {
  getItem: async (name) => (await get<string>(name)) ?? null,
  setItem: async (name, value) => {
    await set(name, value)
  },
  removeItem: async (name) => {
    await del(name)
  },
}

/**
 * Same stored JSON string as `createJSONStorage(() => idbStorage)`, but the
 * serialisation is debounced: persist fires on every state change, and
 * stringifying every board (images included) on each drag frame made dragging
 * stutter. Pending writes are flushed when the page is hidden or closed.
 */
export function debouncedIdbStorage<S>(wait = 400): PersistStorage<S> {
  const pending = new Map<string, StorageValue<S>>()
  let timer: ReturnType<typeof setTimeout> | null = null

  const flush = () => {
    if (timer !== null) clearTimeout(timer)
    timer = null
    for (const [name, value] of pending) void set(name, JSON.stringify(value))
    pending.clear()
  }

  if (typeof window !== 'undefined') {
    window.addEventListener('pagehide', flush)
    window.addEventListener('beforeunload', flush)
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') flush()
    })
  }

  return {
    getItem: async (name) => {
      const pendingValue = pending.get(name)
      if (pendingValue) return pendingValue
      const raw = await get<string>(name)
      return raw ? (JSON.parse(raw) as StorageValue<S>) : null
    },
    setItem: (name, value) => {
      pending.set(name, value)
      if (timer === null) timer = setTimeout(flush, wait)
    },
    removeItem: async (name) => {
      pending.delete(name)
      await del(name)
    },
  }
}
