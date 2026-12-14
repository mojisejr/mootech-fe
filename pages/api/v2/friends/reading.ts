// BFF — ดูดวงเพื่อน (ประชุม 24 พ.ย. ข้อ 2 · home v3 slice 20). เรียกได้เฉพาะเจ้าของรายชื่อ (session) และเฉพาะแถวเพื่อนของตัวเอง.
//
//   GET  /api/v2/friends/reading?id=<member_with_friend.id>  → ใบเสนอราคา: ไม่คำนวณ ไม่หักชี
//        { friend, inApp, available, hasBirthTime, canCompute, plan, balance, allowance: { used, max, tier } }
//        available=false (สวิตช์ปิด) → plan/allowance = null: จอโชว์ตัวเพื่อน แต่ไม่มีปุ่มดูดวง
//   POST /api/v2/friends/reading { id }                       → คำนวณดวง → เปิดเพื่อนคนนี้ (สิทธิ์ฟรี/หัก 30 ชีครั้งเดียว) → ดวง
//
//   401/409 ตัวตน · 403 เพื่อนตั้งเป็นส่วนตัว · 404 ไม่ใช่เพื่อนของเรา · 422 วันเกิดใช้คำนวณไม่ได้ · 402 ชีไม่พอ
//   409 plan_changed (สิทธิ์ฟรีหมดระหว่างทาง หรือราคาเกินที่จอบอก (body.priceQi) — จอถามราคาใหม่ ไม่หักโดยไม่ได้ยืนยัน) · 502 engine ล้ม
//   503 สวิตช์ปิด (feature_off) หรือตารางยังไม่พร้อม (slots_unavailable) — ไม่หักชี
//
// 🔴 ลำดับ "คำนวณก่อน แล้วค่อยหัก": ไม่มีทางเสียชีแล้วดวงไม่ออก (engine ล้ม = ไม่หัก) และไม่มีทางได้ดวง
//    โดยไม่จ่าย (ดวงถูกส่งออกหลังเปิดเพื่อนสำเร็จเท่านั้น — 402 ไม่มีเนื้อหาติดมาด้วย)
// 🔴 หักครั้งเดียวต่อเพื่อน: จองแถว friend_reading_slot (pk ร่วม) ก่อนเรียก engine หัก — คำขอที่จองไม่ได้ไม่หัก
//    และไม่ได้ดวง จนกว่าคำขอที่จองไว้จะหักสำเร็จ (slice 31 · 409 plan_changed ระหว่างนั้น)
// 🔴 เพื่อนในแอป (บัญชีสมาชิก) ไม่เห็นผังดวง ปีเกิด และเวลาเกิดของกัน (เจ้าของ 2026-12-02) — server ไม่ส่งออกไปเลย
//    ส่งแค่ธาตุ วันและเดือนเกิด และใจความดวง ที่ตัดป้ายผังดวง (ดิถี/ก้าน/กิ่ง) ออกแล้ว (slice 26 · D1)
// กติกาอยู่ที่ features/v2-friends/reading-policy.ts ที่เดียว · เนื้อหาดวงมาจาก engine ทั้งหมด — ไม่มีข้อความปั้น
import type { NextApiRequest, NextApiResponse } from 'next'
import { and, eq } from 'drizzle-orm'
import { db } from '@/lib/db'
import { memberWithFriend, user } from '@/lib/db/schema'
import { baziFetch } from '@/lib/bazi/fetch'
import { mayReadMember } from '@/lib/v2/friend-privacy'
import { SHARE_ALL, shareOf } from '@/lib/v2/friend-share'
import type { FriendShare } from '@/features/v2-friends/share'
import { mergeEngineBirth } from '@/lib/bazi-bridge/engine-birth'
import { toBaziInput, userRowToFeCalcInput, type FeCalcInput, type UserBirthRow } from '@/lib/bazi-bridge/input'
import { resolveRouteMember } from '@/lib/v2/resolve-user'
import { resolveSubscription } from '@/lib/v2/subscription'
import { computeFriendChart, postFriendEssence, postFriendExtras, type FriendExtras } from '@/lib/v2/friend-reading-engine'
import { FriendSlotStoreUnavailable, claimPaid, friendUnlockState, isInvitePair, releasePaid, settlePaid, takeIncluded } from '@/lib/v2/friend-reading-slots'
import { birthDayMonth } from '@/features/v2-friends/friend-match'
import { readingForInAppFriend, withoutBoldLabels } from '@/features/v2-friends/reading-text'
import {
  FRIEND_ALLOWANCE, FRIEND_READING_CODE, FRIEND_READING_QI, allowanceTier, friendReadingEnabled, friendReadingPlan,
  type AllowanceTier, type ReadingBasis, type ReadingPlan,
} from '@/features/v2-friends/reading-policy'

const BASE = process.env.BAZI_BASE_URL || 'http://localhost:3000'
const ID_RE = /^[A-Za-z0-9-]{1,64}$/
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/

/** memberId !== '' = เพื่อนในแอป (บัญชีสมาชิก) · '' = เพื่อนที่ผู้ใช้กรอกวันเกิดเอง */
type FriendView = { id: string; name: string; pictureUrl: string | null; memberId: string; fe: FeCalcInput; share: FriendShare }

const str = (v: unknown): string => (typeof v === 'string' ? v : '')

async function loadFriend(userId: string, id: string): Promise<FriendView | 'private' | null> {
  const [row] = await db
    .select()
    .from(memberWithFriend)
    .where(and(eq(memberWithFriend.id, id), eq(memberWithFriend.userId, userId))) // ทั้ง id และเจ้าของ — ห้ามอ่านดวงเพื่อนของคนอื่นจาก id เดา
    .limit(1)
  if (!row) return null
  let birth: UserBirthRow = { name: row.name, dob: row.dob, time: row.time, gender: row.gender, place_name: row.placeName, is_remember_time: row.isRememberTime }
  let pictureUrl: string | null = row.pictureUrl
  let share: FriendShare = SHARE_ALL
  // เพื่อนที่เป็นสมาชิก (member_id ชี้บัญชี user) → วันเกิดจริงอยู่ที่ตาราง user (GET /api/member-with-friend ก็อ่านทางนี้)
  // และใช้ของโปรไฟล์ engine ทับเหมือนหน้าดวงของเจ้าตัว (mergeEngineBirth) — ชะตาตรงกับที่เพื่อนเห็นของตัวเอง
  if (row.memberId !== '') {
    // slice 19: a friend who hid their reading from this member, or a block either way → ส่วนตัว, nothing read
    if (!(await mayReadMember(userId, row.memberId))) return 'private'
    // slice 33: what this friend chose to share. Their element and character off → there is no reading to give
    share = await shareOf(row.memberId, userId)
    if (!share.element) return 'private'
    const [u] = await db
      .select({ name: user.name, dob: user.dob, time: user.time, gender: user.gender, placeName: user.placeName, isRememberTime: user.isRememberTime, pictureUrl: user.pictureUrl })
      .from(user)
      .where(eq(user.userId, row.memberId))
      .limit(1)
    if (u) {
      birth = await mergeEngineBirth(row.memberId, { name: u.name, dob: u.dob, time: u.time, gender: u.gender, place_name: u.placeName, is_remember_time: u.isRememberTime })
      pictureUrl = u.pictureUrl ?? pictureUrl
    }
  }
  const name = `${str(row.name)}${str(row.surname) ? ` ${str(row.surname)}` : ''}`.trim() || 'เพื่อน'
  return { id: row.id, name, pictureUrl, memberId: row.memberId, fe: userRowToFeCalcInput(birth), share }
}

async function tierOf(userId: string): Promise<AllowanceTier> {
  try {
    return allowanceTier(await resolveSubscription(userId))
  } catch {
    return 'FREE' // อ่านสิทธิ์ไม่ได้ → ไม่ให้ฟรี แต่ผู้ใช้เห็นราคาและยืนยันก่อนเสมอ
  }
}

/** ยอดชีปัจจุบันจาก engine (null = อ่านไม่ได้ → จอไม่โชว์ตัวเลขปลอม) */
async function walletQi(memberId: string): Promise<number | null> {
  try {
    const r = await baziFetch(`${BASE}/api/qi/wallet?anonId=${encodeURIComponent(memberId)}&history=0`)
    if (!r.ok) return null
    const j = (await r.json().catch(() => null)) as { qi?: unknown } | null
    return typeof j?.qi === 'number' && Number.isFinite(j.qi) ? j.qi : null
  } catch {
    return null
  }
}

/** pending = another request is paying for this friend right now (slice 31) — POST answers 409 until it finishes */
type Planned = { plan: ReadingPlan; tier: AllowanceTier; used: number; pending: boolean }

/** คู่ชวนกันเข้าแอปตัดสินก่อน (ไม่พึ่งตาราง) · นอกนั้นอ่านตาราง — ล้ม = FriendSlotStoreUnavailable */
async function planFor(userId: string, friend: FriendView): Promise<Planned> {
  const tier = await tierOf(userId)
  if (friend.memberId !== '' && (await isInvitePair(userId, friend.memberId))) {
    return { plan: friendReadingPlan({ tier, includedUsed: 0, unlocked: false, referral: true }), tier, used: 0, pending: false }
  }
  const s = await friendUnlockState(userId, friend.id)
  // A reservation (pending, or left by a dead request) means the member chose to pay QI for this friend: it stays a
  // paid opening. Re-planning it as a free-allowance one would collide with that row and never open.
  const plan = s.pending || s.stale
    ? { basis: 'qi' as const, priceQi: FRIEND_READING_QI, includedUsedAfter: s.includedUsed }
    : friendReadingPlan({ tier, includedUsed: s.includedUsed, unlocked: s.unlocked, referral: false })
  return { plan, tier, used: s.includedUsed, pending: s.pending }
}

const allowanceOf = (tier: AllowanceTier, used: number) => ({ used, max: FRIEND_ALLOWANCE[tier], tier })
const publicFriend = (f: FriendView) => ({ id: f.id, name: f.name, pictureUrl: f.pictureUrl })
const inAppOf = (f: FriendView) => f.memberId !== ''

/** the essence with prediction.work set from career-finance (ดวงฉัน takes its work text from there too) */
function withWork(essence: unknown, work: string | null): unknown {
  if (!work || !essence || typeof essence !== 'object') return essence
  const e = essence as { prediction?: unknown }
  const prediction = e.prediction && typeof e.prediction === 'object' ? e.prediction : {}
  return { ...e, prediction: { ...prediction, work } }
}

const slotsDown = (res: NextApiResponse) => res.status(503).json({ error: 'friend reading slots are not ready', code: 'slots_unavailable' })

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  const who = await resolveRouteMember(req, res)
  if (!who.ok) {
    res.status(who.status).json(who.body)
    return
  }
  const memberId = who.userId
  const rawId = req.method === 'POST' ? (req.body as { id?: unknown } | undefined)?.id : req.query.id
  const id = typeof rawId === 'string' ? rawId.trim() : ''
  if (!ID_RE.test(id)) {
    res.status(400).json({ error: 'id is required' })
    return
  }
  const enabled = friendReadingEnabled(process.env.FRIEND_READING_ENABLED, memberId)

  if (req.method === 'GET') {
    try {
      const friend = await loadFriend(memberId, id)
      if (friend === 'private') {
        res.status(403).json({ error: 'private', reason: 'private' })
        return
      }
      if (!friend) {
        res.status(404).json({ error: 'friend not found' })
        return
      }
      const inApp = inAppOf(friend)
      const base = {
        friend: publicFriend(friend),
        inApp,
        pairOpen: friend.share.match, // slice 33: false → the screen offers no match with them
        // เพื่อนในแอป: ไม่บอกแม้แต่ว่ามีเวลาเกิดหรือไม่ (เวลาเกิดไม่ใช่ของที่เพื่อนเห็น)
        hasBirthTime: inApp ? null : toBaziInput(friend.fe).hasBirthTime,
        canCompute: ISO_DATE_RE.test(str(friend.fe.dob).trim().slice(0, 10)),
      }
      if (!enabled) {
        res.status(200).json({ ...base, available: false, plan: null, balance: null, allowance: null })
        return
      }
      let p: Planned
      try {
        p = await planFor(memberId, friend)
      } catch (e) {
        if (e instanceof FriendSlotStoreUnavailable) return void slotsDown(res)
        throw e
      }
      res.status(200).json({
        ...base,
        available: true,
        plan: p.plan,
        balance: p.plan.priceQi > 0 ? await walletQi(memberId) : null,
        allowance: allowanceOf(p.tier, p.used),
      })
    } catch {
      res.status(500).json({ error: 'friend reading quote failed' })
    }
    return
  }

  if (req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }
  if (!enabled) {
    res.status(503).json({ error: 'friend reading is off', code: 'feature_off' })
    return
  }

  try {
    const friend = await loadFriend(memberId, id)
    if (friend === 'private') {
      res.status(403).json({ error: 'private', reason: 'private' })
      return
    }
    if (!friend) {
      res.status(404).json({ error: 'friend not found' })
      return
    }
    const dob = str(friend.fe.dob).trim().slice(0, 10)
    if (!ISO_DATE_RE.test(dob)) {
      res.status(422).json({ error: 'friend birth date is not usable', code: 'birth_unusable' })
      return
    }
    const { rawInput, hasBirthTime } = toBaziInput(friend.fe)
    let p: Planned
    try {
      p = await planFor(memberId, friend)
    } catch (e) {
      if (e instanceof FriendSlotStoreUnavailable) return void slotsDown(res)
      throw e
    }
    // 🔴 slice 31: charge no more than the screen showed. The plan is worked out again here, and between the quote
    // and this tap another tab may have used the last free reading: the member saw "free" and would have paid 30 QI.
    // A screen that says nothing about the price is treated as having shown a free reading.
    // 🔴 slice 31: another tap is paying for this friend now. Nothing is open yet, so nothing is read — the screen
    // asks again, and once that payment lands the friend reads as open (or, if it failed, at its price).
    if (p.pending) {
      res.status(409).json({ error: 'plan changed', code: 'plan_changed' })
      return
    }
    const shownQi = Number((req.body as { priceQi?: unknown } | undefined)?.priceQi)
    if (p.plan.priceQi > (Number.isFinite(shownQi) ? shownQi : 0)) {
      res.status(409).json({ error: 'plan changed', code: 'plan_changed' })
      return
    }

    // 1) คำนวณก่อน — ถ้าส่วนใดล้ม = ไม่หักชี ไม่ส่งดวง
    // slice 36: the skill scores, tagline and work text come with it, best-effort — they never decide a charge
    const [chartR, essenceR, extrasR] = await Promise.allSettled([
      computeFriendChart({ ...friend.fe, dob }, BASE),
      postFriendEssence(rawInput, BASE),
      postFriendExtras(rawInput, BASE),
    ])
    if (chartR.status === 'rejected' || essenceR.status === 'rejected') {
      res.status(502).json({ error: 'engine unavailable', code: 'engine_unavailable' })
      return
    }

    // 2) แล้วค่อยเปิดเพื่อนคนนี้
    let basis: ReadingBasis = p.plan.basis
    let used = p.used
    let chargedQi = 0
    let balance: number | null = null
    try {
      if (basis === 'included') {
        if (await takeIncluded(memberId, id, FRIEND_ALLOWANCE[p.tier])) used += 1
        else if ((await friendUnlockState(memberId, id)).unlocked) basis = 'unlocked' // อีกคำขอเปิดให้แล้ว
        else {
          // สิทธิ์ฟรีหมดระหว่างทาง — ไม่หักชีโดยที่ผู้ใช้ไม่ได้ยืนยันราคา ให้จอถามราคาใหม่
          res.status(409).json({ error: 'plan changed', code: 'plan_changed' })
          return
        }
      } else if (basis === 'qi') {
        if (!(await claimPaid(memberId, id))) {
          // เปิดไปแล้วระหว่างทาง → ไม่หักซ้ำ · but a row still being paid for by another tap is not an opening
          // (slice 31): reading on its strength gave the friend away free when that payment then failed
          if ((await friendUnlockState(memberId, id)).unlocked) basis = 'unlocked'
          else {
            res.status(409).json({ error: 'plan changed', code: 'plan_changed' })
            return
          }
        }
      }
    } catch (e) {
      if (e instanceof FriendSlotStoreUnavailable) return void slotsDown(res)
      throw e
    }
    if (basis === 'qi') {
      let spend: Response | null = null
      try {
        spend = (await baziFetch(`${BASE}/api/qi/spend`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          // once (slice 31): a spend whose answer was lost is not taken again when the member taps again — the engine
          // hands back the standing spend for this ref. An older engine ignores the key.
          body: JSON.stringify({ anonId: memberId, code: FRIEND_READING_CODE, ref: `friend:${id}`, once: true }),
        })) as unknown as Response
      } catch {
        spend = null
      }
      if (!spend || !spend.ok) {
        await releasePaid(memberId, id).catch(() => undefined) // หักไม่สำเร็จ → ปล่อยแถวที่จองไว้
        if (spend?.status === 409) {
          // ส่งยอดจริงติดไปด้วย ให้ชีต "ชีไม่พอ" บอกยอดจากกระเป๋า ไม่ใช่สมมติว่ามี 0
          res.status(402).json({ error: 'insufficient_qi', code: 'insufficient_qi', priceQi: FRIEND_READING_QI, balance: await walletQi(memberId) })
          return
        }
        res.status(502).json({ error: 'qi spend failed', code: 'spend_failed' })
        return
      }
      const payload = (await spend.json().catch(() => null)) as { qi?: unknown; spentQi?: unknown } | null
      balance = typeof payload?.qi === 'number' && Number.isFinite(payload.qi) ? payload.qi : null
      chargedQi = typeof payload?.spentQi === 'number' && Number.isFinite(payload.spentQi) ? payload.spentQi : FRIEND_READING_QI
      await settlePaid(memberId, id, chargedQi).catch(() => undefined) // หักแล้ว — แถวที่จองไว้คือหลักฐานว่าเปิดแล้ว
    }

    const charge = { basis, qi: chargedQi }
    const allowance = allowanceOf(p.tier, used)
    const extras: FriendExtras = extrasR.status === 'fulfilled' ? extrasR.value : { skills: null, tagline: null, work: null, careerElement: null }
    // slice 36: the work text joins the essence's prediction, so an in-app friend's copy loses its chart labels with
    // the rest of the reading (readingForInAppFriend)
    const reading = withWork(essenceR.value, extras.work)
    const figma = { skills: extras.skills, tagline: extras.tagline, careerElement: extras.careerElement }
    if (inAppOf(friend)) {
      // เพื่อนในแอป: ไม่ส่งผังดวง (เสา 4 ต้น/chart) ปีเกิด หรือเวลาเกิด — ส่งแค่ธาตุ วันเดือนเกิด และใจความดวง
      res.status(200).json({
        ok: true,
        inApp: true,
        friend: publicFriend(friend),
        birth: { dayMonth: friend.share.birthday ? birthDayMonth(dob) : '' },
        element: chartR.value.pillars.day?.stemElement ?? null,
        // slice 26 (D1): ป้าย "**ดิถี 庚 (ทอง) · แข็ง**" และป้ายอื่นที่บอกก้าน/กิ่งคือผังดวง — เพื่อนในแอปไม่เห็น
        reading: readingForInAppFriend(reading),
        ...figma,
        tagline: figma.tagline ? withoutBoldLabels(figma.tagline) : null,
        charge,
        balance,
        allowance,
      })
      return
    }
    res.status(200).json({
      ok: true,
      inApp: false,
      friend: publicFriend(friend),
      birth: { date: dob, hasBirthTime },
      ...chartR.value,
      reading,
      ...figma,
      charge,
      balance,
      allowance,
    })
  } catch {
    res.status(500).json({ error: 'friend reading failed' })
  }
}
