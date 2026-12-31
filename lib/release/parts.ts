// lib/release/parts.ts — the parts of a release that stay closed on production until the owner opens them
// (CIEL mumate-home-v3-001 slice 30; owner, 2026-12-10: close it, check it on production, then open it).
//
// Each part has one env key on the server, read per request:
//   unset            closed on production, open on staging and on a developer's machine (the same rule as lib/taisui/live)
//   on / 1 / true    open for everyone, production too
//   off / 0 / false  closed everywhere
//   id,id,…          open only for these members (user_id) — how a part is checked on production before it opens
// Anything else names nobody, so a typo closes a part rather than opening it.
import { PRODUCTION_HOST } from '@/lib/taisui/live'

type Env = Partial<Record<string, string>>
const SETTING = {
  /** friends in the app: the picker's list, who read a compatibility with me, who opened today, and linking one */
  inAppFriends: (env: Env) => env.IN_APP_FRIENDS_OPEN,
  /** the morning push, and the time a member sets for it */
  dailyFortunePush: (env: Env) => env.DAILY_FORTUNE_PUSH_OPEN,
  /** the good-day and caution-day pushes, and their two switches */
  calendarPush: (env: Env) => env.CALENDAR_PUSH_OPEN,
  /** the notice before a member's package ends (lib/push/plan-expiry) */
  planExpiryNotice: (env: Env) => env.PLAN_EXPIRY_NOTICE_OPEN,
  /** friend requests: accepting one, and choosing what that friend sees (slice 33; lib/v2/friend-share) */
  friendRequests: (env: Env) => env.FRIEND_REQUESTS_OPEN,
  /** the Limited time offer: home's popup and the อัพเกรด pill (slice 31). The offer itself is still
   *  LIMITED_OFFER_PACKAGE + LIMITED_OFFER_CODE; this says who may be shown it. */
  limitedOffer: (env: Env) => env.LIMITED_OFFER_OPEN,
  /** the comeback offer: 7 days after a bought package ended (lib/v2/comeback-offer). Closed = its code is refused too. */
  comebackOffer: (env: Env) => env.COMEBACK_OFFER_OPEN,
  /** the renewal offer: the last 7 days of a bought monthly package (lib/v2/renewal-offer). That module also asks
   *  for the setting to be SET: unset is closed everywhere, staging too. Closed = its code is refused too. */
  renewalOffer: (env: Env) => env.RENEWAL_OFFER_OPEN,
  /** one line in the team's Discord room for each new member (lib/crm/signup-notice) */
  signupNotice: (env: Env) => env.SIGNUP_NOTICE_OPEN,
  /** where a new member came from, and the days a member opened the app (lib/crm/member-trace) */
  memberTrace: (env: Env) => env.MEMBER_TRACE_OPEN,
}
export type ReleasePart = keyof typeof SETTING

const ON = new Set(['on', '1', 'true', 'yes'])
const OFF = new Set(['off', '0', 'false', 'no'])

function onProduction(env: Env): boolean {
  try {
    if (env.NEXTAUTH_URL) return new URL(env.NEXTAUTH_URL).host === PRODUCTION_HOST
  } catch { /* unreadable: decided below */ }
  return env.NODE_ENV === 'production' // a built server that does not say where it is stays closed
}

/** Who a part is open for: 'everyone', or the listed members (an empty list is nobody). */
export function releaseAudience(part: ReleasePart, env: Env = process.env): 'everyone' | string[] {
  const raw = SETTING[part](env)?.trim() ?? ''
  if (!raw) return onProduction(env) ? [] : 'everyone'
  if (ON.has(raw.toLowerCase())) return 'everyone'
  if (OFF.has(raw.toLowerCase())) return []
  return raw.split(',').map((x) => x.trim()).filter(Boolean)
}

/** Has this part ever been set here? False only where it is unset on production: there, nothing of it runs at all. */
export function releaseSet(part: ReleasePart, env: Env = process.env): boolean {
  return (SETTING[part](env)?.trim() ?? '') !== '' || !onProduction(env)
}

/** Is this part open for this member? */
export function releaseOpen(part: ReleasePart, memberId: string, env: Env = process.env): boolean {
  const who = releaseAudience(part, env)
  return who === 'everyone' || (memberId !== '' && who.includes(memberId))
}
