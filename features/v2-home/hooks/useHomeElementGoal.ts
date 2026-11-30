// features/v2-home/hooks/useHomeElementGoal.ts — the missions board's five-element goal for home (slice 7).
// One /api/missions read after the user row, as the missions screen reads it. The board resolves friends'
// elements through the engine (cached), so nothing on home waits for it; null = unknown → no message.
import { useEffect, useState } from 'react'
import type { MissionBoard } from '@/features/v2-qi/qi-model'

export function useHomeElementGoal(enabled: boolean): MissionBoard['goals'] | null {
  const [goals, setGoals] = useState<MissionBoard['goals'] | null>(null)
  useEffect(() => {
    if (!enabled) return
    let alive = true
    void (async () => {
      try {
        const res = await fetch('/api/missions')
        const board = res.ok ? ((await res.json().catch(() => null)) as MissionBoard | null) : null
        if (alive) setGoals(board?.goals ?? null)
      } catch {
        if (alive) setGoals(null)
      }
    })()
    return () => {
      alive = false
    }
  }, [enabled])
  return goals
}
