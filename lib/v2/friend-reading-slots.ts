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

export async function friendUnlockState(userId: string, friendId: string): Promise<{ unlocked: boolean; includedUsed: number }> {
  let rows: Record<string, unknown>[]
  try {
    rows = rowsOf(await db.execute(sql`SELECT friend_id, basis FROM friend_reading_slot WHERE user_id = ${userId}`))
  } catch {
    throw new FriendSlotStoreUnavailable()
  }
  return {
    unlocked: rows.some((r) => String(r.friend_id ?? '') === friendId),
    includedUsed: rows.filter((r) => String(r.basis ?? '') === 'included').length,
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

/** จองแถว "จ่ายด้วย QI" ก่อนเรียก engine หัก — ได้แถว = คำขอนี้เป็นคนจ่ายคนเดียว · ชน = เพื่อนคนนี้เปิดแล้ว (ไม่หักซ้ำ) */
export function claimPaid(userId: string, friendId: string): Promise<boolean> {
  return insertedOne(sql`
    INSERT INTO friend_reading_slot (user_id, friend_id, basis, qi)
    VALUES (${userId}, ${friendId}, 'qi', 0)
    ON CONFLICT (user_id, friend_id) DO NOTHING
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
