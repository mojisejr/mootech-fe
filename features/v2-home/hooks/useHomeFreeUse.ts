// features/v2-home/hooks/useHomeFreeUse.ts — the free daily use for home's FOMO prompts (Home v3 slice 4).
// Reads /api/qi-entitlements, the account screen's own source. undefined = not read yet, null = unknown
// (read failed or malformed) → no prompt; see features/v2-home/fomo-free.ts.
import { useEffect, useState } from 'react'
import type { Entitlements } from '@/features/v2-qi/qi-model'
import { freeUseToday } from '../fomo-free'

export function useHomeFreeUse(enabled: boolean): boolean | null | undefined {
  const [free, setFree] = useState<boolean | null | undefined>(undefined)
  // same timing as useHomeQi: only after the user row, so a minting identity's 401 is not read as "unknown"
  useEffect(() => {
    if (!enabled) return
    let alive = true
    void (async () => {
      try {
        const res = await fetch('/api/qi-entitlements')
        const ent = res.ok ? ((await res.json().catch(() => null)) as Entitlements | null) : null
        if (alive) setFree(freeUseToday(ent))
      } catch {
        if (alive) setFree(null)
      }
    })()
    return () => {
      alive = false
    }
  }, [enabled])
  return free
}
