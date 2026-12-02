// lib/course/progress.ts — a member's lesson progress and the course-completion reward (FOMO 16, slice 12).
//
// An episode is LEARNED once its video plays to 90% or ends (features/course/course-progress LEARNED_AT); the
// player tells pages/api/course/[slug]/progress, which writes one course_progress row (0043), first time only.
//
// 🔴 THE REWARD IS PAID BY THE SERVER, NEVER CLAIMED. When the last episode is recorded, this module calls the
// engine's earn line course_done_<slug> (limit once) for the session member. The amount lives in the engine
// catalog (src/lib/bazi/qi/catalog.ts) — the team sets it there — and the course page reads it back from
// /api/qi/catalog, so no number is duplicated here. /api/qi-earn keeps refusing these codes (self-claim allowlist).
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { baziFetch } from '@/lib/bazi/fetch'
import { COURSES, type CourseSlug } from './content'

const rowsOf = (r: unknown): Array<Record<string, unknown>> =>
  Array.isArray(r) ? (r as Array<Record<string, unknown>>) : ((r as { rows?: Array<Record<string, unknown>> })?.rows ?? [])

const base = () => process.env.BAZI_BASE_URL || 'http://localhost:3000'

export function rewardCode(slug: CourseSlug): string {
  return `course_done_${slug.replace(/-/g, '_')}`
}

export function totalEpisodes(slug: CourseSlug): number {
  return COURSES[slug].episodes.length
}

export async function readLearned(userId: string, slug: CourseSlug): Promise<number[]> {
  const rows = rowsOf(await db.execute(sql`
    SELECT ep FROM course_progress WHERE user_id = ${userId} AND course = ${slug} ORDER BY ep`))
  return rows.map((r) => Number(r.ep)).filter((n) => Number.isInteger(n))
}

/** Record one learned episode (first time only). */
export async function recordLearned(userId: string, slug: CourseSlug, ep: number): Promise<void> {
  await db.execute(sql`
    INSERT INTO course_progress (user_id, course, ep) VALUES (${userId}, ${slug}, ${ep})
    ON CONFLICT (user_id, course, ep) DO NOTHING`)
}

/** The reward's amount from the engine catalog; null when the line is missing or the catalog is unreachable. */
export async function rewardAmount(slug: CourseSlug): Promise<number | null> {
  try {
    const res = await baziFetch(`${base()}/api/qi/catalog`, { method: 'GET' })
    if (!res.ok) return null
    const body = (await res.json().catch(() => null)) as { earn?: Array<{ code?: unknown; qi?: unknown }> } | null
    const line = body?.earn?.find((l) => l.code === rewardCode(slug))
    return typeof line?.qi === 'number' && line.qi > 0 ? line.qi : null
  } catch {
    return null
  }
}

/** Pay the completion reward. The engine's `once` limit makes a repeat harmless (capped), so a failed call is
 *  simply tried again the next time the finished course records an episode. */
export async function payCourseReward(userId: string, slug: CourseSlug): Promise<{ awarded: boolean; capped: boolean } | null> {
  try {
    const res = await baziFetch(`${base()}/api/qi/earn`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ anonId: userId, code: rewardCode(slug), ref: slug }),
    })
    if (!res.ok) return null
    const body = (await res.json().catch(() => null)) as { awarded?: unknown; capped?: unknown } | null
    return { awarded: body?.awarded === true, capped: body?.capped === true }
  } catch {
    return null
  }
}

/** Paid means the engine says so now: awarded on this call, or capped because it was paid before (limit once). */
export function rewardPaid(r: { awarded: boolean; capped: boolean } | null): boolean {
  return !!r && (r.awarded || r.capped)
}
