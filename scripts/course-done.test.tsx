// @vitest-environment jsdom
// The course-finished screen (CIEL mumate-home-v3-001 slice 15) — Figma lc-06 (55745:327).
// Shown only when every episode is learned; the reward line only when the engine confirms it was paid (awarded now
// or capped because it was paid before); the share button is Figma's "แชร์ว่าเรียนจบ รับ +10 QI" (the engine's
// daily share line pays 10). ใช้เวลา and สิ่งที่ปลดล็อก are left out: no data and nothing to unlock.
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const h = vi.hoisted(() => ({ progress: { learned: [] as number[], total: 13, reward: 30, paid: undefined as boolean | undefined }, replaced: [] as string[] }))
vi.mock('next/router', () => ({ useRouter: () => ({ replace: (u: string) => { h.replaced.push(u); return Promise.resolve(true) }, push: vi.fn(), query: {} }) }))
vi.mock('next/head', () => ({ default: () => null }))
// eslint-disable-next-line @next/next/no-img-element
vi.mock('next/image', () => ({ default: (p: { src: string; alt: string }) => <img src={p.src} alt={p.alt} /> }))

import { DONE_HEADING, DONE_SHARE_LABEL, doneStats, isFinished } from '@/features/course/course-done'
import { CourseDoneScreen } from '@/features/course/CourseDoneScreen'
import { rewardPaid } from '@/lib/course/progress'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const all = Array.from({ length: 13 }, (_, i) => i + 1)

beforeEach(() => {
  h.replaced = []
  window.fetch = (async (u: RequestInfo) => {
    const url = String(u)
    const body = url.includes('/progress') ? h.progress : { loggedIn: true, access: true, via: 'member', episodes: [] }
    return new Response(JSON.stringify(body), { status: 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
})

describe('the words and the stats', () => {
  it('Figma\'s heading for the calendar course and the share label', () => {
    expect(DONE_HEADING.calendar).toEqual(['ยินดีด้วย', 'คุณอ่านปฏิทินดวงเองได้แล้ว'])
    expect(DONE_SHARE_LABEL).toBe('แชร์ว่าเรียนจบ รับ +10 QI')
  })
  it('finished only when every episode is learned', () => {
    expect(isFinished({ learned: all, total: 13, reward: 30 })).toBe(true)
    expect(isFinished({ learned: all.slice(1), total: 13, reward: 30 })).toBe(false)
    expect(isFinished(null)).toBe(false)
  })
  it('ได้รับ shows only when the engine confirmed payment', () => {
    expect(doneStats({ learned: all, total: 13, reward: 30, paid: true })).toEqual([{ label: 'บทเรียน', value: '13 / 13' }, { label: 'ได้รับ', value: '30 QI' }])
    expect(doneStats({ learned: all, total: 13, reward: 30, paid: false })).toEqual([{ label: 'บทเรียน', value: '13 / 13' }])
    expect(doneStats({ learned: all, total: 13, reward: 30 })).toEqual([{ label: 'บทเรียน', value: '13 / 13' }])
    expect(rewardPaid({ awarded: false, capped: true })).toBe(true)
    expect(rewardPaid({ awarded: false, capped: false })).toBe(false)
    expect(rewardPaid(null)).toBe(false)
  })
})

describe('the screen', () => {
  it('draws the card for a finished course', async () => {
    h.progress = { learned: all, total: 13, reward: 30, paid: true }
    render(<CourseDoneScreen slug="calendar" />)
    await waitFor(() => expect(screen.getByTestId('course-done-card')).toBeTruthy())
    expect(screen.getByTestId('course-done-card').textContent).toContain('คุณอ่านปฏิทินดวงเองได้แล้ว')
    expect(screen.getByTestId('course-done-stats').textContent).toBe('บทเรียน13 / 13ได้รับ30 QI')
    expect(screen.getByTestId('course-done-share').textContent).toBe('แชร์ว่าเรียนจบ รับ +10 QI')
    expect(h.replaced).toEqual([])
  })
  it('sends an unfinished member back to the course', async () => {
    h.progress = { learned: [1, 2], total: 13, reward: 30, paid: undefined }
    render(<CourseDoneScreen slug="calendar" />)
    await waitFor(() => expect(h.replaced).toContain('/course/calendar'))
    expect(screen.queryByTestId('course-done-card')).toBeNull()
  })
})

describe('the wiring', () => {
  it('the last learned episode opens the finished screen; a finished course re-asks the engine on GET', () => {
    expect(src('pages/course/[slug]/[ep].tsx')).toContain('if (slug && p?.finishedNow) void router.push(`/course/${slug}/done`)')
    const route = src('pages/api/course/[slug]/progress.ts')
    expect(route).toContain('const done = complete ? await payCourseReward(who.userId, slug) : null')
    expect(route).toContain('...(complete ? { paid: rewardPaid(done) } : null)')
  })
})
