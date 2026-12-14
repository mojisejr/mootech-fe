// @vitest-environment jsdom
// Fixes from the review before the release (CIEL mumate-home-v3-001 slice 29).
//
// MUTANT CONTRACT — each flips real behaviour, each goes RED here:
//   R1  a lookbehind comes back into client code                        → "chat" RED (iOS before 16.4 cannot compile it)
//   R2  a numbered answer restarts at 1 after a blank line              → "chat" RED
//   R3  a result whose friend row is gone is sent whole                 → "a result that outlives its friend" RED
//   R4  a friend who hid or blocked me is still readable in a result    → "hidden or blocked" RED
//   R5  the QI guide sells a line that grants nothing                   → "the QI guide" RED
//   R6  gender OTHER is written over the gender the chart uses          → "gender" RED
//   R7  the picker's saved friends leave the shared scroll              → "the friend picker" RED
//   R8  replaying a finished course opens the finished screen           → "the course" RED
import React from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const h = vi.hoisted(() => ({
  rows: [] as unknown[],
  hidden: [] as string[],
  selects: [] as unknown[][],
  sql: [] as string[],
  bazi: [] as Array<{ url: string; body: unknown }>,
}))

vi.mock('next/config', () => ({ default: () => ({ publicRuntimeConfig: {}, serverRuntimeConfig: {} }) }))
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), query: {}, pathname: '/v2/qi', isReady: true }) }))
vi.mock('react-cookie', () => ({ useCookies: () => [{}] }))
// eslint-disable-next-line @next/next/no-img-element
vi.mock('next/image', () => ({ default: (p: { src: string; alt: string }) => <img src={p.src} alt={p.alt} /> }))

const textOf = (q: unknown): string => {
  let out = ''
  const walk = (n: unknown): void => {
    if (!n || typeof n !== 'object') return
    if (Array.isArray(n)) return n.forEach(walk)
    const c = (n as object).constructor?.name
    if (c === 'StringChunk') { out += (n as { value: string[] }).value.join(''); return }
    if ('queryChunks' in n) return walk((n as { queryChunks: unknown }).queryChunks)
  }
  walk(q)
  return out
}
vi.mock('@/lib/db', () => {
  const chain = () => {
    const rows = h.selects.shift() ?? []
    const p = Object.assign(Promise.resolve(rows), {}) as unknown as Record<string, unknown>
    for (const k of ['from', 'where', 'limit', 'leftJoin', 'orderBy']) p[k] = () => p
    return p
  }
  return {
    db: {
      select: () => chain(),
      execute: async (q: unknown) => { h.sql.push(textOf(q)); return h.rows },
    },
  }
})
vi.mock('@/lib/v2/resolve-user', () => ({
  resolveSessionUserId: async () => ({ ok: true, userId: 'me' }),
  resolveRouteMember: async () => ({ ok: true, userId: 'me' }),
}))
vi.mock('@/lib/bazi-bridge/engine-birth', () => ({ mergeEngineBirth: async (_: string, b: unknown) => b }))
vi.mock('@/lib/bazi/fetch', () => ({
  baziFetch: async (url: string, init?: { body?: string }) => {
    h.bazi.push({ url, body: init?.body ? JSON.parse(init.body) : null })
    return new Response(JSON.stringify({ ok: true }), { status: 200 })
  },
}))
vi.mock('@/lib/v2/friend-privacy', async (orig) => ({
  ...(await orig<typeof import('@/lib/v2/friend-privacy')>()),
  mayReadMember: async (_viewer: string, member: string) => !h.hidden.includes(member),
  mayPairWith: async (_viewer: string, member: string) => !h.hidden.includes(member), // slice 33
}))

import { inlines, parseAnswer } from '@/features/v2-chat/answer-format'
import { AnswerBody } from '@/features/v2-chat/components/AnswerCard'
import pairRoute from '@/pages/api/v2/matching/[id]'
import workRoute from '@/pages/api/v2/matching/work/[id]'
import qiSpendRoute from '@/pages/api/qi-spend'
import { listRecentHistory } from '@/lib/matching/recent-history'
import { listRanWithMe } from '@/lib/v2/friend-link'
import { SPEND_AT_FEATURE, spendRowHref } from '@/features/v2-qi/qi-model'
import QiScreen from '@/features/v2-qi/components/QiScreen'
import { CompatSelectFriendModal } from '@/features/v2-service/components/CompatSelectFriendModal'
import { personBirthLine } from '@/features/v2-service/components/CompatResultHero'
import { CoursePlayer } from '@/features/course/CoursePlayer'
import { parseCourseProgress } from '@/features/course/useCourseProgress'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
type Res = { statusCode: number; body: any }
async function call(route: unknown, req: Record<string, unknown>): Promise<Res> {
  const res = { statusCode: 200, body: undefined as any, status(c: number) { this.statusCode = c; return this }, json(b: unknown) { this.body = b; return this }, setHeader() { return this } }
  await (route as (a: unknown, b: unknown) => Promise<void>)({ headers: {}, cookies: {}, query: {}, ...req }, res)
  return res
}
beforeEach(() => { cleanup(); h.rows = []; h.hidden = []; h.selects = []; h.sql = []; h.bazi = [] })

describe('chat', () => {
  it('R1 · no regular expression in client code uses a lookbehind', () => {
    const files = execFileSync('git', ['ls-files', 'features', 'components', 'lib', 'pages'], { encoding: 'utf8' })
      .split('\n').filter((f) => /\.(ts|tsx)$/.test(f) && !f.startsWith('pages/api/'))
    expect(files.length).toBeGreaterThan(100)
    expect(files.filter((f) => /\(\?<[=!]/.test(src(f)))).toEqual([])
  })
  it('a lone * is still dropped beside a word and kept between spaces', () => {
    const t = (s: string) => inlines(s).map((r) => r.text).join('')
    expect(t('*เน้น* นิด')).toBe('เน้น นิด')
    expect(t('ดีมาก*')).toBe('ดีมาก')
    expect(t('ราคา * ลด')).toBe('ราคา * ลด')
    expect(t('a*b')).toBe('a*b')
  })
  it('R2 · a numbered answer keeps its own numbers across blank lines and sub-lists', () => {
    const starts = (s: string) => parseAnswer(s).flatMap((b) => (b.type === 'ol' ? [b.start] : []))
    expect(starts('1. ก\n\n2. ข\n\n3. ค')).toEqual([1, 2, 3])
    expect(starts('1. ก\n   - ย่อย\n2. ข')).toEqual([1, 2])
    expect(starts('1. ก\n2. ข')).toEqual([1])
    const { container } = render(<AnswerBody text={'1. ก\n\n2. ข\n\n3. ค'} />)
    expect([...container.querySelectorAll('[data-testid="chat-answer-ol"] span[aria-hidden]')].map((e) => e.textContent)).toEqual(['1', '2', '3'])
  })
})

const person = { displayName: 'เพื่อน', elementTh: 'ดิน', birthDate: '1990-03-15', birthTime: '09:30', chart: { birthDate: '1990-03-15' } }
const pairRow = (over: Record<string, unknown>) => ({
  result: JSON.stringify({ me: {}, you: person, pairMatch: { overall: { percent: 60, grade: 'B' }, persons: { a: {}, b: person } } }),
  type: 'COLLEAGUE', user_name: 'ฉัน', friend_name: 'เพื่อน', friend_is_member: false, friend_member_id: '', friend_row_id: 'f1', ...over,
})
const pair = async (over: Record<string, unknown>) => { h.rows = [pairRow(over)]; return call(pairRoute, { method: 'GET', query: { id: 'm1' } }) }

describe('a result that outlives its friend', () => {
  // Slice 31, D9 (owner 2026-12-13) replaced "the reading stays": once the friend is removed, the result is gone too.
  it('R3 · pair: the friend row is gone → 404, and nothing of the friend is sent', async () => {
    const r = await pair({ friend_is_member: null, friend_member_id: null, friend_name: null, friend_row_id: null })
    expect(r.statusCode).toBe(404)
    expect(JSON.stringify(r.body)).not.toContain('1990')
    expect(JSON.stringify(r.body)).not.toContain('09:30')
  })
  it('the stripped person block still has no birth line (used by a gone friend in the colleague result)', () => {
    expect(personBirthLine({ displayName: 'เพื่อน', elementTh: 'ดิน' })).toBe('')
  })
  it('pair: a friend the member typed in keeps their birth; a friend in the app does not', async () => {
    expect((await pair({})).body.result).toContain('1990-03-15')
    const inApp = await pair({ friend_is_member: true, friend_member_id: 'm' })
    expect(inApp.body.result).not.toContain('1990')
    expect(JSON.parse(inApp.body.result).you.inApp).toBe(true)
  })
  it('R3 · colleague: the gone friend\'s chart is not sent, the typed friend\'s is', async () => {
    const r = await work([{ slot: 0, isMember: null, memberId: null }, { slot: 1, isMember: false, memberId: '' }])
    expect(r.statusCode).toBe(200)
    const bySlot = Object.fromEntries(r.body.entries.map((e: { slot: number }) => [e.slot, e]))
    expect(bySlot[0].chart).toBeUndefined()
    expect(bySlot[0].person.inApp).toBe(false)
    expect(bySlot[1].chart).toEqual({ birthDate: '1985-01-01' })
  })
  it('a friend in the app cannot be edited, so their row is never read back', () => {
    expect(src('lib/v2/friend-store.ts')).toContain('eq(memberWithFriend.userId, input.userId), eq(memberWithFriend.isMember, false))')
  })
})

async function work(people: Array<{ slot: number; isMember: boolean | null; memberId: string | null }>) {
  const comparison = {
    candidates: people.map((p) => ({ index: p.slot, rankScore: 80 - p.slot, grade: 'A', roles: [] })),
    ranking: people.map((p) => p.slot),
    charts: { self: {}, candidates: [{ birthDate: '1990-03-15' }, { birthDate: '1985-01-01' }] },
  }
  h.selects = [[{ matchingId: 'w1', createAt: 'x', result: JSON.stringify(comparison) }], people.map((p) => ({ friendId: `f${p.slot}`, name: 'ก', timeKnown: true, ...p }))]
  return call(workRoute, { method: 'GET', query: { id: 'w1' } })
}

describe('hidden or blocked', () => {
  it('R4 · pair: a friend in the app who hid from me answers 404, like an id that does not exist', async () => {
    h.hidden = ['m-hid']
    expect((await pair({ friend_is_member: true, friend_member_id: 'm-hid' })).statusCode).toBe(404)
    expect((await pair({ friend_is_member: true, friend_member_id: 'm-open' })).statusCode).toBe(200)
  })
  it('R4 · colleague: only that person leaves; nobody left → 404', async () => {
    h.hidden = ['m-hid']
    const r = await work([{ slot: 0, isMember: true, memberId: 'm-hid' }, { slot: 1, isMember: false, memberId: '' }])
    expect(r.body.entries.map((e: { slot: number }) => e.slot)).toEqual([1])
    expect((await work([{ slot: 0, isMember: true, memberId: 'm-hid' }])).statusCode).toBe(404)
  })
  it('R4 · the recent list and "ดูดวงคู่กับคุณแล้ว" leave them out too', async () => {
    await listRecentHistory('me')
    expect(h.sql[0]).toMatch(/NOT COALESCE\(f\.is_member AND \([\s\S]*friend_privacy[\s\S]*friend_block[\s\S]*\), false\)/)
    h.sql = []
    await listRanWithMe('me')
    expect(h.sql[0]).toMatch(/matching_type = 'LOVE'\s+AND NOT \([\s\S]*friend_privacy/)
  })
})

describe('the QI guide', () => {
  const line = (code: string, credits: number) => ({ code, qi: 10, title: code, note: '', grant: { type: 'credit' as const, kind: 'card_use' as const, credits } })
  it('R5 · a line that grants nothing leads to its feature and opens no sheet', async () => {
    vi.stubGlobal('fetch', vi.fn(async (u: string) => ({
      ok: true, status: 200,
      json: async () => (String(u).includes('qi-wallet') ? { qi: 1000, history: [] } : String(u).includes('qi-catalog') ? { earn: [], spend: [line('friend_reading', 0), line('something_new', 0), line('card_use', 1)] } : {}),
    })))
    render(<QiScreen />)
    const row = await waitFor(() => screen.getByTestId('qi-redeem-friend_reading'))
    expect(row.tagName).toBe('A')
    expect(row.getAttribute('href')).toBe('/v2/friends')
    expect(screen.getByTestId('qi-redeem-something_new').tagName).toBe('DIV') // no page known: shown, not sold
    fireEvent.click(screen.getByTestId('qi-redeem-card_use'))
    await waitFor(() => expect(screen.getByTestId('qi-spend-title')).toBeTruthy())
    vi.unstubAllGlobals()
  })
  it('R5 · /api/qi-spend refuses those codes before the engine, and lets the others through', async () => {
    for (const code of [...Object.keys(SPEND_AT_FEATURE), 'FRIEND_READING']) {
      expect((await call(qiSpendRoute, { method: 'POST', body: { code } })).statusCode).toBe(400)
    }
    expect(h.bazi).toEqual([])
    expect((await call(qiSpendRoute, { method: 'POST', body: { code: 'card_use' } })).statusCode).toBe(200)
    expect(h.bazi[0].body).toEqual({ anonId: 'me', code: 'card_use' })
  })
  it('every page a row leads to exists', () => {
    const pages = execFileSync('git', ['ls-files', 'pages/v2'], { encoding: 'utf8' }).split('\n')
    for (const href of Object.values(SPEND_AT_FEATURE)) {
      const p = `pages${href}`
      expect(pages.some((f) => f === `${p}.tsx` || f === `${p}/index.tsx`), href).toBe(true)
    }
    expect(spendRowHref(line('matching_slot', 1))).toBeNull()
  })
})

describe('gender', () => {
  it('R6 · only the two genders a chart can be computed from are written back', () => {
    expect(src('pages/api/profile.ts')).toContain('const CHART_GENDERS = new Set(["MALE", "FEMALE"])')
    expect(src('pages/api/profile.ts')).toContain('if (!CHART_GENDERS.has(value)) return false')
  })
})

describe('the friend picker', () => {
  it('R7 · in-app friends and saved friends share one scroll, and neither is squeezed', async () => {
    render(<CompatSelectFriendModal title="เลือก" onClose={() => {}} onSelect={() => {}} onAddNew={() => {}} onPickInApp={() => {}}
      inApp={[1, 2, 3].map((n) => ({ pairId: `p${n}`, name: `คน ${n}`, pictureUrl: '', linked: false }))} friendQuota={{ state: 'unknown' } as never} />)
    const scroll = screen.getByTestId('compat-select-scroll')
    expect(scroll.className).toContain('overflow-y-auto')
    expect(scroll.contains(screen.getByTestId('compat-inapp-list'))).toBe(true)
    const list = screen.getByTestId('compat-friend-list')
    expect(scroll.contains(list)).toBe(true)
    expect(list.className).toContain('shrink-0')
    expect(list.className).not.toContain('overflow')
  })
})

describe('the course', () => {
  it('R8 · only the write that completes the course says finishedNow', () => {
    expect(parseCourseProgress({ learned: [1], total: 1, reward: 30, finishedNow: true })?.finishedNow).toBe(true)
    expect(parseCourseProgress({ learned: [1], total: 1, reward: 30, finishedNow: false })?.finishedNow).toBeUndefined()
    const page = src('pages/course/[slug]/[ep].tsx')
    expect(page).toContain('if (slug && p?.finishedNow) void router.push(`/course/${slug}/done`)')
    expect(page).toContain('onEnded: () => void openFinished()')
    expect(page).not.toContain('isFinished')
  })
  it('the player reports the end once each time the clip gets there', () => {
    const ended = vi.fn()
    render(<CoursePlayer videoId="v" title="t" onEnded={ended} />)
    const state = (playerState: number) => act(() => {
      window.dispatchEvent(new MessageEvent('message', { origin: 'https://www.youtube-nocookie.com', data: JSON.stringify({ event: 'infoDelivery', info: { playerState } }) }))
    })
    state(1); expect(ended).toHaveBeenCalledTimes(0)
    state(0); state(0); expect(ended).toHaveBeenCalledTimes(1)
    state(1); state(0); expect(ended).toHaveBeenCalledTimes(2)
  })
})
