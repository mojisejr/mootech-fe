// v2 membership READ seam (mootech-fe#354, Phase 2 of #352) — the ONE place that answers "what tier is
// this user?" by reading the NEW member_subscription store FIRST and falling back to the legacy
// member_payment store, so an existing member never drops to free while new v2 rows take precedence. This
// module only READS (the writer is Phase 3, #355). ⚠️ NOT "the 24 existing members keep reading exactly as before" any more — see the note under LEGACY_TIER below.
//
// Two rules live here, both spelled out because the new table intentionally allows MANY rows per user:
//   ① selection — of a user's rows, pick the ACTIVE one still valid today, newest first, DETERMINISTICALLY
//      (a plain LIMIT 1 without ORDER BY returns "whichever row the planner found first" — changes after
//       writes/vacuum; #254 B2 is the same bug on the old table). Expiry is decided at READ time, not by a
//       background job (Phase 2 has no writer/cron to flip status) — a row past expire_at is not selectable.
//   ② fallback — no live v2 row ⇒ the legacy member_payment verdict, computed by the SAME classifyMembership
//      the v1 path uses (reused, not re-derived — #354). So deleting a v2 row drops a member back to their
//      member_payment membership, NEVER to free (the DoD teeth).
import { eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { retrySafeRead } from '@/lib/db/resilient-sql'
import { memberSubscription } from '@/lib/db/schema'
import { bkkDateStr, classifyMembership, type MembershipReason } from '@/lib/usage-core'
import { resolveMembership } from '@/lib/usage'
import { parseTierCode, tierIsPaid, type TierCode } from './tier'

export type MembershipSource = 'v2' | 'legacy' | 'none'

/** #358 Phase 1 — the tier a VALID legacy member_payment member resolves to. member_payment has no tier
 *  column, so this is the product decision recorded in #352's closing criterion ("legacy members must not
 *  lose access; treat them as PRO"), written once here rather than re-typed at each call site. */
export const LEGACY_TIER: TierCode = 'PRO'

// 🔴 WHAT THAT DECISION CHANGED, AND THE NUMBER THAT CAME WITH IT — written here because this file's own
// header used to promise the opposite ("the 24 existing members keep reading exactly as before"):
//   · a VALID legacy member now reads `tier: 'PRO'` (:151) and carries their
//     member_payment.expire_at (:203-204); both used to be null. Guards: the "#358 Phase 1" block in
//     scripts/member-subscription.test.ts (main lane) and scripts/member-subscription-db.test.ts:130
//     (DB-gated — it does NOT run in `npm test`).
//   · 24 was a count of ROWS, never of people. Every v2 settlement upserts a shadow member_payment row with
//     plan_code='MEMBER' (lib/payment/repo.ts:742-748), so that predicate counts v2 buyers too — and the
//     legacy branch below only fires when NO live member_subscription row exists. Measured on prod
//     2026-08-29: 25 rows carry plan_code='MEMBER' and 17 are still valid, but 15 of those 17 also hold a
//     live v2 row, so 2 accounts actually reach this branch — the MANUAL_VIP pair named at
//     harness/457-capture-rows.mjs:35. The denominator of any bigger number here is ROWS IN member_payment,
//     never humans without a v2 subscription.

/** The TIER verdict alone — what `resolveTierFromSources` can answer from a tier_code and a legacy row.
 *  Deliberately WITHOUT expire_at: that function is handed `{ tierCode }` and nothing else, and #365 is not
 *  a reason to widen the one pure rule that decides who is paid. The date is attached one level up, by the
 *  function that actually holds the winning ROW. */
export type MembershipVerdict = {
  /** true = paid · false = KNOWN not-paid · null = a v2 row carried an UNKNOWN tier_code so membership
   *  could not be determined — fail closed, do NOT unlock (tier-lock.ts remindersLocked = isPaid !== true).
   *  The legacy/none paths are always boolean; null only appears on the v2 path (ตู๋ #369 B1). */
  isPaid: boolean | null
  /** the named tier. For a v2 row it is that row's tier_code. For a VALID legacy member it is 'PRO' —
   *  #358 Phase 1: member_payment has no tier column at all, and the product owner's closing criterion for
   *  #352 is that the legacy members must not lose access and are treated as PRO. Before this they read
   *  `tier: null` ("paid, name unknown"), which every named-tier screen had to special-case.
   *  null for free / expired / not-determined. Never downgrade a known-paid user to free because of a
   *  null NAME. */
  tier: TierCode | null
  /** where the verdict came from — 'v2' row · 'legacy' member_payment row (paid or expired) · 'none'. */
  source: MembershipSource
}

/** The verdict PLUS the winning row's expiry — what a screen needs to say "ใช้ได้ถึง …".
 *
 *  #365 (จอ "สิทธิ์ของฉัน") needs the date, and its DoD says the date must COME FROM member_subscription and
 *  must NOT be computed by the screen. Before this, `expire_at` lived only inside SubRow and was dropped at
 *  resolveTierFromSources, so the only date any caller could reach was member_payment.expire_at via
 *  /api/user (a DIFFERENT table). A screen that wanted the v2 date had two options, both wrong: re-read the
 *  table itself (a second copy of the selection rule — the bug ตู๋ closed in #369 B2) or compute it from the
 *  package (the exact thing #365's DoD forbids). So it is exposed here, from the row the ONE rule picked.
 *
 *  #358 Phase 1 widened it: the legacy-PAID path now reports a date too, taken from the member_payment row
 *  the CALLER already holds (see LegacyInput) — that member has an expiry, and before this a screen showed
 *  them a blank "ใช้ได้ถึง". `null` now means only free / expired / not-determined.
 *  ⚠️ A caller must never read `expireAt: null` as "expired" — `isPaid` is the only field that answers that. */
export type ResolvedMembership = MembershipVerdict & {
  /** 'YYYY-MM-DD' from whichever row decided the verdict — the winning member_subscription row on the v2
   *  path, and (since #358 Phase 1) the member_payment row on the legacy-PAID path. null for free, for an
   *  expired legacy row, and for a v2 row whose tier_code we refused to understand.
   *  ⚠️ Still never read `expireAt: null` as "expired" — `isPaid` is the only field that answers that. */
  expireAt: string | null
}

/** The legacy half of the input to the two resolvers: the classifyMembership verdict for this user's
 *  member_payment row, PLUS that row's raw expire_at so the date can ride along without either caller
 *  reading member_payment a second time (#358 Phase 1). Optional because it only matters when the legacy
 *  verdict actually wins; a caller that has no row passes nothing. */
export type LegacyInput = {
  isFree: boolean
  reason: MembershipReason
  /** member_payment.expire_at exactly as the row carries it (a varchar, 'YYYY-MM-DD' in practice). */
  expireAt?: string | null
}

// member_payment.expire_at is a varchar, so normalise to the SAME 'YYYY-MM-DD' shape the v2 path reports
// (toSubRows slices the v2 column the same way) and refuse anything that is not a plain calendar date —
// a screen must never print a half-parsed timestamp. Same slice+regex pair as usage-core.isNotExpired,
// which is what decided this member was still valid in the first place.
function legacyExpireAt(raw: string | null | undefined): string | null {
  if (!raw) return null
  const day = String(raw).slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : null
}

// The minimal row shape the pure selection needs — keeps pickActiveSubscriptionRow DB-free and unit-testable.
export type SubRow = {
  id: string
  tierCode: string
  status: string
  expireAt: string // 'YYYY-MM-DD'
  createdAt: string // ISO 8601 — a total, monotonic tiebreak below id
}

// PURE, TOTALLY-ORDERED selection. Of the rows for ONE user: keep only ACTIVE rows still valid today, then
// order by expire_at DESC, created_at DESC, id DESC and take the first. id is the PK (unique) so the order
// is total — two rows sharing BOTH expire_at and created_at still resolve to the same row on every read
// (DoD: 10× identical). today is 'YYYY-MM-DD'; expire_at is 'YYYY-MM-DD' so the >= is a plain date compare.
export function pickActiveSubscriptionRow<T extends SubRow>(rows: T[], today: string): T | null {
  const live = rows.filter((r) => r.status === 'ACTIVE' && r.expireAt >= today)
  if (live.length === 0) return null
  return [...live].sort((a, b) => {
    if (a.expireAt !== b.expireAt) return a.expireAt < b.expireAt ? 1 : -1
    if (a.createdAt !== b.createdAt) return a.createdAt < b.createdAt ? 1 : -1
    if (a.id !== b.id) return a.id < b.id ? 1 : -1
    return 0
  })[0]
}

// PURE combine of the two sources into one verdict. v2 row wins; else the legacy member_payment verdict;
// else free. `legacy` is the classifyMembership result for this user's member_payment row (isFree + reason).
export function resolveTierFromSources(args: {
  subRow: { tierCode: string } | null
  legacy: LegacyInput
}): MembershipVerdict {
  if (args.subRow) {
    const tier = parseTierCode(args.subRow.tierCode)
    if (tier === null) {
      // v2 row with an UNKNOWN tier_code: tier_code is the only signal here, so garbage = we know NOTHING
      // (NOT "paid, name unknown" — that rule is only for a member already known-paid via another source).
      // Fail closed and be loud so a bad writer is visible; the 0006 CHECK should make this unreachable.
      console.error(
        `[subscription] unknown tier_code on a v2 row — refusing to infer paid: ${JSON.stringify(args.subRow.tierCode)}`,
      )
      return { isPaid: null, tier: null, source: 'v2' }
    }
      // tierIsPaid: FREE→false, PLUS/PRO→true. `=== true` so only a real paid tier unlocks.
    if (tierIsPaid(tier) === true) return { isPaid: true, tier, source: 'v2' }
    // #525 — a live row whose tier is KNOWN-not-paid must NOT shadow a paid legacy verdict. Before this,
    // a `FREE` row returned not-paid outright and `legacy` was never read, so a member with a valid
    // member_payment row lost both calendar routes (day-detail has read this resolver since
    // pages/api/v2/day-detail.ts:82; #520 put the month gate on it too). :55 above already says "Never
    // downgrade a known-paid user to free" — that sentence was written about a null NAME, and a FREE name
    // does the same damage. So fall THROUGH to the legacy arm rather than answering from this row.
    //
    // 🔴 SCOPE, and why it is not the whole `isPaid !== true` class. An UNKNOWN tier_code keeps failing
    // closed at :136 above: tier_code is the only signal on the v2 path, so garbage means we know nothing,
    // and scripts/member-subscription.test.ts:377 pins that on purpose ("A legacy row sitting behind it
    // must NOT rescue it into PRO"). KNOWN-not-paid and NOT-DETERMINED are different answers and only the
    // first one is safe to look past. Widening this would delete that decision under cover of a bug fix.
  }
  // #358 Phase 1 — a VALID legacy member is PRO. member_payment carries no tier column, so the name is a
  // decision, not a read: #352's closing criterion says the legacy members keep their access and are
  // treated as PRO. `source` stays 'legacy' so a caller can still tell where the verdict came from.
  if (!args.legacy.isFree) return { isPaid: true, tier: LEGACY_TIER, source: 'legacy' }
  // free: distinguish "had a member_payment row but it's expired" (legacy) from "no row at all" (none).
  return { isPaid: false, tier: null, source: args.legacy.reason === 'EXPIRED' ? 'legacy' : 'none' }
}

// The raw member_subscription row as it comes back from drizzle — structural, so the mapping below stays
// callable from anywhere holding those rows (the /api/user composite fetches them itself, #383).
type SubscriptionRowLike = {
  id: string
  tierCode: string
  status: string
  expireAt: unknown
  createdAt: unknown
}

// PURE row mapping. The date slicing IS part of the rule (expire_at is compared as 'YYYY-MM-DD' and
// created_at as an ISO string), so it lives here in ONE copy rather than being re-typed by each caller.
export function toSubRows(rows: SubscriptionRowLike[]): SubRow[] {
  return rows.map((r) => ({
    id: r.id,
    tierCode: r.tierCode,
    status: r.status,
    expireAt: String(r.expireAt).slice(0, 10),
    createdAt: r.createdAt instanceof Date ? r.createdAt.toISOString() : String(r.createdAt),
  }))
}

// PURE: this user's v2 rows + today + the legacy verdict → the ONE membership answer. Extracted (#383) so
// the two callers cannot drift: resolveSubscription below (which reads member_payment lazily) and the
// /api/user composite (which ALREADY holds the member_payment row and must not read it a second time —
// that route's latency is load-bearing for every v1 page). Same "one copy of the rule" reason the filter
// was moved out of SQL in the first place (ตู๋ #369 B2).
export function resolveMembershipFromRows(
  rows: SubRow[],
  today: string,
  legacy: LegacyInput,
): ResolvedMembership {
  const subRow = pickActiveSubscriptionRow(rows, today)
  const verdict = resolveTierFromSources({ subRow, legacy })
  // The date always comes from the row that DECIDED the verdict, never from "a row this user has".
  //   · v2 path (#365)  → the WINNING member_subscription row's expire_at, and only when a tier was
  //                       actually granted: isPaid === null means we refused the membership, and printing
  //                       "ใช้ได้ถึง …" for a membership we just declined would contradict the gate.
  //   · legacy path (#358 Phase 1) → the member_payment row's expire_at, handed in by the caller that
  //                       already holds that row (neither caller may read member_payment twice). Only for
  //                       a PAID legacy verdict — an EXPIRED row decided "not paid", so it reports no date.
  //   · none / free     → null.
  const expireAt =
    verdict.source === 'v2'
      ? subRow !== null && verdict.isPaid !== null
        ? subRow.expireAt
        : null
      : verdict.source === 'legacy' && verdict.isPaid === true
        ? legacyExpireAt(legacy.expireAt)
        : null
  return { ...verdict, expireAt }
}

// A live v2 row wins outright, so in that branch the legacy verdict is never consulted — this placeholder
// says "no legacy evidence" and is only ever passed when a subRow exists.
const NO_LEGACY: LegacyInput = { isFree: true, reason: 'NO_PLAN', expireAt: null }

/**
 * Does a live row's tier_code let resolveTierFromSources answer WITHOUT the legacy verdict? (#525)
 *
 * This is the read-side twin of the fall-through in resolveTierFromSources: the two must agree about which
 * codes need member_payment, or the lazy caller starves the rule of the very input it now depends on. Kept
 * as one exported predicate rather than an inline condition so a test can hold them together.
 *
 * 🔴 ADDING A FOURTH tier_code MEANS TWO PLACES, NOT ONE. This predicate is the READ seam's copy. The
 * purchase door holds a second, independent one:
 *
 *     lib/payment/repo.ts:478   const live = pickActiveSubscriptionRow(rows, today)
 *     lib/payment/repo.ts:495   isPaid: true          ← unconditional for ANY live row, FREE included
 *
 * It never asks this function. ตู๋ probed both against testenv postgres on a real member holding a live
 * FREE row and they answer differently about tier and expiry — at THIS head and at base 105206f alike, so
 * the divergence predates #525 and is not something this file introduced. Do not "fix" it here: which one
 * is right is a product decision about whether a corrupted row may still buy, and it is tracked at
 * mojisejr/mootech-fe#514 together with the unmappable-tier_code case, which is the same two-holders shape
 * with a different input.
 *
 * ⚠️ An earlier draft of this docblock said "ONE place to consider". That sentence would have sent the
 * next person to edit this file alone and leave repo.ts:495 calling them paid — the very divergence #525
 * closed, one file over.
 *
 *   PLUS / PRO    → true  (paid outright)
 *   unknown code  → true  (fails closed at :136 — deliberately not rescued by a legacy row)
 *   FREE          → false (known-not-paid: must not shadow a paid legacy member)
 */
export function decidesWithoutLegacy(tierCode: string): boolean {
  const tier = parseTierCode(tierCode)
  if (tier === null) return true
  return tierIsPaid(tier) === true
}

export const YEARLY_PACKAGE_CODES: readonly string[] = ['V2_PLUS_YEARLY', 'V2_PRO_YEARLY']

/**
 * Does this member hold a YEARLY plan right now? (แผนชีวิตปีใหม่ 2570 — the plan is the bonus of a yearly
 * plan, team meeting 2026-11-24 item 13.) It asks the SAME winning row every other tier question asks —
 * picked here by pickActiveSubscriptionRow, never by a second copy of the rule — and then reads that row's
 * package. A legacy member (member_payment has no tier column) is PRO by #358 and yearly by nature, so it
 * counts. Fails closed: an unknown tier_code, or anything not paid, answers false.
 */
export async function isYearlyMember(userId: string, now: Date = new Date()): Promise<boolean> {
  const today = bkkDateStr(now)
  const rows = await db
    .select()
    .from(memberSubscription)
    .where(eq(memberSubscription.userId, userId))
  const live = pickActiveSubscriptionRow(toSubRows(rows), today)
  if (live) {
    const tier = parseTierCode(live.tierCode)
    if (tier === null) return false
    if (tierIsPaid(tier) === true) {
      const pkg = rows.find((r) => r.id === live.id)?.packageCode ?? ''
      return YEARLY_PACKAGE_CODES.includes(pkg)
    }
  }
  const m = await resolveMembership(userId, now)
  return !m.isFree
}

// The DB read: v2 store first. The SQL does ONLY the user narrowing (eq(userId)); the ENTIRE selection rule
// — status, expiry-vs-today, and ordering — lives in the pure picker so it is ONE copy, exercised by the
// main `npm test` lane, not split with a half in SQL that only a DB suite could watch (ตู๋ #369 B2; this is
// the "avoid two copies of the rule" principle already applied to ORDER BY, now applied to the filter too).
// Cost: we fetch all of this user's rows rather than filtering at the DB — fine, one human has few rows
// (one per purchase) and idx_member_subscription_user_id makes the fetch selective. No live v2 row ⇒ reuse
// the v1 member_payment read + classify.
export async function resolveSubscription(
  userId: string,
  now: Date = new Date(),
): Promise<ResolvedMembership> {
  const today = bkkDateStr(now)
  const rows = await retrySafeRead(() => db
    .select()
    .from(memberSubscription)
    .where(eq(memberSubscription.userId, userId)))
  const candidates = toSubRows(rows)
  // Skip the legacy read only when a live v2 row already decides it OUTRIGHT — that is, when the row's tier
  // is one the pure rule answers from alone. The second query is a cost and its answer would be discarded.
  //
  // 🔴 #525 — "a live row exists" is NOT the same question as "a live row decides it". A live KNOWN-not-paid
  // row (tier_code 'FREE') now falls THROUGH to the legacy arm inside resolveTierFromSources, and it can only
  // fall through to something that was actually read. Skipping the member_payment query for such a row would
  // hand the pure rule NO_LEGACY and reproduce the exact defect one level up — the rule would fall through to
  // a placeholder that says "no legacy evidence" and answer free anyway.
  //   PLUS / PRO      → decided here, legacy never needed         (unchanged)
  //   UNKNOWN code    → fails closed at :136, legacy never needed  (unchanged — see the scope note there)
  //   FREE            → must consult member_payment                (the change)
  const live = pickActiveSubscriptionRow(candidates, today)
  if (live && decidesWithoutLegacy(live.tierCode)) {
    return resolveMembershipFromRows(candidates, today, NO_LEGACY)
  }
  // resolveMembership already returns the whole member_payment row it read, so #358's legacy expire_at is
  // taken from THAT read — no second query of member_payment here.
  const m = await resolveMembership(userId, now)
  return resolveMembershipFromRows(candidates, today, {
    isFree: m.isFree,
    reason: m.reason,
    expireAt: m.memberPayment?.expireAt ?? null,
  })
}

/**
 * Has this member EVER held a paid record? (mumate-login-identity-001 slice 4)
 *
 * §THIS IS A DIFFERENT QUESTION FROM resolveSubscription, WHICH IS WHY IT IS A
 * SEPARATE FUNCTION AND NOT A FLAG ON ResolvedMembership. `isPaid` answers "is this
 * member paid RIGHT NOW", and every gate in the product wants exactly that. Slice 4
 * needs something else: whether an account is one a member ever bought anything
 * through, because the merge takes a login method away and the harm is losing access
 * to the account that holds the purchases.
 *
 * §WHY IT LIVES HERE. It is a question about who has paid, so it belongs to the module
 * that owns that subject. Answering it inside the merge would put a second, private
 * notion of "paid" in the codebase, which is the shape of the divergence #525 closed
 * and the one still tracked at #514.
 *
 * §HOW IT DECIDES, REUSING THIS FILE'S OWN RULES RATHER THAN INVENTING A THIRD.
 *   1. Any member_subscription row whose tier_code would decide "paid" ON ITS OWN —
 *      that is `decidesWithoutLegacy`, the predicate already exported here, which is
 *      true for PLUS, PRO and an unknown code (fails closed) and false for FREE.
 *      Deliberately NOT filtered by expire_at: an expired PRO row is the exact case
 *      the owner asked to protect.
 *   2. Otherwise, a member_payment row of any date. resolveMembership returns the row
 *      it read, and `paid or expired` both count here for the same reason.
 *
 * §THE OWNER'S DECISION THIS IMPLEMENTS (2026-09-25). Asked whether a member whose
 * subscription has lapsed should be protected from losing their account in a merge, he
 * reasoned that having once subscribed means having once paid, so that account should
 * be the one kept. This function is that sentence.
 */
export async function hasEverPaid(userId: string, now: Date = new Date()): Promise<boolean> {
  const rows = await db
    .select()
    .from(memberSubscription)
    .where(eq(memberSubscription.userId, userId))
  if (toSubRows(rows).some((r) => decidesWithoutLegacy(r.tierCode))) return true

  const legacy = await resolveMembership(userId, now)
  return legacy.memberPayment !== null
}

/**
 * The SAME two questions as resolveSubscription + hasEverPaid, answered from ROWS
 * the caller has already read (mumate-login-identity-001 slice 4, phase 8b-fix).
 *
 * §WHY THIS EXISTS, AND THE BUG IT REMOVES. The merge asks "where does each side
 * stand?" from inside a transaction that holds the application's only database
 * connection (lib/db/index.ts, max 1). The first version asked through an injected
 * resolver wired to the two functions above, and both of those read through the same
 * `db` client — so the inner read queued for a connection the enclosing transaction
 * was holding and neither could move. The transaction stayed open forever and every
 * other request in the container queued behind it: one member pressing one button
 * took the whole container down, reproduced twice on the shadow 2026-09-25 with no
 * load at all. Taking ROWS instead of a userId makes that shape unreachable rather
 * than forbidden — there is no client here to acquire a second connection with.
 *
 * §WHY THE RULE IS STILL NOT COPIED. Every decision below is made by a function this
 * file already exports (or usage-core's classifyMembership, which the legacy arm has
 * always used): the selection, the tier verdict, the legacy fall-through, the
 * ever-paid predicate. What this function adds is the ORDER, which is the one thing
 * resolveSubscription cannot lend out — it reads member_payment lazily on purpose,
 * because #525's skip is load-bearing on hot v1 pages. That single shared branch is
 * held to resolveSubscription's by a test that drives identical rows through both and
 * asserts the same verdict; if the two ever disagree, that test fails rather than a
 * member silently losing an account.
 *
 * §THE CALLER DOES THE READING, INSIDE ITS OWN TRANSACTION. See
 * link-account-store.ts memberStanding: two narrow SELECTs on indexed columns, both
 * on the transaction's own executor.
 */
export function resolveStandingFromRows(args: {
  /** every member_subscription row of ONE member, unfiltered — the selection rule is
   *  pickActiveSubscriptionRow's and must not be pre-applied in SQL (ตู๋ #369 B2). */
  subscriptionRows: SubscriptionRowLike[]
  /** that member's member_payment row, or null. user_id is its primary key, so there
   *  is at most one. */
  memberPaymentRow: { planCode?: string | null; expireAt?: string | null } | null
  now?: Date
}): { isPaid: boolean | null; everPaid: boolean } {
  const now = args.now ?? new Date()
  const today = bkkDateStr(now)
  const candidates = toSubRows(args.subscriptionRows)
  const legacyRow = args.memberPaymentRow ?? null

  // resolveSubscription's own branch, in the same order and for the same reason: a
  // live row whose tier decides outright never consults the legacy arm, and NO_LEGACY
  // is passed only when such a row exists.
  const live = pickActiveSubscriptionRow(candidates, today)
  const membership =
    live !== null && decidesWithoutLegacy(live.tierCode)
      ? resolveMembershipFromRows(candidates, today, NO_LEGACY)
      : resolveMembershipFromRows(candidates, today, {
          ...classifyMembership(legacyRow, now),
          expireAt: legacyRow?.expireAt ?? null,
        })

  // hasEverPaid's rule, unchanged: a tier that decides paid ON ITS OWN counts however
  // long ago it expired, and otherwise the mere existence of a member_payment row does.
  const everPaid =
    candidates.some((r) => decidesWithoutLegacy(r.tierCode)) || legacyRow !== null

  return { isPaid: membership.isPaid, everPaid }
}
