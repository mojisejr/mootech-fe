// @vitest-environment jsdom
// Home v3 slice 6 — แชร์ให้เพื่อน on the fortune card (Figma 55755:1031; plan revision 0.8).
//
// Pins: the share goes through the app's own share system (shareAsInvite, the member's invite link and a
// snapshot), carries the day on screen with the owner's content and never the avoid line or birth data, uses
// a neutral image, claims the +N QI share line once and reports the engine's own amount, and the button sits
// beside ดูดวงฉันแบบเต็ม only when the card is given onShare.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const shares: unknown[] = []
let shareResult: 'shared' | 'copied' | 'failed' = 'shared'
vi.mock('@/lib/v2/share-invite', () => ({ shareAsInvite: async (a: unknown) => { shares.push(a); return shareResult } }))
vi.mock('next/config', () => ({ default: () => ({ publicRuntimeConfig: {}, serverRuntimeConfig: {} }) }))
vi.mock('next/router', () => ({ useRouter: () => ({ pathname: '/v2', push: vi.fn(), query: {}, isReady: true }) }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('next/link', () => ({ default: ({ href, children, className, 'data-testid': tid }: { href: string; children: React.ReactNode; className?: string; 'data-testid'?: string }) => (
  <a href={href} className={className} data-testid={tid}>{children}</a>
) }))
vi.mock('@/lib/auth/use-current-user', () => ({ useCurrentUser: () => ({ user: null, loading: false }) }))
vi.mock('@/lib/analytics/track', () => ({ track: () => ({ ok: true }) }))

import { dayShare, shareNote, SHARE_IMAGE } from '@/features/v2-home/fortune-share'
import { HomeFortuneCard } from '@/features/v2-home/components/HomeFortuneCard'
import { LoadedFortune } from '@/features/v2-home/components/V2HomeScreen'
import { resetWeekMemo } from '@/features/v2-home/hooks/useWeekStrip'
import { resetDayColorsMemo } from '@/features/v2-home/hooks/useDayColors'

const ROOT = process.cwd()
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8')
const base = { date: '2026-11-30', today: '2026-11-30', grade: 'B', percent: 75, headline: 'วันนี้ดวงดี', suitable: 'เริ่มงานใหม่ / เจรจา', colors: ['เขียว', 'ขาว'], gradeColor: '#66BB6A' }

describe('home v3 slice 6 — what is shared', () => {
  it('today: the owner\'s wording and content', () => {
    const s = dayShare(base)
    expect(s.title).toBe('ดวงวันนี้ของฉัน')
    expect(s.text).toBe('ดวงวันนี้ของฉัน: เกรด B 75% — วันนี้ดวงดี · มาดูดวงของคุณกับ Mumate')
    expect(s.og.summary).toBe('เกรด B 75% — วันนี้ดวงดี\nเหมาะกับวันนี้: เริ่มงานใหม่\nสีมงคลวันนี้: เขียว · ขาว')
    expect(s.og.subtitle).toBe('30 พฤศจิกายน 2569')
    expect(s.og.tag).toBe('ดวงรายวัน')
    expect(s.og.image).toBe(SHARE_IMAGE)
    expect(s.og.skills).toEqual([{ label: 'ดวงวันนี้', percent: 75, grade: 'B', color: '#66BB6A', top: true }])
    // the friend's page shows the card only for a public snapshot with text; fullText = summary (deduped there)
    expect(s.og.isPublic).toBe(true)
    expect(s.og.fullText).toBe(s.og.summary)
  })

  it('another day says วันที่ N, never วันนี้', () => {
    const s = dayShare({ ...base, date: '2026-12-03', headline: 'ดวงดี' }) // the headline is the engine's own words
    expect(s.title).toBe('ดวงวันที่ 3 ของฉัน')
    expect(s.text.startsWith('ดวงวันที่ 3 ของฉัน: ')).toBe(true)
    expect(s.og.summary).toContain('เหมาะกับวันที่ 3: ')
    expect(s.og.summary).toContain('สีมงคลวันที่ 3: ')
    expect(JSON.stringify(s)).not.toContain('วันนี้')
  })

  it('missing parts drop out instead of showing empty labels', () => {
    const s = dayShare({ ...base, grade: '', suitable: '', colors: [], headline: '' })
    expect(s.og.summary).toBe('75%')
    expect(s.text).toBe('ดวงวันนี้ของฉัน: 75% · มาดูดวงของคุณกับ Mumate')
  })

  it('the note reports what the engine credited', () => {
    expect(shareNote({ awarded: true, earnedQi: 10 }, 'shared')).toBe('รับ +10 QI แล้ว 🎉')
    expect(shareNote({ capped: true }, 'shared')).toBe('วันนี้รับ QI จากการแชร์ไปแล้ว')
    expect(shareNote(null, 'shared')).toBe('')
    expect(shareNote({ awarded: true, earnedQi: 10 }, 'copied')).toBe('คัดลอกลิงก์แล้ว ส่งให้เพื่อนได้เลย · รับ +10 QI แล้ว 🎉')
    expect(shareNote({ awarded: true, earnedQi: 10 }, 'failed')).toBe('แชร์ไม่สำเร็จ ลองอีกครั้ง')
  })

  it('it rides the app\'s share system and shares nothing personal by construction', () => {
    const s = src('features/v2-home/fortune-share.ts')
    expect(s).not.toMatch(/\.avoid\b|\bdob\b|mascotCharacter/)
    const screenSrc = src('features/v2-home/components/V2HomeScreen.tsx')
    expect(screenSrc).toMatch(/import \{ shareAsInvite \} from '@\/lib\/v2\/share-invite'/)
    expect(screenSrc).toMatch(/body: JSON\.stringify\(\{ code: 'share' \}\)/)
  })
})

describe('home v3 slice 6 — the button', () => {
  afterEach(cleanup)
  const card = { percent: 75, grade: 'B', verdict: 'good' as const, headline: 'h', dateLine: '', date: '2026-11-30', suitable: 'a', avoid: 'b', dayColors: [], chartColors: [] }

  it('sits beside ดูดวงฉันแบบเต็ม when given onShare, with its note', () => {
    const onShare = vi.fn()
    render(<HomeFortuneCard {...card} onShare={onShare} shareNote="รับ +10 QI แล้ว 🎉" />)
    expect(screen.getByTestId('home-fortune-full')).toBeTruthy()
    fireEvent.click(screen.getByTestId('home-fortune-share'))
    expect(onShare).toHaveBeenCalledTimes(1)
    expect(screen.getByTestId('home-fortune-share-note').textContent).toBe('รับ +10 QI แล้ว 🎉')
  })

  it('without onShare there is no button', () => {
    render(<HomeFortuneCard {...card} />)
    expect(screen.queryByTestId('home-fortune-share')).toBeNull()
  })
})

describe('home v3 slice 6 — sharing from home', () => {
  const urls: string[] = []
  let earn: unknown
  beforeEach(() => {
    shares.length = 0
    urls.length = 0
    shareResult = 'shared'
    earn = { awarded: true, capped: false, earnedQi: 10 }
    resetWeekMemo(); resetDayColorsMemo()
    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input)
      urls.push(url)
      const ok = (j: unknown) => ({ ok: true, json: async () => j }) as Response
      if (url === '/api/qi-earn') return ok(earn)
      if (url.startsWith('/api/v2/day-colors')) return ok({ colors: [{ element: 'ไม้', colors: 'เขียว' }] })
      return ok({})
    })
  })
  afterEach(() => { cleanup(); vi.restoreAllMocks() })

  const fortune = { percent: 75, grade: 'B', verdict: 'good' as const, headline: 'วันนี้ดวงดี', date: '2026-11-30', best: { text: 'เริ่มงานใหม่ / เจรจา' }, worst: { text: 'ตัดสินใจด้วยอารมณ์' }, chartElements: ['ไม้'] }
  const person = { dob: '1990-03-15', time: '08:30', gender: 'male' } as never

  it('claims the share line once, shares the day on screen, and never the avoid line or the birth date', async () => {
    render(<LoadedFortune fortune={fortune} person={person} />)
    fireEvent.click(screen.getByTestId('home-fortune-share'))
    await waitFor(() => expect(screen.getByTestId('home-fortune-share-note').textContent).toBe('รับ +10 QI แล้ว 🎉'))
    expect(urls.filter((u) => u === '/api/qi-earn')).toHaveLength(1)
    expect(shares).toHaveLength(1)
    const sent = JSON.stringify(shares[0])
    expect(sent).toContain('ดวงวันนี้ของฉัน')
    expect(sent).not.toContain('ตัดสินใจด้วยอารมณ์')
    expect(sent).not.toContain('1990')
    // a second share today: no second claim, and it reads as already credited
    fireEvent.click(screen.getByTestId('home-fortune-share'))
    await waitFor(() => expect(shares).toHaveLength(2))
    expect(urls.filter((u) => u === '/api/qi-earn')).toHaveLength(1)
    await waitFor(() => expect(screen.getByTestId('home-fortune-share-note').textContent).toBe('วันนี้รับ QI จากการแชร์ไปแล้ว'))
  })

  it('an unreachable share line still shares, and tries the line again next time', async () => {
    earn = null
    render(<LoadedFortune fortune={fortune} person={person} />)
    fireEvent.click(screen.getByTestId('home-fortune-share'))
    await waitFor(() => expect(shares).toHaveLength(1))
    fireEvent.click(screen.getByTestId('home-fortune-share'))
    await waitFor(() => expect(shares).toHaveLength(2))
    expect(urls.filter((u) => u === '/api/qi-earn')).toHaveLength(2)
  })
})
