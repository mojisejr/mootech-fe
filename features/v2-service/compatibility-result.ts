// features/v2-service/compatibility-result.ts — ดวงสมพงศ์ Slice 2C, the goo↔μุน RESULT SEAM.
// PURE (no I/O, no v1 import) → node-testable, same discipline as compatibility-api.ts.
//
// goo owns: parsing the v1 get-detail response into the result contract μุน renders, and
// which day-ganzhi need mascots. μุน owns: the result screen, hiding fields that are absent.
//
// The contract rule (FROZEN §4, D12/D13): EVERY field is optional. A field the engine did not
// send is `undefined` — NOT '' or 0 — so the screen decides to hide it. `dimensions` is passed
// through VERBATIM: no cut, no add, no reorder, no default [] (love=5, colleague=4 as-is).

import { compatibilityKindOfMatchingType, type CompatibilityKind } from './compatibility'

/** One mascot card ("โปเตโต้"). Shape mirrors GET /api/bazi/mascot/[ganzhi]. */
export type CompatMascot = {
  ganzhi: string
  nameTh: string
  nameEn: string
  imageUrl: string
}

/** One pillar column in the four-pillar table (Slice 2A added `element`). */
export type CompatPillar = { stem: string; branch: string; element: string }
export type CompatFourPillars = {
  year: CompatPillar
  month: CompatPillar
  day: CompatPillar
  hour: CompatPillar
}

/** One person's card. All optional — the screen hides what is absent. */
export type CompatResultPerson = {
  displayName?: string | null
  dayGanzhi?: string
  elementTh?: string
  stageTh?: string
  nisai?: string[]
  /** false → the hour was unknown; the screen shows "—" for the hour pillar (never a fake value). */
  timeKnown?: boolean
  fourPillars?: CompatFourPillars
  /**
   * Header birthdate line (Figma 636:18819). CARRIED from the form's CompatPerson at calculate time
   * (NOT re-fetched, NOT echoed by the engine) — the raw values, the screen formats to พ.ศ./Thai.
   * `undefined` when the result was opened directly without the form (parked "ล่าสุด" flow) → the screen
   * hides the birthdate line rather than showing a blank/fake value (rule 4).
   */
  birthDate?: string // YYYY-MM-DD
  time?: string // HH:mm — undefined when the birth time is unknown (→ show "—")
  /**
   * 3C hero: the person's real photo, CARRIED from the form's CompatPerson.imageProfile through the same
   * sessionStorage pipe as birthDate (goo's seam, extended with ฟีม's OK). Opened from history (no pipe) →
   * undefined → the hero shows the mascot alone, no fabricated photo (rule 4, same as the birthdate line).
   */
  imageProfile?: string
  /** a friend in the app (slice 11): the server sent no birth, pillars or chart for them; the screen names them instead */
  inApp?: boolean
  /** ตารางดวงจีน (Figma 720:32490) — engine แนบมาที่ persons.a/b.chart ตั้งแต่ 2026-09-07; ผลเก่าไม่มี → จอใช้ตารางสี่เสาเดิม */
  chart?: unknown
}

/** The birth fields carried forward from the calculate step (a slim slice of Slice 1's CompatPerson). */
export type CarriedBirth = { name?: string; dob?: string; time?: string; imageProfile?: string }
export type CarriedPersons = { a?: CarriedBirth; b?: CarriedBirth }

export type CompatOverall = {
  percent?: number | null
  grade?: string | null
  gradeLabel?: string
  hearts?: number
  emoji?: string | null
  ratingText?: string
}

export type CompatElementRelation = {
  relation?: string
  labelTh?: string
  meaningTh?: string
}

/** One dimension row. `sising` may carry the symbolic hint ("เสือขาว") — or be null/absent. */
export type CompatDimension = {
  key?: string
  label?: string
  pairingLabel?: string
  percent?: number | null
  grade?: string
  gradeLabel?: string
  emoji?: string | null
  ratingText?: string
  isMain?: boolean
  sising?: { code?: string; nameTh?: string; summary?: string } | null
}

export type CompatElementInteraction = {
  aElementTh?: string
  bElementTh?: string
  summaryTh?: string
  aToB?: CompatElementRelation
  bToA?: CompatElementRelation
}

/** The whole contract μุน's result screen renders. */
export type CompatibilityResult = {
  overall?: CompatOverall
  /** VERBATIM pass-through of the engine's dimensions; `undefined` when absent (never defaulted). */
  dimensions?: CompatDimension[]
  persons: { a?: CompatResultPerson; b?: CompatResultPerson }
  elementInteraction?: CompatElementInteraction
  /** #571 — which form screen this calculation was made on, so the back button can return there.
   *  `undefined` when the stored matching_type maps to no current screen; the caller then uses the hub. */
  kind?: CompatibilityKind
  /** FOMO 13 (slice 11): the in-app friend who has not seen this result; absent = no row */
  sendTo?: { name: string; pictureUrl: string }
}

// The BE (Slice 2B) stores `{ me, you, result, pairMatch }` as a JSON STRING in
// log_matching.result, and the v1 get-detail wrapper returns it under `.result` (v1 itself
// does `JSON.parse(response.result)` — we mirror that exactly). The rich fields live under
// `.pairMatch`. A legacy / non-bazi / malformed result has no usable `pairMatch` → null, and
// the hook shows a fallback rather than stranding or fabricating.
type StoredBlob = {
  pairMatch?: {
    overall?: CompatOverall
    dimensions?: CompatDimension[]
    persons?: { a?: CompatResultPerson; b?: CompatResultPerson }
    elementInteraction?: CompatElementInteraction
  }
}

/**
 * Parse the raw get-detail response into the result contract. Returns null when there is no
 * usable pairMatch blob (missing / not a string / malformed JSON / legacy result) — the caller
 * renders "ไม่มีข้อมูล", never strands. Pass-through only: no field is defaulted or reshaped.
 */
export function parseCompatibilityResult(getDetailResponse: unknown): CompatibilityResult | null {
  const resp = getDetailResponse as { result?: unknown } | null
  if (!resp || typeof resp.result !== 'string') return null

  let blob: StoredBlob
  try {
    blob = JSON.parse(resp.result) as StoredBlob
  } catch {
    return null // malformed JSON → no data, not a crash
  }

  const pm = blob?.pairMatch
  if (!pm || typeof pm !== 'object') return null // legacy/non-bazi engine → no rich screen

  return {
    overall: pm.overall, // undefined if absent — pass-through
    dimensions: pm.dimensions, // VERBATIM; undefined if absent (NO default [])
    persons: { a: pm.persons?.a, b: pm.persons?.b },
    elementInteraction: pm.elementInteraction,
  }
}

/**
 * Fill each person's photo from the ACCOUNT columns the get-detail route already returns
 * (`pages/api/v2/matching/[id].ts:65-66` maps `u.picture_url` → `user.picture` and
 * `f.picture_url` → `friend.picture`). PURE.
 *
 * WHY this exists (#554): before it, the hero's only photo source was the sessionStorage carry written
 * by calculateCompatibility. Reaching a result from the history list or a direct link means no carry, so
 * BOTH circles fell back to the brand mark even for an account that has a photo — which is what ฟีม saw
 * on production. The route was already carrying both pictures and nothing read them.
 *
 * PRECEDENCE: the carried form photo WINS when present, so run this AFTER applyCarriedBirth. That photo
 * is the one the user was looking at on the previous screen; the account column is the fallback source,
 * not an override. A non-string / null / whitespace column is `undefined` (rule 4) — the screen then
 * shows its own fallback rather than a blank or fabricated image.
 */
export function applyAccountPhotos(
  result: CompatibilityResult | null,
  getDetailResponse: unknown,
): CompatibilityResult | null {
  if (!result) return result
  const resp = getDetailResponse as {
    user?: { picture?: unknown } | null
    friend?: { picture?: unknown } | null
  } | null
  const pick = (v: unknown): string | undefined => {
    const s = typeof v === 'string' ? v.trim() : ''
    return s ? s : undefined
  }
  const photoA = pick(resp?.user?.picture)
  const photoB = pick(resp?.friend?.picture)
  if (!photoA && !photoB) return result // nothing to add → the SAME object, no needless re-render

  const fill = (
    p: CompatResultPerson | undefined,
    photo: string | undefined,
  ): CompatResultPerson | undefined => {
    if (!photo) return p
    if (p?.imageProfile) return p // carried form photo wins
    return { ...(p ?? {}), imageProfile: photo }
  }
  return {
    ...result,
    persons: {
      a: fill(result.persons.a, photoA),
      b: fill(result.persons.b, photoB),
    },
  }
}

/**
 * #7 (2026-09-13) — SELF (person A) birthdate must reflect the user's CURRENT profile, not the frozen
 * calc-time carry. The get-detail route emits the owner's current `user.birthDate`/`user.time`; person A is
 * always the result's owner (route enforces lm.user_id = session user), so overriding A's birth line with
 * these current values makes couple/coworker/boss screens update when the user edits their birthdate.
 * Person B (friend) is left untouched. PURE. Run this LAST so current self birth wins over the carry.
 *
 * NOTE: the PHOTO is intentionally NOT overridden here — the self photo is already kept current upstream
 * (the picker carries /api/v2/avatar, and applyAccountPhotos fills it from the route on the no-carry path),
 * and #554's "carried form photo wins" rule must stay intact.
 */
export function applyAccountSelf(
  result: CompatibilityResult | null,
  getDetailResponse: unknown,
): CompatibilityResult | null {
  if (!result) return result
  const resp = getDetailResponse as {
    user?: { birthDate?: unknown; time?: unknown } | null
  } | null
  const str = (v: unknown): string | undefined => {
    const s = typeof v === 'string' ? v.trim() : ''
    return s ? s : undefined
  }
  const birthDate = str(resp?.user?.birthDate)
  const time = str(resp?.user?.time)
  if (!birthDate && !time) return result
  const a = result.persons.a
  return {
    ...result,
    persons: {
      ...result.persons,
      a: {
        ...(a ?? {}),
        ...(birthDate ? { birthDate } : null),
        ...(time ? { time } : null),
      },
    },
  }
}

/**
 * #571 — attach the screen this calculation was made on, read from the SAME get-detail response the rest of
 * this file parses. `pages/api/v2/matching/[id].ts:43,68` already selects `um.matching_type AS type` and
 * sends it; nothing on the client consumed it, so the result screen had no way to know where it came from
 * and its back link was hardcoded to the hub.
 *
 * Shaped exactly like applyAccountPhotos above (#554): a pure step composed into the hook's parse chain,
 * NOT a second fetch and NOT a read of the query string or referrer — both of those are gone on refresh and
 * on a direct link, which is DoD row 3.
 *
 * Returns the SAME object when there is no usable kind, so an unmappable type causes no re-render and the
 * screen keeps its hub fallback.
 */
export function applyMatchingKind(
  result: CompatibilityResult | null,
  getDetailResponse: unknown,
): CompatibilityResult | null {
  if (!result) return result
  const resp = getDetailResponse as { type?: unknown } | null
  const kind = compatibilityKindOfMatchingType(resp?.type)
  if (!kind) return result
  return { ...result, kind }
}

/** FOMO 13 — copy the route's `sendToFriend` onto the result; anything malformed is no row. PURE. */
export function applySendToFriend(result: CompatibilityResult | null, getDetailResponse: unknown): CompatibilityResult | null {
  if (!result) return result
  const s = (getDetailResponse as { sendToFriend?: { name?: unknown; pictureUrl?: unknown } | null } | null)?.sendToFriend
  const name = typeof s?.name === 'string' ? s.name.trim() : ''
  if (!name) return result
  return { ...result, sendTo: { name, pictureUrl: typeof s?.pictureUrl === 'string' ? s.pictureUrl : '' } }
}

/** The hub — where the back button goes when we cannot say which screen this result came from. */
export const COMPAT_HUB_HREF = '/v2/service'

/**
 * #571 — where the result screen's back button points. A known kind returns to that form screen (ฟีม: "ไปที่
 * หน้าเช็คดวงสมพงศ์หน้าเดิม ทั้งของคู่รักและเพื่อนร่วมงาน"); anything else returns to the hub, which is the
 * one destination that is never wrong.
 *
 * ⚠️ This is derived from the RESULT, so it is the same answer whether the user arrived from the form, from
 * a refresh, from a direct link, or from the "ดูดวงสมพงศ์ล่าสุด" list. That last case is a deliberate
 * choice and not an oversight: from the history list, back lands on the form screen for that kind rather
 * than on the list. Recording it here because the alternative (remembering the referrer) is exactly the
 * mechanism DoD row 3 rules out.
 */
export function compatibilityBackHref(kind: CompatibilityKind | undefined): string {
  return kind ? `/v2/service/compatibility/${kind}` : COMPAT_HUB_HREF
}

/**
 * The two day-ganzhi that need mascots. Absent dayGanzhi → undefined (skip that mascot; never
 * fabricate a ganzhi). Empty string is treated as absent.
 */
export function mascotGanzhiPair(
  result: CompatibilityResult | null,
): { a?: string; b?: string } {
  const a = result?.persons?.a?.dayGanzhi
  const b = result?.persons?.b?.dayGanzhi
  return {
    a: a && a.trim() ? a.trim() : undefined,
    b: b && b.trim() ? b.trim() : undefined,
  }
}

/**
 * Merge the birthDate/time CARRIED from the form onto the result persons (the header line).
 * PURE. '' / whitespace → undefined (rule 4: hide the line, never show a blank/fake). No carry
 * (direct-link / parked "ล่าสุด" flow) → persons unchanged (birthDate/time stay undefined).
 * Position-aligned: carried.a ↔ persons.a (the user), carried.b ↔ persons.b (the friend) — the same
 * order calculateCompatibility sends (userId→personA, friendId→personB).
 */
export function applyCarriedBirth(
  result: CompatibilityResult | null,
  carried: CarriedPersons | null | undefined,
): CompatibilityResult | null {
  if (!result || !carried) return result
  const merge = (
    p: CompatResultPerson | undefined,
    c: CarriedBirth | undefined,
  ): CompatResultPerson | undefined => {
    if (!p && !c) return p
    const birthDate = c?.dob?.trim() || undefined
    const time = c?.time?.trim() || undefined
    const name = c?.name?.trim() || undefined
    const imageProfile = c?.imageProfile?.trim() || undefined // 3C: carried the form photo for the hero
    return {
      ...(p ?? {}),
      displayName: p?.displayName ?? name,
      birthDate,
      time,
      imageProfile,
    }
  }
  return {
    ...result,
    persons: {
      a: merge(result.persons.a, carried.a),
      b: merge(result.persons.b, carried.b),
    },
  }
}
