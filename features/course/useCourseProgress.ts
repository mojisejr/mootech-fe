// features/course/useCourseProgress.ts — read this member's progress on a course (FOMO 16, slice 12).
// null = not read yet, not signed in, or unreadable → the card does not draw (never a guessed count).
import { useEffect, useState } from 'react'
import type { CourseProgressView } from './course-progress'

/** `finishedNow`: this very write completed the course (POST only) */
export type CourseProgressRead = CourseProgressView & { paid?: boolean; finishedNow?: boolean }

export function parseCourseProgress(raw: unknown): CourseProgressRead | null {
  const o = raw as { learned?: unknown; total?: unknown; reward?: unknown; rewarded?: unknown; paid?: unknown; finishedNow?: unknown } | null
  if (!o || typeof o.total !== 'number' || !Number.isInteger(o.total) || o.total < 1) return null
  const learned = Array.isArray(o.learned) ? o.learned.filter((n): n is number => Number.isInteger(n)) : []
  const reward = typeof o.reward === 'number' && Number.isFinite(o.reward) ? o.reward : null
  return { learned, total: o.total, reward, rewarded: o.rewarded === true, ...(typeof o.paid === 'boolean' ? { paid: o.paid } : null), ...(o.finishedNow === true ? { finishedNow: true } : null) }
}

export function useCourseProgress(slug: string, enabled: boolean): CourseProgressRead | null {
  const [p, setP] = useState<CourseProgressRead | null>(null)
  useEffect(() => {
    if (!enabled || !slug) return
    let alive = true
    void (async () => {
      try {
        const res = await fetch(`/api/course/${encodeURIComponent(slug)}/progress`, { credentials: 'same-origin' })
        const body = res.ok ? await res.json().catch(() => null) : null
        if (alive) setP(parseCourseProgress(body))
      } catch {
        if (alive) setP(null)
      }
    })()
    return () => { alive = false }
  }, [slug, enabled])
  return p
}

/** FOMO 16: tell the server this episode was learned (the player calls it once, at 90% played). Best effort:
 *  a failed write only means the card counts it the next time the episode is watched. */
export async function recordLearnedEp(slug: string, ep: number): Promise<CourseProgressRead | null> {
  try {
    const res = await fetch(`/api/course/${encodeURIComponent(slug)}/progress`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ep }),
    })
    return res.ok ? parseCourseProgress(await res.json().catch(() => null)) : null
  } catch {
    return null /* best effort */
  }
}
