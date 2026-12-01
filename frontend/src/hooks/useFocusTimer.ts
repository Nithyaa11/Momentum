import { useCallback, useEffect, useState } from 'react'

/**
 * A focus timer for one plan item that survives reloads: only timestamps are stored
 * (localStorage), and elapsed time is derived from them, so nothing drifts.
 */
type Stored = {
  itemId: number
  startedAt: number
  pausedAt: number | null
  pausedMs: number
}

const KEY = 'momentum.focusTimer'

function load(): Stored | null {
  try {
    const raw = localStorage.getItem(KEY)
    return raw ? (JSON.parse(raw) as Stored) : null
  } catch {
    return null
  }
}

function save(value: Stored | null) {
  if (value) localStorage.setItem(KEY, JSON.stringify(value))
  else localStorage.removeItem(KEY)
}

export function useFocusTimer(itemId: number) {
  // Mount with key={itemId}, so a new item always starts from fresh state
  const [stored, setStored] = useState<Stored | null>(() => {
    const s = load()
    if (s && s.itemId !== itemId) save(null) // stale: that item was checked in or replaced
    return s?.itemId === itemId ? s : null
  })
  const [now, setNow] = useState(() => Date.now())

  const running = stored !== null && stored.pausedAt === null

  // Tick once a second while running
  useEffect(() => {
    if (!running) return
    const id = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(id)
  }, [running])

  // Keep the phone screen on while focusing (where supported)
  useEffect(() => {
    if (!running || !('wakeLock' in navigator)) return
    let lock: WakeLockSentinel | null = null
    let cancelled = false
    const acquire = () =>
      navigator.wakeLock
        .request('screen')
        .then((l) => {
          if (cancelled) l.release().catch(() => {})
          else lock = l
        })
        .catch(() => {})
    acquire()
    // The lock is dropped when the tab is hidden; take it again on return
    const onVisible = () => document.visibilityState === 'visible' && acquire()
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      cancelled = true
      document.removeEventListener('visibilitychange', onVisible)
      lock?.release().catch(() => {})
    }
  }, [running])

  const update = useCallback((next: Stored | null) => {
    save(next)
    setStored(next)
    setNow(Date.now())
  }, [])

  const elapsedMs = stored
    ? Math.max(0, (stored.pausedAt ?? now) - stored.startedAt - stored.pausedMs)
    : 0

  return {
    state:
      stored === null ? ('idle' as const) : running ? ('running' as const) : ('paused' as const),
    elapsedMs,
    start: () => update({ itemId, startedAt: Date.now(), pausedAt: null, pausedMs: 0 }),
    pause: () => stored && !stored.pausedAt && update({ ...stored, pausedAt: Date.now() }),
    resume: () =>
      stored?.pausedAt &&
      update({
        ...stored,
        pausedAt: null,
        pausedMs: stored.pausedMs + (Date.now() - stored.pausedAt),
      }),
    reset: () => update(null),
  }
}
