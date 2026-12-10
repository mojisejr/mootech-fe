// @vitest-environment jsdom
// Friend requests: the rules and the screens (CIEL mumate-home-v3-001 slice 33; Figma noti-01/02/03, 55726:3541…).
// What only a database can show is in friend-requests-db.test.ts.
//
// MUTANT CONTRACT — each flips real behaviour, each goes RED here:
//   FU1  flipShare leaves match on when element goes off            → "the switches" RED
//   FU2  ยอมรับ accepts at once, without the choice                  → "accepting" RED
//   FU3  requestState tells a decline apart from no answer           → "where a pair stands" RED
//   FU4  an unanswered request drops out after 30 days               → "the centre rows" RED
//   FU5  the part opens on production by itself                      → "closed on production" RED
//   FU6  the manage sheet offers the choice while closed             → "the manage sheet" RED
import React from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const h = vi.hoisted(() => ({ executes: 0 }))
vi.mock('@/lib/db', () => ({ db: { execute: async () => { h.executes += 1; return [] } } }))
vi.mock('next/config', () => ({ default: () => ({ publicRuntimeConfig: {}, serverRuntimeConfig: {} }) }))
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), query: {}, pathname: '/v2/notifications', asPath: '/v2/notifications', isReady: true }) }))
vi.mock('next/head', () => ({ default: () => null }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('react-cookie', () => ({ useCookies: () => [{ 'mumate-id': 'me' }] }))

import { listPairs, requestState, requestsOpen, shareRecorded, type FriendPair } from '@/lib/v2/friend-share'
import { requestItems } from '@/lib/v2/notification-centre'
import { mayPairWith } from '@/lib/v2/friend-privacy'
import { flipShare, parseShare, shareLine } from '@/features/v2-friends/share'
import { NotificationCentreScreen } from '@/features/v2-notifications/NotificationCentreScreen'
import { FriendsListScreen } from '@/features/v2-friends/components/FriendsListScreen'

const ALL = { element: true, birthday: true, match: true }
beforeEach(() => { h.executes = 0; vi.unstubAllEnvs() })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.unstubAllEnvs() })

describe('closed on production', () => {
  it('unset there: closed, and the table is not read; open on staging', async () => {
    vi.stubEnv('IN_APP_FRIENDS_OPEN', 'on')
    vi.stubEnv('NEXTAUTH_URL', 'https://bazichart.mumate.co')
    expect(requestsOpen('m')).toBe(false)
    expect(shareRecorded()).toBe(false)
    expect(await listPairs('m')).toEqual([])
    expect(h.executes).toBe(0)
    await mayPairWith('m', 'x')
    expect(h.executes).toBe(1)
    vi.stubEnv('NEXTAUTH_URL', 'https://app.staging.mumate.co')
    expect(requestsOpen('m')).toBe(true)
  })
  it('a list opens it for those members only, and never without friends in the app', () => {
    vi.stubEnv('NEXTAUTH_URL', 'https://bazichart.mumate.co')
    vi.stubEnv('FRIEND_REQUESTS_OPEN', 'm1')
    expect(requestsOpen('m1')).toBe(false)
    vi.stubEnv('IN_APP_FRIENDS_OPEN', 'on')
    expect(requestsOpen('m1')).toBe(true)
    expect(requestsOpen('m2')).toBe(false)
  })
  it('migration 0047 only adds', () => {
    const m = readFileSync(join(process.cwd(), 'lib/db/0047_friend_share.sql'), 'utf8')
    expect(m).toContain('CREATE TABLE IF NOT EXISTS friend_share')
    expect(m).not.toMatch(/\b(DROP|ALTER|DELETE|UPDATE)\b/)
  })
})

describe('the rules', () => {
  it('the switches: a match never without the element', () => {
    expect(flipShare(ALL, 'element')).toEqual({ element: false, birthday: true, match: false })
    expect(flipShare({ element: false, birthday: true, match: false }, 'match')).toEqual(ALL)
    expect(flipShare(ALL, 'match')).toEqual({ element: true, birthday: true, match: false })
    expect(parseShare({ element: false, birthday: true, match: true })).toEqual({ element: false, birthday: true, match: false })
    expect(parseShare({ element: true, birthday: true })).toBeNull()
    expect(parseShare(null)).toBeNull()
  })
  it('the line says only what is shared', () => {
    expect(shareLine(ALL)).toBe('แชร์ธาตุ วันเดือนเกิด และความเข้ากันให้เขาเห็น')
    expect(shareLine({ element: true, birthday: false, match: false })).toBe('แชร์ธาตุให้เขาเห็น')
    expect(shareLine({ element: false, birthday: false, match: false })).toBe('ยังไม่แชร์อะไรให้เขาเห็น')
  })
  it('where a pair stands: a decline on the other side reads the same as no answer', () => {
    expect(requestState({ mine: null, theirs: null, linked: false })).toBe('pending')
    expect(requestState({ mine: null, theirs: true, linked: false })).toBe('pending')
    expect(requestState({ mine: true, theirs: null, linked: false })).toBe('waiting')
    expect(requestState({ mine: true, theirs: false, linked: false })).toBe('waiting')
    expect(requestState({ mine: true, theirs: true, linked: false })).toBe('friends')
    expect(requestState({ mine: false, theirs: true, linked: true })).toBe('declined')
    expect(requestState({ mine: null, theirs: null, linked: true })).toBe('linked')
  })
  it('the centre rows: an unanswered request stays, an answer leaves after 30 days', () => {
    const p = (state: FriendPair['state'], extra: Partial<FriendPair> = {}): FriendPair => ({ memberId: 'secret', pairId: 'p', name: 'แพรวา สุขใจ', pictureUrl: '', invitedByMe: true, state, share: ALL, joinedAt: '2026-01-01T00:00:00Z', decidedAt: '2026-01-02T00:00:00Z', ...extra })
    const now = new Date('2026-12-11T00:00:00Z')
    expect(requestItems([p('pending')], now)).toHaveLength(1)
    expect(requestItems([p('friends')], now)).toHaveLength(0)
    expect(requestItems([p('declined', { decidedAt: '2026-12-10T00:00:00Z' })], now)[0]).toMatchObject({ kind: 'friend_declined', title: 'ไม่รับคำขอจากคุณแพรวาแล้ว' })
    expect(requestItems([p('linked', { joinedAt: '2026-12-10T00:00:00Z', invitedByMe: false })], now)).toHaveLength(0)
    expect(JSON.stringify(requestItems([p('pending')], now))).not.toContain('secret')
  })
})

describe('the notification centre', () => {
  const base = { id: 'req-p1', group: 'friend', kind: 'friend_request', title: 'คุณแพรวาขอเป็นเพื่อนกับคุณ', body: 'สมัครด้วยโค้ดของคุณ', url: '', at: new Date().toISOString(), name: 'แพรวา', pictureUrl: '', pairId: 'p1', source: 'สมัครสมาชิกด้วยโค้ดชวนเพื่อนของคุณ' }
  function stub(after: Record<string, unknown> = {}, ok = true) {
    const posts: Array<{ url: string; body: unknown }> = []
    let item: Record<string, unknown> = base
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      if (init?.method === 'POST' && !String(url).includes('/notifications')) {
        posts.push({ url: String(url), body: JSON.parse(init.body ?? '{}') })
        if (!ok) return { ok: false, status: 503, json: async () => ({}) }
        item = { ...base, ...after }
        return { ok: true, status: 200, json: async () => ({ ok: true }) }
      }
      return { ok: true, status: 200, json: async () => ({ items: [item], readAt: null }) }
    }))
    return posts
  }
  it('accepting asks what to share first; nothing is sent before that', async () => {
    const posts = stub({ kind: 'friend_waiting', title: 'ตอบรับคุณแพรวาแล้ว', body: 'จะเป็นเพื่อนกันเมื่อเขาตอบรับ' })
    render(<NotificationCentreScreen />)
    const row = await screen.findByTestId('notif-item-req-p1')
    expect(row.tagName).toBe('DIV') // buttons inside: never a link
    fireEvent.click(screen.getByTestId('notif-accept-req-p1'))
    expect(posts).toEqual([])
    expect(await screen.findByText('เป็นเพื่อนกับคุณแพรวา')).toBeTruthy()
    expect(screen.getByText('เวลาเกิดและดวงเต็มของคุณไม่ถูกแชร์กับใครทั้งนั้น')).toBeTruthy()
    fireEvent.click(screen.getByTestId('friend-share-birthday'))
    expect(screen.getByTestId('friend-share-birthday').getAttribute('aria-checked')).toBe('false')
    fireEvent.click(screen.getByTestId('friend-share-accept'))
    await waitFor(() => expect(screen.getByText('ตอบรับคุณแพรวาแล้ว')).toBeTruthy())
    expect(posts).toEqual([{ url: '/api/v2/friends/requests', body: { pairId: 'p1', action: 'accept', share: { element: true, birthday: false, match: true } } }])
    expect(screen.queryByTestId('friend-share-sheet')).toBeNull()
  })
  it('ไม่รับ: the row stays, faded, with a way back', async () => {
    const posts = stub({ kind: 'friend_declined', title: 'ไม่รับคำขอจากคุณแพรวาแล้ว', body: 'เขาจะไม่รู้ว่าคุณกดไม่รับ' })
    render(<NotificationCentreScreen />)
    fireEvent.click(await screen.findByTestId('notif-decline-req-p1'))
    fireEvent.click(await screen.findByTestId('notif-undo-req-p1'))
    expect(posts).toEqual([{ url: '/api/v2/friends/requests', body: { pairId: 'p1', action: 'decline' } }])
    expect(await screen.findByTestId('friend-share-sheet')).toBeTruthy()
    expect(screen.queryByTestId('friend-share-decline')).toBeNull()
  })
  it('while waiting, the choice can be changed or taken back; Escape closes the sheet', async () => {
    const posts = stub({ kind: 'friend_waiting', share: { element: true, birthday: false, match: false } })
    render(<NotificationCentreScreen />)
    fireEvent.click(await screen.findByTestId('notif-accept-req-p1'))
    fireEvent.click(await screen.findByTestId('friend-share-accept'))
    fireEvent.click(await screen.findByTestId('notif-change-req-p1'))
    expect((await screen.findByTestId('friend-share-match')).getAttribute('aria-checked')).toBe('false')
    fireEvent.keyDown(window, { key: 'Escape' })
    await waitFor(() => expect(screen.queryByTestId('friend-share-sheet')).toBeNull())
    fireEvent.click(screen.getByTestId('notif-change-req-p1'))
    fireEvent.click(await screen.findByTestId('friend-share-decline'))
    await waitFor(() => expect(posts).toHaveLength(2))
    expect(posts[1].body).toEqual({ pairId: 'p1', action: 'decline' })
  })
  it('a failed answer says so and keeps the sheet', async () => {
    stub({}, false)
    render(<NotificationCentreScreen />)
    fireEvent.click(await screen.findByTestId('notif-accept-req-p1'))
    fireEvent.click(await screen.findByTestId('friend-share-accept'))
    expect((await screen.findByTestId('friend-share-error')).textContent).toBe('ไม่สำเร็จ ลองใหม่อีกครั้ง')
  })
})

describe('the manage sheet', () => {
  const friend = (extra: Record<string, unknown>) => ({ id: 'r1', name: 'แพรวา', surname: '', picture_url: null, dob: '', time: '', is_member: true, birth_dm: '26 ส.ค.', ...extra })
  function stub(extra: Record<string, unknown>) {
    const posts: unknown[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      const u = String(url)
      const ok = (b: unknown) => ({ ok: true, status: 200, json: async () => b })
      if (u.includes('/friends/requests')) { if (init?.method === 'POST') { posts.push(JSON.parse(init.body ?? '{}')); return ok({ ok: true }) } return ok({ share: { element: true, birthday: false, match: true } }) }
      if (u.includes('/friends/match')) return ok({ matches: [] })
      if (u.includes('/api/member-with-friend')) return ok([friend(extra)])
      return ok({})
    }))
    return posts
  }
  it('open: เลือกสิ่งที่แชร์ starts from what is shared now, and saves the change', async () => {
    const posts = stub({ can_choose_share: true })
    render(<FriendsListScreen />)
    fireEvent.click(await screen.findByTestId('friends-manage-open-r1'))
    fireEvent.click(await screen.findByTestId('friends-manage-share'))
    const sw = await screen.findByTestId('friend-share-birthday')
    expect(sw.getAttribute('aria-checked')).toBe('false')
    fireEvent.click(sw)
    fireEvent.click(screen.getByTestId('friend-share-accept'))
    await waitFor(() => expect(posts).toEqual([{ friendId: 'r1', action: 'share', share: ALL }]))
  })
  it('closed: the row is not offered', async () => {
    stub({})
    render(<FriendsListScreen />)
    fireEvent.click(await screen.findByTestId('friends-manage-open-r1'))
    expect(await screen.findByTestId('friends-manage-hide')).toBeTruthy()
    expect(screen.queryByTestId('friends-manage-share')).toBeNull()
  })
})
