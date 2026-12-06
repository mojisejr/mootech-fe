// @vitest-environment jsdom
// CIEL mumate-home-v3-001 plan 1.9, slice 25 (owner, design D, 2026-12-07): the blue fortune card fits the first
// screen. Home passes no strip (scripts/home-v3-week-strip.test.tsx pins that), the grade box is 60 px, the
// headline and the header text follow the screen width, and below 400 px the header drops "สวัสดีคุณ", shortens
// "ธาตุของคุณคือ" to "คุณธาตุ" and puts ดูดวงของฉัน at the end of the element line.
// jsdom applies no media queries, so the narrow-screen rules are pinned as classes; the sizes they give were
// measured in a real browser at 360, 390 and 412 px (slice 25's closeout).
import React from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

vi.mock('next/image', () => ({ default: () => null }))
vi.mock('next/link', () => ({ default: ({ href, children, className, 'data-testid': tid }: { href: string; children: React.ReactNode; className?: string; 'data-testid'?: string }) => (
  <a href={href} className={className} data-testid={tid}>{children}</a>
) }))

import { HomeFortuneCard } from '@/features/v2-home/components/HomeFortuneCard'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
afterEach(cleanup)

const card = {
  grade: 'C+', percent: 52, verdict: 'neutral' as const, headline: 'วันนี้พอไปได้ ไม่หวือหวา', suitable: 'อยู่กับเพื่อน', avoid: 'ไปที่ทำงาน',
  dateLine: '7 ธันวาคม 2569', dayWord: 'วันนี้', date: '2026-12-07', dayColors: [], chartColors: [],
}

describe('slice 25 — the card', () => {
  it('the grade box is 60 px with a 32 px grade; the headline follows the width, 19 px at most', () => {
    render(<HomeFortuneCard {...card} />)
    expect(screen.getByTestId('home-fortune-grade-box').className).toContain('size-[60px]')
    expect(screen.getByTestId('fortune-grade').className).toContain('text-[32px]')
    expect(screen.getByTestId('fortune-headline').className).toContain('text-[length:clamp(16px,4.7vw,19px)]')
    expect(screen.getByTestId('fortune-date').textContent).toBe('ดวงวันนี้ · 7 ธันวาคม 2569')
  })

  it('suitable and avoid stay stacked; below 400 px the buttons keep one line', () => {
    render(<HomeFortuneCard {...card} onShare={() => {}} />)
    const suitable = screen.getByTestId('home-fortune-suitable')
    expect(suitable.parentElement?.className).toContain('flex-col')
    expect(suitable.parentElement?.className).not.toContain('grid')
    for (const id of ['home-fortune-full', 'home-fortune-share']) {
      expect(screen.getByTestId(id).className).toContain('whitespace-nowrap')
      expect(screen.getByTestId(id).className).toContain('max-[399px]:text-[14px]')
    }
  })
})

describe('slice 25 — the header', () => {
  const s = src('features/v2-home/components/V2HomeScreen.tsx')
  const header = s.slice(s.indexOf('<header data-testid="home-header"'), s.indexOf('</header>'))

  it('below 400 px: no สวัสดีคุณ, and ดูดวงของฉัน shares the element line\'s row', () => {
    expect(header).toContain('<span data-testid="greeting-hello" className="max-[399px]:hidden">สวัสดีคุณ</span>')
    const row = header.slice(header.indexOf('data-testid="home-element-row"'))
    expect(row).toMatch(/max-\[399px\]:flex-row/)
    expect(row.indexOf('<ElementLine')).toBeLessThan(row.indexOf('data-testid="home-my-destiny"'))
  })

  it('the element line: "ธาตุของคุณคือ " from 400 px, "คุณธาตุ" below, and the ดิถี band is never shortened', () => {
    const line = s.slice(s.indexOf('data-testid="element-line"'), s.indexOf('</p>', s.indexOf('data-testid="element-line"')))
    expect(line).toContain('<span className="max-[399px]:hidden">ธาตุของคุณคือ </span><span className="hidden max-[399px]:inline">คุณธาตุ</span>{element.elementTh}')
    expect(line).toContain('text-[length:clamp(14px,4vw,16px)]')
    expect(line).toContain('element.strengthLabel.trim()')
  })
})
