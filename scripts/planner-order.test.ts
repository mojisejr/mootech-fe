// MU MY PLAN 2027 — สิ่งที่ผิดแล้วลูกค้าเสียเงินหรือได้เล่มผิด: ราคา 3 ที่ต้องตรงกัน · ฟอร์มต้องไม่ปล่อยข้อมูลผิดผ่าน · โค้ดต้องไม่เดาได้
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { OPEN_THEMES, PLANNER_PACKS, PLANNER_PACK_CODES, packCodeFromId } from '@/lib/planner/config'
import { validateForm } from '@/lib/planner/order-rules'
import { newMemberCode } from '@/lib/planner/repo'
import { buildEmail } from '@/lib/planner/email'
import type { PlannerOrder } from '@/lib/planner/repo'
import { myBookRow, parseMyBooks } from '@/lib/planner/my-books'

const sql = readFileSync('lib/db/0048_planner_order.sql', 'utf8')
const page = readFileSync('public/planner/index.html', 'utf8')
const good = { packageCode: 'PLANNER_2027', theme: 1, coverName: ' คุณ  มูมู่ ', deliveryEmail: ' a@b.co ', birthDate: '1990-05-17', birthTime: '08:30', birthTimeUnknown: false, sexAtBirth: 'female' }
const missing = (p: object, today = '2026-12-16') => { const r = validateForm({ ...good, ...p }, today); return r.ok ? [] : r.missing }

describe('ราคาแพ็ก', () => {
  it.each(PLANNER_PACK_CODES)('%s ตรงกันทั้งโค้ด ฐานข้อมูล และหน้าขาย', (code) => {
    const p = PLANNER_PACKS[code]
    expect(new RegExp(`'${code}',[^\\n]*\\b${p.baht}::double precision`).test(sql)).toBe(true)
    expect(page).toContain(`{id:"${p.id}",u:"/planner/order?pack=${p.id}",`)
    expect(page).toContain(`w:${p.fullBaht},n:${p.baht},`)
    expect(packCodeFromId(p.id)).toBe(code)
  })
  it('แพ็กใหม่ยังไม่เปิดขายหลังรัน migration', () => expect(sql.match(/'BOOK', false\)/g)).toHaveLength(3))
})

describe('ฟอร์มสั่ง', () => {
  it('ผ่านและเก็บชื่อกับอีเมลแบบตัดช่องว่าง', () => {
    const r = validateForm(good, '2026-12-16')
    expect(r.ok && [r.value.coverName, r.value.deliveryEmail, r.value.birthTime]).toEqual(['คุณ มูมู่', 'a@b.co', '08:30'])
  })
  it('ไม่ทราบเวลาเกิดทิ้งเวลาที่เคยกรอกไว้', () => {
    const r = validateForm({ ...good, birthTimeUnknown: true }, '2026-12-16')
    expect(r.ok && r.value.birthTime).toBeNull()
  })
  it('กันวันที่ไม่มีจริง อนาคต และปี พ.ศ.', () => {
    for (const birthDate of ['1991-02-31', '2026-12-17', '2533-05-17', '']) expect(missing({ birthDate })).toEqual(['วันเกิด'])
  })
  it('กันธีมที่ยังไม่เปิด ชื่อยาวเกิน อีเมลผิด และเวลาว่าง', () => {
    expect(missing({ theme: [1, 2, 3].find((t) => !(OPEN_THEMES as readonly number[]).includes(t)) })).toEqual(['ธีมปก'])
    expect(missing({ coverName: 'ก'.repeat(23) })).toEqual(['ชื่อบนปก'])
    expect(missing({ deliveryEmail: 'a@b' })).toEqual(['อีเมล'])
    expect(missing({ birthTime: '' })).toEqual(['เวลาเกิด'])
  })
})

it('โค้ดสมาชิกไม่ซ้ำ และไม่มีตัวที่อ่านสับสน', () => {
  const codes = Array.from({ length: 500 }, () => newMemberCode('pro', 365))
  expect(new Set(codes).size).toBe(500)
  for (const c of codes) expect(c).toMatch(/^PLNPRO1Y-[A-HJKMNP-Z2-9]{8}$/)
})

it('อีเมลมีลิงก์โหลด สติกเกอร์ โค้ด และไม่ปล่อย HTML จากชื่อลูกค้า', () => {
  const m = buildEmail({ packageCode: 'PLANNER_2027_PRO', coverName: 'a<b>&"', token: 'TOK' } as PlannerOrder, 'CODE-1', 'https://x.test')
  for (const s of ['https://x.test/api/v2/planner/download?t=TOK', 'drive.google.com', 'CODE-1']) { expect(m.html).toContain(s); expect(m.text).toContain(s) }
  expect(m.html).not.toContain('<b>&"')
})

// "Planner ของฉัน" ในโปรไฟล์ — ทางกลับมาโหลดเล่มโดยไม่ต้องมีอีเมล
it('เล่มที่เสร็จแล้วในโปรไฟล์ลิงก์ไปโหลดตรง เล่มที่ยังไม่เสร็จพาไปหน้าความคืบหน้า', () => {
  const b = { token: 'TOK', coverName: 'คุณพล', theme: 2, progress: 40 }
  const ready = myBookRow({ ...b, status: 'READY' })
  expect(ready).toMatchObject({ href: '/api/v2/planner/download?t=TOK', action: 'ดาวน์โหลด', ready: true })
  expect(ready.title).toContain('คุณพล')
  for (const status of ['NEW', 'BUILDING', 'FAILED'] as const) expect(myBookRow({ ...b, status })).toMatchObject({ href: '/planner/o/TOK', action: 'ดูสถานะ', ready: false })
  expect(myBookRow({ ...b, status: 'BUILDING' }).detail).toContain('40%')
})
it('คำตอบที่รูปร่างผิดหรือ API ล้ม = ไม่มีเล่ม (การ์ดไม่ขึ้น ไม่พังทั้งหน้าโปรไฟล์)', () => {
  for (const bad of [null, undefined, {}, { books: 'x' }, { error: 'unauthorized' }, { books: [null, { token: 1 }, { token: 'T', coverName: 'a', theme: 1, status: 'PAID' }] }]) expect(parseMyBooks(bad)).toEqual([])
  expect(parseMyBooks({ books: [{ token: 'T', coverName: 'a', theme: 1, status: 'READY', progress: '100', birthDate: '1990-01-01' }] })).toEqual([{ token: 'T', coverName: 'a', theme: 1, status: 'READY', progress: 100 }])
})
