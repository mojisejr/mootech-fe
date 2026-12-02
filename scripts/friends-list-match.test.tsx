// @vitest-environment jsdom
// The friends list's element filter and match pill (CIEL mumate-home-v3-001 slice 16) — Figma 55726:1555.
// Both come only from the newest love reading the member ran on that friend row (GET /api/v2/friends/match);
// a friend without one shows neither and counts only under ทั้งหมด. The ส่วนตัว badge is out (no privacy choice yet).
import React from 'react'
import { describe, it, expect, vi, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({ executes: [] as Array<{ text: string; values: unknown[] }>, rows: [] as unknown[] }))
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
vi.mock('@/lib/db', () => ({ db: { execute: async (q: { queryChunks?: unknown }) => { h.executes.push(sqlOf(q)); return h.rows } } }))
vi.mock('next/config', () => ({ default: () => ({ publicRuntimeConfig: {}, serverRuntimeConfig: {} }) }))
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), query: {}, pathname: '/v2/friends', asPath: '/v2/friends', isReady: true }) }))

import FriendsListScreen from '@/features/v2-friends/components/FriendsListScreen'
import { byElement, elementCounts, matchPill, parseMatches } from '@/features/v2-friends/friend-match'
import { listFriendMatches, matchOf } from '@/lib/v2/friend-match'

afterEach(() => { cleanup(); vi.unstubAllGlobals() })

describe('reading the matches', () => {
  it('keeps only rows with a percent or a known element', () => {
    const m = parseMatches({ matches: [
      { friendId: 'f1', percent: 82.4, grade: 'B+', elementTh: 'ไม้' },
      { friendId: 'f2', percent: null, grade: null, elementTh: 'ไฟ' },
      { friendId: 'f3', percent: null, grade: null, elementTh: 'ม่วง' },
      { friendId: '', percent: 50 },
    ] })
    expect([...m.keys()]).toEqual(['f1', 'f2'])
    expect(m.get('f1')).toEqual({ percent: 82, grade: 'B+', elementTh: 'ไม้' })
    expect(parseMatches(null).size).toBe(0)
  })
  it('the pill is Figma\'s "เข้ากัน NN%" in the grade colour', () => {
    expect(matchPill({ percent: 91, grade: null, elementTh: null })).toEqual({ text: 'เข้ากัน 91%', ink: '#2E7D32' })
    expect(matchPill({ percent: 82, grade: null, elementTh: null })?.ink).toBe('#43A047')
    expect(matchPill({ percent: 74, grade: null, elementTh: null })?.ink).toBe('#66BB6A')
    expect(matchPill({ percent: 58, grade: null, elementTh: null })?.ink).toBe('#CDDC39')
    expect(matchPill({ percent: null, grade: null, elementTh: 'ไม้' })).toBeNull()
  })
  it('counts per element in Figma\'s chip order, and filters', () => {
    const m = parseMatches({ matches: [{ friendId: 'a', elementTh: 'ไม้', percent: 1 }, { friendId: 'b', elementTh: 'ไฟ', percent: 1 }, { friendId: 'c', elementTh: 'ไม้', percent: 1 }] })
    expect(elementCounts(['a', 'b', 'c', 'd'], m)).toEqual([{ el: 'ไฟ', n: 1 }, { el: 'ไม้', n: 2 }])
    expect(byElement([{ id: 'a' }, { id: 'b' }, { id: 'd' }], m, 'ไม้')).toEqual([{ id: 'a' }])
    expect(byElement([{ id: 'a' }, { id: 'd' }], m, null)).toHaveLength(2)
  })
})

describe('the server read', () => {
  it('the member\'s own rows, newest love reading per row, percent/grade/element only', async () => {
    h.rows = [{ friend_id: 'f1', result: JSON.stringify({ pairMatch: { overall: { percent: 82.4, grade: 'B+' }, persons: { b: { elementTh: 'ไม้', birthDate: '1990-01-01' } } } }) }]
    expect(await listFriendMatches('me')).toEqual([{ friendId: 'f1', percent: 82, grade: 'B+', elementTh: 'ไม้' }])
    const q = h.executes[0]
    expect(q.text).toContain('DISTINCT ON (um.friend_id)')
    expect(q.text).toContain('JOIN member_with_friend f ON f.id = um.friend_id AND f.user_id = um.user_id')
    expect(q.text).toContain("um.matching_type = 'LOVE'")
    expect(q.values).toEqual(['me'])
    expect(matchOf('{bad')).toEqual({ percent: null, grade: null, elementTh: null })
    expect(matchOf({ you: { elementTh: 'น้ำ' } }).elementTh).toBe('น้ำ')
  })
})

describe('the screen', () => {
  const row = (id: string, name: string) => ({ id, user_id: 'u', name, surname: '', picture_url: null, create_at: '2026-01-01T00:00:00.000Z', update_at: null, dob: '1995-06-15', time: '', is_remember_time: false, gender: 'MALE', place_name: null, is_member: false, member_id: '', is_disable: false })
  it('chips with counts, the element and match pills, and filtering by element', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const u = String(url)
      const ok = (b: unknown) => ({ ok: true, status: 200, json: async () => b })
      if (u.includes('/api/v2/friends/match')) return ok({ matches: [{ friendId: 'f1', percent: 82, grade: 'B+', elementTh: 'ไม้' }, { friendId: 'f2', percent: 58, grade: 'C+', elementTh: 'ไฟ' }] })
      if (u.includes('/api/member-with-friend')) return ok([row('f1', 'แพรวา'), row('f2', 'เบนซ์'), row('f3', 'โอ๊ต')])
      return ok({})
    }))
    render(<FriendsListScreen />)
    await waitFor(() => expect(screen.getByTestId('friends-element-chips')).toBeTruthy())
    expect(screen.getByTestId('friends-chip-all').textContent).toBe('ทั้งหมด 3')
    expect(screen.getByTestId('friends-chip-ไฟ').textContent).toBe('ไฟ 1')
    expect(screen.getByTestId('friends-chip-ไม้').textContent).toBe('ไม้ 1')
    expect(screen.getByTestId('friends-match-f1').textContent).toBe('เข้ากัน 82%')
    expect(screen.getByTestId('friends-element-f1').textContent).toBe('ธาตุไม้')
    expect(screen.queryByTestId('friends-match-f3')).toBeNull()
    fireEvent.click(screen.getByTestId('friends-chip-ไม้'))
    expect(screen.queryByTestId('friends-row-f2')).toBeNull()
    expect(screen.queryByTestId('friends-row-f3')).toBeNull()
    expect(screen.getByTestId('friends-row-f1')).toBeTruthy()
    fireEvent.click(screen.getByTestId('friends-chip-all'))
    expect(screen.getByTestId('friends-row-f3')).toBeTruthy()
  })
})
