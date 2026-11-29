// features/v2-home/hooks/useDayColors.ts — today's lucky colours for home's fortune card (Home v3 slice 2).
// One GET to /api/v2/day-colors per date per page load. The answer is the same for every viewer, so it is
// kept in a module map: coming back to home in the same session does not ask again.
import { useEffect, useState } from 'react'
import { dayChips, type ColorChip } from '../fortune-colors'

const memo = new Map<string, ColorChip[]>()

/** test seam — clears the per-session memo */
export function resetDayColorsMemo() {
  memo.clear()
}

/** undefined while loading; [] when there are none or the read failed (the card hides the group). */
export function useDayColors(date: string): ColorChip[] | undefined {
  const valid = /^\d{4}-\d{2}-\d{2}$/.test(date)
  const [chips, setChips] = useState<ColorChip[] | undefined>(() => (valid ? memo.get(date) : []))
  useEffect(() => {
    if (!valid) {
      setChips([])
      return
    }
    const hit = memo.get(date)
    if (hit) {
      setChips(hit)
      return
    }
    let alive = true
    setChips(undefined)
    fetch(`/api/v2/day-colors?date=${date}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { colors?: { element?: string; colors?: string }[]; degraded?: boolean } | null) => {
        const next = dayChips(data?.colors)
        if (data && !data.degraded) memo.set(date, next) // a degraded answer is not remembered: next visit asks again
        if (alive) setChips(next)
      })
      .catch(() => {
        if (alive) setChips([])
      })
    return () => {
      alive = false
    }
  }, [date, valid])
  return chips
}
