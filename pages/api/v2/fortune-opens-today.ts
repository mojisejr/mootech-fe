// BFF — GET /api/v2/fortune-opens-today: how many members opened today's fortune (FOMO 02, plan slice 10).
// The home fortune cache (0022) keeps one row per member, keyed "…|<Bangkok date>" and written the first time
// that member's card is computed each day, so a row whose key ends with today's date is a member who opened
// today's fortune. The count is real and counts each member once. No new table, no member data leaves.
// Read failure → 503, and home shows no line (never a guessed number).
import type { NextApiRequest, NextApiResponse } from "next"
import { sql } from "drizzle-orm"
import { db } from "@/lib/db"
import { resolveRouteMember } from "@/lib/v2/resolve-user"
import { bkkDateStr } from "@/lib/usage-core"
import { listFriendsOpenedToday } from "@/lib/v2/friend-link"

/** `friends` (slice 11, FOMO 03): invite-code friends who turned on friend_activity and opened today, at most 3. */
export type FortuneOpensToday = { day: string; members: number; friends: Array<{ name: string; pictureUrl: string }> }

const rowsOf = (r: unknown): Record<string, unknown>[] =>
  (Array.isArray(r) ? r : (r as { rows?: Record<string, unknown>[] })?.rows ?? []) as Record<string, unknown>[]

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" })
  const who = await resolveRouteMember(req, res)
  if (!who.ok) return res.status(who.status).json(who.body)
  const day = bkkDateStr(new Date())
  try {
    const row = rowsOf(await db.execute(sql`SELECT COUNT(*)::int AS n FROM "bazi_home_fortune_cache" WHERE cache_key LIKE ${"%|" + day}`))[0]
    const members = Number(row?.n)
    if (!Number.isFinite(members)) return res.status(503).json({ error: "unavailable" })
    // A failed friends read leaves 02's count standing: no friend line, never a guessed one.
    const friends = await listFriendsOpenedToday(who.userId, day).catch(() => [])
    res.setHeader("Cache-Control", "private, max-age=60")
    return res.status(200).json({ day, members, friends } satisfies FortuneOpensToday)
  } catch {
    return res.status(503).json({ error: "unavailable" })
  }
}
