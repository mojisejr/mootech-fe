// lib/matching/hide-member-birth.ts — a friend in the app never shows their birth to the other member.
//
// CIEL mumate-home-v3-001 slice 11, owner 2026-12-02: "ซ่อนทั้งหมด". On staging the love result showed the
// friend's birth date and time ("15 มี.ค. 2533 · 09:30 น.") under their photo and in อ่านเพิ่ม, because the
// stored result (log_matching.result = { me, you, result, pairMatch }) carries the engine's whole person
// block for both sides, and the routes passed it on. For a member friend (member_with_friend.is_member) the
// friend side is cut down to an ALLOWLIST before it leaves the server: the name, the day mascot, the element
// and the personality lines stay, so the reading still reads; the birth date, the birth time, the four
// pillars and the Chinese chart go. An allowlist, so a field the engine adds later stays on the server too.
//
// The stored row keeps everything; only what is sent to a browser is cut.

/** The friend-side fields a reader may see. Everything else of the friend's person block stays on the server. */
export const KEPT_PERSON_KEYS = ['displayName', 'dayGanzhi', 'elementTh', 'stageTh', 'nisai'] as const

/** The pair-match fields that carry no person block of their own. Anything else is dropped. */
const KEPT_PAIR_MATCH_KEYS = ['relationship', 'domain', 'relationshipLabel', 'overall', 'dimensions', 'elementInteraction', 'note'] as const

const isObject = (v: unknown): v is Record<string, unknown> => !!v && typeof v === 'object' && !Array.isArray(v)

/**
 * The friend's person block with only the kept fields. null stays null. `inApp` marks them as a friend in the app,
 * which the screen says in place of the birth line; false when the friend row is gone and nothing says who they were.
 */
export function hidePersonBirth(person: unknown, inApp = true): Record<string, unknown> | null {
  if (!isObject(person)) return null
  const out: Record<string, unknown> = inApp ? { inApp: true } : {}
  for (const k of KEPT_PERSON_KEYS) if (k in person) out[k] = person[k]
  return out
}

/** A stored compute result with the friend side (`you`, `pairMatch.persons.b`) cut down. `me` is the reader's own. */
export function hideMemberPartner(blob: unknown, inApp = true): Record<string, unknown> {
  if (!isObject(blob)) return {}
  const out: Record<string, unknown> = { ...blob, you: hidePersonBirth(blob.you, inApp) }
  const pm = blob.pairMatch
  if (isObject(pm)) {
    const kept: Record<string, unknown> = {}
    for (const k of KEPT_PAIR_MATCH_KEYS) if (k in pm) kept[k] = pm[k]
    const persons = isObject(pm.persons) ? pm.persons : {}
    kept.persons = { a: persons.a, b: hidePersonBirth(persons.b, inApp) }
    out.pairMatch = kept
  }
  return out
}

/** The same for the JSON string the result route sends. Unreadable → '{}': the screen then shows no data, never the raw row. */
export function hideMemberPartnerJson(raw: string | null, inApp = true): string {
  if (typeof raw !== 'string') return '{}'
  try {
    return JSON.stringify(hideMemberPartner(JSON.parse(raw), inApp))
  } catch {
    return '{}'
  }
}
