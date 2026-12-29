// lib/v2/renewal-offer.ts — the renewal offer: in the last 7 days of a monthly package a member BOUGHT, home's
// Limited time popup offers them the yearly package of the same level at a discount, for their own 15 minutes.
//
// It is built on the comeback offer (lib/v2/comeback-offer) and shares its rows and its rule: the code's string
// reaches the browser, so the limit is here, and preview and charge both ask it. A code named with RENEWAL_PREFIX
// is honoured only for a member in those 7 days, only on that yearly package, and only while that member's own
// clock runs. The rule hangs on the NAME, not on the env: unsetting the env closes the offer and can never turn the
// code into one that works for everybody.
//
// The two offers cannot meet: the comeback offer is for a member who is NOT paid now, this one for a member who IS.
// A payment carries one code, so the two discounts cannot be added together either.
import { db as defaultDb } from '@/lib/db'
import { priceFor, type PriceResult } from '@/lib/discount/preview-flow'
import { getQuote } from '@/lib/discount/repo'
import { limitedOfferConfig, limitedOfferFrom, type LimitedOffer } from '@/features/v2-home/limited-offer'
import { readEntitlement } from '@/lib/payment/repo'
import { releaseOpen } from '@/lib/release/parts'
import { bkkDateStr } from '@/lib/usage-core'
import { boughtPackages, comebackOffer, comebackRefusal, used, type Bought } from './comeback-offer'
import { readClock, startClock } from './renewal-clock'

type Db = typeof defaultDb
export const RENEWAL_PREFIX = 'RENEW_'
export const RENEWAL_DAYS = 7
/** The member's own clock, from the first time the pop-up was shown to them. */
export const RENEWAL_CLOCK_MS = 15 * 60 * 1000
/** The monthly packages the offer is for, and what it sells: the yearly package of the same level. */
const TARGET: Record<string, { yearly: string; tier: 'PLUS' | 'PRO' }> = {
  V2_PLUS_MONTHLY: { yearly: 'V2_PLUS_YEARLY', tier: 'PLUS' },
  V2_PRO_MONTHLY: { yearly: 'V2_PRO_YEARLY', tier: 'PRO' },
}
const PACKAGES: readonly string[] = ['V2_PLUS_MONTHLY', 'V2_PLUS_YEARLY', 'V2_PRO_MONTHLY', 'V2_PRO_YEARLY']

export type Renewal = { monthly: string; yearly: string; tier: 'PLUS' | 'PRO'; expireAt: string; daysLeft: number }

export const isRenewalCode = (code: string | null | undefined): boolean =>
  (code ?? '').trim().toUpperCase().startsWith(RENEWAL_PREFIX)

/** Unset is closed everywhere, staging too: nothing of the offer runs until the owner sets the switch. */
const renewalOpen = (userId: string): boolean =>
  (process.env.RENEWAL_OFFER_OPEN ?? '').trim() !== '' && releaseOpen('renewalOffer', userId)

const dayNumber = (ymd: string): number => Date.parse(`${ymd}T00:00:00Z`) / 86_400_000

/** PURE: the package that ends last is a monthly one, and it ends within 7 days. expire_at is the last day it
 *  works, so on that day 0 days are left and the offer still stands. */
export function renewalFrom(bought: Bought[], now: Date): Renewal | null {
  const last = bought
    .filter((b) => PACKAGES.includes(b.packageCode) && /^\d{4}-\d{2}-\d{2}$/.test(b.expireAt))
    .sort((a, b) => (a.expireAt < b.expireAt ? 1 : a.expireAt > b.expireAt ? -1 : 0))[0]
  const target = last && TARGET[last.packageCode]
  if (!last || !target) return null
  const daysLeft = dayNumber(last.expireAt) - dayNumber(bkkDateStr(now))
  if (!(daysLeft >= 0 && daysLeft <= RENEWAL_DAYS)) return null
  return { monthly: last.packageCode, yearly: target.yearly, tier: target.tier, expireAt: last.expireAt, daysLeft }
}

/** This member's renewal, or null. The bought package must also be what decides their membership today: a member
 *  held longer or higher by another source (a gift, a course) has nothing ending in 7 days. */
export async function renewalFor(userId: string, now: Date, db: Db = defaultDb): Promise<Renewal | null> {
  const window = renewalFrom(await boughtPackages(userId, db), now)
  if (!window) return null
  const held = await readEntitlement(userId, now)
  const tier = held.highestLiveTier !== undefined ? held.highestLiveTier : held.tier
  return held.isPaid === true && tier === window.tier && String(held.expireAt ?? '').slice(0, 10) === window.expireAt ? window : null
}

const checkout = (pkg: string): string => `/v2/shop/checkout?${new URLSearchParams({ package_code: pkg }).toString()}`

/** What home shows this member:
 *    an offer  — `renewal.started` false until the pop-up has really been shown (`shown`), then `endsAt` is the
 *                member's own clock, never later than the code's end;
 *    'quiet'   — their clock ran out today: no discount, and no other promotion in its place that day;
 *    null      — nothing of this offer.
 *  Only `shown` writes: a plain read never starts anybody's clock. */
export async function renewalOffer(userId: string, now: Date, shown: boolean, db: Db = defaultDb): Promise<LimitedOffer | 'quiet' | null> {
  const code = process.env.RENEWAL_OFFER_CODE
  if (!isRenewalCode(code) || !renewalOpen(userId)) return null
  const window = await renewalFor(userId, now, db)
  const cfg = window && limitedOfferConfig(window.yearly, code)
  if (!window || !cfg) return null
  const priced = await priceFor(cfg.pkg, cfg.code, now)
  if (!priced.ok || !priced.code || (await used(priced.code.id, userId, db))) return null
  const startedAt = shown ? await startClock(userId, window.expireAt, now, db) : await readClock(userId, window.expireAt, db)
  const clockEnd = startedAt ? new Date(startedAt.getTime() + RENEWAL_CLOCK_MS) : null
  if (startedAt && clockEnd && now.getTime() >= clockEnd.getTime()) return bkkDateStr(startedAt) === bkkDateStr(now) ? 'quiet' : null
  const monthly = await priceFor(window.monthly, null, now)
  if (!monthly.ok) return null
  const codeEnd = priced.code.endsAt ? priced.code.endsAt.toISOString() : null
  const mine = clockEnd ? clockEnd.toISOString() : null
  const endsAt = mine !== null && codeEnd !== null ? (codeEnd < mine ? codeEnd : mine) : mine
  const offer = limitedOfferFrom({ ...priced, code: { endsAt } }, cfg.pkg, cfg.code)
  if (!offer) return null
  return {
    ...offer,
    renewal: {
      started: startedAt !== null,
      daysLeft: window.daysLeft,
      monthlyBaht: Math.round(monthly.amountSatang / 100),
      monthlyHref: checkout(window.monthly),
      listHref: checkout(window.yearly),
    },
  }
}

type Priced = Extract<PriceResult, { ok: true }>
/** The money gate, asked by preview and by charge. null = go on; a reason = refuse with it.
 *
 *  GRACE: the clock is checked again when the member pays. A member who reached checkout while their clock was
 *  still running was given a quote there, and that quote is honoured until it ends by itself (15 minutes, the
 *  quote's own life, enforced by the charge flow). So the grace is exactly "you were shown this price in time":
 *  it needs the quote made for this member, this package and this code before the clock ran out. Preview passes no
 *  quote, so no new discounted price is ever shown after the time is up. */
export async function renewalRefusal(priced: Priced, userId: string, now: Date, quoteId: string | null = null, db: Db = defaultDb): Promise<'WINDOW' | 'NOT_APPLICABLE' | null> {
  if (!priced.code || !isRenewalCode(priced.code.code)) return null
  const window = renewalOpen(userId) ? await renewalFor(userId, now, db) : null
  if (!window) return 'WINDOW'
  if (window.yearly !== priced.packageCode) return 'NOT_APPLICABLE'
  const startedAt = await readClock(userId, window.expireAt, db)
  if (!startedAt) return 'WINDOW' // never shown to this member: a link passed on by somebody else
  const clockEnd = startedAt.getTime() + RENEWAL_CLOCK_MS
  if (now.getTime() < clockEnd) return null
  const quote = quoteId ? await getQuote(quoteId, userId) : null
  const inTime =
    quote !== null &&
    quote.codeId === priced.code.id &&
    quote.packageCode === priced.packageCode &&
    quote.createdAt.getTime() <= clockEnd &&
    quote.expiresAt.getTime() > now.getTime()
  return inTime ? null : 'WINDOW'
}

/** ONE door for the offers that belong to one member. Home asks the first, preview and charge ask the second.
 *  The comeback offer answers first and is unchanged; the renewal offer is asked only when it has nothing. */
export async function memberOffer(userId: string, now: Date): Promise<LimitedOffer | 'quiet' | null> {
  return (await comebackOffer(userId, now)) ?? (await renewalOffer(userId, now, false))
}
export async function memberCodeRefusal(priced: Priced, userId: string, now: Date, quoteId: string | null = null): Promise<'WINDOW' | 'NOT_APPLICABLE' | null> {
  return (await comebackRefusal(priced, userId, now)) ?? (await renewalRefusal(priced, userId, now, quoteId))
}
