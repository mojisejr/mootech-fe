// scripts/home-v3-prod-fixes.test.tsx — home v3 slice 32: three faults members met on production (owner, 2026-12-10).
//
// 🔴 MUTANT CONTRACT:
//   PF1 a back button that can do nothing leaves by its fallback instead (history.length counts the pages AHEAD too)
//   PF2 moving along the day strip REPLACES the entry, so back leaves the day screen
//   PF3 the promo slides are a ring: the first sits right after the last, the last right before the first
//   PF4 a swipe restarts the 4.5 s clock, and a cancelled touch lets the banner move on again
//   PF5 a full-height page that clips sideways and has a <Reveal> in it is not a vertical scroller of its own
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'

const push = vi.fn()
vi.mock('next/router', () => ({ default: { push: (...a: unknown[]) => push(...a) }, useRouter: () => ({ push, pathname: '/v2', query: {} }) }))
vi.mock('next/link', () => ({
  default: ({ href, replace, children, ...rest }: { href: string; replace?: boolean; children: React.ReactNode }) => (
    <a href={href} data-replace={replace ? 'yes' : 'no'} {...rest}>{children}</a>
  ),
}))
vi.mock('next/image', () => ({ default: ({ src, alt }: { src: string; alt: string }) => <img src={src} alt={alt} /> }))
vi.mock('@/lib/browser/open-external', () => ({ openInExternalBrowser: vi.fn() }))

import { BACK_WAIT_MS, backLinkClick, goBack } from '@/features/v2-shell/go-back'
import { DayStrip } from '@/features/v2-calendar/components/day-detail/DayStrip'
import { PromoCarousel, slideOffset } from '@/features/v2-home/components/PromoCarousel'

const root = process.cwd()
const code = (p: string) => readFileSync(join(root, p), 'utf8')
const walk = (d: string): string[] => readdirSync(join(root, d)).flatMap((f) => {
  const p = join(d, f)
  return statSync(join(root, p)).isDirectory() ? walk(p) : /\.tsx$/.test(f) ? [p] : []
})

beforeEach(() => { vi.useFakeTimers(); push.mockClear() })
afterEach(() => {
  cleanup()
  vi.useRealTimers()
  vi.restoreAllMocks()
  delete (window as unknown as { navigation?: unknown }).navigation
})
const entries = (length: number) => vi.spyOn(window.history, 'length', 'get').mockReturnValue(length)

describe('PF1 goBack', () => {
  it('back() ที่ไม่ขยับ → ไปหน้าสำรอง', () => {
    entries(3)
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {})
    expect(goBack('/v2/calendar')).toBe(true)
    expect(back).toHaveBeenCalledOnce()
    expect(push).not.toHaveBeenCalled()
    vi.advanceTimersByTime(BACK_WAIT_MS)
    expect(push).toHaveBeenCalledExactlyOnceWith('/v2/calendar')
  })
  it.each(['popstate', 'pagehide'])('back() ที่ไปจริง (%s) → ไม่ไปซ้ำ', (leave) => {
    entries(3)
    vi.spyOn(window.history, 'back').mockImplementation(() => { window.dispatchEvent(new Event(leave)) })
    goBack('/v2/calendar')
    vi.advanceTimersByTime(BACK_WAIT_MS * 2)
    expect(push).not.toHaveBeenCalled()
  })
  it('ไม่มีหน้าก่อนหน้า → ปล่อยให้ลิงก์ไปเอง', () => {
    entries(1)
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {})
    const preventDefault = vi.fn()
    backLinkClick('/v2/calendar')({ preventDefault })
    expect(preventDefault).not.toHaveBeenCalled()
    expect(back).not.toHaveBeenCalled()
  })
  it('เบราว์เซอร์บอกว่าถอยในแอปไม่ได้ → ไม่ถอยออกนอกแอป แม้ history จะยาว', () => {
    entries(5)
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {})
    ;(window as unknown as { navigation: unknown }).navigation = { canGoBack: false }
    expect(goBack('/v2/calendar')).toBe(false)
    expect(back).not.toHaveBeenCalled()
  })
  it('ไม่มีปุ่มกลับไหนใช้กฎเดิม (นับ history.length เอง)', () => {
    const bad = [...walk('features'), ...walk('pages')].filter((f) => /history\.length\s*>\s*1/.test(code(f).replace(/\/\/.*$/gm, '')))
    expect(bad.filter((f) => /window\.history\.length/.test(code(f)))).toEqual([])
  })
})

describe('PF2 แถบวัน', () => {
  it('ทุกลิงก์ในแถบแทนที่หน้าเดิม ไม่ต่อประวัติ', () => {
    const { container } = render(<DayStrip date="2026-12-12" />)
    const links = [...container.querySelectorAll('a')]
    expect(links.length).toBe(7) // ← · 5 วัน · →
    expect(links.map((a) => a.getAttribute('data-replace'))).toEqual(Array(7).fill('yes'))
  })
})

const show = () => {
  render(<PromoCarousel lead={[{ key: 'manifest', node: <p>มานิเฟส</p> }]} />)
  const box = screen.getByTestId('promo-carousel').firstElementChild as HTMLElement
  const at = () => [...box.querySelectorAll('[data-slide]')].map((e) => Number(e.getAttribute('data-slide')))
  const swipe = (dx: number) => {
    fireEvent.touchStart(box, { touches: [{ clientX: 200 }] })
    fireEvent.touchMove(box, { touches: [{ clientX: 200 + dx }] })
    fireEvent.touchEnd(box, { changedTouches: [{ clientX: 200 + dx }] })
  }
  return { box, at, swipe, on: () => at().indexOf(0) }
}

describe('PF3 แบนเนอร์เป็นวง', () => {
  it('ใบแรกอยู่ขวาของใบสุดท้าย และใบสุดท้ายอยู่ซ้ายของใบแรก', () => {
    expect(slideOffset(0, 5, 6)).toBe(1)
    expect(slideOffset(5, 0, 6)).toBe(-1)
    for (let at = 0; at < 6; at++) {
      expect([...Array(6).keys()].map((i) => slideOffset(i, at, 6)).sort((a, b) => a - b)).toEqual([-3, -2, -1, 0, 1, 2])
    }
  })
  it('ปัดต่อจากใบสุดท้าย: ใบแรกเลื่อนเข้ามาจากขวา ใบอื่นไม่โผล่ระหว่างทาง', () => {
    const { at, swipe, on, box } = show()
    expect(at().length).toBeGreaterThanOrEqual(5) // วงต้องมีอย่างน้อย 5 ใบ (ดูคอมเมนต์ slideOffset)
    for (let i = 0; i < 5; i++) swipe(-120)
    expect(on()).toBe(5)
    expect(at()[0]).toBe(1)
    swipe(-120)
    expect(on()).toBe(0)
    expect(at()[5]).toBe(-1)
    const seen = [...box.querySelectorAll<HTMLElement>('[data-slide]')].filter((e) => e.style.visibility !== 'hidden')
    expect(seen.length).toBe(3) // ใบที่โชว์ + ใบข้างๆ ซ้ายขวาที่อยู่นอกกรอบ
  })
  it('ปัดกลับจากใบแรก → ใบสุดท้าย', () => {
    const { swipe, on } = show()
    swipe(120)
    expect(on()).toBe(5)
  })
})

describe('PF4 จังหวะเลื่อนเอง', () => {
  it('ปัดแล้วนับ 4.5 วิใหม่ ไม่โดนเลื่อนซ้ำทันที', () => {
    const { swipe, on } = show()
    act(() => { vi.advanceTimersByTime(4400) })
    act(() => swipe(-120))
    expect(on()).toBe(1)
    act(() => { vi.advanceTimersByTime(1000) })
    expect(on()).toBe(1)
    act(() => { vi.advanceTimersByTime(3600) })
    expect(on()).toBe(2)
  })
  it('touch ถูกยกเลิก (เลื่อนหน้าขึ้นลง) → ยังเลื่อนเองต่อได้', () => {
    const { box, on } = show()
    fireEvent.touchStart(box, { touches: [{ clientX: 200 }] })
    fireEvent.touchCancel(box)
    act(() => { vi.advanceTimersByTime(4600) })
    expect(on()).toBe(1)
  })
})

describe('PF5 หน้าที่มี <Reveal> ไม่เป็นกล่องเลื่อนซ้อน', () => {
  it('กรอบเต็มจอที่ใช้ overflow-x-hidden ต้องมี overflow-x-clip ด้วย', () => {
    const pages = walk('features').filter((f) => /<Reveal[\s>]/.test(code(f)) && /min-h-screen[^"]*overflow-x-hidden/.test(code(f)))
    expect(pages.map((f) => f.split('/').pop()).sort()).toEqual(['ServiceHubScreen.tsx', 'V2HomeScreen.tsx'])
    for (const f of pages) expect(code(f), f).toMatch(/min-h-screen[^"]*overflow-x-hidden overflow-x-clip/)
  })
})
