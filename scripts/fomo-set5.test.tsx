// @vitest-environment jsdom
// FOMO set 5 (CIEL mumate-home-v3-001 slice 12) — Figma FOMO page 55755:7253, note 16 (55755:10974), card 55755:10889.
//
// Pins:
//   16 · On a course started and not finished, the progress card says "เรียนไปแล้ว N จาก M บท", the bar, and the row
//        "เรียนอีก K บทก็จบคอร์ส" with a "รับ X QI" pill; a tap opens the next unlearned episode.
//   An episode is learned once 90% of its video has been PLAYED (seeking does not count) — owner 2026-12-02.
//   Free viewers see the card too; a paid episode without access cannot be recorded (403) — owner 2026-12-02.
//   The completion reward is paid by the server through the engine's course_done_<slug> (limit once); the amount
//   is read from the engine catalog; /api/qi-earn still refuses it — owner 2026-12-02.
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const h = vi.hoisted(() => ({
  executes: [] as Array<{ text: string; values: unknown[] }>,
  learned: [] as number[],
  session: true,
  access: false,
  fetches: [] as Array<{ url: string; body: unknown }>,
}))

function sqlOf(q: { queryChunks?: unknown } | null | undefined): { text: string; values: unknown[] } {
  let text = ''
  const values: unknown[] = []
  const walk = (node: unknown, inChunk: boolean): void => {
    if (node === null || node === undefined) return
    if (typeof node === 'string') { if (inChunk) text += node; else { values.push(node); text += '?' } return }
    if (typeof node !== 'object') { values.push(node); text += '?'; return }
    if (Array.isArray(node)) return node.forEach((n) => walk(n, inChunk))
    const ctor = (node as object).constructor?.name
    if (ctor === 'Param') { values.push((node as { value: unknown }).value); text += '?'; return }
    if (ctor === 'StringChunk') return walk((node as { value: unknown[] }).value, true)
    if ('queryChunks' in node) return walk((node as { queryChunks: unknown }).queryChunks, false)
  }
  walk(q?.queryChunks, false)
  return { text, values }
}

vi.mock('@/lib/db', () => ({
  db: {
    execute: async (q: { queryChunks?: unknown }) => {
      const s = sqlOf(q)
      h.executes.push(s)
      if (s.text.includes('INSERT INTO course_progress')) { const ep = s.values.find((v) => typeof v === 'number') as number; if (!h.learned.includes(ep)) h.learned.push(ep); return [] }
      if (s.text.includes('FROM course_progress')) return [...h.learned].sort((a, b) => a - b).map((ep) => ({ ep }))
      return []
    },
  },
}))
vi.mock('@/lib/v2/resolve-user', () => ({
  resolveRouteMember: async () => (h.session ? { ok: true, userId: 'me' } : { ok: false, status: 401, body: { error: 'not signed in' } }),
}))
vi.mock('@/lib/course/access', () => ({ courseAccessFor: async () => ({ access: h.access, via: h.access ? 'purchase' : null }) }))
vi.mock('@/lib/bazi/fetch', () => ({
  baziFetch: async (url: string, init?: { body?: string }) => {
    h.fetches.push({ url, body: init?.body ? JSON.parse(init.body) : null })
    if (url.endsWith('/api/qi/catalog')) return new Response(JSON.stringify({ earn: [{ code: 'course_done_calendar', qi: 30 }] }), { status: 200 })
    if (url.endsWith('/api/qi/earn')) return new Response(JSON.stringify({ awarded: true }), { status: 200 })
    return new Response('{}', { status: 404 })
  },
}))

import { LEARNED_AT, learnedCount, nextEpisode, playedStep, progressFomo, progressHead, reachedLearned, showProgress } from '@/features/course/course-progress'
import { CourseProgressCard } from '@/features/course/CourseProgressCard'
import { parseCourseProgress } from '@/features/course/useCourseProgress'
import { rewardCode } from '@/lib/course/progress'
import progressHandler from '@/pages/api/course/[slug]/progress'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

async function call(method: string, query: Record<string, string>, body?: unknown) {
  const res = { statusCode: 200, body: undefined as unknown, headers: {} as Record<string, string>,
    status(c: number) { this.statusCode = c; return this }, json(b: unknown) { this.body = b; return this },
    setHeader(k: string, v: string) { this.headers[k] = v } }
  await progressHandler({ method, query, body } as never, res as never)
  return res
}

beforeEach(() => { h.executes = []; h.learned = []; h.session = true; h.access = false; h.fetches = [] })

describe('16 · the words', () => {
  const p = { learned: [1, 2], total: 13, reward: 30 }
  it('Figma\'s head, percent and line, with the reward pill', () => {
    expect(progressHead(p)).toEqual({ text: 'เรียนไปแล้ว 2 จาก 13 บท', percent: 15 })
    expect(progressFomo(p)).toEqual({ line: 'เรียนอีก 11 บทก็จบคอร์ส', pill: 'รับ 30 QI' })
    expect(progressFomo({ ...p, reward: null }).pill).toBeNull()
  })
  it('shows while started and not finished; the tap goes to the first unlearned episode', () => {
    expect(showProgress({ ...p, learned: [] })).toBe(false)
    expect(showProgress(p)).toBe(true)
    expect(showProgress({ ...p, learned: Array.from({ length: 13 }, (_, i) => i + 1) })).toBe(false)
    expect(nextEpisode({ ...p, learned: [1, 2, 4] })).toBe(3)
    expect(learnedCount({ ...p, learned: [1, 1, 2, 99] })).toBe(2)
  })
})

describe('16 · what counts as learned', () => {
  it('90% of the video actually played; a jump of more than 2 s is a seek and counts nothing', () => {
    expect(LEARNED_AT).toBe(0.9)
    expect(playedStep(10, 11)).toBe(1)
    expect(playedStep(10, 290)).toBe(0) // seek to the end
    expect(playedStep(50, 20)).toBe(0) // seek back
    expect(reachedLearned(269, 300)).toBe(false)
    expect(reachedLearned(270, 300)).toBe(true)
    expect(reachedLearned(10, 0)).toBe(false)
  })
  it('the player counts played seconds and calls onLearned once; the episode page records it for a signed-in member', () => {
    const player = src('features/course/CoursePlayer.tsx')
    expect(player).toContain('p.total += playedStep(p.last, info.currentTime)')
    expect(player).toContain('if (!p.done && reachedLearned(p.total, p.duration)) { p.done = true; learnedCb.current?.() }')
    const page = src('pages/course/[slug]/[ep].tsx')
    expect(page).toContain("slug && s.status === 'ok' && s.loggedIn")
    expect(page).toContain('onLearned: () => { learned.current = recordLearnedEp(slug, meta.ep) }')
  })
})

describe('16 · the progress route', () => {
  it('records a free episode once and answers learned, total and the catalog\'s reward', async () => {
    const res = await call('POST', { slug: 'calendar' }, { ep: 2 })
    expect(res.statusCode).toBe(200)
    expect(res.body).toEqual({ learned: [2], total: 13, reward: 30, finishedNow: false })
    const ins = h.executes.find((e) => e.text.includes('INSERT INTO course_progress'))!
    expect(ins.text).toContain('ON CONFLICT (user_id, course, ep) DO NOTHING')
    expect(ins.values).toEqual(['me', 'calendar', 2])
    expect(h.fetches.some((f) => f.url.endsWith('/api/qi/earn'))).toBe(false)
  })

  it('a paid episode without access is refused and nothing is written', async () => {
    const res = await call('POST', { slug: 'calendar' }, { ep: 8 })
    expect(res.statusCode).toBe(403)
    expect(h.executes).toHaveLength(0)
  })

  it('the last episode pays course_done_<slug> for the session member, server side', async () => {
    h.access = true
    h.learned = Array.from({ length: 12 }, (_, i) => i + 1)
    const res = await call('POST', { slug: 'calendar' }, { ep: 13 })
    expect(res.statusCode).toBe(200)
    expect((res.body as { awarded?: boolean; paid?: boolean }).awarded).toBe(true)
    expect((res.body as { paid?: boolean }).paid).toBe(true)
    expect((res.body as { finishedNow?: boolean }).finishedNow).toBe(true)
    // slice 29: replaying an episode of the finished course is not finishing it again
    expect(((await call('POST', { slug: 'calendar' }, { ep: 13 })).body as { finishedNow?: boolean }).finishedNow).toBe(false)
    const earn = h.fetches.find((f) => f.url.endsWith('/api/qi/earn'))!
    expect(earn.body).toEqual({ anonId: 'me', code: 'course_done_calendar', ref: 'calendar' })
    expect(rewardCode('life-matrix')).toBe('course_done_life_matrix')
  })

  it('bad episode 400, unknown course 404, not signed in 401', async () => {
    expect((await call('POST', { slug: 'calendar' }, { ep: 99 })).statusCode).toBe(400)
    expect((await call('GET', { slug: 'nope' })).statusCode).toBe(404)
    h.session = false
    expect((await call('GET', { slug: 'calendar' })).statusCode).toBe(401)
  })

  it('the client cannot claim the reward itself', () => {
    const earn = src('pages/api/qi-earn.ts')
    expect(earn).toContain('const SELF_CLAIM_CODES = new Set(["daily_login", "share", "install_pwa"])')
  })

  it('migration 0043 is additive and keyed per member, course and episode', () => {
    const m = src('lib/db/0043_course_progress.sql')
    expect(m).toContain('CREATE TABLE IF NOT EXISTS course_progress')
    expect(m).toContain('PRIMARY KEY (user_id, course, ep)')
    expect(m).not.toMatch(/\b(DROP|ALTER|DELETE|UPDATE)\b/)
  })
})

describe('16 · the card', () => {
  it('draws Figma\'s card with the row linking to the next episode; nothing before the first or after the last', () => {
    const { unmount } = render(<CourseProgressCard slug="calendar" progress={{ learned: [1, 2], total: 13, reward: 30 }} />)
    expect(screen.getByTestId('course-progress').textContent).toContain('เรียนไปแล้ว 2 จาก 13 บท15%')
    const row = screen.getByTestId('course-progress-fomo')
    expect(row.getAttribute('href')).toBe('/course/calendar/3')
    expect(row.textContent).toBe('เรียนอีก 11 บทก็จบคอร์สรับ 30 QI')
    unmount()
    render(<CourseProgressCard slug="calendar" progress={{ learned: [], total: 13, reward: 30 }} />)
    expect(screen.queryByTestId('course-progress')).toBeNull()
  })

  it('both course pages read progress once signed in and put the card first', () => {
    for (const [p, slug] of [['pages/course/calendar/index.tsx', 'calendar'], ['pages/course/life-matrix/index.tsx', 'life-matrix']]) {
      const page = src(p)
      expect(page).toContain(`useCourseProgress('${slug}', s.status === 'ok' && s.loggedIn)`)
      expect(page).toContain('<CourseProgressCard slug={COURSE.slug} progress={progress} />')
    }
  })

  it('reads the route\'s answer defensively', () => {
    expect(parseCourseProgress({ learned: [1, 'x', 2], total: 13, reward: 30 })).toEqual({ learned: [1, 2], total: 13, reward: 30, rewarded: false })
    expect(parseCourseProgress({ learned: [1], total: 1, reward: 30, paid: true })?.paid).toBe(true)
    expect(parseCourseProgress({ total: 0 })).toBeNull()
    expect(parseCourseProgress(null)).toBeNull()
  })
})
