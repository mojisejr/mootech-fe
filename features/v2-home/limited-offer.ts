// features/v2-home/limited-offer.ts — ข้อมูล "โปรช่วงเวลา" สำหรับป๊อปอัปหน้าแรก (Home v3 รอบแรก · ประชุม 24 พ.ย. 2569 ข้อ 1). PURE
// ราคาทุกบาทมาจาก priceFor (ตัวคิดเดียวกับหน้า checkout) ผ่าน BFF /api/v2/limited-offer — จอไม่เคยคิดราคาเอง
// และไม่มีชื่อโค้ดส่วนลดอยู่ใน repository: เจ้าของตั้งผ่าน env (LIMITED_OFFER_PACKAGE + LIMITED_OFFER_CODE) ไม่ตั้ง = ไม่มีโปร
import { parseTierCode, type TierCode } from '@/lib/v2/tier'

export const LIMITED_OFFER_HREF = '/api/v2/limited-offer'

export type LimitedOffer = {
  packageCode: string
  /** the level the package gives; null = not told (an older cached answer) */
  tier: TierCode | null
  name: string
  period: string
  listBaht: number
  priceBaht: number
  percentOff: number
  /** ISO ของเวลาสิ้นสุดโค้ด (null = โค้ดไม่กำหนดวันหมด → ไม่โชว์นาฬิกา) */
  endsAt: string | null
  href: string
  /** set only for the renewal offer (lib/v2/renewal-offer): the yearly package of the level the member holds */
  renewal?: RenewalPart
}

export type RenewalPart = {
  /** false until the pop-up has been shown to the member: their clock has not started, so there is no endsAt yet */
  started: boolean
  /** days left on the package that is ending (0 = it ends today) */
  daysLeft: number
  /** the monthly package of the same level, at its normal price */
  monthlyBaht: number
  monthlyHref: string
  /** the yearly package at its normal price, for after the clock has run out */
  listHref: string
}

const v2Href = (v: unknown): v is string => typeof v === 'string' && v.startsWith('/v2/')
/** a renewal part that is whole, or undefined: half of one is treated as no renewal part */
function parseRenewal(v: unknown): RenewalPart | undefined {
  if (!v || typeof v !== 'object') return undefined
  const r = v as Record<string, unknown>
  if (typeof r.started !== 'boolean' || typeof r.daysLeft !== 'number' || !(r.daysLeft >= 0)) return undefined
  if (typeof r.monthlyBaht !== 'number' || !(r.monthlyBaht > 0) || !v2Href(r.monthlyHref) || !v2Href(r.listHref)) return undefined
  return { started: r.started, daysLeft: Math.floor(r.daysLeft), monthlyBaht: r.monthlyBaht, monthlyHref: r.monthlyHref, listHref: r.listHref }
}

const PKG_RE = /^[A-Z0-9_]{3,40}$/
const CODE_RE = /^[A-Za-z0-9_-]{3,40}$/

/** env ครบและรูปแบบถูกเท่านั้นที่เปิดโปร — ค่าว่าง/เพี้ยน = ปิด */
export function limitedOfferConfig(pkg: unknown, code: unknown): { pkg: string; code: string } | null {
  const p = typeof pkg === 'string' ? pkg.trim() : ''
  const c = typeof code === 'string' ? code.trim() : ''
  return PKG_RE.test(p) && CODE_RE.test(c) ? { pkg: p, code: c } : null
}

const PERIOD: Record<string, string> = { '1M': 'รายเดือน', '1Y': 'รายปี' }
const TIER_NAME: Record<string, string> = { PRO: 'Mumate Pro', PLUS: 'Mumate+' }

type Priced = { tierCode: string; expire: string; listSatang: number; discountSatang: number; amountSatang: number; code: { endsAt?: unknown } | null }

/** The code's end as ISO text, or null. priceFor hands over the database row, whose end is a Date: reading only
 *  text dropped it, so the popup never showed its countdown (found on staging, slice 31). */
function endIso(v: unknown): string | null {
  const t = v instanceof Date ? v.getTime() : typeof v === 'string' ? Date.parse(v) : NaN
  return Number.isFinite(t) ? new Date(t).toISOString() : null
}

/** ผลจาก priceFor → ข้อเสนอ หรือ null เมื่อไม่ใช่ข้อเสนอจริง (ไม่มีส่วนลด / ราคาเพี้ยน / ไม่ใช่แพ็กสมาชิก) */
export function limitedOfferFrom(p: Priced, pkg: string, code: string): LimitedOffer | null {
  const list = p.listSatang / 100
  const price = p.amountSatang / 100
  const name = TIER_NAME[p.tierCode]
  if (!name || !(list > 0) || !(price > 0) || !(price < list)) return null
  const endsAt = endIso(p.code?.endsAt)
  const q = new URLSearchParams({ package_code: pkg, code })
  return {
    packageCode: pkg,
    tier: parseTierCode(p.tierCode),
    name,
    period: PERIOD[p.expire] ?? '',
    listBaht: Math.round(list),
    priceBaht: Math.round(price),
    percentOff: Math.round((1 - price / list) * 100),
    endsAt,
    href: `/v2/shop/checkout?${q.toString()}`,
  }
}

/** ฝั่ง client: ตรวจร่างที่ BFF ตอบ — อะไรไม่ครบ/เพี้ยน = ไม่มีโปร (ไม่ปั้นราคาจากค่าครึ่ง ๆ กลาง ๆ) */
export function parseOffer(j: unknown): LimitedOffer | null {
  if (!j || typeof j !== 'object') return null
  const o = j as Record<string, unknown>
  if (!o.offer || typeof o.offer !== 'object') return null
  const f = o.offer as Record<string, unknown>
  const endsAt = typeof f.endsAt === 'string' && Number.isFinite(Date.parse(f.endsAt)) ? f.endsAt : null
  if (typeof f.packageCode !== 'string' || typeof f.name !== 'string' || typeof f.href !== 'string' || !f.href.startsWith('/v2/')) return null
  if (typeof f.listBaht !== 'number' || typeof f.priceBaht !== 'number' || !(f.priceBaht > 0) || !(f.priceBaht < f.listBaht)) return null
  return {
    packageCode: f.packageCode,
    tier: typeof f.tier === 'string' ? parseTierCode(f.tier) : null,
    name: f.name,
    period: typeof f.period === 'string' ? f.period : '',
    listBaht: f.listBaht,
    priceBaht: f.priceBaht,
    percentOff: typeof f.percentOff === 'number' ? f.percentOff : Math.round((1 - f.priceBaht / f.listBaht) * 100),
    endsAt,
    href: f.href,
    ...(parseRenewal(f.renewal) ? { renewal: parseRenewal(f.renewal) } : {}),
  }
}

/** เวลาที่เหลือ → "HH:MM:SS" · เกิน 1 วัน → "N วัน HH:MM:SS" · หมดแล้ว/ค่าเพี้ยน → '' */
export function formatCountdown(msLeft: number): string {
  if (!Number.isFinite(msLeft) || msLeft <= 0) return ''
  const total = Math.floor(msLeft / 1000)
  const days = Math.floor(total / 86400)
  const h = String(Math.floor((total % 86400) / 3600)).padStart(2, '0')
  const m = String(Math.floor((total % 3600) / 60)).padStart(2, '0')
  const s = String(total % 60).padStart(2, '0')
  return `${days > 0 ? `${days} วัน ` : ''}${h}:${m}:${s}`
}
