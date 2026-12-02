// @vitest-environment jsdom
// FOMO set 4 part 2 (CIEL mumate-home-v3-001 slice 11) — Figma FOMO page 55755:7253, notes 13 and 03.
//
// Pins:
//   13 · Under the love result's verdict: "<name>ยังไม่เห็นผลนี้ ส่งให้ดูไหม" + ส่งเลย, only for an in-app friend, a
//        grade of B or above (B- counts), and a friend who has run no love reading back since. ส่งเลย opens the
//        result's existing share (owner 2026-12-01: the share link, not a push).
//   03 · Under home's main button, in 02's place: "<name>และอีก N คนเปิดดวงแล้ว" — N is today's count less the named
//        friend and the reader (owner 2026-12-02 picked Figma's words, แบบ A). Only invite-code friends whose
//        latest friend_activity consent is on and who opened today; at most three photos. The switch is a consent
//        kind on /v2/privacy/consent, off by default — no migration.
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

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

vi.mock('@/lib/db', () => ({
  db: {
    execute: async (q: { queryChunks?: unknown }) => {
      h.executes.push(sqlOf(q))
      return h.rows
    },
  },
}))

import {
  FRIENDS_OPENED_STYLE, FRIEND_ACTIVITY_KIND, friendsOpenedLine, friendsOpenedParts, sendToFriendGrade, sendToFriendLine,
} from '@/features/v2-friends/in-app'
import { friendHasNotLookedBack, listFriendsOpenedToday } from '@/lib/v2/friend-link'
import { applySendToFriend, type CompatibilityResult } from '@/features/v2-service/compatibility-result'
import { CompatResultHero } from '@/features/v2-service/components/CompatResultHero'
import { HomeFortuneCard } from '@/features/v2-home/components/HomeFortuneCard'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

beforeEach(() => { h.executes = []; h.rows = [] })

describe('13 · the words and when they show', () => {
  it('B or above, B- included; C+ and below, or no grade, never', () => {
    for (const g of ['A+', 'A', 'A-', 'B+', 'B', 'B-', ' b ']) expect(sendToFriendGrade(g)).toBe(true)
    for (const g of ['C+', 'C', 'C-', 'D', 'F', '', null, undefined]) expect(sendToFriendGrade(g)).toBe(false)
  })

  it('Figma\'s line with the first name; no name → no line', () => {
    expect(sendToFriendLine('แพรวา สุขใจ')).toBe('แพรวายังไม่เห็นผลนี้ ส่งให้ดูไหม')
    expect(sendToFriendLine('  ')).toBeNull()
  })

  it('"not looked back" asks for my own member row and no reading of the same type from them on me since', async () => {
    h.rows = [{ waiting: 1 }]
    expect(await friendHasNotLookedBack('me', 'm1')).toBe(true)
    const q = h.executes[0]
    expect(q.text).toContain('um.user_id = ?')
    expect(q.text).toContain('f.is_member')
    expect(q.text).toContain('NOT EXISTS')
    expect(q.text).toContain('um2.matching_type = um.matching_type AND um2.create_at >= um.create_at')
    expect(q.values).toEqual(expect.arrayContaining(['m1', 'me']))
    h.rows = []
    expect(await friendHasNotLookedBack('me', 'm1')).toBe(false)
    h.executes = []
    expect(await friendHasNotLookedBack('', 'm1')).toBe(false)
    expect(h.executes).toHaveLength(0)
  })

  it('the result route sends it only for an in-app love row of grade B or above that waits', () => {
    const route = src('pages/api/v2/matching/[id].ts')
    expect(route).toContain("inApp && row.type === 'LOVE' && sendToFriendGrade(overallOf(row.result).grade) && (await friendHasNotLookedBack(who.userId, matchingId))")
    expect(route).toContain('sendToFriend,')
  })

  it('the hook copies it onto the result; anything malformed is no row', () => {
    const base = { persons: {} } as CompatibilityResult
    expect(applySendToFriend(base, { sendToFriend: { name: 'แพรวา', pictureUrl: 'p.jpg' } })?.sendTo).toEqual({ name: 'แพรวา', pictureUrl: 'p.jpg' })
    expect(applySendToFriend(base, { sendToFriend: null })?.sendTo).toBeUndefined()
    expect(applySendToFriend(base, { sendToFriend: { name: 3 } })?.sendTo).toBeUndefined()
    expect(applySendToFriend(null, {})).toBeNull()
  })

  it('renders under the verdict and ส่งเลย calls the share; without a friend there is no row', () => {
    const onSend = vi.fn()
    const overall = { grade: 'B+', percent: 82, gradeLabel: 'เข้ากันได้ดี', ratingText: 'สรุป' }
    const { unmount } = render(<CompatResultHero overall={overall as never} persons={{}} sendTo={{ name: 'แพรวา', pictureUrl: '' }} onSend={onSend} />)
    const row = screen.getByTestId('compat-send-friend')
    expect(row.textContent).toContain('แพรวายังไม่เห็นผลนี้ ส่งให้ดูไหม')
    expect(row.textContent).toContain('ส่งเลย')
    // under the verdict, above the summary (Figma 55755:10386 sits between 10385 and 10392)
    const html = document.body.innerHTML
    expect(html.indexOf('compat-hero-tagline')).toBeLessThan(html.indexOf('compat-send-friend'))
    expect(html.indexOf('compat-send-friend')).toBeLessThan(html.indexOf('compat-hero-summary'))
    fireEvent.click(row.querySelector('button')!)
    expect(onSend).toHaveBeenCalledTimes(1)
    unmount()
    render(<CompatResultHero overall={overall as never} persons={{}} />)
    expect(screen.queryByTestId('compat-send-friend')).toBeNull()
  })

  it('ส่งเลย uses the same share as the แชร์ button', () => {
    const screenSrc = src('features/v2-service/components/CompatibilityResultScreen.tsx')
    expect(screenSrc).toContain('const onSendToFriend = () => { void shareResult(shareText, null, undefined, shareOg) }')
    expect(screenSrc).toContain('<ResultActionBar shareText={shareText} testIdPrefix="compat" og={shareOg}')
    expect(screenSrc).toContain('sendTo={r.result.sendTo ?? null} onSend={onSendToFriend}')
  })
})

describe('03 · the words', () => {
  const v = { friends: [{ name: 'แพรวา สุขใจ', pictureUrl: '' }, { name: 'ต้นกล้า', pictureUrl: '' }], members: 38 }

  it('the owner picked Figma\'s words: today\'s count less the named friend and the reader', () => {
    expect(FRIENDS_OPENED_STYLE).toBe('everyone')
    expect(friendsOpenedLine(v)).toBe('แพรวาและอีก 36 คนเปิดดวงแล้ว')
    expect(friendsOpenedParts(v)).toEqual({ name: 'แพรวา', before: 'และอีก ', count: 36, after: ' คนเปิดดวงแล้ว' })
    expect(friendsOpenedLine({ ...v, members: 12451 })).toBe('แพรวาและอีก 12,449 คนเปิดดวงแล้ว')
  })

  it('nobody else → "แพรวาเปิดดวงแล้ว"; no friend or no name → no line', () => {
    expect(friendsOpenedLine({ friends: [v.friends[0]], members: 2 })).toBe('แพรวาเปิดดวงแล้ว')
    expect(friendsOpenedLine({ friends: [v.friends[0]], members: null })).toBe('แพรวาเปิดดวงแล้ว')
    expect(friendsOpenedLine({ friends: [], members: 38 })).toBeNull()
    expect(friendsOpenedLine(null)).toBeNull()
  })
})

describe('03 · who shows', () => {
  it('invite friends whose latest friend_activity consent is on and who opened today, newest first, three at most', async () => {
    h.rows = [{ name: ' แพรวา ', picture_url: 'p.jpg' }, { name: '', picture_url: 'x.jpg' }]
    expect(await listFriendsOpenedToday('me', '2026-12-02')).toEqual([{ name: 'แพรวา', pictureUrl: 'p.jpg' }])
    const q = h.executes[0]
    expect(q.text).toContain('bazi_referral_redemption')
    expect(q.text).toContain('bazi_home_fortune_cache c ON c.user_id = p.id AND c.cache_key LIKE ?')
    expect(q.values).toContain('%|2026-12-02')
    expect(q.text).toContain('FROM bazi_consent bc')
    expect(q.text).toContain('ORDER BY bc.created_at DESC LIMIT 1) IS TRUE')
    expect(q.values).toContain(FRIEND_ACTIVITY_KIND)
    expect(q.text).toContain('ORDER BY c.updated_at DESC')
    expect(q.text).toContain('LIMIT 3')
    expect(q.text).not.toContain('user_id AS')
  })

  it('a bad day or no user reads nothing', async () => {
    expect(await listFriendsOpenedToday('me', 'today')).toEqual([])
    expect(await listFriendsOpenedToday('', '2026-12-02')).toEqual([])
    expect(h.executes).toHaveLength(0)
  })

  it('the switch is a consent kind on the consent page, off by default', () => {
    expect(FRIEND_ACTIVITY_KIND).toBe('friend_activity')
    expect(FRIEND_ACTIVITY_KIND.length).toBeLessThanOrEqual(32) // the engine's consent route caps kind at 32
    expect(src('features/v2-settings/components/ConsentScreen.tsx')).toContain('{ kind: FRIEND_ACTIVITY_KIND, title: FRIEND_ACTIVITY_TITLE, sub: FRIEND_ACTIVITY_SUB, def: false }')
  })

  it('the opens route adds the friends, and a failed friends read keeps the count', () => {
    const route = src('pages/api/v2/fortune-opens-today.ts')
    expect(route).toContain('const friends = await listFriendsOpenedToday(who.userId, day).catch(() => [])')
    expect(route).toContain('json({ day, members, friends } satisfies FortuneOpensToday)')
    expect(src('pages/v2/index.tsx')).toContain('friendsOpened={opens}')
  })
})

describe('03 · rendered on the card, in 02\'s place', () => {
  const base = { grade: 'B+', percent: 72, verdict: 'good' as const, headline: 'วันนี้ดี', dateLine: 'ดวงวันนี้', date: '2026-12-02', suitable: 'งาน', avoid: 'เงิน', dayColors: [], chartColors: [] }

  it('friends replace 02: up to three faces, the name bold, the rest counted', () => {
    const faces = ['ก', 'ข', 'ค', 'ง'].map((n) => ({ name: n, pictureUrl: '' }))
    render(<HomeFortuneCard {...base} opensLine="วันนี้มี 38 คนเปิดดวงแล้ว" friendsOpened={{ faces, name: 'แพรวา', before: 'และอีก ', count: 36, after: ' คนเปิดดวงแล้ว' }} />)
    const row = screen.getByTestId('home-fortune-friends-opened')
    expect(screen.queryByTestId('home-fortune-opens')).toBeNull()
    expect(row.querySelector('span[aria-hidden]')!.children).toHaveLength(3)
    expect(screen.getByTestId('home-fortune-friends-opened-name').className).toContain('font-bold text-white')
    expect(screen.getByTestId('home-fortune-friends-opened-name').textContent).toBe('แพรวา')
  })

  it('no friend → 02 stays', () => {
    render(<HomeFortuneCard {...base} opensLine="วันนี้มี 38 คนเปิดดวงแล้ว" friendsOpened={null} />)
    expect(screen.getByTestId('home-fortune-opens').textContent).toContain('วันนี้มี 38 คนเปิดดวงแล้ว')
    expect(screen.queryByTestId('home-fortune-friends-opened')).toBeNull()
  })
})
