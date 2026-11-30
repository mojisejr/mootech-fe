// @vitest-environment jsdom
// Home v3 slice 7 — FOMO 01's five-element goal message (Figma FOMO page note 01; plan revision 0.9).
//
// Pins: the message comes from the missions board the missions screen reads; it shows while 1 to 4 elements are
// collected and the bonus is not received, names the element when one is missing, takes the bonus from the
// board, is green and opens the missions screen, comes after the orange and the streak messages, and an
// unreadable or malformed board shows nothing.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { cleanup, render, renderHook, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

vi.mock('next/link', () => ({ default: ({ href, children, className, 'data-testid': tid }: { href: string; children: React.ReactNode; className?: string; 'data-testid'?: string }) => (
  <a href={href} className={className} data-testid={tid}>{children}</a>
) }))

import { elementGoal, elementGoalText, elementGoalPill } from '@/features/v2-home/fomo-goal'
import { stripMessage } from '@/features/v2-home/fomo-free'
import { qiFomo } from '@/features/v2-home/fomo-qi'
import { ElementGoalLine } from '@/features/v2-home/components/ElementGoalLine'
import { useHomeElementGoal } from '@/features/v2-home/hooks/useHomeElementGoal'

const ROOT = process.cwd()
const src = (p: string) => readFileSync(join(ROOT, p), 'utf8')
const KEYS = ['wood', 'metal', 'fire', 'earth', 'water']
const goals = (have: string[], bonusQi = 1000) => ({ element: { target: 5, collected: have.length, bonusQi, elements: KEYS.map((key) => ({ key, collected: have.includes(key) })) } }) as never

describe('home v3 slice 7 — the rule', () => {
  it('1 to 4 collected: the message', () => {
    expect(elementGoal(goals(['wood']))).toEqual({ missing: 4, missingNames: ['ทอง', 'ไฟ', 'ดิน', 'น้ำ'], bonusQi: 1000 })
    expect(elementGoal(goals(['wood', 'metal', 'fire', 'earth']))).toEqual({ missing: 1, missingNames: ['น้ำ'], bonusQi: 1000 })
  })
  it('none, all five, or the bonus received: no message', () => {
    expect(elementGoal(goals([]))).toBeNull()
    expect(elementGoal(goals(KEYS))).toBeNull()
    expect(elementGoal(goals(['wood', 'fire']), true)).toBeNull()
  })
  it('an unreadable or malformed board: no message', () => {
    expect(elementGoal(null)).toBeNull()
    expect(elementGoal({} as never)).toBeNull()
    expect(elementGoal({ element: { target: 5, collected: 'x', bonusQi: 1000, elements: [] } } as never)).toBeNull()
    expect(elementGoal(goals(['wood'], 0))).toBeNull()
  })
  it('the wording, with the bonus from the board', () => {
    expect(elementGoalText(elementGoal(goals(['wood', 'metal', 'fire', 'earth']))!)).toBe('ขาดอีกแค่ธาตุน้ำ ก็ครบ 5')
    expect(elementGoalText(elementGoal(goals(['wood', 'metal']))!)).toBe('อีกแค่ 3 ธาตุก็ครบ 5')
    expect(elementGoalPill(elementGoal(goals(['wood']))!)).toBe('รับ 1,000 QI')
    expect(elementGoalPill(elementGoal(goals(['wood'], 1500))!)).toBe('รับ 1,500 QI')
  })
  it('the strip: orange, then the streak, then the goal', () => {
    const g = elementGoal(goals(['wood']))
    expect(stripMessage(true, 3, g)).toBe('siamsi')
    expect(stripMessage(false, 3, g)).toBe('streak')
    expect(stripMessage(false, null, g)).toBe('element')
    expect(stripMessage(false, null, null)).toBeNull()
  })
  it('the bonus counts as received when the wallet shows it', () => {
    const at = (d: string) => `${d}T03:00:00.000Z`
    expect(qiFomo({ qi: 1000, history: [{ id: 1, qiDelta: 1000, reason: 'qi:earn:wuxing_matrix', createdAt: at('2026-11-20') }] }, 5, '2026-11-30')?.elementBonusReceived).toBe(true)
    expect(qiFomo({ qi: 0, history: [] }, 5, '2026-11-30')?.elementBonusReceived).toBe(false)
  })
})

describe('home v3 slice 7 — the line and the read', () => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })

  it('the green strip opens the missions screen', () => {
    render(<ElementGoalLine goal={elementGoal(goals(['wood', 'metal', 'fire', 'earth']))!} />)
    const line = screen.getByTestId('home-fomo-element')
    expect(line.textContent).toBe('ขาดอีกแค่ธาตุน้ำ ก็ครบ 5รับ 1,000 QI')
    expect(line.getAttribute('href')).toBe('/v2/qi/missions')
    expect(src('features/v2-home/components/ElementGoalLine.tsx')).toMatch(/<FomoStrip tone="goal" /)
  })

  it('home wires the goal after the other two messages', () => {
    const s = src('features/v2-home/components/V2HomeScreen.tsx')
    expect(s).toMatch(/const goal = elementGoal\(missionGoals, qiFomo\?\.elementBonusReceived\)/)
    expect(s).toMatch(/: strip === 'element' && goal \? <ElementGoalLine goal=\{goal\} \/> : null\}/)
  })

  it('reads the missions board, after the user row, and a failure is unknown', async () => {
    const urls: string[] = []
    let ok = true
    vi.stubGlobal('fetch', vi.fn(async (u: string) => { urls.push(String(u)); return { ok, status: ok ? 200 : 502, json: async () => ({ goals: goals(['wood']) }) } }))
    renderHook(() => useHomeElementGoal(false))
    expect(urls).toEqual([])
    const a = renderHook(() => useHomeElementGoal(true))
    await waitFor(() => expect(a.result.current?.element?.collected).toBe(1))
    expect(urls).toEqual(['/api/missions'])
    ok = false
    const b = renderHook(() => useHomeElementGoal(true))
    await waitFor(() => expect(urls).toHaveLength(2))
    expect(b.result.current).toBeNull()
    expect(src('features/v2-home/hooks/useHomeElementGoal.ts')).not.toMatch(/method:\s*['"]POST/)
  })
})
