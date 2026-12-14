// scripts/friend-fortune-screen.test.tsx — จอ "ดูดวงเพื่อน" /v2/friends/[id] (ประชุม 24 พ.ย. ข้อ 2)
//
// 🔴 MUTANT CONTRACT:
//   FF1 เปิดหน้า = ถามราคาเท่านั้น ยังไม่ POST (ไม่มีการคำนวณ/หักชีก่อนผู้ใช้กด)
//   FF2 ฟรี (สล็อต Pro): กดดู → POST ทันที → ดวง + "ไม่หักชี"
//   FF3 ราคา 30 ชี: ต้องผ่านชีตยืนยันก่อน — ยกเลิก = ไม่ POST · ยืนยัน = POST 1 ครั้ง → "หัก 30 QI"
//   FF4 ยอดไม่พอ: รู้ยอดล่วงหน้า → เปิดชีตชีไม่พอเลยไม่ POST · server ตอบ 402 → ชีตชีไม่พอยอดจาก server
//   FF5 คำนวณล้ม (502) → บอกว่าไม่สำเร็จ + "ไม่หักชี" + มีปุ่มลองใหม่ (ไม่โชว์ดวง)
//   FF6 ไม่พบเพื่อน (404) → บอกผู้ใช้ + ทางกลับรายชื่อ
//   FF7 ไม่ทราบเวลาเกิด → ไม่แสดงเสาชั่วโมง (ไม่ปั้น)
//   FF8 ชีต (ยืนยัน/ชีไม่พอ) ต้องอยู่นอกคอลัมน์เนื้อหา ไม่ให้แถบเมนูล่างทับ
//   FF9 (slice 20) เพื่อนในแอป: ไม่มีเสา 4 ต้น ปีนักษัตร ปีเกิด — แสดงวันเดือนเกิดกับธาตุ
//   FF10 (slice 20) สวิตช์ปิด: ไม่มีปุ่ม/ราคา แต่ยังเห็นตัวเพื่อนและดวงคู่
//   FF11 (slice 20) 409 plan_changed → ถามราคาใหม่ ไม่โชว์ดวง
//   FF12 (slice 26 · D1) ป้าย **…** จาก engine เป็นตัวหนาจริง ไม่มี ** ดิบบนจอ
//   FF13 (slice 36) ก่อนเปิดดู (design C): การ์ดปลดล็อกในการ์ดน้ำเงิน + รายการว่าดวงเต็มมีอะไร — ไม่มีสกิล ไม่มีคำทำนาย
//        หลังเปิด: สกิล 4 ด้านจาก server · ทำนายพื้นฐาน (การทำงาน อาชีพเด่น ข้อควรระวังแบบสรุป) · ไม่มีตารางเสา
//        เพื่อนในแอป: ตัวละครเป็นของธาตุเท่านั้น ไม่ใช่ของเสาวัน และไม่มีหยิน/หยาง
//   FF14 (slice 36) ลบเพื่อน: ต้องยืนยันก่อน · ยืนยัน = DELETE แถวนี้แล้วกลับรายชื่อ · ส่งดวงคู่ = แชร์ลิงก์เชิญ
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { priceText, chargeText } from '@/features/v2-friends/components/FriendFortuneScreen'

vi.mock('next/config', () => ({ default: () => ({ publicRuntimeConfig: {}, serverRuntimeConfig: {} }) }))
const nav = vi.hoisted(() => ({ push: vi.fn(), shared: [] as unknown[] }))
vi.mock('next/router', () => ({
  useRouter: () => ({ push: nav.push, replace: vi.fn(), query: { id: 'f1' }, pathname: '/v2/friends/f1', asPath: '/v2/friends/f1', isReady: true }),
}))
// the header's bell and avatar read the session cookie; the app wraps every page in its provider
vi.mock('@/features/v2-shell/components/TopBarBell', () => ({ TopBarBell: () => null }))
vi.mock('@/features/v2-shell/components/TopBarAvatar', () => ({ TopBarAvatar: () => null }))
vi.mock('@/lib/v2/share-invite', () => ({ shareAsInvite: vi.fn(async (a: unknown) => { nav.shared.push(a); return 'copied' }) }))

import { FriendFortuneScreen } from '@/features/v2-friends/components/FriendFortuneScreen'

const QUOTE_FREE = {
  friend: { id: 'f1', name: 'สมศรี', pictureUrl: null }, inApp: false, available: true, hasBirthTime: true, canCompute: true,
  plan: { basis: 'included', priceQi: 0, includedUsedAfter: 4 }, balance: null, allowance: { used: 3, max: 10, tier: 'PRO' as const },
}
const QUOTE_PAID = {
  friend: { id: 'f1', name: 'สมศรี', pictureUrl: null }, inApp: false, available: true, hasBirthTime: true, canCompute: true,
  plan: { basis: 'qi', priceQi: 30, includedUsedAfter: 0 }, balance: 120, allowance: { used: 0, max: 0, tier: 'FREE' as const },
}
const RESULT = {
  ok: true,
  friend: { id: 'f1', name: 'สมศรี', pictureUrl: null },
  birth: { date: '1995-06-15', hasBirthTime: true },
  chart: { yearOfZodiac: { below: '亥' }, summary: { element: 'WATER', power: 'YIN', yearBelow: '亥', dayAbove: '癸' } },
  pillars: {
    year: { stem: '丁', branch: '亥', stemElement: 'ไฟ', branchElement: 'น้ำ' },
    month: { stem: '壬', branch: '子', stemElement: 'น้ำ', branchElement: 'น้ำ' },
    day: { stem: '癸', branch: '丑', stemElement: 'น้ำ', branchElement: 'ดิน' },
    hour: { stem: '戊', branch: '午', stemElement: 'ดิน', branchElement: 'ไฟ' },
  },
  reading: { prediction: { personality: 'ใจความบุคลิก', habit: 'ใจความนิสัย', love: 'ใจความความรัก', work: '**อาชีพ/ธุรกิจ ธาตุดิน** ใจความการงาน' }, cautions: ['**มะเส็ง×กุน** ข้อควรระวัง 1\n\n**เถาะ×มะโรง** ข้อควรระวัง 2', '**ช่วงวัยที่ดี (เกรด 3 · ยุคทอง)** อายุ 37-41 ปี'], deity: 'เทพประจำตัว', luck: { year: { label: 'Y', text: 'จังหวะปี' }, month: { label: 'M', text: 'จังหวะเดือน' } } },
  skills: { wealth: 47.78, career: 50, friends: 81, learning: null },
  tagline: 'สายน้ำที่ปรับตัวได้',
  careerElement: 'ดิน',
  charge: { basis: 'qi', qi: 30 },
  balance: 90,
  allowance: { used: 0, max: 0, tier: 'FREE' },
}

type Opt = { quote?: unknown; quoteStatus?: number; postStatus?: number; result?: unknown; postBalance?: number; postBody?: unknown }
function stub({ quote = QUOTE_FREE, quoteStatus = 200, postStatus = 200, result = RESULT, postBalance = 12, postBody }: Opt = {}) {
  vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
    const u = String(url)
    const method = init?.method ?? 'GET'
    const json = (b: unknown) => async () => b
    if (u.includes('/api/v2/friends/reading') && method === 'GET') return { ok: quoteStatus < 400, status: quoteStatus, json: json(quote) }
    if (u.includes('/api/member-with-friend') && method === 'DELETE') return { ok: true, status: 200, json: json({ ok: true }) }
    if (u.includes('/api/v2/friends/reading') && method === 'POST') {
      if (postStatus === 200) return { ok: true, status: 200, json: json(result) }
      return { ok: false, status: postStatus, json: json(postBody ?? (postStatus === 402 ? { code: 'insufficient_qi', priceQi: 30, balance: postBalance } : { error: 'x' })) }
    }
    return { ok: false, status: 404, json: json({}) }
  }))
}
const posts = () => (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.filter((c) => (c[1] as { method?: string } | undefined)?.method === 'POST')

const mount = () => render(<FriendFortuneScreen friendId="f1" />)
const gateReady = () => waitFor(() => screen.getByTestId('friend-fortune-gate'))

afterEach(() => { cleanup(); vi.unstubAllGlobals(); nav.push.mockReset(); nav.shared.length = 0 })

describe('priceText / chargeText (pure)', () => {
  it('ป้ายราคาบอกตามฐานสิทธิ์ (slice 20: จ่ายครั้งเดียว ดูซ้ำฟรี)', () => {
    expect(priceText(QUOTE_PAID)).toBe('จ่าย 30 QI ครั้งเดียว แล้วดูเพื่อนคนนี้ซ้ำได้ฟรี · คงเหลือ 120 QI')
    expect(priceText({ ...QUOTE_PAID, balance: null })).toBe('จ่าย 30 QI ครั้งเดียว แล้วดูเพื่อนคนนี้ซ้ำได้ฟรี')
    expect(priceText(QUOTE_FREE)).toBe('สิทธิ์สมาชิก Pro ดูดวงเพื่อนฟรี 10 คน (ใช้ไป 3/10 คน)')
    expect(priceText({ ...QUOTE_FREE, allowance: { used: 1, max: 3, tier: 'PLUS' } })).toBe('สิทธิ์สมาชิก Plus ดูดวงเพื่อนฟรี 3 คน (ใช้ไป 1/3 คน)')
    expect(priceText({ ...QUOTE_FREE, plan: { basis: 'unlocked', priceQi: 0, includedUsedAfter: 3 } })).toBe('คุณเปิดดูดวงเพื่อนคนนี้แล้ว ดูซ้ำได้ฟรี')
    expect(priceText({ ...QUOTE_FREE, plan: { basis: 'referral', priceQi: 0, includedUsedAfter: 0 } })).toBe('เพื่อนที่ชวนกันเข้าแอป ดูดวงกันได้ฟรี ไม่หักชี')
  })
  it('ป้ายหลังดู: จ่ายชี / ฟรี — บอกตาม server ตอบ', () => {
    expect(chargeText({ basis: 'qi', qi: 30 }, 90)).toBe('หัก 30 QI · ครั้งต่อไปดูเพื่อนคนนี้ฟรี · คงเหลือ 90 QI')
    expect(chargeText({ basis: 'qi', qi: 30 }, null)).toBe('หัก 30 QI · ครั้งต่อไปดูเพื่อนคนนี้ฟรี')
    expect(chargeText({ basis: 'included', qi: 0 }, null, { used: 4, max: 10, tier: 'PRO' })).toBe('ใช้สิทธิ์สมาชิก Pro (4/10 คน) — ไม่หักชี')
    expect(chargeText({ basis: 'unlocked', qi: 0 }, null)).toBe('ดูซ้ำฟรี — ไม่หักชี')
    expect(chargeText({ basis: 'referral', qi: 0 }, null)).toBe('เพื่อนที่ชวนกันเข้าแอป — ไม่หักชี')
  })
})

describe('จอดูดวงเพื่อน', () => {
  beforeEach(() => stub())

  it('🔴 FF1 เปิดหน้า: โหลดใบเสนอราคา โชว์ชื่อ+ราคา และไม่ POST จนกว่าจะกด', async () => {
    mount()
    await gateReady()
    expect(screen.getByTestId('friend-fortune-name').textContent).toBe('สมศรี')
    expect(screen.getByTestId('friend-fortune-price').textContent).toContain('ดูดวงเพื่อนฟรี 10 คน (ใช้ไป 3/10 คน)')
    expect(screen.getByTestId('friend-fortune-gate-note').textContent).toContain('จ่ายครั้งเดียวต่อเพื่อนหนึ่งคน')
    expect(posts()).toEqual([])
    expect(screen.queryByTestId('friend-fortune-result')).toBeNull()
    // FF13 design C: the unlock card sits in the blue card, the list says what opening gives — and nothing of it is here
    expect(screen.getByTestId('friend-fortune-hero-locked').contains(screen.getByTestId('friend-fortune-gate'))).toBe(true)
    expect(screen.getByTestId('friend-fortune-gate').textContent).toContain('ดูดวงเต็มของสมศรี')
    expect(screen.getByTestId('friend-fortune-read').textContent).toBe('ดูดวงของสมศรี · ฟรี')
    expect(screen.getByTestId('friend-fortune-unlock-list').textContent).toContain('ในดวงเต็มของสมศรีมีอะไร')
    expect(screen.queryByTestId('friend-fortune-skills')).toBeNull()
    expect(screen.queryByTestId('friend-fortune-prediction')).toBeNull()
    expect(screen.getByTestId('friend-hero-title').textContent).toBe('คุณสมศรี')
  })

  it('🔴 FF2 ฟรี: กดดู → POST {id} → ดวงครบทุกส่วน + ป้ายไม่หักชี', async () => {
    stub({ result: { ...RESULT, charge: { basis: 'included', qi: 0 }, balance: null, allowance: { used: 4, max: 10, tier: 'PRO' } } })
    mount()
    fireEvent.click(await waitFor(() => screen.getByTestId('friend-fortune-read')))
    await waitFor(() => expect(screen.getByTestId('friend-fortune-result')).toBeTruthy())
    expect(posts().length).toBe(1)
    expect(JSON.parse(String(posts()[0][1]?.body))).toEqual({ id: 'f1', priceQi: 0 }) // slice 31: the price the screen showed
    // FF13: the blue card of ดวงฉัน — the friend's own character (day pillar), element and polarity, tagline, skills
    expect(screen.getByTestId('friend-hero-title').textContent).toBe('คุณสมศรี · ธาตุน้ำหยิน')
    expect(screen.getByTestId('friend-hero-tagline').textContent).toBe('สายน้ำที่ปรับตัวได้')
    expect(screen.getByTestId('friend-fortune-skill-wealth').textContent).toContain('48%')
    expect(screen.getByTestId('friend-fortune-skill-friends').textContent).toContain('จุดแข็ง')
    expect(screen.queryByTestId('friend-fortune-skill-learning')).toBeNull() // no score → no row, never a guessed one
    expect(screen.getByTestId('friend-fortune-personality').textContent).toContain('ใจความบุคลิก')
    expect(screen.getByTestId('friend-fortune-habit').textContent).toContain('ใจความนิสัย')
    expect(screen.getByTestId('friend-fortune-love').textContent).toContain('ใจความความรัก')
    expect(screen.getByTestId('friend-fortune-work').textContent).toContain('ใจความการงาน')
    expect(screen.getByTestId('friend-fortune-occupations').textContent).toContain('อสังหาฯ') // ธาตุดิน from career-finance
    const cautions = [...screen.getByTestId('friend-fortune-cautions').querySelectorAll('li')].map((li) => li.textContent)
    expect(cautions).toEqual(['·ข้อควรระวัง 1', '·ข้อควรระวัง 2']) // summarised as ดวงฉัน does: no headings, no age bands
    // Figma has no pillar table, deity or luck sections
    expect(screen.queryByTestId('friend-fortune-pillars')).toBeNull()
    expect(screen.getByTestId('friend-fortune-result').textContent).not.toContain('เทพประจำตัว')
    expect(screen.queryByTestId('friend-fortune-unlock-list')).toBeNull()
    expect(screen.getByTestId('friend-fortune-charge').textContent).toContain('ไม่หักชี')
    // ปุ่มดูหายไปหลังดวงออก กันกดซ้ำหักซ้ำ
    expect(screen.queryByTestId('friend-fortune-read')).toBeNull()
  })

  it('🔴 FF3 ราคา 30 ชี: กด → ชีตยืนยันก่อน · ยกเลิก = ไม่ POST · ยืนยัน = POST 1 ครั้ง → หัก 30 QI', async () => {
    stub({ quote: QUOTE_PAID })
    mount()
    fireEvent.click(await waitFor(() => screen.getByTestId('friend-fortune-read')))
    const title = await waitFor(() => screen.getByTestId('friend-fortune-confirm-title'))
    expect(title.textContent).toContain('ดูดวงของสมศรี')
    expect(screen.getByTestId('friend-fortune-confirm-price').textContent).toBe('−30 QI')
    expect(posts()).toEqual([]) // ยังไม่หัก จนกว่าจะยืนยัน
    fireEvent.click(screen.getByTestId('friend-fortune-confirm-cancel'))
    expect(screen.queryByTestId('friend-fortune-confirm-title')).toBeNull()
    expect(posts()).toEqual([])
    fireEvent.click(screen.getByTestId('friend-fortune-read'))
    fireEvent.click(await waitFor(() => screen.getByTestId('friend-fortune-confirm')))
    await waitFor(() => expect(screen.getByTestId('friend-fortune-result')).toBeTruthy())
    expect(posts().length).toBe(1)
    expect(screen.getByTestId('friend-fortune-charge').textContent).toBe('หัก 30 QI · ครั้งต่อไปดูเพื่อนคนนี้ฟรี · คงเหลือ 90 QI')
  })

  it('🔴 FF4 รู้ล่วงหน้าว่าชีไม่พอ → เปิดชีตชีไม่พอเลย ไม่ POST', async () => {
    stub({ quote: { ...QUOTE_PAID, balance: 10 } })
    mount()
    fireEvent.click(await waitFor(() => screen.getByTestId('friend-fortune-read')))
    await waitFor(() => expect(screen.getByTestId('qi-insufficient-title').textContent).toContain('ขาดอีก 20 QI'))
    expect(screen.getByTestId('qi-insufficient-buy').getAttribute('href')).toBe('/v2/qi/buy')
    expect(posts()).toEqual([])
  })

  it('🔴 FF4 server ตอบ 402 → ชีตชีไม่พอด้วยยอดจาก server และไม่โชว์ดวง', async () => {
    stub({ quote: QUOTE_PAID, postStatus: 402, postBalance: 12 })
    mount()
    fireEvent.click(await waitFor(() => screen.getByTestId('friend-fortune-read')))
    fireEvent.click(await waitFor(() => screen.getByTestId('friend-fortune-confirm')))
    await waitFor(() => expect(screen.getByTestId('qi-insufficient-title').textContent).toContain('ขาดอีก 18 QI'))
    expect(screen.queryByTestId('friend-fortune-result')).toBeNull()
  })

  it('🔴 FF5 คำนวณล้ม (502) → "คำนวณดวงไม่สำเร็จ" + ไม่หักชี + ลองใหม่ได้', async () => {
    stub({ postStatus: 502 })
    mount()
    fireEvent.click(await waitFor(() => screen.getByTestId('friend-fortune-read')))
    const err = await waitFor(() => screen.getByTestId('friend-fortune-error'))
    expect(err.textContent).toContain('คำนวณดวงไม่สำเร็จ')
    expect(err.textContent).toContain('ยังไม่มีการหักชี')
    expect(screen.queryByTestId('friend-fortune-result')).toBeNull()
    fireEvent.click(screen.getByTestId('friend-fortune-error-retry'))
    await waitFor(() => expect(posts().length).toBe(2))
  })

  it('🔴 FF6 ไม่พบเพื่อน (404) → ข้อความ + ทางกลับรายชื่อ · ไม่มีปุ่มดู', async () => {
    stub({ quoteStatus: 404, quote: { error: 'friend not found' } })
    mount()
    const box = await waitFor(() => screen.getByTestId('friend-fortune-quote-error'))
    expect(box.textContent).toContain('ไม่พบเพื่อนคนนี้ในรายชื่อของคุณ')
    expect(box.getAttribute('data-status')).toBe('404')
    expect(screen.getByTestId('friend-fortune-back-list').getAttribute('href')).toBe('/v2/friends')
    expect(screen.queryByTestId('friend-fortune-read')).toBeNull()
    expect(posts()).toEqual([])
  })

  it('ตารางยังไม่พร้อม (503) → บอกว่ายังใช้ไม่ได้ ไม่มีปุ่มดู', async () => {
    stub({ quoteStatus: 503, quote: { code: 'slots_unavailable' } })
    mount()
    const box = await waitFor(() => screen.getByTestId('friend-fortune-quote-error'))
    expect(box.textContent).toContain('ยังเปิดให้ใช้ไม่ได้')
    expect(screen.queryByTestId('friend-fortune-read')).toBeNull()
  })

  it('🔴 FF7 ไม่ทราบเวลาเกิด → ไม่แสดงเสาชั่วโมง · ปุ่มกดไม่ได้เมื่อวันเกิดใช้คำนวณไม่ได้', async () => {
    stub({ quote: { ...QUOTE_PAID, hasBirthTime: false }, result: { ...RESULT, birth: { date: '1995-06-15', hasBirthTime: false } } })
    mount()
    expect((await waitFor(() => screen.getByTestId('friend-fortune-gate'))).textContent).toContain('ไม่ทราบเวลาเกิด')
    fireEvent.click(await waitFor(() => screen.getByTestId('friend-fortune-read')))
    fireEvent.click(await waitFor(() => screen.getByTestId('friend-fortune-confirm')))
    await waitFor(() => expect(screen.getByTestId('friend-fortune-result')).toBeTruthy())
    expect(screen.queryByTestId('friend-fortune-pillars')).toBeNull()
    expect(screen.getByTestId('friend-fortune-result').textContent).not.toContain('戊')
    cleanup()
    stub({ quote: { ...QUOTE_FREE, canCompute: false } })
    mount()
    const btn = await waitFor(() => screen.getByTestId('friend-fortune-read') as HTMLButtonElement)
    expect(btn.disabled).toBe(true)
    expect(screen.getByTestId('friend-fortune-no-birth').textContent).toContain('ใช้คำนวณไม่ได้')
  })

  it('🔴 FF8 ชีตยืนยันอยู่นอกคอลัมน์เนื้อหา (portal → ฉากหลังเป็นลูกตรงของ body) ไม่ให้แถบเมนูล่างทับ', async () => {
    stub({ quote: QUOTE_PAID })
    mount()
    fireEvent.click(await waitFor(() => screen.getByTestId('friend-fortune-read')))
    const dlg = await waitFor(() => screen.getByRole('dialog', { name: 'ยืนยันการใช้ QI' }))
    expect(dlg.parentElement?.parentElement).toBe(document.body)
  })

  it('🔴 FF9 เพื่อนในแอป: ไม่มีเสา 4 ต้น ปีนักษัตร ปีเกิด — แสดงวันเดือนเกิดกับธาตุ', async () => {
    const inAppResult = {
      ok: true, inApp: true, friend: { id: 'f1', name: 'มานพ', pictureUrl: null }, birth: { dayMonth: '29 ก.พ.' }, element: 'น้ำ',
      reading: RESULT.reading, charge: { basis: 'referral', qi: 0 }, balance: null, allowance: { used: 0, max: 0, tier: 'FREE' },
    }
    stub({ quote: { ...QUOTE_FREE, friend: { id: 'f1', name: 'มานพ', pictureUrl: null }, inApp: true, hasBirthTime: null, plan: { basis: 'referral', priceQi: 0, includedUsedAfter: 0 } }, result: inAppResult })
    mount()
    await gateReady()
    expect(screen.getByTestId('friend-fortune-gate-note').textContent).toContain('ไม่แสดงปีเกิด เวลาเกิด และผังดวง')
    expect(screen.getByTestId('friend-fortune-gate').textContent).not.toContain('ไม่ทราบเวลาเกิด')
    fireEvent.click(screen.getByTestId('friend-fortune-read'))
    await waitFor(() => expect(screen.getByTestId('friend-fortune-result')).toBeTruthy())
    expect(posts().length).toBe(1) // ฟรี ไม่ต้องยืนยัน
    // FF13: element only — no หยิน/หยาง, no character drawn from the day pillar, no element icons from the chart
    expect(screen.getByTestId('friend-hero-title').textContent).toBe('คุณมานพ · ธาตุน้ำ')
    expect(screen.getByTestId('friend-fortune-result').innerHTML).not.toContain('bazi-mascot')
    expect(screen.queryByTestId(/^friend-hero-element-/)).toBeNull()
    expect(screen.queryByTestId('friend-fortune-pillars')).toBeNull()
    expect(screen.getByTestId('friend-fortune-result').textContent).not.toMatch(/ปี(ชวด|ฉลู|ขาล|เถาะ|มะโรง|มะเส็ง|มะเมีย|มะแม|วอก|ระกา|จอ|กุน)/)
    expect(screen.getByTestId('friend-fortune-personality').textContent).toContain('ใจความบุคลิก')
    expect(screen.getByTestId('friend-fortune-charge').textContent).toBe('เพื่อนที่ชวนกันเข้าแอป — ไม่หักชี')
  })

  it('🔴 FF10 สวิตช์ปิด: เห็นตัวเพื่อนและดวงคู่ ไม่มีปุ่มดูดวงและราคา', async () => {
    stub({ quote: { ...QUOTE_PAID, available: false, plan: null, allowance: null, balance: null } })
    mount()
    await waitFor(() => screen.getByTestId('friend-fortune-identity'))
    expect(screen.getByTestId('friend-hero-title').textContent).toBe('คุณสมศรี')
    expect(screen.queryByTestId('friend-fortune-unlock-list')).toBeNull()
    expect(screen.queryByTestId('friend-fortune-read')).toBeNull()
    expect(screen.queryByTestId('friend-fortune-price')).toBeNull()
    expect(screen.queryByTestId('friend-fortune-quote-error')).toBeNull()
    expect(screen.getByTestId('friend-pair-actions')).toBeTruthy()
  })

  it('🔴 FF11 409 plan_changed → ถามราคาใหม่ ไม่โชว์ดวง', async () => {
    stub({ postStatus: 409, postBody: { code: 'plan_changed' } })
    mount()
    fireEvent.click(await waitFor(() => screen.getByTestId('friend-fortune-read')))
    const quoteGets = () => (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.filter((c) => String(c[0]).includes('/api/v2/friends/reading?') )
    await waitFor(() => expect(quoteGets().length).toBe(2))
    expect(screen.queryByTestId('friend-fortune-result')).toBeNull()
  })
})

describe('slice 26 · D1 ป้ายตัวหนาในคำทำนาย', () => {
  it('🔴 FF12 เพื่อนที่กรอกเอง: ป้าย **ดิถี …** ขึ้นเป็นตัวหนา ไม่มี ** ดิบ', async () => {
    stub({ result: { ...RESULT, reading: { ...RESULT.reading, prediction: { ...RESULT.reading.prediction, personality: '**ดิถี 癸 (น้ำ) · แข็ง** ใจความบุคลิก' } } } })
    mount()
    fireEvent.click(await waitFor(() => screen.getByTestId('friend-fortune-read')))
    await waitFor(() => expect(screen.getByTestId('friend-fortune-result')).toBeTruthy())
    const box = screen.getByTestId('friend-fortune-personality')
    expect(box.textContent).not.toContain('**')
    expect(box.querySelector('strong')?.textContent).toBe('ดิถี 癸 (น้ำ) · แข็ง')
    expect(box.textContent).toContain('ใจความบุคลิก')
  })
})

describe('slice 36 · ลบเพื่อน และส่งดวงคู่', () => {
  beforeEach(() => stub())
  it('🔴 FF14 ลบ: ยืนยันก่อน · ยกเลิก = ไม่ลบ · ยืนยัน = DELETE แถวนี้ แล้วกลับรายชื่อ', async () => {
    mount()
    fireEvent.click(await waitFor(() => screen.getByTestId('friend-fortune-remove')))
    expect(screen.getByTestId('friend-fortune-remove-title').textContent).toBe('ลบสมศรีออกจากรายชื่อเพื่อน?')
    fireEvent.click(screen.getByTestId('friend-fortune-remove-cancel'))
    const deletes = () => (fetch as unknown as { mock: { calls: unknown[][] } }).mock.calls.filter((c) => (c[1] as { method?: string } | undefined)?.method === 'DELETE')
    expect(deletes()).toEqual([])
    fireEvent.click(screen.getByTestId('friend-fortune-remove'))
    fireEvent.click(screen.getByTestId('friend-fortune-remove-confirm'))
    await waitFor(() => expect(nav.push).toHaveBeenCalledWith('/v2/friends'))
    expect(deletes().map((c) => String(c[0]))).toEqual(['/api/member-with-friend?id=f1'])
  })
  it('FF14 ส่งดวงคู่ = แชร์ลิงก์เชิญ ปุ่มมีชื่อเพื่อน', async () => {
    mount()
    const btn = await waitFor(() => screen.getByTestId('friend-fortune-share'))
    expect(btn.textContent).toBe('ส่งดวงคู่ให้คุณสมศรีดู')
    fireEvent.click(btn)
    await waitFor(() => expect(nav.shared.length).toBe(1))
    expect(screen.getByTestId('friend-fortune-share-note').textContent).toContain('คัดลอกลิงก์แล้ว')
  })
})
