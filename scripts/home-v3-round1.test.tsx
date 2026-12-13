// scripts/home-v3-round1.test.tsx — หน้าหลัก v3 รอบแรก (ประชุม 24 พ.ย. 2569 ข้อ 1)
//   ชิป QI ข้างป้ายระดับ · ทางลัด 4 ช่อง · ป๊อปอัป "Limited time" · analytics
//
// 🔴 MUTANT CONTRACT:
//   H1  ชิป QI: undefined = บล็อกเทา · null = ไม่โชว์ (ไม่โชว์ 0 ปลอม) · number = ยอดจริง → ลิงก์ /v2/qi
//   H2  ทางลัด: ก่อนอ่าน storage ต้องเป็นบล็อกเทา (SSR/client เฟรมแรกเหมือนกัน) · ค่าเริ่มต้น 4 ช่อง · เลือกแล้วบันทึก + สลับไม่ให้ซ้ำ
//   H3  ป๊อปอัปโปร: ราคามาจาก BFF เท่านั้น (ไม่มี offer → ทำงานแบบเดิม) · "ซื้อเลย" → href ของ offer · "ไว้ก่อน" → ปิด
//   H4  BFF: ไม่ตั้ง env / โค้ดใช้ไม่ได้ / ไม่มีส่วนลด → offer:null (ไม่ปั้นข้อความลดราคา)
//   H5  analytics: event ใหม่อยู่ใน allowlist และ key ไม่ชนรายการต้องห้าม
//   H6  การต่อสาย: หน้าหลักส่ง qi เข้า Greeting + วาง ShortcutBar · /v2 ดึงกระเป๋าหลัง user row มาแล้ว
import React from 'react'
import { renderToString } from 'react-dom/server'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const auth = vi.hoisted(() => ({ status: 'anon' as 'anon' | 'loading' | 'authed' }))
const nav = vi.hoisted(() => ({ pathname: '/v2', push: vi.fn() }))
const tracks = vi.hoisted(() => [] as Array<[string, Record<string, unknown>]>)

vi.mock('next/config', () => ({ default: () => ({ publicRuntimeConfig: {}, serverRuntimeConfig: {} }) }))
vi.mock('next/router', () => ({ useRouter: () => ({ pathname: nav.pathname, push: nav.push }) }))
// slice 21: an Image with a test id renders, so the popup art can be checked; the rest stay null as before
// eslint-disable-next-line @next/next/no-img-element
vi.mock('next/image', () => ({ default: (p: { src: string; alt: string; 'data-testid'?: string }) => (p['data-testid'] ? <img src={p.src} alt={p.alt} data-testid={p['data-testid']} /> : null) }))
vi.mock('next/link', () => ({ default: ({ href, children, onClick, 'data-testid': tid }: { href: string; children: React.ReactNode; onClick?: (e: React.MouseEvent) => void; 'data-testid'?: string }) => (
  <a href={href} data-testid={tid} onClick={(e) => { onClick?.(e); e.preventDefault() }}>{children}</a>
) }))
vi.mock('@/lib/auth/use-current-user', () => ({
  useCurrentUser: () => ({ userId: auth.status === 'authed' ? 'u-1' : '', status: auth.status }),
}))
vi.mock('@/lib/analytics/track', () => ({ track: (name: string, params: Record<string, unknown> = {}) => { tracks.push([name, params]); return { ok: true } } }))

import { QiChip } from '@/features/v2-home/components/QiChip'
import { LONG_PRESS_MS, ShortcutBar } from '@/features/v2-home/components/ShortcutBar'
import { FAVOURITE_CATALOG, FAVOURITE_KEY, FAVOURITE_SLOTS, moveFavourite, parseFavourites, togglePin } from '@/features/v2-home/shortcuts'
import { existsSync, readdirSync } from 'node:fs'
import { formatCountdown, limitedOfferConfig, limitedOfferFrom, parseOffer } from '@/features/v2-home/limited-offer'
import { PromoPopup } from '@/features/v2-home/components/PromoPopup'
import { ANALYTICS_EVENTS, FORBIDDEN_PARAM_KEY } from '@/lib/analytics/events'

const code = (rel: string) =>
  readFileSync(join(process.cwd(), rel), 'utf8')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/^\s*\/\/.*$/gm, '')

beforeEach(() => {
  window.localStorage.clear()
  window.sessionStorage.clear()
  tracks.length = 0
  nav.push.mockClear()
})
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('H1 ชิป QI', () => {
  it('undefined = บล็อกเทา · null = ไม่โชว์ · number = ยอดจริง + ลิงก์ศูนย์ชี + track', () => {
    const a = render(<QiChip />)
    expect(screen.getByTestId('home-qi-skeleton')).toBeTruthy()
    expect(screen.queryByTestId('home-qi-chip')).toBeNull()
    a.unmount()
    const b = render(<QiChip qi={null} />)
    expect(b.container.firstChild).toBeNull()
    b.unmount()
    render(<QiChip qi={1250} />)
    const chip = screen.getByTestId('home-qi-chip')
    expect(chip.tagName).toBe('A')
    expect(chip.getAttribute('href')).toBe('/v2/qi')
    expect(chip.textContent).toBe('1,250')
    fireEvent.click(chip)
    expect(tracks).toEqual([['home_qi_chip_click', {}]])
  })

  it('ยอด 0 เป็นยอดจริง (โชว์ 0) — null ต่างจาก 0', () => {
    render(<QiChip qi={0} />)
    expect(screen.getByTestId('home-qi-chip').textContent).toBe('0')
  })
})

describe('H2 ฟีเจอร์โปรดของฉัน (Figma 55755:5168 · 55755:6596)', () => {
  const DESIGN_ORDER = ['sian', 'love', 'oracle', 'spirit', 'lifecode', 'phone', 'manifest']
  const OLD_KEYS = ['destiny', 'calendar', 'colleague', 'shop', 'qi', 'referral', 'service', 'account']
  const saved = () => JSON.parse(window.localStorage.getItem(FAVOURITE_KEY) ?? 'null')
  const pageExists = (href: string) => {
    const base = join(process.cwd(), 'pages', href.replace(/^\//, ''))
    if (existsSync(`${base}.tsx`) || existsSync(join(base, 'index.tsx'))) return true
    // หน้าแบบ dynamic route ([type].tsx) ในโฟลเดอร์แม่
    const dir = join(base, '..')
    return existsSync(dir) && readdirSync(dir).some((f) => /^\[[^\]]+\]\.tsx$/.test(f))
  }

  it('รายการ: 7 อย่างตามเฟรมเรียงก่อน แล้วต่อด้วยทางลัดชุดเดิม · ทุกลิงก์เป็นหน้าที่มีจริง · เซียมซีไปโป๊ยเซียน', () => {
    expect(FAVOURITE_SLOTS).toBe(4)
    expect(FAVOURITE_CATALOG.slice(0, 7).map((f) => f.key)).toEqual(DESIGN_ORDER)
    expect(FAVOURITE_CATALOG.slice(7).map((f) => f.key)).toEqual(OLD_KEYS)
    expect(FAVOURITE_CATALOG.find((f) => f.key === 'sian')?.href).toBe('/v2/fortune/sage')
    expect(new Set(FAVOURITE_CATALOG.map((f) => f.key)).size).toBe(FAVOURITE_CATALOG.length)
    for (const f of FAVOURITE_CATALOG) {
      expect(pageExists(f.href), f.href).toBe(true)
      if ('src' in f.icon) expect(existsSync(join(process.cwd(), 'public', f.icon.src)), f.icon.src).toBe(true)
    }
  })

  it('parseFavourites: ว่าง/พัง → [] (คนใหม่ไม่ได้ค่าเริ่มต้น) · key ไม่รู้จัก/ซ้ำ → ตัด · เกิน → 4 · ของที่บันทึกจากรอบแรกยังใช้ได้', () => {
    expect(parseFavourites(null)).toEqual([])
    expect(parseFavourites('{oops')).toEqual([])
    expect(parseFavourites('"qi"')).toEqual([])
    expect(parseFavourites('["qi","ghost-key","qi","love"]')).toEqual(['qi', 'love'])
    expect(parseFavourites('["sian","love","oracle","spirit","phone"]')).toEqual(['sian', 'love', 'oracle', 'spirit'])
    // รายการที่รอบแรก (PR 980) บันทึกไว้ — 4 ช่องเต็ม key เดิม
    expect(parseFavourites('["destiny","calendar","love","shop"]')).toEqual(['destiny', 'calendar', 'love', 'shop'])
  })

  it('togglePin / moveFavourite (pure): ปัก = ต่อท้าย · ปักซ้ำ = เอาออก · ครบ 4 ปักเพิ่มไม่ได้ · ลาก = ย้ายแล้วตัวอื่นเลื่อนหลบ', () => {
    expect(togglePin([], 'sian')).toEqual(['sian'])
    expect(togglePin(['sian', 'love'], 'sian')).toEqual(['love'])
    expect(togglePin(['sian', 'love', 'oracle', 'spirit'], 'phone')).toEqual(['sian', 'love', 'oracle', 'spirit'])
    expect(togglePin(['sian'], 'ghost-key')).toEqual(['sian'])
    expect(moveFavourite(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd'])
    expect(moveFavourite(['a', 'b', 'c', 'd'], 3, 0)).toEqual(['d', 'a', 'b', 'c'])
    expect(moveFavourite(['a', 'b'], 0, 5)).toEqual(['a', 'b'])
  })

  it('🔴 เฟรม SSR = บล็อกเทา 4 ก้อน ไม่มีลิงก์ ไม่มีป้าย (ไม่อ่าน storage ฝั่ง server)', () => {
    const ssr = renderToString(<ShortcutBar />)
    expect(ssr.match(/home-fav-skeleton-/g)?.length).toBe(4)
    expect(ssr).not.toContain('href=')
    expect(ssr).not.toContain('home-fav-new')
  })

  it('ขั้น 1: คนใหม่ = ช่องว่าง 4 ช่อง ป้าย "ใหม่" 0/4 และบรรทัดบอกวิธี', async () => {
    render(<ShortcutBar />)
    expect(await screen.findByTestId('home-fav-new')).toBeTruthy()
    expect(screen.getByTestId('home-fav-count').textContent).toBe('0/4')
    for (let i = 0; i < 4; i++) expect(screen.getByTestId(`home-fav-add-${i}`)).toBeTruthy()
    expect(screen.getByText('แตะ + เพื่อปักฟีเจอร์ที่ใช้บ่อยไว้หน้าแรก ใส่ได้ 4 อย่าง')).toBeTruthy()
    expect(screen.queryByTestId('home-fav-edit')).toBeNull()
  })

  it('ขั้น 2–4: แตะ + → ชีตที่ body ปุ่มเสร็จยังกดไม่ได้ → ปัก 2 อย่าง 2/4 → เสร็จ = บันทึก + ไอคอนขึ้น + toast + ป้ายใหม่หาย', async () => {
    render(<ShortcutBar />)
    fireEvent.click(await screen.findByTestId('home-fav-add-2'))
    const dialog = screen.getByRole('dialog', { name: 'เลือกฟีเจอร์โปรด' })
    expect(dialog.parentElement?.parentElement).toBe(document.body)
    expect((screen.getByTestId('home-fav-done') as HTMLButtonElement).disabled).toBe(true)
    expect(screen.getByTestId('home-fav-sheet-count').textContent).toBe('เลือกแล้ว 0/4')
    fireEvent.click(screen.getByTestId('home-fav-pin-sian'))
    fireEvent.click(screen.getByTestId('home-fav-pin-love'))
    expect(screen.getByTestId('home-fav-sheet-count').textContent).toBe('เลือกแล้ว 2/4')
    expect(screen.getByTestId('home-fav-pin-sian').textContent).toBe('ปักแล้ว')
    expect(saved()).toBeNull() // ยังไม่บันทึกจนกว่าจะกดเสร็จ
    fireEvent.click(screen.getByTestId('home-fav-done'))
    expect(saved()).toEqual(['sian', 'love'])
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(screen.getByTestId('home-fav-link-0').getAttribute('href')).toBe('/v2/fortune/sage')
    expect(screen.getByTestId('home-fav-link-1').getAttribute('href')).toBe('/v2/service/compatibility/love')
    expect(screen.getByTestId('home-fav-add-2')).toBeTruthy()
    expect(screen.getByTestId('home-fav-toast').textContent).toContain('ปักไว้หน้าแรกแล้ว 2 อย่าง')
    expect(screen.queryByTestId('home-fav-new')).toBeNull()
    expect(screen.getByTestId('home-fav-edit')).toBeTruthy()
    expect(tracks).toEqual([
      ['home_shortcut_set', { slot: '0', target: 'sian' }],
      ['home_shortcut_set', { slot: '1', target: 'love' }],
    ])
  })

  it('ขั้น 5: ครบ 4 → แถวที่เหลือกดไม่ได้ + ข้อความให้เอาออกก่อน · เอาออก 1 → ปักอย่างอื่นได้', async () => {
    render(<ShortcutBar />)
    fireEvent.click(await screen.findByTestId('home-fav-add-0'))
    for (const k of ['sian', 'love', 'oracle', 'spirit']) fireEvent.click(screen.getByTestId(`home-fav-pin-${k}`))
    expect(screen.getByTestId('home-fav-full').textContent).toBe('ครบ 4 อย่างแล้ว ถ้าจะปักเพิ่ม ให้เอาออกก่อน 1 อย่าง')
    expect((screen.getByTestId('home-fav-pin-lifecode') as HTMLButtonElement).disabled).toBe(true)
    expect((screen.getByTestId('home-fav-pin-sian') as HTMLButtonElement).disabled).toBe(false)
    fireEvent.click(screen.getByTestId('home-fav-pin-oracle'))
    expect(screen.queryByTestId('home-fav-full')).toBeNull()
    fireEvent.click(screen.getByTestId('home-fav-pin-lifecode'))
    fireEvent.click(screen.getByTestId('home-fav-done'))
    expect(saved()).toEqual(['sian', 'love', 'spirit', 'lifecode'])
    expect(screen.queryAllByTestId(/^home-fav-add-/)).toEqual([])
  })

  it('ขั้น 6: ของที่บันทึกไว้แล้วขึ้นตามเดิม · แก้ไข → เอาออก → เสร็จ · แตะพื้นหลัง = ยกเลิก ไม่บันทึก', async () => {
    window.localStorage.setItem(FAVOURITE_KEY, JSON.stringify(['destiny', 'calendar', 'love', 'shop']))
    render(<ShortcutBar />)
    expect((await screen.findByTestId('home-fav-link-0')).getAttribute('href')).toBe('/v2/destiny')
    expect(screen.getByTestId('home-fav-link-3').getAttribute('href')).toBe('/v2/shop')
    fireEvent.click(screen.getByTestId('home-fav-edit'))
    fireEvent.click(screen.getByTestId('home-fav-pin-calendar'))
    fireEvent.click(screen.getByRole('dialog').parentElement as HTMLElement) // พื้นหลัง
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(saved()).toEqual(['destiny', 'calendar', 'love', 'shop'])
    fireEvent.click(screen.getByTestId('home-fav-edit'))
    fireEvent.click(screen.getByTestId('home-fav-pin-calendar'))
    fireEvent.click(screen.getByTestId('home-fav-done'))
    expect(saved()).toEqual(['destiny', 'love', 'shop'])
    expect(screen.getByTestId('home-fav-add-3')).toBeTruthy()
  })

  it('แตะไอคอน = เปิดหน้า + track · กดค้าง = ยกขึ้นพร้อม overlay ปล่อยแล้ววางคืน และไม่นับเป็นการแตะเปิด', async () => {
    window.localStorage.setItem(FAVOURITE_KEY, JSON.stringify(['sian', 'love']))
    render(<ShortcutBar />)
    fireEvent.click(await screen.findByTestId('home-fav-link-1'))
    expect(tracks).toEqual([['home_shortcut_open', { slot: '1', target: 'love' }]])
    tracks.length = 0
    vi.useFakeTimers()
    fireEvent.pointerDown(screen.getByTestId('home-fav-0'), { clientX: 10, clientY: 10 })
    act(() => { vi.advanceTimersByTime(LONG_PRESS_MS + 10) })
    expect(screen.getByTestId('home-fav-overlay')).toBeTruthy()
    act(() => { window.dispatchEvent(new Event('pointerup')) })
    expect(screen.queryByTestId('home-fav-overlay')).toBeNull()
    fireEvent.click(screen.getByTestId('home-fav-link-0'))
    expect(tracks).toEqual([]) // คลิกที่ตามหลังการกดค้าง ไม่เปิดหน้า
    expect(saved()).toEqual(['sian', 'love']) // ไม่ได้ลาก ลำดับเดิม
    // ขยับนิ้วก่อนครบเวลา = เลื่อนหน้า ไม่ยกขึ้น
    fireEvent.pointerDown(screen.getByTestId('home-fav-1'), { clientX: 10, clientY: 10 })
    fireEvent.pointerMove(screen.getByTestId('home-fav-1'), { clientX: 10, clientY: 40 })
    act(() => { vi.advanceTimersByTime(LONG_PRESS_MS + 10) })
    expect(screen.queryByTestId('home-fav-overlay')).toBeNull()
  })

  it('storage เสีย (private mode) → ช่องว่าง ไม่ล้ม', async () => {
    const spy = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => { throw new Error('denied') })
    render(<ShortcutBar />)
    expect(await screen.findByTestId('home-fav-add-0')).toBeTruthy()
    spy.mockRestore()
  })
})

describe('ป๊อปอัป Limited time (pure helpers)', () => {
  const priced = { tierCode: 'PRO', expire: '1M', listSatang: 19900, discountSatang: 10000, amountSatang: 9900, code: { endsAt: '2027-01-31T17:00:00.000Z' } }

  it('limitedOfferConfig: ต้องตั้งครบสองตัวและรูปแบบถูก', () => {
    expect(limitedOfferConfig('V2_PRO_MONTHLY', 'NY2027')).toEqual({ pkg: 'V2_PRO_MONTHLY', code: 'NY2027' })
    expect(limitedOfferConfig(undefined, 'NY2027')).toBeNull()
    expect(limitedOfferConfig('V2_PRO_MONTHLY', '')).toBeNull()
    expect(limitedOfferConfig('drop table', 'NY2027')).toBeNull()
    expect(limitedOfferConfig('V2_PRO_MONTHLY', 'a b')).toBeNull()
  })

  it('limitedOfferFrom: ราคา/ส่วนลด/เวลาหมด จาก priceFor · ไม่มีส่วนลดหรือไม่ใช่แพ็กสมาชิก → null', () => {
    const o = limitedOfferFrom(priced, 'V2_PRO_MONTHLY', 'NY2027')
    expect(o).toMatchObject({ name: 'Mumate Pro', period: 'รายเดือน', listBaht: 199, priceBaht: 99, percentOff: 50, endsAt: '2027-01-31T17:00:00.000Z' })
    expect(o?.href).toBe('/v2/shop/checkout?package_code=V2_PRO_MONTHLY&code=NY2027')
    expect(limitedOfferFrom({ ...priced, discountSatang: 0, amountSatang: 19900 }, 'V2_PRO_MONTHLY', 'NY2027')).toBeNull()
    expect(limitedOfferFrom({ ...priced, tierCode: 'QI' }, 'QI_200', 'NY2027')).toBeNull()
    expect(limitedOfferFrom({ ...priced, code: null }, 'V2_PRO_MONTHLY', 'NY2027')?.endsAt).toBeNull()
  })

  it('parseOffer: ร่างไม่ครบ/ราคาเพี้ยน → null', () => {
    const good = { offer: { packageCode: 'V2_PRO_MONTHLY', name: 'Mumate Pro', period: 'รายเดือน', listBaht: 199, priceBaht: 99, percentOff: 50, endsAt: null, href: '/v2/shop/checkout?package_code=V2_PRO_MONTHLY&code=X' } }
    expect(parseOffer(good)?.priceBaht).toBe(99)
    expect(parseOffer({ offer: null })).toBeNull()
    expect(parseOffer(null)).toBeNull()
    expect(parseOffer({ offer: { ...good.offer, href: 'https://evil.example' } })).toBeNull()
    expect(parseOffer({ offer: { ...good.offer, priceBaht: 199 } })).toBeNull()
    expect(parseOffer({ offer: { ...good.offer, name: undefined } })).toBeNull()
  })

  it('formatCountdown: ไม่เกินวัน = HH:MM:SS · เกิน = "N วัน HH:MM:SS" · หมด/เพี้ยน = ว่าง', () => {
    expect(formatCountdown(3_723_000)).toBe('01:02:03')
    expect(formatCountdown(90_061_000)).toBe('1 วัน 01:01:01')
    expect(formatCountdown(0)).toBe('')
    expect(formatCountdown(-5)).toBe('')
    expect(formatCountdown(NaN)).toBe('')
  })
})

describe('H4 BFF /api/v2/limited-offer', () => {
  const h = vi.hoisted(() => ({ priced: null as unknown }))
  vi.mock('@/lib/discount/preview-flow', () => ({ priceFor: vi.fn(async () => h.priced) }))
  // slice 31: the answer is per member — a free member signed in, on staging (the switch unset opens it there)
  vi.mock('@/lib/v2/resolve-user', () => ({ resolveOptionalRouteMember: vi.fn(async () => '11111111-1111-4111-8111-111111111111') }))
  vi.mock('@/lib/v2/limited-offer-member', () => ({ offerIsForMember: vi.fn(async () => true) }))
  // import หลัง mock
  const load = () => import('@/pages/api/v2/limited-offer')

  async function call() {
    const mod = await load()
    const out = { status: 200, body: undefined as unknown, cache: '' }
    const res: Record<string, unknown> = {
      statusCode: 200,
      status(c: number) { out.status = c; return res },
      json(b: unknown) { out.body = b; return res },
      setHeader(k: string, v: string) { if (k === 'Cache-Control') out.cache = v; return res },
    }
    await mod.default({ method: 'GET', headers: {}, query: {}, cookies: {} } as never, res as never)
    return out
  }
  const saved: Record<string, string | undefined> = {}
  beforeEach(() => {
    saved.pkg = process.env.LIMITED_OFFER_PACKAGE
    saved.code = process.env.LIMITED_OFFER_CODE
    h.priced = { ok: true, tierCode: 'PRO', expire: '1M', listSatang: 19900, discountSatang: 10000, amountSatang: 9900, code: { endsAt: '2027-01-31T17:00:00.000Z' } }
  })
  afterEach(() => {
    process.env.LIMITED_OFFER_PACKAGE = saved.pkg
    process.env.LIMITED_OFFER_CODE = saved.code
  })

  it('🔴 ไม่ตั้ง env → offer:null และไม่แตะ DB', async () => {
    delete process.env.LIMITED_OFFER_PACKAGE
    delete process.env.LIMITED_OFFER_CODE
    const out = await call()
    expect(out.status).toBe(200)
    expect(out.body).toEqual({ offer: null })
    expect(out.cache).toBe('private, no-store') // slice 31: per member, so no shared cache
  })

  it('ตั้งครบ + มีส่วนลด → offer พร้อมราคาและลิงก์ checkout ใส่โค้ด', async () => {
    process.env.LIMITED_OFFER_PACKAGE = 'V2_PRO_MONTHLY'
    process.env.LIMITED_OFFER_CODE = 'NY2027'
    const out = await call()
    expect(out.body).toEqual({ offer: expect.objectContaining({ packageCode: 'V2_PRO_MONTHLY', name: 'Mumate Pro', listBaht: 199, priceBaht: 99, percentOff: 50, href: '/v2/shop/checkout?package_code=V2_PRO_MONTHLY&code=NY2027' }) })
  })

  it('🔴 โค้ดใช้ไม่ได้ (priceFor ปฏิเสธ) หรือไม่มีส่วนลด → offer:null', async () => {
    process.env.LIMITED_OFFER_PACKAGE = 'V2_PRO_MONTHLY'
    process.env.LIMITED_OFFER_CODE = 'NY2027'
    h.priced = { ok: false, status: 400, error: 'code cannot be used', codeError: 'WINDOW' }
    expect((await call()).body).toEqual({ offer: null })
    h.priced = { ok: true, tierCode: 'PRO', expire: '1M', listSatang: 19900, discountSatang: 0, amountSatang: 19900, code: { endsAt: null } }
    expect((await call()).body).toEqual({ offer: null })
  })

  it('method อื่น → 405', async () => {
    const mod = await load()
    const out = { status: 0 }
    const res: Record<string, unknown> = { status(c: number) { out.status = c; return res }, json() { return res } }
    await mod.default({ method: 'POST', headers: {}, query: {}, cookies: {}, body: {} } as never, res as never)
    expect(out.status).toBe(405)
  })
})

describe('H3 ป๊อปอัปโปรบนหน้าแรก', () => {
  const AFTER_NOTICE = new Date('2026-10-12T12:00:00+07:00')
  const OFFER = { packageCode: 'V2_PRO_MONTHLY', name: 'Mumate Pro', period: 'รายเดือน', listBaht: 199, priceBaht: 99, percentOff: 50, endsAt: new Date(AFTER_NOTICE.getTime() + 3_723_000).toISOString(), href: '/v2/shop/checkout?package_code=V2_PRO_MONTHLY&code=NY2027' }
  let offer: unknown
  const settle = () => act(async () => { await vi.advanceTimersByTimeAsync(1500) })

  function stubFetch() {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const u = String(url)
      if (u.includes('/api/v2/limited-offer')) return { ok: true, json: async () => ({ offer }) }
      if (u.includes('/api/qi-wallet')) return { ok: true, json: async () => ({ qi: 10, history: [] }) } // ยังไม่เช็กอินวันนี้
      return { ok: false, status: 404, json: async () => ({}) }
    }))
  }
  beforeEach(() => {
    vi.useFakeTimers()
    vi.setSystemTime(AFTER_NOTICE)
    offer = OFFER
    auth.status = 'authed'
    nav.pathname = '/v2'
    stubFetch()
  })
  afterEach(() => vi.unstubAllGlobals())

  it('🔴 มีโปร → เด้งป๊อปอัปโปรก่อนป๊อปอัปเช็กอิน ราคาตาม BFF + นาฬิกาเวลาจริง', async () => {
    render(<PromoPopup />)
    await settle()
    expect(screen.getByTestId('promo-offer-card')).toBeTruthy()
    expect(screen.queryByTestId('promo-popup-scrim')).toBeNull()
    // slice 21 — Figma 55755:3712 words around live data: ป้าย เวลาจำกัด · ซื้อตอนนี้ลด N% · ราคาเต็มขีดฆ่า | ราคาโปร · ซื้อเลย ลด N%
    expect(screen.getByTestId('promo-offer-ribbon').textContent).toBe('เวลาจำกัด')
    expect(screen.getByTestId('promo-offer-title').textContent).toBe('ซื้อตอนนี้ลด 50%')
    expect(screen.getByTestId('promo-offer-off').textContent).toBe('ข้อเสนอพิเศษเฉพาะช่วงเวลานี้เท่านั้น')
    expect(screen.getByTestId('promo-offer-package').textContent).toBe('Mumate Pro รายเดือน') // slice 26 · D5
    expect(screen.getByTestId('promo-offer-list').textContent).toBe('฿199')
    expect(screen.getByTestId('promo-offer-price').textContent).toBe('฿99')
    expect(screen.getByTestId('promo-offer-buy').textContent).toBe('ซื้อเลย ลด 50%')
    expect(screen.getByTestId('promo-offer-later').textContent).toBe('ไว้ทีหลัง')
    expect(screen.getByTestId('promo-offer-art').getAttribute('src')).toContain('limited-offer-art')
    expect(screen.getByTestId('promo-offer-logo')).toBeTruthy()
    expect(screen.getByTestId('promo-offer-countdown').textContent).toBe('01:02:03')
    expect(screen.getByTestId('promo-offer-countdown').getAttribute('aria-label')).toBe('เหลือเวลาอีก 01:02:03')
    expect(tracks).toContainEqual(['promo_offer_view', { offer: 'V2_PRO_MONTHLY' }])
    // นาฬิกาเดินจริงทุกวินาที (ป๊อปอัปเปิดหลังดีเลย์ 1.2 วิ · เดินอีก 2 วิ → เหลือ 3721 วิ)
    act(() => { vi.advanceTimersByTime(2000) })
    expect(screen.getByTestId('promo-offer-countdown').textContent).toBe('01:01:59')
  })

  it('🔴 slice 31: "ไม่แสดงอีกใน 7 วัน" of the check-in popup does not hide the offer; with no offer it still hides check-in', async () => {
    window.sessionStorage.clear()
    window.localStorage.setItem('mumate:promo-hidden-until', String(AFTER_NOTICE.getTime() + 3 * 864e5))
    try {
      const a = render(<PromoPopup />)
      await settle()
      expect(screen.getByTestId('promo-offer-card')).toBeTruthy()
      a.unmount()
      window.sessionStorage.clear()
      offer = null
      render(<PromoPopup />)
      await settle()
      expect(screen.queryByTestId('promo-offer-card')).toBeNull()
      expect(screen.queryByTestId('promo-popup-scrim')).toBeNull()
    } finally {
      window.localStorage.removeItem('mumate:promo-hidden-until')
    }
  })

  it('🔴 slice 31: the offer counts as seen when closed, not when shown — a reload before closing shows it again', async () => {
    window.sessionStorage.clear()
    const a = render(<PromoPopup />)
    await settle()
    expect(screen.getByTestId('promo-offer-card')).toBeTruthy()
    a.unmount() // the service worker reloads the page on a promote day
    const b = render(<PromoPopup />)
    await settle()
    expect(screen.getByTestId('promo-offer-card')).toBeTruthy()
    fireEvent.click(screen.getByTestId('promo-offer-later'))
    b.unmount()
    render(<PromoPopup />)
    await settle()
    expect(screen.queryByTestId('promo-offer-card')).toBeNull()
  })

  it('"ซื้อเลย" → ไป href ของ offer + track buy · "ไว้ก่อน" → ปิด + track later', async () => {
    const a = render(<PromoPopup />)
    await settle()
    fireEvent.click(screen.getByTestId('promo-offer-buy'))
    expect(nav.push).toHaveBeenCalledWith(OFFER.href)
    expect(tracks).toContainEqual(['promo_offer_click', { offer: 'V2_PRO_MONTHLY', action: 'buy' }])
    a.unmount()
    window.sessionStorage.clear()
    tracks.length = 0
    render(<PromoPopup />)
    await settle()
    fireEvent.click(screen.getByTestId('promo-offer-later'))
    expect(screen.queryByTestId('promo-offer-card')).toBeNull()
    expect(tracks).toContainEqual(['promo_offer_click', { offer: 'V2_PRO_MONTHLY', action: 'later' }])
  })

  it('หมดเวลาแล้ว (cache เก่า) → การ์ดหมดเวลาตาม Figma 55755:3908 (slice 14): ปุ่มเทากดไม่ได้ ไม่มีนาฬิกา ไม่มี "ไว้ก่อน"', async () => {
    offer = { ...OFFER, endsAt: new Date(AFTER_NOTICE.getTime() - 1000).toISOString() }
    render(<PromoPopup />)
    await settle()
    expect(screen.getByTestId('promo-offer-card').getAttribute('data-state')).toBe('expired')
    expect(screen.getByTestId('promo-offer-package').textContent).toBe('Mumate Pro รายเดือน') // slice 26 · D5
    expect(screen.getByTestId('promo-offer-ribbon').textContent).toBe('หมดเวลา')
    expect(screen.getByTestId('promo-offer-art').getAttribute('src')).toContain('limited-offer-expired-art')
    expect(screen.getByTestId('promo-offer-title').textContent).toBe('ข้อเสนอหมดเวลา')
    expect(screen.getByTestId('promo-offer-price').textContent).toBe(`฿${OFFER.listBaht.toLocaleString('th-TH')}`)
    expect(screen.queryByTestId('promo-offer-countdown')).toBeNull()
    expect(screen.queryByTestId('promo-offer-buy')).toBeNull()
    expect(screen.queryByTestId('promo-offer-later')).toBeNull()
    const btn = screen.getByTestId('promo-offer-expired-buy') as HTMLButtonElement
    expect(btn.disabled).toBe(true)
    fireEvent.click(btn)
    expect(nav.push).not.toHaveBeenCalled()
  })

  it('🔴 ไม่มีโปร (BFF ตอบ null / อ่านไม่ได้ / ร่างเพี้ยน) → ป๊อปอัปเช็กอินแบบเดิม ไม่ปั้นราคา', async () => {
    for (const bad of [{ offer: null }, { offer: { packageCode: 'X' } }]) {
      offer = bad
      window.sessionStorage.clear()
      const a = render(<PromoPopup />)
      await settle()
      expect(screen.queryByTestId('promo-offer-card'), JSON.stringify(bad)).toBeNull()
      expect(screen.getByTestId('promo-popup-scrim'), JSON.stringify(bad)).toBeTruthy()
      a.unmount()
    }
  })

  it('โค้ดไม่มีวันหมด → ไม่โชว์นาฬิกา ซื้อได้ปกติ', async () => {
    offer = { ...OFFER, endsAt: null }
    render(<PromoPopup />)
    await settle()
    expect(screen.queryByTestId('promo-offer-countdown')).toBeNull()
    expect(screen.getByTestId('promo-offer-buy')).toBeTruthy()
  })

  it('slice 21 · ✕ อยู่ในการ์ดตาม Figma และปิดรอบนี้ · ลายคลื่นทั้งสองมุม · ไม่มีส่วนลด = ปุ่ม ซื้อเลย เฉย ๆ', async () => {
    const a = render(<PromoPopup />)
    await settle()
    expect(screen.getByTestId('promo-offer-waves-left')).toBeTruthy()
    expect(screen.getByTestId('promo-offer-waves-right')).toBeTruthy()
    expect(screen.getByTestId('promo-offer-card').contains(screen.getByTestId('promo-offer-close'))).toBe(true)
    fireEvent.click(screen.getByTestId('promo-offer-close'))
    expect(screen.queryByTestId('promo-offer-card')).toBeNull()
    a.unmount()
    window.sessionStorage.clear()
    offer = { ...OFFER, percentOff: 0 }
    render(<PromoPopup />)
    await settle()
    expect(screen.getByTestId('promo-offer-title').textContent).toBe('ซื้อตอนนี้ราคาพิเศษ')
    expect(screen.getByTestId('promo-offer-buy').textContent).toBe('ซื้อเลย')
  })
})

describe('H5/H6 analytics + การต่อสาย', () => {
  it('event ใหม่อยู่ใน allowlist และไม่มี key ต้องห้าม', () => {
    expect(ANALYTICS_EVENTS.home_shortcut_open).toEqual(['slot', 'target'])
    expect(ANALYTICS_EVENTS.home_shortcut_set).toEqual(['slot', 'target'])
    expect(ANALYTICS_EVENTS.home_qi_chip_click).toEqual([])
    expect(ANALYTICS_EVENTS.promo_offer_view).toEqual(['offer'])
    expect(ANALYTICS_EVENTS.promo_offer_click).toEqual(['offer', 'action'])
    for (const keys of [['slot', 'target'], ['offer'], ['offer', 'action']]) {
      for (const k of keys) expect(FORBIDDEN_PARAM_KEY.test(k), k).toBe(false)
    }
  })

  it('หน้าหลักส่ง qi เข้า Greeting + วางชิปในแถวเครื่องมือ (ไม่เบียดชื่อ) + ฟีเจอร์โปรดใต้การ์ดดวง ก่อนเส้นทางมือใหม่', () => {
    const s = code('features/v2-home/components/V2HomeScreen.tsx')
    expect(s).toMatch(/<Greeting [^>]*qi=\{qi\} \/>/)
    // slice 28 wraps each section in a display:contents <div data-track-area> for GA; the order is unchanged
    expect(s).toMatch(/<ScoreRingCard [^>]*\/><\/div>\s*(\{\}\s*)*<div data-track-area="shortcuts"[^>]*><ShortcutBar [^>]*\/><\/div>\s*(\{\}\s*)*<div data-track-area="guide"[^>]*><GuideCard \/>/) // slice 4 passes freeKeys
    const g = s.indexOf('<QiChip qi={qi}') // slice 3 adds freeQi after qi
    const name = s.indexOf('data-testid="greeting-name"')
    const tools = s.indexOf('<' + 'HeaderTools', g) // ต่อคำกันไม่ให้ walk ของ header-tier-badge นับไฟล์นี้เป็นจอที่ render header
    expect(g).toBeGreaterThan(-1)
    expect(g).toBeLessThan(name) // ชิปอยู่แถวเครื่องมือ (แถว 1) ไม่ใช่ข้างชื่อ (แถว 2)
    expect(g).toBeLessThan(tools)
  })

  it('/v2 ดึงกระเป๋าหลัง user row มาแล้ว และ HomeSkeleton ไม่ส่ง qi (เฟรมแรกเป็นบล็อกเทาเหมือน SSR)', () => {
    const page = code('pages/v2/index.tsx')
    expect(page).toMatch(/useHomeQi\(!!user && !loading\.profile\)/)
    expect(page).toMatch(/qi=\{qi\}/)
    const skel = code('features/v2-home/components/HomeSkeleton.tsx')
    expect(skel).not.toMatch(/qi=/)
  })
})
