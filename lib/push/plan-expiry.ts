// lib/push/plan-expiry.ts — "แพ็กเกจของคุณใกล้หมด": the notice before a member's package ends (bug report 2).
// The settings switch "ใบเสร็จและการต่ออายุ" promised it and nothing sent it. Two notices per expiry date: about a week
// before (5–7 days, so a missed run is caught up) and the day before (0–1). It goes to the notification centre for
// everyone, and as a push to a member who has one. Packages do not renew by themselves, and the words never say so.
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { bkkDateStr, classifyMembership } from '@/lib/usage-core'
import { addDays } from '@/lib/payment/provision'
import { resolveMembershipFromRows, toSubRows, type LegacyInput, type SubRow } from '@/lib/v2/subscription'
import { pushAllowedSql } from './allowed'
import { PLAN_EXPIRY_KIND } from './plan-expiry-pref'
import type { PushPayload } from './payload'

/** 10:00 Bangkok: a waking hour, clear of the 07:00 and 20:00 pushes. */
export const PLAN_EXPIRY_HOUR = 10
export type ExpiryStage = 'week' | 'day'

const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400e3)

/** Which notice is due for a package that ends `daysLeft` days from today. PURE */
export function expiryStage(daysLeft: number): ExpiryStage | null {
  if (daysLeft >= 5 && daysLeft <= 7) return 'week'
  if (daysLeft >= 0 && daysLeft <= 1) return 'day'
  return null
}

export type DueExpiry = { stage: ExpiryStage; daysLeft: number; tier: string; expireAt: string }

/**
 * Is a notice due today for this member? It asks the app's one membership rule, twice: who they are today, and who
 * they are the day after that date. Someone still paid then (renewed, or covered by an older membership) loses
 * nothing and is told nothing. A package that began in the last week is too short for the week notice. PURE
 */
export function dueExpiry(rows: Array<SubRow & { startAt?: string }>, legacyRow: { planCode?: string | null; expireAt?: string | null } | null, now: Date): DueExpiry | null {
  const today = bkkDateStr(now)
  const legacyAt = (at: Date): LegacyInput => ({ ...classifyMembership(legacyRow, at), expireAt: legacyRow?.expireAt ?? null })
  const current = resolveMembershipFromRows(rows, today, legacyAt(now))
  if (current.isPaid !== true || current.source !== 'v2' || !current.expireAt || !current.tier) return null
  const daysLeft = daysBetween(today, current.expireAt)
  const stage = expiryStage(daysLeft)
  if (!stage) return null
  const after = addDays(current.expireAt, 1)
  if (resolveMembershipFromRows(rows, after, legacyAt(new Date(`${after}T12:00:00+07:00`))).isPaid !== false) return null
  if (stage === 'week') {
    const row = rows.find((r) => r.status === 'ACTIVE' && r.expireAt === current.expireAt)
    if (row?.startAt && daysBetween(row.startAt, today) < 7) return null
  }
  return { stage, daysLeft, tier: current.tier, expireAt: current.expireAt }
}

const TIER_NAME: Record<string, string> = { PLUS: 'Plus', PRO: 'Pro' }

/** PURE */
export function expiryNotice(due: Pick<DueExpiry, 'daysLeft' | 'tier'>): PushPayload {
  const when = due.daysLeft === 0 ? 'หมดวันนี้' : due.daysLeft === 1 ? 'จะหมดพรุ่งนี้' : `จะหมดในอีก ${due.daysLeft} วัน`
  return {
    title: `แพ็กเกจ${TIER_NAME[due.tier] ? ` ${TIER_NAME[due.tier]} ` : ''}ของคุณ${when}`,
    body: 'ต่ออายุก่อนหมดได้ วันที่เหลือจะบวกต่อให้',
    url: '/v2/shop',
  }
}

const rowsOf = (r: unknown): Array<Record<string, unknown>> =>
  Array.isArray(r) ? (r as Array<Record<string, unknown>>) : ((r as { rows?: Array<Record<string, unknown>> })?.rows ?? [])
const day = (v: unknown) => (v instanceof Date ? v.toISOString() : String(v ?? '')).slice(0, 10)

/** Members with a package ending within a week whose switches allow it (no answer = on), with what decides it. */
export async function listExpiring(now: Date, only: string[] | null): Promise<Array<{ userId: string; due: DueExpiry }>> {
  const today = bkkDateStr(now)
  const onlyClause = only ? sql`AND e.user_id IN (${sql.join(only.map((id) => sql`${id}`), sql`, `)})` : sql``
  const raw = rowsOf(await db.execute(sql`
    SELECT s.id, s.user_id, s.tier_code, s.status, s.start_at::text AS start_at, s.expire_at::text AS expire_at,
           s.created_at::text AS created_at, mp.plan_code, mp.expire_at::text AS legacy_expire_at
      FROM member_subscription s
      LEFT JOIN member_payment mp ON mp.user_id = s.user_id
     WHERE s.user_id IN (
       SELECT e.user_id FROM member_subscription e
        WHERE e.status = 'ACTIVE' AND e.expire_at BETWEEN ${today}::date AND ${addDays(today, 7)}::date ${onlyClause}
          AND ${pushAllowedSql(sql`e.user_id`)}
          AND COALESCE((SELECT bc.accepted FROM bazi_consent bc
                         WHERE bc.anon_id = e.user_id AND bc.kind = ${PLAN_EXPIRY_KIND}
                         ORDER BY bc.created_at DESC LIMIT 1), true))`))
  const byUser = new Map<string, Array<Record<string, unknown>>>()
  for (const r of raw) byUser.set(String(r.user_id), [...(byUser.get(String(r.user_id)) ?? []), r])
  const out: Array<{ userId: string; due: DueExpiry }> = []
  for (const [userId, rs] of Array.from(byUser.entries())) {
    const subs = rs.map((r) => ({
      ...toSubRows([{ id: String(r.id), tierCode: String(r.tier_code), status: String(r.status), expireAt: day(r.expire_at), createdAt: r.created_at }])[0],
      startAt: day(r.start_at),
    }))
    const legacy = rs[0].plan_code ? { planCode: String(rs[0].plan_code), expireAt: day(rs[0].legacy_expire_at) } : null
    const due = dueExpiry(subs, legacy, now)
    if (due) out.push({ userId, due })
  }
  return out
}

/**
 * Claim one notice by writing it to the notification centre. Its id is made from the member, the expiry date and the
 * stage, so the primary key itself refuses a second one however often the job runs. True = this run wrote it.
 */
export async function claimExpiryNotice(userId: string, due: DueExpiry, p: PushPayload): Promise<boolean> {
  const key = `plan_expiry:${userId}:${due.expireAt}:${due.stage}`
  return rowsOf(await db.execute(sql`
    INSERT INTO member_notification (id, user_id, kind, title, body, url)
    VALUES (md5(${key})::uuid, ${userId}, 'plan_expiry', ${p.title}, ${p.body}, ${p.url})
    ON CONFLICT (id) DO NOTHING RETURNING id`)).length > 0
}
