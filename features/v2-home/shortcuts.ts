// features/v2-home/shortcuts.ts — "ฟีเจอร์โปรดของฉัน" บนหน้าหลัก (Home v3 · ประชุม 24 พ.ย. 2569 ข้อ 1). PURE
// Figma "Mumate app V3" · Add Shortcut flow 55755:5168 + favorites 3 สถานะ 55755:6596
//
// • ปักได้ 0–4 อย่าง เฉพาะจากรายการด้านล่าง (ปักจากหน้าฟีเจอร์ไม่ได้ — เจ้าของตัดสิน 2026-11-29)
// • คนใหม่เริ่มที่ช่องว่าง 4 ช่อง (ไม่เติมค่าเริ่มต้นให้) · คนที่เคยบันทึกไว้ได้ของเดิม (key เดิม, ที่เก็บเดิม)
// • รายการ = 7 อย่างตามดีไซน์ ตามลำดับในเฟรม แล้วต่อด้วยทางลัดชุดเดิม (คนที่ปักไว้แล้วไม่เสียของ)
// • ทุก href ต้องเป็นหน้าที่มีอยู่จริงใน pages/v2 · เก็บใน localStorage ของเครื่อง (ยังไม่ซิงก์ข้ามเครื่อง)
export type FavouriteIcon = { src: string } | { emoji: string }
export type Favourite = {
  key: string
  /** ชื่อเต็มในชีตเลือก */
  label: string
  /** ชื่อใต้ไอคอนบนหน้าแรก (ช่อง 64px) */
  short: string
  /** บรรทัดอธิบายในชีต */
  sub: string
  href: string
  icon: FavouriteIcon
  /** พื้นช่องไอคอน */
  tint: string
  /** true = อยู่ในดีไซน์ (7 อย่างแรก) · false = ทางลัดชุดเดิมที่ต่อท้าย */
  design: boolean
}

export const FAVOURITE_SLOTS = 4
/** key เดิมของรอบแรก — คนที่เคยตั้งทางลัดไว้ได้ของเดิมต่อ */
export const FAVOURITE_KEY = 'mumate:home-shortcuts-v1'
export const FAVOURITE_EVENT = 'mumate:home-shortcuts-change'

const FAV = (file: string) => `/images/v2/home/favourites/${file}`

export const FAVOURITE_CATALOG: readonly Favourite[] = [
  // ── 7 อย่างตามเฟรม (ไอคอน export จาก Figma · เบอร์มงคล/แมนิเฟสต์ ดีไซน์ยังไม่มีรูป → ย่อจากภาพฟีเจอร์ที่แอปมีอยู่) ──
  // ไอคอนทุกตัวเป็น webp 160px ในโฟลเดอร์เดียว (~5–12 KB) — ภาพฟีเจอร์ต้นฉบับ ~170–200 KB ต่อรูป หนักเกินสำหรับช่อง 46px
  { key: 'sian', label: 'เสี่ยงเซียมซี', short: 'เสี่ยงเซียมซี', sub: 'เขย่าเซียมซีรับคำทำนาย', href: '/v2/fortune/sage', icon: { src: FAV('siamsi.webp') }, tint: '#FFF3E0', design: true },
  { key: 'love', label: 'ดูดวงคู่', short: 'ดูดวงคู่', sub: 'ความรักและการงาน', href: '/v2/service/compatibility/love', icon: { src: FAV('love.webp') }, tint: '#FFECEE', design: true },
  { key: 'oracle', label: 'ไพ่ออราเคิลเคี้ยงคุง', short: 'ไพ่ออราเคิล', sub: 'เปิดไพ่รับคำแนะนำ', href: '/v2/fortune/oracle', icon: { src: FAV('oracle.webp') }, tint: '#E8F0FF', design: true },
  { key: 'spirit', label: 'ไพ่จิตวิญญาณแดนสวรรค์', short: 'ไพ่จิตวิญญาณ', sub: 'ถามเรื่องที่ค้างในใจ', href: '/v2/fortune/divine', icon: { src: FAV('spirit.webp') }, tint: '#F3ECFF', design: true },
  { key: 'lifecode', label: 'Your Life Code', short: 'Your Life Code', sub: 'หนังสือดวงเฉพาะคุณ', href: '/v2/service/one-book', icon: { src: FAV('lifecode.webp') }, tint: '#E6F4EC', design: true },
  { key: 'phone', label: 'เช็คเบอร์มงคล', short: 'เบอร์มงคล', sub: 'ดูว่าเบอร์ส่งผลยังไง', href: '/v2/service/phone-number', icon: { src: FAV('phone.webp') }, tint: '#E4F1F7', design: true },
  { key: 'manifest', label: 'สมุดแมนิเฟสต์', short: 'แมนิเฟสต์', sub: 'จดสิ่งที่อยากให้เกิด', href: '/v2/service/manifest', icon: { src: FAV('manifest.webp') }, tint: '#FDF3E0', design: true },
  // ── ทางลัดชุดเดิม (รอบแรก PR 980) — ต่อท้าย ไม่อยู่ในดีไซน์ ──
  { key: 'destiny', label: 'ดวงของฉัน', short: 'ดวงของฉัน', sub: 'ดวงพื้นฐานของคุณ', href: '/v2/destiny', icon: { emoji: '🔮' }, tint: '#EEF1FA', design: false },
  { key: 'calendar', label: 'ปฏิทิน', short: 'ปฏิทิน', sub: 'วันดีวันร้ายของคุณ', href: '/v2/calendar', icon: { src: FAV('calendar.webp') }, tint: '#EEF1FA', design: false },
  { key: 'colleague', label: 'ดูดวงเพื่อนร่วมงาน', short: 'เพื่อนร่วมงาน', sub: 'ดวงคู่กับคนที่ทำงาน', href: '/v2/service/compatibility/colleague', icon: { src: FAV('colleague.webp') }, tint: '#ECD9FB', design: false },
  { key: 'shop', label: 'แพ็กเกจ', short: 'แพ็กเกจ', sub: 'สมาชิกและแพ็กเกจ', href: '/v2/shop', icon: { emoji: '🛍️' }, tint: '#EEF1FA', design: false },
  { key: 'qi', label: 'ชี (QI)', short: 'ชี (QI)', sub: 'ยอดชีและภารกิจ', href: '/v2/qi', icon: { src: FAV('qi.webp') }, tint: '#FFF6E0', design: false },
  { key: 'referral', label: 'ชวนเพื่อน', short: 'ชวนเพื่อน', sub: 'ชวนเพื่อนรับชี', href: '/v2/qi/referral', icon: { emoji: '🎁' }, tint: '#EEF1FA', design: false },
  { key: 'service', label: 'ฟีเจอร์ทั้งหมด', short: 'ฟีเจอร์ทั้งหมด', sub: 'ดูบริการทั้งหมด', href: '/v2/service', icon: { emoji: '✦' }, tint: '#EEF1FA', design: false },
  { key: 'account', label: 'โปรไฟล์', short: 'โปรไฟล์', sub: 'ข้อมูลของฉัน', href: '/v2/account', icon: { emoji: '👤' }, tint: '#EEF1FA', design: false },
]

const BY_KEY = new Map(FAVOURITE_CATALOG.map((s) => [s.key, s]))
export function favouriteByKey(key: string): Favourite | null {
  return BY_KEY.get(key) ?? null
}

/** สิ่งที่อ่านมาจาก storage → key ที่ใช้ได้จริง 0–4 ตัว ตามลำดับเดิม:
 *  ค่าว่าง/พัง/ไม่ใช่ array → [] (คนใหม่เห็นช่องว่าง) · key ที่ไม่มีในรายการ (ถูกถอดออก) และ key ซ้ำ → ตัดทิ้ง
 *  · เกิน 4 → ตัดเหลือ 4 · ไม่เติมค่าเริ่มต้นให้ */
export function parseFavourites(raw: string | null | undefined): string[] {
  let input: unknown = null
  try {
    input = raw ? JSON.parse(raw) : null
  } catch {
    input = null
  }
  const wanted = Array.isArray(input) ? input.filter((x): x is string => typeof x === 'string') : []
  const out: string[] = []
  for (const k of wanted) {
    if (out.length >= FAVOURITE_SLOTS) break
    if (BY_KEY.has(k) && !out.includes(k)) out.push(k)
  }
  return out
}

/** กด + ปัก / ปักแล้ว ในชีต: ปักแล้ว → เอาออก · ยังไม่ปักและยังไม่ครบ → ต่อท้าย · ครบ 4 → ไม่เปลี่ยน PURE */
export function togglePin(keys: readonly string[], key: string): string[] {
  if (keys.includes(key)) return keys.filter((k) => k !== key)
  if (keys.length >= FAVOURITE_SLOTS || !BY_KEY.has(key)) return [...keys]
  return [...keys, key]
}

/** ย้ายช่องจากการลาก: เอา key ที่ from ไปวางที่ to แล้วตัวอื่นเลื่อนหลบ PURE */
export function moveFavourite(keys: readonly string[], from: number, to: number): string[] {
  if (from === to || from < 0 || to < 0 || from >= keys.length || to >= keys.length) return [...keys]
  const next = [...keys]
  const [k] = next.splice(from, 1)
  next.splice(to, 0, k)
  return next
}

export function sameFavourites(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((k, i) => k === b[i])
}
