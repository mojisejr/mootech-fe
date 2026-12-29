// features/v2-service/compatibility-recent.ts — ดวงสมพงศ์ ก้อน 2G, PURE (no React, no fetch).
// The "ดูดวงสมพงศ์ล่าสุด" history list: normalise the history response into typed items and map the
// matching_type → a v2 chip label. Single source so the screen and its anchor agree.
// #357: the v2 hook now reads /api/v2/matching instead of mootech-be. This parser is UNCHANGED because
// the wire shape is deliberately identical — a bare array of { id, type, user, friend }.
//
// Rule 4 (ไม่มีข้อมูล = ไม่แสดง): a missing friend name / picture is HIDDEN by the caller — NEVER the v1
// fallback 'เพื่อน' or a default avatar. This module gives the caller undefined for absent fields (it does
// not invent them) and `undefined` for a type it won't label.

import { formatThaiDateAbbr } from '@/lib/v2/thai-date'

// The v1 item shape (only the fields the v2 card reads). picture/name are optional — real rows omit them.
export type RecentMatchItem = {
  /** = matching_id — the id the result route reads */
  id: string
  /** v1 matching_type; legacy history may carry BOSS/EMPLOYEE (ฟีม removed them from v2) */
  type?: string
  /**
   * Which lane produced this card — the server says so (pages/api/v2/matching/index.ts), the screen never
   * guesses. 🔴 It decides WHICH ROUTE the card opens, and the two are not interchangeable: the pair
   * reader is driven by `log_matching` (`pages/api/v2/matching/[id].ts:50,54`) and the colleague lane
   * deliberately writes no row there (ฟีมเคาะ 2026-09-01), so a work card sent to the pair route 404s
   * every time. An unknown/absent value falls back to 'pair', which is what every pre-#585 row is.
   */
  lane?: 'pair' | 'work' 
  user?: { picture?: string | null } | null
  friend?: { name?: string | null; picture?: string | null } | null
  /** when the reading was made, Bangkok time 'YYYY-MM-DD HH:mm:ss' */
  createdAt?: string | null
  /** how many people the reading is with; `friend` is the first of them */
  people?: number | null
}

// Chip label per matching_type. v2 offers only LOVE + FRIEND; BOSS/EMPLOYEE are legacy-only. We label the
// TWO v2 types and return undefined for everything else → the card HIDES the chip (rule 4: don't assert a
// type v2 doesn't support, and never crash on an unknown one — D43). ฟีม can add legacy labels here if he
// wants old BOSS/EMPLOYEE rows to read "เจ้านาย/ลูกน้อง"; today they render chip-less (surfaced in evidence).
const TYPE_LABEL: Record<string, string> = {
  LOVE: 'คู่รัก',
  FRIEND: 'เพื่อนร่วมงาน',
  // the comparison of up to three colleagues (WORK_COMPARE_TYPE): its own words, so it never reads as a FRIEND pair
  WORK_COMPARE: 'เทียบเพื่อนร่วมงาน',
}

export function matchTypeLabel(type: string | undefined): string | undefined {
  if (!type) return undefined
  return TYPE_LABEL[type]
}

// Normalise whatever the history endpoint returns into a clean array. Both lanes return the array directly
// on success, or { error } / a non-array on failure. Anything not an array (error object / null / unexpected) → [] with ok=false so the
// screen shows an honest fallback, never an infinite spinner and never a fabricated row.
export type RecentParse = { ok: boolean; items: RecentMatchItem[] }

export function parseRecentMatches(resp: unknown): RecentParse {
  if (Array.isArray(resp)) {
    // keep only rows that at least have an id (the click target); drop malformed rows silently rather than
    // render a card that navigates nowhere.
    const items = resp.filter((r): r is RecentMatchItem => !!r && typeof (r as RecentMatchItem).id === 'string')
    return { ok: true, items }
  }
  return { ok: false, items: [] }
}

// The card's headline. "คุณ & <friend name>" when the name is present; just "คุณ" when it's absent —
// NEVER v1's fabricated "คุณ & เพื่อน" (rule 4).
export function recentCardTitle(friendName: string | null | undefined): string {
  const name = (friendName ?? '').trim()
  // MUT mut-fake-friend-name: return `คุณ & เพื่อน` on absent name (v1's rule-4 bug) → rule-4 check CAUGHT.
  return name ? `คุณ & ${name}` : 'คุณ'
}

/** "และอีก 2 คน" when the reading is with more people than the one the title names; '' otherwise. */
export function recentCardMore(friendName: string | null | undefined, people: number | null | undefined): string {
  const others = Math.floor(Number(people ?? 1)) - 1
  return (friendName ?? '').trim() && others > 0 ? `และอีก ${others} คน` : ''
}

/** The small line above the title: "<type> · <date>", or whichever half is known. */
export function recentCardMeta(item: Pick<RecentMatchItem, 'type' | 'createdAt'>): { type?: string; date?: string } {
  // stored as Bangkok civil time already, so the date is its first ten characters; junk gives ''
  return { type: matchTypeLabel(item.type), date: formatThaiDateAbbr(String(item.createdAt ?? '').slice(0, 10)) || undefined }
}

/**
 * Where a history card must navigate.
 *
 * 🔴 THE SCREEN MUST NOT BUILD THIS STRING ITSELF. It was one hard-coded template at
 * `CompatibilityRecentScreen.tsx:81` before #585, and the moment a second lane existed that template
 * became a silent 404 generator for half the list. One function, one place to be wrong, one place with
 * teeth on it.
 */
export function recentHrefFor(item: Pick<RecentMatchItem, 'id' | 'lane'>): string {
  const id = encodeURIComponent(String(item?.id ?? ''))
  return item?.lane === 'work'
    ? `/v2/service/compatibility/work/${id}`
    : `/v2/service/compatibility/result/${id}`
}
