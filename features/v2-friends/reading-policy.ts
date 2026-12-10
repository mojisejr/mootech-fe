// features/v2-friends/reading-policy.ts — กติกา "ดูดวงเพื่อน" (ประชุม 24 พ.ย. ข้อ 2). PURE: ไม่มี DB/fetch.
//
// เจ้าของตัดสิน 2026-12-02 (home v3 slice 20, แทนกติกา 2026-11-27 ที่ Pro ฟรี 10 คนแล้วคนอื่นจ่ายทุกครั้ง):
//   · 30 QI "ครั้งเดียวต่อเพื่อน 1 คน" — เปิดแล้วดูเพื่อนคนนั้นซ้ำได้ฟรีตลอด
//   · สิทธิ์ดูฟรีตามแพ็กเกจ: Free 0 คน · Plus 3 คน · Pro 10 คน
//   · เพื่อนที่สมัครผ่านลิงก์ชวน (คู่โค้ดชวนใน bazi_referral_redemption — ทิศไหนก็ได้) ดูกันฟรีทั้งคู่ และไม่นับสิทธิ์
// เพื่อนที่เปิดแล้ว (ด้วยสิทธิ์ฟรีหรือด้วย QI) อยู่ในตาราง friend_reading_slot (0041) — เปิดแล้วเปิดเลย แม้แพ็กเกจหมดอายุทีหลัง
// แก้ค่าตรงนี้ที่เดียว (route + จออ่านจากไฟล์นี้ทั้งคู่)
export const FRIEND_READING_CODE = 'friend_reading' // ต้องตรงกับ QI_SPEND_LINES ฝั่ง engine
export const FRIEND_READING_QI = 30
export const FRIEND_ALLOWANCE = { FREE: 0, PLUS: 3, PRO: 10 } as const

export type AllowanceTier = keyof typeof FRIEND_ALLOWANCE

/** referral = คู่ชวนกันเข้าแอป (ฟรี ไม่นับ) · unlocked = เคยเปิดเพื่อนคนนี้แล้ว (ฟรี) · included = ครั้งนี้ใช้สิทธิ์ฟรีของแพ็กเกจ ·
 *  qi = จ่าย 30 QI ครั้งเดียวแล้วเปิดเพื่อนคนนี้ถาวร */
export type ReadingBasis = 'referral' | 'unlocked' | 'included' | 'qi'

/** แพ็กเกจที่ใช้คิดสิทธิ์ — ต้องเป็นสมาชิกที่จ่ายแล้วจริง (isPaid === true) ถึงได้สิทธิ์ของ tier นั้น
 *  อ่านไม่ได้/ไม่รู้จัก tier → FREE (ผู้ใช้เห็นราคาและกดยืนยันก่อนเสมอ จึงไม่มีการหักโดยไม่รู้ตัว) */
export function allowanceTier(m: { isPaid?: boolean | null; tier?: string | null } | null | undefined): AllowanceTier {
  if (m?.isPaid !== true) return 'FREE'
  return m.tier === 'PRO' ? 'PRO' : m.tier === 'PLUS' ? 'PLUS' : 'FREE'
}

export type ReadingPlanInput = {
  tier: AllowanceTier
  /** จำนวนเพื่อนที่เปิดด้วยสิทธิ์ฟรีของแพ็กเกจไปแล้ว (แถว basis = included) */
  includedUsed: number
  /** เพื่อนคนนี้เปิดแล้ว (มีแถวใน friend_reading_slot) */
  unlocked: boolean
  /** เพื่อนคนนี้กับผู้ใช้ชวนกันเข้าแอป */
  referral: boolean
}

export type ReadingPlan = {
  basis: ReadingBasis
  /** ชีที่ต้องจ่ายสำหรับการดู "ครั้งนี้" */
  priceQi: number
  /** สิทธิ์ฟรีที่ใช้ไปหลังการดูครั้งนี้ */
  includedUsedAfter: number
}

export function friendReadingPlan(input: ReadingPlanInput): ReadingPlan {
  const used = Number.isFinite(input.includedUsed) ? Math.max(0, Math.floor(input.includedUsed)) : 0
  const max = FRIEND_ALLOWANCE[input.tier] ?? 0
  if (input.referral) return { basis: 'referral', priceQi: 0, includedUsedAfter: used }
  if (input.unlocked) return { basis: 'unlocked', priceQi: 0, includedUsedAfter: used }
  if (used < max) return { basis: 'included', priceQi: 0, includedUsedAfter: used + 1 }
  return { basis: 'qi', priceQi: FRIEND_READING_QI, includedUsedAfter: used }
}

/** สวิตช์เปิดฟีเจอร์ (env FRIEND_READING_ENABLED) — ปิดเป็นค่าตั้งต้น: production ไม่ตั้งค่า = ปิดจนกว่าจะปล่อย (slice 13)
 *  เปิดเฉพาะค่าที่ตั้งใจจริง (on/true/1/yes) — พิมพ์ผิดแล้วต้องปิด ไม่ใช่เผลอเปิดของที่คิดเงิน */
const ON_VALUES = new Set(['on', 'true', '1', 'yes'])
/** slice 30: ใส่ user_id คั่นด้วยจุลภาคแทน = เปิดเฉพาะสมาชิกเหล่านั้น (ใช้ตรวจบน production ก่อนเปิดให้ทุกคน) */
export function friendReadingEnabled(raw: string | undefined, memberId = ''): boolean {
  if (raw === undefined) return false
  if (ON_VALUES.has(raw.trim().toLowerCase())) return true
  return memberId !== '' && raw.split(',').some((id) => id.trim() === memberId)
}
