// @vitest-environment jsdom
// The Friends page as in Figma (CIEL mumate-home-v3-001 slice 19; Figma page Friends 55717:240), owner 2026-12-02:
//   in-app friends see element, birth day+month and match by default, never birth time or chart; each member can
//   hide their reading from one friend, who then sees ส่วนตัว; block hides both ways; report is stored, not told.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const h = vi.hoisted(() => ({ executes: [] as Array<{ text: string; values: unknown[] }>, rows: [] as unknown[], member: 'm1' as string | null }))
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
vi.mock('@/lib/db', () => ({ db: { execute: async (q: { queryChunks?: unknown }) => {
  const s = sqlOf(q); h.executes.push(s)
  if (s.text.includes('SELECT member_id FROM member_with_friend')) return h.member ? [{ member_id: h.member }] : []
  return h.rows
} } }))
vi.mock('@/lib/v2/resolve-user', () => ({ resolveRouteMember: async () => ({ ok: true, userId: 'me' }) }))
vi.mock('next/config', () => ({ default: () => ({ publicRuntimeConfig: {}, serverRuntimeConfig: {} }) }))
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), query: {}, pathname: '/v2/friends', asPath: '/v2/friends', isReady: true }) }))

import { mayReadMember, privacyOfMyRows } from '@/lib/v2/friend-privacy'
import manage from '@/pages/api/v2/friends/manage'
import { birthDayMonth, isPrivate, parseMatches, sortFriends } from '@/features/v2-friends/friend-match'
import { friendBirthText } from '@/features/v2-friends/friends-model'
import FriendsListScreen from '@/features/v2-friends/components/FriendsListScreen'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
async function call(body: unknown) {
  const res = { statusCode: 200, body: undefined as unknown, status(c: number) { this.statusCode = c; return this }, json(b: unknown) { this.body = b; return this }, setHeader() {} }
  await manage({ method: 'POST', body } as never, res as never)
  return res
}
beforeEach(() => { h.executes = []; h.rows = []; h.member = 'm1' })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('the rules', () => {
  it('a hidden reading or a block either way stops a read', async () => {
    h.rows = [{ hid: true, blocked: false }]
    expect(await mayReadMember('me', 'm1')).toBe(false)
    h.rows = [{ hid: false, blocked: true }]
    expect(await mayReadMember('me', 'm1')).toBe(false)
    h.rows = [{ hid: false, blocked: false }]
    expect(await mayReadMember('me', 'm1')).toBe(true)
    const q = h.executes[0].text
    expect(q).toContain('FROM friend_privacy fp WHERE fp.user_id = ? AND fp.member_id = ?')
    expect(q).toContain('(fb.user_id = ? AND fb.member_id = ?) OR (fb.user_id = ? AND fb.member_id = ?)')
  })
  it('my member rows carry theyHid / iHid / blocked', async () => {
    vi.stubEnv('NEXTAUTH_URL', 'https://bazichart.mumate.co') // slice 33 closed: the friend_share table is not read
    h.rows = [{ id: 'r1', they_hid: true, i_hid: false, blocked: false }]
    expect((await privacyOfMyRows('me')).get('r1')).toEqual({ theyHid: true, iHid: false, blocked: false, share: null })
  })
  it('every reading path checks the viewer: pair, colleague, friend chart, the in-app picker', () => {
    expect(src('lib/matching/calculate-flow.ts')).toContain('await memberFriendBirth(friend.memberId, params.userId)')
    expect(src('lib/matching/work-compare-flow.ts')).toContain('await memberFriendBirth(f.memberId, params.userId)')
    const link = src('lib/v2/friend-link.ts')
    expect(link).toContain('if (viewerId && !(await mayPairWith(viewerId, memberId))) return null')
    expect(link).toContain('AND NOT ${blockedSql(userId, sql`p.id`)}')
    expect(link).toContain('WHERE NOT ${forPair ? pairHidSql(sql`u.user_id`, userId) : hidSwitchSql(sql`u.user_id`, userId)}')
    const reading = src('pages/api/v2/friends/reading.ts')
    expect(reading).toContain("if (!(await mayReadMember(userId, row.memberId))) return 'private'")
    expect(reading).toContain("res.status(403).json({ error: 'private', reason: 'private' })")
  })
  it('the list: blocked rows dropped, private flag, day and month only', () => {
    const list = src('pages/api/member-with-friend/index.ts')
    expect(list).toContain("if (raw.memberId !== '' && pv?.blocked) continue")
    expect(list).toContain("birth_dm: privacy === null || pv?.theyHid || pv?.share?.birthday === false ? '' : birthDayMonth(friend.dob),")
    expect(birthDayMonth('1995-08-26')).toBe('26 ส.ค.')
    expect(birthDayMonth(new Date('1990-01-05T00:00:00Z'))).toBe('5 ม.ค.')
    expect(birthDayMonth('x')).toBe('')
    expect(friendBirthText({ id: 'a', name: 'ก', is_member: true, birth_dm: '26 ส.ค.' })).toBe('เกิด 26 ส.ค.')
    expect(friendBirthText({ id: 'a', name: 'ก', is_member: true, birth_dm: '' })).toBe('')
  })
  it('migration 0046 is additive', () => {
    const m = src('lib/db/0046_friend_privacy.sql')
    for (const t of ['friend_privacy', 'friend_block', 'friend_report']) expect(m).toContain(`CREATE TABLE IF NOT EXISTS ${t}`)
    expect(m).not.toMatch(/\b(DROP|ALTER|DELETE|UPDATE)\b/)
  })
})

describe('the manage route', () => {
  it('hide, unhide, block and report act on my member row only', async () => {
    expect((await call({ friendId: 'r1', action: 'hide' })).statusCode).toBe(200)
    expect(h.executes.some((e) => e.text.includes('INSERT INTO friend_privacy') && e.values.join() === 'me,m1')).toBe(true)
    await call({ friendId: 'r1', action: 'unhide' })
    expect(h.executes.some((e) => e.text.includes('DELETE FROM friend_privacy'))).toBe(true)
    await call({ friendId: 'r1', action: 'block' })
    expect(h.executes.some((e) => e.text.includes('INSERT INTO friend_block'))).toBe(true)
    await call({ friendId: 'r1', action: 'report', reason: 'x' })
    expect(h.executes.some((e) => e.text.includes('INSERT INTO friend_report'))).toBe(true)
    const own = h.executes.find((e) => e.text.includes('SELECT member_id FROM member_with_friend'))!
    expect(own.text).toContain('user_id = ? AND is_member')
  })
  it('a typed profile or someone else\'s row is 404; a bad action 400', async () => {
    h.member = null
    expect((await call({ friendId: 'r9', action: 'block' })).statusCode).toBe(404)
    expect((await call({ friendId: 'r1', action: 'delete' })).statusCode).toBe(400)
  })
})

describe('the list', () => {
  const row = (id: string, name: string, extra: Record<string, unknown> = {}) => ({ id, user_id: 'me', name, surname: '', picture_url: null, create_at: '', update_at: null, dob: '1995-06-15', time: '', is_remember_time: false, gender: 'M', place_name: null, is_member: false, member_id: '', is_disable: false, ...extra })
  function stub(list: unknown[], matches: unknown, missions: unknown = { missions: [], goals: { referral: { invited: 1 }, element: { elements: [{ key: 'wood', collected: true }, { key: 'fire', collected: true }, { key: 'metal', collected: false }, { key: 'earth', collected: false }, { key: 'water', collected: false }] } } }) {
    const calls: Array<{ url: string; body: unknown }> = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      const u = String(url)
      calls.push({ url: u, body: init?.body ? JSON.parse(init.body) : null })
      const ok = (b: unknown) => ({ ok: true, status: 200, json: async () => b })
      if (u.includes('/api/v2/friends/manage')) return ok({ ok: true })
      if (u.includes('/api/v2/friends/match')) return ok(matches)
      if (u.includes('/api/member-with-friend')) return ok(list)
      if (u.includes('/api/missions')) return ok(missions)
      return ok({})
    }))
    return calls
  }
  it('Figma\'s header, ส่วนตัว in place of the match, the invite card, and newest first', async () => {
    stub([row('t1', 'ต้น'), row('m1', 'แพรวา', { is_member: true, private: true, dob: '', birth_dm: '' }), row('m2', 'เบนซ์', { is_member: true, dob: '', birth_dm: '26 ส.ค.' })],
      { matches: [{ friendId: 'm2', percent: 82, grade: 'B+', elementTh: 'ไม้' }] })
    render(<FriendsListScreen />)
    await waitFor(() => expect(screen.getByTestId('friends-row-m1')).toBeTruthy())
    expect(screen.getByTestId('friends-privacy-link').getAttribute('href')).toBe('/v2/privacy/consent')
    expect(screen.getByTestId('friends-heading').textContent).toBe('เพื่อนของคุณ 3 คน')
    expect(screen.getByTestId('friends-private-m1').textContent).toBe('ส่วนตัว')
    expect(screen.queryByTestId('friends-match-m1')).toBeNull()
    expect(screen.getByTestId('friends-row-m2').textContent).toContain('เกิด 26 ส.ค.')
    expect(screen.getByTestId('friends-private-note')).toBeTruthy()
    await waitFor(() => expect(screen.getByTestId('friends-invite-card').textContent).toContain('ชวนเพื่อนเพิ่มอีก 3 ธาตุ'))
    const ids = Array.from(document.querySelectorAll('[data-testid^="friends-row-"]')).map((e) => e.getAttribute('data-testid'))
    expect(ids).toEqual(['friends-row-m2', 'friends-row-m1', 'friends-row-t1'])
    fireEvent.change(screen.getByTestId('friends-sort'), { target: { value: 'match' } })
    expect(document.querySelector('[data-testid^="friends-row-"]')!.getAttribute('data-testid')).toBe('friends-row-m2')
  })
  it('the manage sheet: hide, remove, block and report for an in-app friend; remove only for a typed profile', async () => {
    const calls = stub([row('t1', 'ต้น'), row('m2', 'เบนซ์', { is_member: true, dob: '', birth_dm: '26 ส.ค.' })], { matches: [] })
    render(<FriendsListScreen />)
    await waitFor(() => expect(screen.getByTestId('friends-row-t1')).toBeTruthy())
    fireEvent.click(screen.getByTestId('friends-manage-open-t1'))
    expect(screen.queryByTestId('friends-manage-hide')).toBeNull()
    expect(screen.getByTestId('friends-manage-delete')).toBeTruthy()
    cleanup()
    render(<FriendsListScreen />)
    await waitFor(() => expect(screen.getByTestId('friends-row-m2')).toBeTruthy())
    fireEvent.click(screen.getByTestId('friends-manage-open-m2'))
    expect(screen.getByTestId('friends-manage-hide').textContent).toContain('ซ่อนดวงของฉันจากเพื่อนคนนี้')
    expect(screen.getByTestId('friends-manage-block').textContent).toContain('บล็อกเบนซ์')
    expect(screen.getByTestId('friends-manage-report').textContent).toContain('รายงานพฤติกรรม')
    fireEvent.click(screen.getByTestId('friends-manage-hide'))
    await waitFor(() => expect(calls.some((c) => c.url.includes('/api/v2/friends/manage') && (c.body as { action: string }).action === 'hide')).toBe(true))
  })
  it('pure helpers', () => {
    const m = parseMatches({ matches: [{ friendId: 'a', private: true }, { friendId: 'b', percent: 50 }] })
    expect(isPrivate({ id: 'a' }, m)).toBe(true)
    expect(isPrivate({ id: 'b' }, m)).toBe(false)
    expect(sortFriends([{ id: 'a', name: 'ข' }, { id: 'b', name: 'ก' }], m, 'name').map((r) => r.id)).toEqual(['b', 'a'])
  })
})

describe('the friend page and the pair screen', () => {
  it('match card, love and work pair buttons with the friend filled in, the invite card, and ส่วนตัว on 403', () => {
    // slice 36: the pair and match cards moved to FriendDestinyParts with the ดวงฉัน layout
    const d = src('features/v2-friends/components/FriendFortuneScreen.tsx') + src('features/v2-friends/components/FriendDestinyParts.tsx')
    expect(d).toContain('href: `/v2/service/compatibility/love${q}`')
    expect(d).toContain('href: `/v2/service/compatibility/colleague${q}`')
    expect(d).toContain('ความเข้ากันกับคุณ')
    expect(d).toContain('quoteStatus === 403 ? "เพื่อนคนนี้ตั้งค่าเป็นส่วนตัว"')
    const c = src('features/v2-service/components/CompatibilityScreen.tsx')
    expect(c).toContain("const withFriend = typeof router.query.friend === 'string' ? router.query.friend : ''")
    expect(c).toContain('if (config.maxCandidates > 1) candidates.pickAt(0, input)')
    expect(src('features/v2-account/components/AccountScreen.tsx')).toContain('sortFriends(prev, m, "match")')
  })
})
