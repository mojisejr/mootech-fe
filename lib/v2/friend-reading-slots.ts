// lib/v2/friend-reading-slots.ts — เพื่อนที่ผู้ใช้ "เปิดดูดวงแล้ว" (ตาราง friend_reading_slot · 0041 · ประชุม 24 พ.ย. ข้อ 2)
// หนึ่งแถว = เพื่อน 1 คนที่เปิดแล้ว ดูซ้ำได้ฟรีตลอด (pk ร่วม user_id + friend_id):
//   basis = 'included' → เปิดด้วยสิทธิ์ฟรีของแพ็กเกจ (นับสิทธิ์ Plus 3 / Pro 10 จากแถวชนิดนี้)
//   basis = 'qi'       → เปิดด้วย 30 QI · qi = ชีที่หักจริง (0 = กำลังหักอยู่ — แถวจองไว้ก่อนเรียก engine)
// เพื่อนที่ชวนกันเข้าแอปไม่มีแถว (ฟรีและไม่นับ) — ตรวจสดจาก bazi_referral_redemption ทุกครั้ง
// เขียนด้วย SQL ตรงตามแบบ lib/promo/share-repo.ts (ตารางจาก migration .sql ไม่ผูกกับ drizzle snapshot)
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'

/** ตารางยังไม่ถูกสร้าง (ยังไม่รัน 0041) หรือ DB อ่านไม่ได้ — route แปลงเป็น 503 ไม่หักชี ไม่เดาว่า "ยังไม่เคยเปิด" */
export class FriendSlotStoreUnavailable extends Error {
  constructor() {
    super('friend_reading_slot unavailable')
  }
}

const rowsOf = (r: unknown): Record<string, unknown>[] => (Array.isArray(r) ? (r as Record<string, unknown>[]) : [])

/** A 'qi' row still at 0 was reserved by a request that is paying now. Past this age that request is taken as dead
 *  (crashed between the reservation and settling) and the next paying request may take the row over. */
export const PENDING_STALE_MINUTES = 5

/** unlocked = this friend is open for good (a free-allowance row, or a 'qi' row whose charge is recorded).
 *  pending = another request reserved this friend to pay and has not finished — it is not open yet, so nothing
 *  may be read on its strength (slice 31: two taps at once read a friend free while the first one's payment failed).
 *  stale = a reservation left behind by a dead request: not open, not pending, and only a paid reading reopens it. */
export async function friendUnlockState(
  userId: string,
  friendId: string,
): Promise<{ unlocked: boolean; pending: boolean; stale: boolean; includedUsed: number }> {
  let rows: Record<string, unknown>[]
  try {
    rows = rowsOf(await db.execute(sql`
      SELECT friend_id, basis, qi, (created_at > now() - make_interval(mins => ${PENDING_STALE_MINUTES}::int)) AS fresh
        FROM friend_reading_slot WHERE user_id = ${userId}`))
  } catch {
    throw new FriendSlotStoreUnavailable()
  }
  const mine = rows.find((r) => String(r.friend_id ?? '') === friendId)
  const reserved = !!mine && String(mine.basis ?? '') === 'qi' && Number(mine.qi ?? 0) <= 0
  const fresh = mine?.fresh === true || mine?.fresh === 't'
  return {
    unlocked: !!mine && !reserved,
    pending: reserved && fresh,
    stale: reserved && !fresh,
    includedUsed: rows.filter((r) => String(r.basis ?? '') === 'included').length,
  }
}

/** Has this friend been opened, or is one being paid for — any row at all. A friend's birth is locked from then on
 *  (owner 2026-12-13): editing it would turn one opening into a reading of somebody else. The table unreadable →
 *  false: without the table friend reading answers 503, so nothing can have been opened through it. */
export async function friendOpened(userId: string, friendId: string): Promise<boolean> {
  try {
    const rows = rowsOf(await db.execute(sql`SELECT 1 FROM friend_reading_slot WHERE user_id = ${userId} AND friend_id = ${friendId} LIMIT 1`))
    return rows.length > 0
  } catch {
    return false
  }
}

async function insertedOne(q: ReturnType<typeof sql>): Promise<boolean> {
  try {
    return rowsOf(await db.execute(q)).length > 0 // RETURNING: มีแถว = แทรกได้จริง · ไม่มี = ชน/สิทธิ์เต็ม
  } catch {
    throw new FriendSlotStoreUnavailable()
  }
}

/** เปิดเพื่อนคนนี้ด้วยสิทธิ์ฟรี ถ้ายังเหลือ (included < max) — ประโยคเดียว กันกดซ้ำพร้อมกันเกินสิทธิ์
 *  false = สิทธิ์เต็มหรือเพื่อนคนนี้เปิดไปแล้วระหว่างทาง → ผู้เรียกตรวจสถานะใหม่ */
export function takeIncluded(userId: string, friendId: string, max: number): Promise<boolean> {
  return insertedOne(sql`
    INSERT INTO friend_reading_slot (user_id, friend_id, basis)
    SELECT ${userId}, ${friendId}, 'included'
     WHERE (SELECT count(*)::int FROM friend_reading_slot WHERE user_id = ${userId} AND basis = 'included') < ${max}
    ON CONFLICT (user_id, friend_id) DO NOTHING
    RETURNING friend_id`)
}

/** จองแถว "จ่ายด้วย QI" ก่อนเรียก engine หัก — ได้แถว = คำขอนี้เป็นคนจ่ายคนเดียว · ชน = เพื่อนคนนี้เปิดแล้วหรือกำลังจ่ายอยู่
 *  (ผู้เรียกตรวจสถานะใหม่) · a reservation older than PENDING_STALE_MINUTES is taken over: its request is dead, and the
 *  spend is sent with once, so a charge that request did make is handed back rather than taken again. */
export function claimPaid(userId: string, friendId: string): Promise<boolean> {
  return insertedOne(sql`
    INSERT INTO friend_reading_slot (user_id, friend_id, basis, qi)
    VALUES (${userId}, ${friendId}, 'qi', 0)
    ON CONFLICT (user_id, friend_id) DO UPDATE SET created_at = now()
     WHERE friend_reading_slot.basis = 'qi' AND friend_reading_slot.qi = 0
       AND friend_reading_slot.created_at <= now() - make_interval(mins => ${PENDING_STALE_MINUTES}::int)
    RETURNING friend_id`)
}

/** หักสำเร็จ → บันทึกชีที่หักจริง */
export async function settlePaid(userId: string, friendId: string, qi: number): Promise<void> {
  await db.execute(sql`UPDATE friend_reading_slot SET qi = ${qi} WHERE user_id = ${userId} AND friend_id = ${friendId} AND basis = 'qi'`)
}

/** หักไม่สำเร็จ → ปล่อยแถวที่จองไว้ (เฉพาะแถวที่ยังไม่ได้หัก) ให้ครั้งหน้าจ่ายใหม่ได้ */
export async function releasePaid(userId: string, friendId: string): Promise<void> {
  await db.execute(sql`DELETE FROM friend_reading_slot WHERE user_id = ${userId} AND friend_id = ${friendId} AND basis = 'qi' AND qi = 0`)
}

/** ผู้ใช้กับเพื่อน (บัญชีสมาชิก) ชวนกันเข้าแอปหรือไม่ — ทิศไหนก็ได้ ("ฟรีทั้งคู่") */
export async function isInvitePair(userId: string, memberId: string): Promise<boolean> {
  if (!memberId || memberId === userId) return false
  const rows = rowsOf(await db.execute(sql`
    SELECT 1 FROM bazi_referral_redemption
     WHERE (referrer_anon_id = ${userId} AND referee_anon_id = ${memberId})
        OR (referrer_anon_id = ${memberId} AND referee_anon_id = ${userId})
     LIMIT 1`))
  return rows.length > 0
}
