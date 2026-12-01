// features/v2-home/hooks/useHomeOpens.ts — today's count of members who opened their fortune (FOMO 02, slice 10).
// Read once, after the member's own fortune has landed (so their open is already recorded); null = unknown → no line.
import { useEffect, useState } from 'react'
import type { FortuneOpensToday } from '@/pages/api/v2/fortune-opens-today'

export function useHomeOpens(enabled: boolean): number | null {
  const [members, setMembers] = useState<number | null>(null)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    void (async () => {
      try {
        const res = await fetch('/api/v2/fortune-opens-today')
        const body = res.ok ? ((await res.json().catch(() => null)) as FortuneOpensToday | null) : null
        if (alive) setMembers(typeof body?.members === 'number' ? body.members : null)
      } catch {
        if (alive) setMembers(null)
      }
    })()
    return () => {
      alive = false
    }
  }, [enabled])
  return members
}
