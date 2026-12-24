// features/v2-service/hooks/useCompatibility.ts — ดวงสมพงศ์ Slice 1, the goo↔μุน LOGIC SEAM.
// goo owns: kind→{title,matching_type} contract, person-1/person-2 state, the enable condition, and the
// v1-API wrap. μุน owns: the screen, the profile rows, the 2-state button, and mapping the v1
// modal-select-freind item → a CompatPerson before calling selectFriend (she is already "ครอบ modal v1").
//
// State-table (charter completeness + too's adversary — EVERY outcome resolves, NEVER infinite-load):
//   person1 (the current user, "คุณ"): loading → resolved{real row} · resolved{cookie-name only}(API error/throw:
//     do NOT fabricate dob/time, do NOT strand) · no-userId → resolved{null}, loading OFF.
//   person2 (the friend): null → set by selectFriend (μุน's wrapped modal, OR createFriend on success — #570)
//     → cleared by clearFriend.
//   button: canViewResult = person1 && person2 (done-cond #5: gray until BOTH; click while gray does nothing —
//     enforced by μุน gating on this flag). Slice 1 does NOT fire the calculate call at all (result slice; the
//     endpoint has side effects — done-cond #9). matchingType is HELD and proven (done-cond #2), not sent yet.
import { useCallback, useEffect, useRef, useState } from 'react'
import { useCookies } from 'react-cookie'
import { CookieKey } from '@/constants/cookie-key'
import { UUID_RE } from '@/lib/auth/resolve-auth'
import { UserGetById } from '@/constants/api/api-user-get'
import { MemberWithFriendCreateWithStatusApi } from '@/constants/api/api-member-with-friend-create'
import { MemberWithFriendGetDetailApi } from '@/constants/api/api-member-with-friend-get-detail'
import { MemberWithFriendUpdateProfileWithStatusApi } from '@/constants/api/api-member-with-friend-update-profile'
import { MemberWithFriendDeleteApi } from '@/constants/api/api-member-with-friend-delete'
import type { CompatibilityConfig, CompatibilityKind, MatchingType } from '../compatibility'
import {
  buildCreateFriendArgs,
  createFriendFailureReason,
  type CreateFriendFailureReason,
  buildEditFriendArgs,
  mapUpdateFriendResult,
  friendInputToPerson,
  applyFriendDetail,
  createdFriendToSelectInput,
  type CompatPerson,
  type SelectFriendInput,
  type FriendDetail,
  type CreatedFriendRow,
  type NewFriendForm,
  type EditFriendForm,
  type UpdateFriendResult,
} from '../compatibility-api'

export type { CompatPerson, SelectFriendInput }

// #570 — `selected` says whether the friend who was just created also became person2. It is TRUE on every
// normal create; it is false only when the created row came back with no usable id, which is the one case
// where the screen genuinely cannot show the new person. Making it a field rather than an assumption is what
// keeps that case from passing silently (the issue's DoD: say what is missing, do not swallow it).
export type CreateFriendResult =
  | { ok: true; friend: unknown; selected: boolean }
  | { ok: false; reason: CreateFriendFailureReason; error: unknown }

// UpdateFriendResult + the failure classification live in compatibility-api (pure, unit-tested).
export type { UpdateFriendResult }

export type UseCompatibility = {
  kind: CompatibilityKind
  title: string
  matchingType: MatchingType
  /** the current user, "คุณ" — real data (done-cond #3), never hardcoded */
  person1: CompatPerson | null
  /** the chosen friend/partner — null until μุน's wrapped modal calls selectFriend */
  person2: CompatPerson | null
  /** true while person1 is being fetched (μุน holds a skeleton on row 1) */
  loadingPerson1: boolean
  /** true while person2's dob/time is being enriched from the friend detail (skeleton the birthdate line) */
  loadingPerson2: boolean
  /** the button gate: enabled ONLY when both people are present (done-cond #5) */
  canViewResult: boolean
  /** μุน calls this with the fields v1's onClickMatching gives (id, name, surname, picture_url); the hook
   *  fills dob/time by reading the friend detail. person2 appears instantly with name+picture. */
  selectFriend: (friend: SelectFriendInput) => void
  clearFriend: () => void
  /** wraps v1 create-friend (surname/gender gap-filled + documented in compatibility-api). #570: on success
   *  the created friend BECOMES person2 — the caller does not have to select them afterwards. */
  createFriend: (form: NewFriendForm) => Promise<CreateFriendResult>
  /** wraps v1 update-profile with STATUS (#266): edit an existing friend, returning a reason on failure.
   *  On ok the caller MUST re-read the friend (selectFriend again) so person2 reflects the new data before
   *  the next calc — the detail is a fresh GET (no cache), so a re-select fully refreshes it. */
  updateFriendProfile: (friendId: string, form: EditFriendForm) => Promise<UpdateFriendResult>
  /** ลบเพื่อน: DELETE ฝั่ง server (scope user_id+id) แล้วเคลียร์ person2 เมื่อสำเร็จ. status-aware. */
  deleteFriend: (friendId: string) => Promise<UpdateFriendResult>
}

// The current-user row from UserGetById (/api/user). Only the fields Slice 1 reads are typed.
type UserRow = {
  error?: unknown
  user_id?: string
  name?: string | null
  dob?: string | null
  time?: string | null
  picture_url?: string | null
}

export function useCompatibility(config: CompatibilityConfig): UseCompatibility {
  const [cookies] = useCookies([CookieKey.MEMBER_ID, CookieKey.MEMBER_NAME])
  const rawUserId = (cookies[CookieKey.MEMBER_ID] as string) || ''
  const userId = UUID_RE.test(rawUserId) ? rawUserId : '' // same resolved-id rule as useCurrentUser
  const cookieName = (cookies[CookieKey.MEMBER_NAME] as string) || ''

  // #585 — the work role is no longer state. It was state only because the colleague screen let the user
  // change it mid-form; that picker is gone, so the value is whatever the screen's config says and there is
  // nothing left to reset on a kind change.
  const [person1, setPerson1] = useState<CompatPerson | null>(null)
  const [loadingPerson1, setLoadingPerson1] = useState<boolean>(true)
  const [person2, setPerson2] = useState<CompatPerson | null>(null)
  const [loadingPerson2, setLoadingPerson2] = useState<boolean>(false)
  // Race guard: each selectFriend bumps this token; a detail response only applies if its token is still the
  // latest (rapid re-select A→B must not let A's slow detail overwrite B). Same family as the alive-guard below.
  const selectTokenRef = useRef(0)

  // Idempotent effect (same discipline as useV2Home #176): NO doneRef latch. React StrictMode double-invokes
  // in dev; each run owns its `alive` and the surviving run resolves. Prod mounts once.
  useEffect(() => {
    if (!userId) {
      setPerson1(null)
      setLoadingPerson1(false) // anon/no-cookie → resolved-empty, NOT stuck loading
      return
    }
    let alive = true
    setLoadingPerson1(true)
    ;(async () => {
      try {
        const u = (await UserGetById(userId)) as UserRow | null
        if (!alive) return
        if (!u || u.error || !u.user_id) {
          // transient API error → show the real name we already hold (cookie), leave dob/time empty
          // rather than fabricating them or stranding row 1 on a spinner. done-cond #3 stays honest.
          setPerson1({ id: userId, name: cookieName, dob: '', time: '', imageProfile: '' })
        } else {
          // #1 (2026-09-13): วันเกิดตัวเรา ต้องเป็น "วันที่บันทึกในโปรไฟล์" = /api/profile (engine ชนะ legacy)
          // เหมือนหน้าโปรไฟล์/ดวงของฉัน — ไม่ใช่ user.dob ดิบที่อาจ sync ไม่ตรง. fallback = user.dob เมื่อดึงไม่ได้
          let dob = u.dob || ''
          let time = u.time || ''
          try {
            const prof = await fetch('/api/profile').then((r) => (r.ok ? r.json() : null))
            const pb = typeof prof?.profile?.birthDate === 'string' ? prof.profile.birthDate.slice(0, 10) : ''
            if (/^\d{4}-\d{2}-\d{2}$/.test(pb)) {
              dob = pb
              time = prof.profile.timeUnknown ? '' : (typeof prof.profile.birthTime === 'string' ? prof.profile.birthTime.slice(0, 5) : '')
            }
          } catch {
            /* โปรไฟล์ดึงไม่ได้ → ใช้ค่า legacy จาก user เดิม */
          }
          if (!alive) return
          setPerson1({
            id: userId,
            name: u.name || cookieName,
            dob,
            time,
            // #7 (2026-09-13): รูปตัวเราดึงจาก /api/v2/avatar (รูปที่อัปโหลดล่าสุด, fallback LINE) แทน picture_url
            // ที่ไม่อัปเดตตอนเปลี่ยนรูป — /api/v2/avatar ผูกกับ cookie ผู้ใช้ปัจจุบัน = ตัวเราเสมอ
            imageProfile: '/api/v2/avatar',
          })
        }
      } catch {
        if (alive) setPerson1({ id: userId, name: cookieName, dob: '', time: '', imageProfile: '' })
      } finally {
        if (alive) setLoadingPerson1(false)
      }
    })()
    return () => {
      alive = false
    }
  }, [userId, cookieName])

  const selectFriend = useCallback((input: SelectFriendInput) => {
    // instant: show name + picture right away (dob/time blank), then enrich from the friend detail
    const token = ++selectTokenRef.current
    setPerson2(friendInputToPerson(input))
    setLoadingPerson2(true)
    ;(async () => {
      try {
        const detail = (await MemberWithFriendGetDetailApi(input.id)) as FriendDetail | null
        if (selectTokenRef.current !== token) return // a newer selection won → drop this stale detail
        setPerson2((prev) => (prev && prev.id === input.id ? applyFriendDetail(prev, detail) : prev))
      } catch {
        // detail fetch failed → keep the name+picture person (no strand, no fabricated dob/time)
      } finally {
        if (selectTokenRef.current === token) setLoadingPerson2(false)
      }
    })()
  }, [])
  const clearFriend = useCallback(() => {
    selectTokenRef.current++ // invalidate any in-flight enrichment
    setPerson2(null)
    setLoadingPerson2(false)
  }, [])

  // #570 — creating a friend also SELECTS them. ฟีม: "เมื่อกดบันทึกแล้ว รายชื่อจะมาอยู่ในช่องเลือกทันทีเลย".
  // The placement lives here and not in the screen because person2 is this hook's state (see the seam note at
  // the top of this file): a second call site that has to remember to place it is a call site that can forget,
  // and forgetting is exactly the bug — the created friend was returned to the screen and dropped on the floor.
  // It reuses selectFriend rather than calling setPerson2 directly, so the new friend goes through the SAME
  // token race-guard and the same detail read as one picked from the list. One placement path, not two.
  const createFriend = useCallback(
    async (form: NewFriendForm): Promise<CreateFriendResult> => {
      if (!userId) return { ok: false, reason: 'identity', error: 'no-user' }
      try {
        // Same endpoint and args, but retain the response status so a known refusal is actionable.
        const result = await MemberWithFriendCreateWithStatusApi(...buildCreateFriendArgs(userId, form))
        if (!result.ok) return {
          ok: false, reason: createFriendFailureReason(result),
          error: result.kind === 'network' ? result.error : result.data,
        }
        const res = result.data as CreatedFriendRow | null
        if (!res || res.error) return { ok: false, reason: 'system', error: res?.error ?? 'create-failed' }
        const input = createdFriendToSelectInput(res, form.name)
        if (input) selectFriend(input)
        return { ok: true, friend: res, selected: input !== null }
      } catch (error) {
        return { ok: false, reason: 'system', error }
      }
    },
    [userId, selectFriend],
  )

  // Edit an existing friend's profile (#266). Status-aware so a failed save says WHY, not one blob. The
  // v1 call is made HERE (client) from the tested positional builder; the pure adapter stays node-testable.
  const updateFriendProfile = useCallback(
    async (friendId: string, form: EditFriendForm): Promise<UpdateFriendResult> => {
      if (!friendId) return { ok: false, reason: 'system', error: 'no-friend-id' }
      const res = await MemberWithFriendUpdateProfileWithStatusApi(...buildEditFriendArgs(friendId, form))
      return mapUpdateFriendResult(res)
    },
    [],
  )

  // ลบเพื่อน (#N2/P3-18): ลบแถว member_with_friend ของ user แล้วเคลียร์ person2 เมื่อสำเร็จ
  const deleteFriend = useCallback(
    async (friendId: string): Promise<UpdateFriendResult> => {
      if (!friendId) return { ok: false, reason: 'system', error: 'no-friend-id' }
      if (!userId) return { ok: false, reason: 'system', error: 'no-user' }
      const res = await MemberWithFriendDeleteApi(userId, friendId)
      const mapped = mapUpdateFriendResult(res)
      if (mapped.ok) clearFriend()
      return mapped
    },
    [userId, clearFriend],
  )

  return {
    kind: config.kind,
    title: config.title,
    matchingType: config.matchingType,
    person1,
    person2,
    loadingPerson1,
    loadingPerson2,
    canViewResult: person1 !== null && person2 !== null,
    selectFriend,
    clearFriend,
    createFriend,
    updateFriendProfile,
    deleteFriend,
  }
}
