// MU MY PLAN 2027 — สิ่งที่ผิดแล้วลูกค้าเสียเงินหรือได้เล่มผิด: ราคา 3 ที่ต้องตรงกัน · ฟอร์มต้องไม่ปล่อยข้อมูลผิดผ่าน · โค้ดต้องไม่เดาได้
import { readFileSync } from 'node:fs'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { OPEN_THEMES, PLANNER_PACKS, PLANNER_PACK_CODES, packCodeFromId } from '@/lib/planner/config'
import { validateForm } from '@/lib/planner/order-rules'
import { newMemberCode } from '@/lib/planner/repo'
import { buildEmail, sendPlannerEmail } from '@/lib/planner/email'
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

// ต่อสองฝั่งเข้าด้วยกัน: เว็บ → สคริปต์ Apps Script ตัวจริง (แทนแค่บริการของ Google)
describe('ส่งเมลผ่าน Gmail ของทีม', () => {
  const order = { id: 'o1', packageCode: 'PLANNER_2027_PRO', coverName: 'มูมู่', token: 'TOK', deliveryEmail: 'a@b.co' } as PlannerOrder
  const sent = vi.fn()
  const gs = (secret: string | null) => new Function('PropertiesService', 'MailApp', 'ContentService', `${readFileSync('scripts/planner-mail.gs', 'utf8')}; return doPost`)(
    { getScriptProperties: () => ({ getProperty: () => secret }) }, { sendEmail: sent },
    { MimeType: { JSON: 'json' }, createTextOutput: (t: string) => ({ setMimeType: () => t }) },
  ) as (e: { postData: { contents: string } }) => string
  const wire = (secret: string | null) => vi.stubGlobal('fetch', async (_: string, i: { body: string }) => new Response(gs(secret)({ postData: { contents: i.body } })))
  beforeEach(() => { sent.mockReset(); vi.stubEnv('PLANNER_MAIL_URL', 'https://mail.test'); vi.stubEnv('PLANNER_MAIL_SECRET', 's3'); vi.spyOn(console, 'error').mockImplementation(() => {}) })
  afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

  it('รหัสตรง → ส่งถึงลูกค้า พร้อมลิงก์โหลดและโค้ด', async () => {
    wire('s3')
    expect(await sendPlannerEmail(order, 'CODE-1')).toBe(true)
    const [to, subject, text, opt] = sent.mock.calls[0]
    expect([to, subject.length > 0, opt.name]).toEqual(['a@b.co', true, 'MuMate'])
    for (const s of ['/api/v2/planner/download?t=TOK', 'CODE-1']) { expect(text).toContain(s); expect(opt.htmlBody).toContain(s) }
  })
  it('รหัสผิด · ยังไม่ setup · หลายผู้รับ · Gmail ล้ม · ตอบเป็นหน้า HTML · ไม่ได้ตั้งค่า → false ไม่ throw', async () => {
    wire('other'); expect(await sendPlannerEmail(order, 'C')).toBe(false)
    wire(null); expect(await sendPlannerEmail(order, 'C')).toBe(false)
    wire('s3'); expect(await sendPlannerEmail({ ...order, deliveryEmail: 'a@b.co,c@d.co' }, 'C')).toBe(false)
    expect(sent).not.toHaveBeenCalled()
    sent.mockImplementation(() => { throw new Error('quota') }); expect(await sendPlannerEmail(order, 'C')).toBe(false)
    vi.stubGlobal('fetch', async () => new Response('<html>')); expect(await sendPlannerEmail(order, 'C')).toBe(false)
    vi.stubEnv('PLANNER_MAIL_URL', ''); expect(await sendPlannerEmail(order, 'C')).toBe(false)
  })
})

// "Planner ของฉัน" ในโปรไฟล์ — ทางกลับมาโหลดเล่มโดยไม่ต้องมีอีเมล
it('เล่มที่เสร็จแล้วในโปรไฟล์ลิงก์ไปโหลดตรง เล่มที่ยังไม่เสร็จพาไปหน้าความคืบหน้า', () => {
  const b = { token: 'TOK', coverName: 'คุณพล', theme: 2, progress: 40 }
  const ready = myBookRow({ ...b, status: 'READY' })
  expect(ready).toMatchObject({ href: '/planner/o/TOK', action: 'ดูเล่ม', ready: true })
  expect(ready.title).toContain('คุณพล')
  for (const status of ['NEW', 'BUILDING', 'FAILED'] as const) expect(myBookRow({ ...b, status })).toMatchObject({ href: '/planner/o/TOK', action: 'ดูสถานะ', ready: false })
  expect(myBookRow({ ...b, status: 'BUILDING' }).detail).toContain('40%')
})
it('คำตอบที่รูปร่างผิดหรือ API ล้ม = ไม่มีเล่ม (การ์ดไม่ขึ้น ไม่พังทั้งหน้าโปรไฟล์)', () => {
  for (const bad of [null, undefined, {}, { books: 'x' }, { error: 'unauthorized' }, { books: [null, { token: 1 }, { token: 'T', coverName: 'a', theme: 1, status: 'PAID' }] }]) expect(parseMyBooks(bad)).toEqual([])
  expect(parseMyBooks({ books: [{ token: 'T', coverName: 'a', theme: 1, status: 'READY', progress: '100', birthDate: '1990-01-01' }] })).toEqual([{ token: 'T', coverName: 'a', theme: 1, status: 'READY', progress: 100 }])
})

it('หน้าเว็บไม่สัญญาส่งไฟล์ทางอีเมลหรือรับประกันเวลาสร้าง', () => {
  expect(page).toContain('href="/planner/my"')
  expect(page).not.toMatch(/ส่งถึงอีเมล|รับ PDF ทางอีเมล|1 ชั่วโมง/)
})

it('QR local encoder round-trips exact private receipt URL without network', async()=>{
 const {default:qr}=await import('qrcode')
 const {default:jsQR}=await import('jsqr')
 const {PNG}=await import('pngjs')
 const url='https://example.test/planner/o/'+'S'.repeat(32)
 const png=PNG.sync.read(await qr.toBuffer(url,{width:220,margin:4,errorCorrectionLevel:'M'}))
 expect(jsQR(new Uint8ClampedArray(png.data),png.width,png.height)?.data).toBe(url)
})

it('receipt login handoff encrypts bearer and rejects tampered/expired cookie', async()=>{
 const {sealHandoff,openHandoff}=await import('@/lib/planner/handoff')
 const t='S'.repeat(32),now=Date.now(),v={t,action:'save' as const,exp:now+1000}
 const sealed=sealHandoff(v,'test')
 expect(sealed).not.toContain(t)
 expect(openHandoff(sealed,'test',now)).toEqual(v)
 expect(openHandoff(sealed,'wrong',now)).toBeNull()
 expect(openHandoff(sealed,'test',now+2000)).toBeNull()
})
