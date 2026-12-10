// /api/v2/calendar-push-prefs — the "ปฏิทินดวง" switches of notification settings (CIEL mumate-home-v3-001 slice 17).
//   GET → { goodDay, cautionDay }   (no row = Figma's defaults: good day on, caution off)
//   PUT { goodDay?, cautionDay? } → the saved pair
import type { NextApiRequest, NextApiResponse } from 'next'
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { resolveRouteMember } from '@/lib/v2/resolve-user'
import { releaseOpen } from '@/lib/release/parts'
import { CALENDAR_PUSH_DEFAULTS } from '@/lib/push/calendar-days'

const rowsOf = (r: unknown): Array<Record<string, unknown>> =>
  Array.isArray(r) ? (r as Array<Record<string, unknown>>) : ((r as { rows?: Array<Record<string, unknown>> })?.rows ?? [])

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'PUT') {
    res.setHeader('Allow', 'GET, PUT')
    return res.status(405).json({ error: 'method not allowed' })
  }
  const who = await resolveRouteMember(req, res)
  if (!who.ok) return res.status(who.status).json(who.body)
  if (!releaseOpen('calendarPush', who.userId)) return res.status(404).json({ error: 'not open' }) // slice 30
  res.setHeader('Cache-Control', 'private, no-store')
  try {
    if (req.method === 'PUT') {
      const b = (req.body ?? {}) as { goodDay?: unknown; cautionDay?: unknown }
      const good = typeof b.goodDay === 'boolean' ? b.goodDay : null
      const caution = typeof b.cautionDay === 'boolean' ? b.cautionDay : null
      if (good === null && caution === null) return res.status(400).json({ error: 'nothing to save' })
      await db.execute(sql`
        INSERT INTO calendar_push (user_id, good_day, caution_day, updated_at)
        VALUES (${who.userId}, ${good ?? CALENDAR_PUSH_DEFAULTS.goodDay}, ${caution ?? CALENDAR_PUSH_DEFAULTS.cautionDay}, now())
        ON CONFLICT (user_id) DO UPDATE SET
          good_day = COALESCE(${good}, calendar_push.good_day),
          caution_day = COALESCE(${caution}, calendar_push.caution_day),
          updated_at = now()`)
    }
    const [row] = rowsOf(await db.execute(sql`SELECT good_day, caution_day FROM calendar_push WHERE user_id = ${who.userId} LIMIT 1`))
    return res.status(200).json({
      goodDay: row ? row.good_day === true : CALENDAR_PUSH_DEFAULTS.goodDay,
      cautionDay: row ? row.caution_day === true : CALENDAR_PUSH_DEFAULTS.cautionDay,
    })
  } catch (e) {
    console.error('[v2][calendar-push-prefs] failed:', e)
    return res.status(503).json({ error: 'unavailable' })
  }
}
