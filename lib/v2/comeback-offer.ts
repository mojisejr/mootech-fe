// lib/v2/comeback-offer.ts — the comeback offer (bug report 7): for 7 days after a package a member BOUGHT has ended,
// home's Limited time popup offers them that same package again at a discount.
//
// The code's string reaches the browser (it rides in the checkout link), so hiding the popup is not a limit. The limit
// is here, and preview and charge both ask it: a code named with COMEBACK_PREFIX is honoured only for a member inside
// their own 7 days, and only on the package that ended. The rule hangs on the NAME, not on the env: unsetting the env
// closes the offer and can never turn the code into one that works for everybody.
import { and, eq, sql } from 'drizzle-orm'
import { db as defaultDb } from '@/lib/db'
import { memberSubscription, v2Payment } from '@/lib/db/schema'
import { priceFor, type PriceResult } from '@/lib/discount/preview-flow'
import { limitedOfferConfig, limitedOfferFrom, type LimitedOffer } from '@/features/v2-home/limited-offer'
import { addDays } from '@/lib/payment/provision'
import { readEntitlement } from '@/lib/payment/repo'
import { releaseOpen } from '@/lib/release/parts'
import { bkkDateStr } from '@/lib/usage-core'

type Db = typeof defaultDb
export const COMEBACK_PREFIX = 'BACK_'
export const COMEBACK_DAYS = 7
/** The packages the offer covers. A course or a book that grants a tier is not one of them. */
export const COMEBACK_PACKAGES: readonly string[] = ['V2_PLUS_MONTHLY', 'V2_PLUS_YEARLY', 'V2_PRO_MONTHLY', 'V2_PRO_YEARLY']

export type Comeback = { packageCode: string; endsAt: string }
export type Bought = { packageCode: string; expireAt: string }

export const isComebackCode = (code: string | null | undefined): boolean =>
  (code ?? '').trim().toUpperCase().startsWith(COMEBACK_PREFIX)

/** PURE: the window of the package that ended last. expire_at is the last day it works, so day 1 is the day after,
 *  and the offer ends at midnight in Bangkok after day 7. */
export function comebackFrom(bought: Bought[], now: Date): Comeback | null {
  const last = bought
    .filter((b) => COMEBACK_PACKAGES.includes(b.packageCode) && /^\d{4}-\d{2}-\d{2}$/.test(b.expireAt))
    .sort((a, b) => (a.expireAt < b.expireAt ? 1 : a.expireAt > b.expireAt ? -1 : 0))[0]
  if (!last || last.expireAt >= bkkDateStr(now)) return null
  const endsAt = new Date(`${addDays(last.expireAt, COMEBACK_DAYS + 1)}T00:00:00+07:00`)
  return now.getTime() < endsAt.getTime() ? { packageCode: last.packageCode, endsAt: endsAt.toISOString() } : null
}

/** The packages this member paid for and still owns. The renewal offer (lib/v2/renewal-offer) reads the same rows. */
export async function boughtPackages(userId: string, db: Db = defaultDb): Promise<Bought[]> {
  const rows = await db
    .select({ packageCode: memberSubscription.packageCode, expireAt: memberSubscription.expireAt })
    .from(memberSubscription)
    .innerJoin(v2Payment, eq(memberSubscription.v2PaymentId, v2Payment.id))
    .where(and(eq(memberSubscription.userId, userId), eq(memberSubscription.status, 'ACTIVE'), eq(v2Payment.status, 'APPROVED')))
  return rows.map((r) => ({ packageCode: r.packageCode, expireAt: String(r.expireAt).slice(0, 10) }))
}

/** This member's window, or null: a member who is still paid by any source has nothing to come back to. A row the
 *  member paid for and still owns only: a gift has no paid payment, a refund is EXPIRED, an upgrade is REPLACED. */
export async function comebackFor(userId: string, now: Date, db: Db = defaultDb): Promise<Comeback | null> {
  const window = comebackFrom(await boughtPackages(userId, db), now)
  if (!window) return null
  return (await readEntitlement(userId, now)).isPaid === false ? window : null
}

/** Used, or being paid for now. A QR nobody scanned stops counting when its quote ends, as in lib/discount/repo. */
export async function used(codeId: string, userId: string, db: Db): Promise<boolean> {
  const r: unknown = await db.execute(sql`
    SELECT 1 FROM discount_redemption dr
      JOIN v2_payment p ON p.id = dr.payment_id
      LEFT JOIN payment_quote q ON q.id = p.quote_id
     WHERE dr.code_id = ${codeId} AND dr.user_id = ${userId}
       AND NOT (p.status = 'PENDING' AND q.expires_at IS NOT NULL AND q.expires_at < now())
     LIMIT 1`)
  return (Array.isArray(r) ? r : ((r as { rows?: unknown[] })?.rows ?? [])).length > 0
}

/** What home shows this member, or null. The countdown is the member's own, never later than the code's end. */
export async function comebackOffer(userId: string, now: Date, db: Db = defaultDb): Promise<LimitedOffer | null> {
  const code = process.env.COMEBACK_OFFER_CODE
  if (!isComebackCode(code) || !releaseOpen('comebackOffer', userId)) return null
  const window = await comebackFor(userId, now, db)
  const cfg = window && limitedOfferConfig(window.packageCode, code)
  if (!window || !cfg) return null
  const priced = await priceFor(cfg.pkg, cfg.code, now)
  if (!priced.ok || !priced.code || (await used(priced.code.id, userId, db))) return null
  const codeEnd = priced.code.endsAt ? priced.code.endsAt.toISOString() : window.endsAt
  return limitedOfferFrom({ ...priced, code: { endsAt: codeEnd < window.endsAt ? codeEnd : window.endsAt } }, cfg.pkg, cfg.code)
}

type Priced = Extract<PriceResult, { ok: true }>
/** The money gate, asked by preview and by charge. null = go on; a reason = refuse with it. */
export async function comebackRefusal(priced: Priced, userId: string, now: Date): Promise<'WINDOW' | 'NOT_APPLICABLE' | null> {
  if (!priced.code || !isComebackCode(priced.code.code)) return null
  const window = releaseOpen('comebackOffer', userId) ? await comebackFor(userId, now) : null
  if (!window) return 'WINDOW'
  return window.packageCode === priced.packageCode ? null : 'NOT_APPLICABLE'
}
