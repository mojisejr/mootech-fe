// lib/crm/member-trace.ts — the two things the customer table can not know from what the app already stores: where a
// member came from, and the days they opened the app. Closed on production until MEMBER_TRACE_OPEN is set
// (lib/release/parts), and only for a member who has accepted the CURRENT privacy policy, which is the one that says
// so (2026-12.1; the business team, 2026-12-31). Neither may slow down or fail what the member is doing: callers do not wait, errors are logged.
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { analyticsAllowed } from '@/lib/analytics/consent'
import { releaseOpen } from '@/lib/release/parts'
import { bkkDateStr } from '@/lib/usage-core'
import { PDPA_POLICY_VERSION } from '@/constants/pdpa'
import { decodeFirstSource, FIRST_SOURCE_COOKIE, type FirstSource } from './first-source'

type Exec = Pick<typeof db, 'execute'>
const say = (what: string) => (e: unknown) => console.warn(`[member-trace] ${what} not saved`, e instanceof Error ? e.message.split('\n')[0] : 'unknown error')

export async function saveFirstSource(userId: string, s: FirstSource, exec: Exec = db): Promise<void> {
  await exec.execute(sql`
    INSERT INTO member_first_source (user_id, source, medium, campaign, referrer)
    VALUES (${userId}, ${s.source}, ${s.medium}, ${s.campaign}, ${s.referrer}) ON CONFLICT (user_id) DO NOTHING`).catch(say('source'))
}

// One write per member per day per server: /api/user is asked many times a day by the same member.
let seenDay = ''
const seen = new Set<string>()
export function clearSeen(): void { seenDay = ''; seen.clear() }

/** Called where a new member has just accepted the policy (first run). Never throws. */
export async function keepFirstSource(userId: string, req: { cookies?: Partial<Record<string, string>>; headers?: { cookie?: string } }, exec: Exec = db): Promise<void> {
  if (!releaseOpen('memberTrace', userId) || !analyticsAllowed(req.headers?.cookie ?? '')) return
  const s = decodeFirstSource(req.cookies?.[FIRST_SOURCE_COOKIE])
  if (s) await saveFirstSource(userId, s, exec)
}

/** The member's app is open today. accepted = the policy version they accepted last. cookieHeader carries their analytics switch; switched off = nothing is written. */
export async function recordAppOpen(userId: string, accepted: string | null | undefined, cookieHeader: string, now = new Date(), exec: Exec = db): Promise<void> {
  if (accepted !== PDPA_POLICY_VERSION || !releaseOpen('memberTrace', userId) || !analyticsAllowed(cookieHeader)) return
  const day = bkkDateStr(now)
  if (day !== seenDay) { seenDay = day; seen.clear() }
  if (seen.has(userId)) return
  seen.add(userId)
  try {
    await exec.execute(sql`INSERT INTO member_app_open (user_id, day) VALUES (${userId}, ${day}::date) ON CONFLICT DO NOTHING`)
  } catch (e) {
    seen.delete(userId)
    say('open')(e)
  }
}
