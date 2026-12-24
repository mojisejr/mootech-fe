// lib/planner/config.ts — MU MY PLAN 2027 (gafiw 2026-12-16): แพ็ก ธีม และค่าคงที่ของหน้าขาย/คำสั่งซื้อ.
// PURE — ใช้ได้ทั้ง client, server และ scripts/build-planner-sales.ts.
// ราคาจริงที่เก็บเงินมาจาก payment_package (แก้ที่ /ops); ตัวเลขตรงนี้ใช้แสดงบนหน้าขายเท่านั้น
// และ scripts/planner-order.test.ts คุมให้ตรงกับ migration 0048.

export const PLANNER_YEAR = 2027

/** Official Mumate LINE OA, shown as an ID and opened without sending order details. */
export const PLANNER_SUPPORT_LINE_ID = '@mumate.co'
export const PLANNER_SUPPORT_LINE_URL = 'https://line.me/R/ti/p/%40mumate.co'

export const PLANNER_PACKS = {
  PLANNER_2027: {
    id: 'planner', badge: 'PLANNER', title: 'MU MY PLAN 2027',
    detail: 'Planner PDF ทำจากดวงของคุณ แถม Mumate Plus 1 เดือน',
    fullBaht: 990, baht: 790, member: { sku: 'plus', days: 30, label: 'Mumate Plus 1 เดือน' },
  },
  PLANNER_2027_PLUS: {
    id: 'planner-plus', badge: 'PLUS', title: 'MU MY PLAN 2027 + Mumate Plus รายปี',
    detail: 'Planner PDF ทำจากดวงของคุณ และ Mumate Plus 1 ปี',
    fullBaht: 1780, baht: 1150, member: { sku: 'plus', days: 365, label: 'Mumate Plus 1 ปี' },
  },
  PLANNER_2027_PRO: {
    id: 'planner-pro', badge: 'PRO', title: 'MU MY PLAN 2027 + Mumate Pro รายปี',
    detail: 'Planner PDF ทำจากดวงของคุณ และ Mumate Pro 1 ปี',
    fullBaht: 2580, baht: 1750, member: { sku: 'pro', days: 365, label: 'Mumate Pro 1 ปี' },
  },
} as const
export type PlannerPackCode = keyof typeof PLANNER_PACKS
export const PLANNER_PACK_CODES = Object.keys(PLANNER_PACKS) as PlannerPackCode[]

export function isPlannerPack(code: string): code is PlannerPackCode {
  return Object.prototype.hasOwnProperty.call(PLANNER_PACKS, code)
}
/** 'planner-plus' (ลิงก์จากหน้าขาย) → 'PLANNER_2027_PLUS' */
export function packCodeFromId(id: string): PlannerPackCode | null {
  return PLANNER_PACK_CODES.find((c) => PLANNER_PACKS[c].id === id) ?? null
}

export const PLANNER_THEMES = {
  1: { name: 'ธีม 1', detail: 'ท้องฟ้าพาสเทล ม่วง ฟ้า ชมพู', cover: '/images/planner/cover-1.webp' },
  2: { name: 'ธีม 2', detail: 'กระดาษขาวครีม เนินเขาสีชมพูส้ม', cover: '/images/planner/cover-2.webp' },
} as const
export type PlannerTheme = keyof typeof PLANNER_THEMES

/**
 * 🔴 ธีมที่ตัวสร้างเล่ม (planner-canva) ทำได้จริงแล้วเท่านั้น — เปิดธีมที่ยังไม่มีแม่แบบ = ลูกค้าจ่ายแล้วได้เล่มคนละธีม.
 * ธีม 2 (สีสบายตา) มีแม่แบบตั้งแต่ planner-canva d9b3d8b: เครื่องที่รัน worker ต้องใช้โค้ดรุ่นนั้นขึ้นไป.
 * เปลี่ยนค่านี้แล้วต้องรัน scripts/build-planner-sales.ts ใหม่ (หน้าขายล็อกธีมที่ปิดไว้).
 */
export const OPEN_THEMES: readonly PlannerTheme[] = [1, 2]

export const COVER_NAME_MAX = 22
/** สติกเกอร์แถม — โฟลเดอร์ของ gafiw (ดูได้ทุกคนที่มีลิงก์) */
export const STICKER_URL = 'https://drive.google.com/drive/folders/1-PlYIwqvmB4K9TG-85_N2BdkW22XUmUb'
/** วันสุดท้ายที่แลกโค้ดสมาชิกได้ */
export const MEMBER_CODE_ENDS_AT = '2027-12-31T16:59:59Z'
