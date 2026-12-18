// lib/planner/order-rules.ts — PURE: ตรวจฟอร์มสั่ง Planner. ใช้ทั้งหน้าฟอร์ม (บอกว่ายังขาดช่องไหน) และ API (ตัวตัดสินจริง).
import { COVER_NAME_MAX, OPEN_THEMES, isPlannerPack, type PlannerPackCode, type PlannerTheme } from './config'

export type PlannerForm = {
  packageCode: string
  theme: number
  coverName: string
  deliveryEmail: string
  birthDate: string // YYYY-MM-DD (ค.ศ.)
  birthTime: string // HH:mm หรือ ''
  birthTimeUnknown: boolean
  sexAtBirth: string // male | female
}
export type ValidPlannerForm = {
  packageCode: PlannerPackCode
  theme: PlannerTheme
  coverName: string
  deliveryEmail: string
  birthDate: string
  birthTime: string | null
  sexAtBirth: 'male' | 'female'
}

const EMAIL_RE = /^[^\s@<>"',;:()]+@[^\s@<>"',;:()]+\.[^\s@<>"',;:().]{2,}$/

function validDate(s: string, today: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s)
  if (!m) return false
  const d = new Date(`${s}T00:00:00Z`)
  // 2026-02-30 → JS เลื่อนเป็นมีนาคม จึงต้องเทียบกลับ
  if (Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== s) return false
  return s >= '1920-01-01' && s <= today
}

/** ช่องที่ยังขาด/ผิด เรียงตามลำดับบนหน้า — ว่าง = พร้อม */
export function missingFields(f: PlannerForm, today: string): string[] {
  const out: string[] = []
  if (!isPlannerPack(f.packageCode)) out.push('แพ็ก')
  if (!(OPEN_THEMES as readonly number[]).includes(f.theme)) out.push('ธีมปก')
  const name = cleanName(f.coverName)
  if (!name || Array.from(name).length > COVER_NAME_MAX) out.push('ชื่อบนปก')
  const email = f.deliveryEmail.trim()
  if (email.length > 254 || !EMAIL_RE.test(email)) out.push('อีเมล')
  if (!validDate(f.birthDate, today)) out.push('วันเกิด')
  if (!f.birthTimeUnknown && !/^([01]\d|2[0-3]):[0-5]\d$/.test(f.birthTime)) out.push('เวลาเกิด')
  if (f.sexAtBirth !== 'male' && f.sexAtBirth !== 'female') out.push('เพศกำเนิด')
  return out
}

/** ตัดอักขระควบคุมและช่องว่างซ้อน — ชื่อนี้ถูกพิมพ์บนปก และส่งเป็น argument ให้ตัวสร้างเล่ม */
export function cleanName(s: string): string {
  return s.replace(/[\u0000-\u001f\u007f\u200b-\u200f\u2028-\u202e<>]/g, '').replace(/\s+/g, ' ').trim()
}

export function validateForm(body: Record<string, unknown>, today: string): { ok: true; value: ValidPlannerForm } | { ok: false; missing: string[] } {
  const s = (v: unknown) => (typeof v === 'string' ? v : '')
  const f: PlannerForm = {
    packageCode: s(body.packageCode), theme: Number(body.theme), coverName: s(body.coverName), deliveryEmail: s(body.deliveryEmail),
    birthDate: s(body.birthDate), birthTime: s(body.birthTime), birthTimeUnknown: body.birthTimeUnknown === true, sexAtBirth: s(body.sexAtBirth),
  }
  const missing = missingFields(f, today)
  if (missing.length) return { ok: false, missing }
  return {
    ok: true,
    value: {
      packageCode: f.packageCode as PlannerPackCode, theme: f.theme as PlannerTheme, coverName: cleanName(f.coverName),
      deliveryEmail: f.deliveryEmail.trim(), birthDate: f.birthDate, birthTime: f.birthTimeUnknown ? null : f.birthTime,
      sexAtBirth: f.sexAtBirth as 'male' | 'female',
    },
  }
}

export function bkkToday(now: Date = new Date()): string {
  return new Date(now.getTime() + 7 * 3600_000).toISOString().slice(0, 10)
}
