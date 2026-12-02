// @vitest-environment jsdom
// FOMO set 4 part 1 (plan slice 11, revision 1.3) — Figma FOMO page 55755:7253, notes 06 and 04.
//
// Pins:
//   link · a friend in the app is the other side of an invite-code pair, both ways; nothing is guessed from a
//          typed name or birth. The client holds the pair's id, never a member's user_id. Picking makes (once)
//          a member_with_friend row with is_member and member_id; the friend's birth stays on the server.
//   06   · the love picker: "มี N คนดูดวงคู่กับคุณแล้ว คุณยังไม่ได้ดูกลับ" (one person is named); the tap fills
//          the newest one in. In-app friends not on the list yet are offered in the picker.
//   04   · home's ดวงสมพงศ์ header: "แพรวาดูดวงคู่กับคุณแล้ว ได้ 82% คุณยังไม่ได้เปิดดู"; the tap opens the
//          love screen with that friend. "Not looked back" = no run of mine on them since theirs.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

const exec = vi.fn()
vi.mock('@/lib/db', () => ({ db: { execute: (...a: unknown[]) => exec(...a) } }))
const createFriend = vi.fn()
vi.mock('@/lib/v2/friend-store', () => ({ createFriend: (...a: unknown[]) => createFriend(...a) }))
vi.mock('@/lib/bazi-bridge/engine-birth', () => ({ mergeEngineBirth: async (_id: string, row: unknown) => row }))
vi.mock('next/link', () => ({ default: ({ href, children, className, 'data-testid': tid }: { href: string; children: React.ReactNode; className?: string; 'data-testid'?: string }) => (
  <a href={href} className={className} data-testid={tid}>{children}</a>
) }))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('react-cookie', () => ({ useCookies: () => [{}] }))

import { lookBackHref, lookBackLine, parseInAppFriends, ranWithMeLine, ranWithMeParts, IN_APP_LABEL, type RanWithMeView } from '@/features/v2-friends/in-app'
import { linkInAppFriend, overallOf } from '@/lib/v2/friend-link'
import { FriendFomoRow } from '@/features/v2-friends/components/FriendFomoRow'
import { CompatSelectFriendModal } from '@/features/v2-service/components/CompatSelectFriendModal'

const PAIR = '0b7f3c52-1111-4c3a-9d2e-5a1f2b3c4d5e'
const ran = (name: string, percent: number | null = 82): RanWithMeView => ({ pairId: PAIR, name, pictureUrl: '', percent, grade: 'A' })

beforeEach(() => { exec.mockReset(); createFriend.mockReset() })
afterEach(() => cleanup())

describe('copy', () => {
  it('04 names the newest friend with the score they saw', () => {
    expect(ranWithMeLine(ran('แพรวา สุขใจ'))).toBe('แพรวาดูดวงคู่กับคุณแล้ว ได้ 82% คุณยังไม่ได้เปิดดู')
    expect(ranWithMeLine(ran('แพรวา', 81.6))).toBe('แพรวาดูดวงคู่กับคุณแล้ว ได้ 82% คุณยังไม่ได้เปิดดู')
  })
  it('04 leaves the score out when the stored result has none, and shows nothing without a name or a run', () => {
    expect(ranWithMeLine(ran('แพรวา', null))).toBe('แพรวาดูดวงคู่กับคุณแล้ว คุณยังไม่ได้เปิดดู')
    expect(ranWithMeLine(ran('  '))).toBeNull()
    expect(ranWithMeLine(null)).toBeNull()
  })
  it('04 on home is laid out as Figma draws it: score in the accent colour, then its own second line', () => {
    expect(ranWithMeParts(ran('แพรวา สุขใจ'))).toEqual({ lead: 'แพรวาดูดวงคู่กับคุณแล้ว', score: 'ได้ 82%', tail: 'คุณยังไม่ได้เปิดดู' })
    expect(ranWithMeParts(ran('แพรวา', null))?.score).toBeNull()
    expect(ranWithMeParts(ran('  '))).toBeNull()
  })
  it('06 names one person and counts two or more', () => {
    expect(lookBackLine([ran('แพรวา')])).toBe('แพรวาดูดวงคู่กับคุณแล้ว คุณยังไม่ได้ดูกลับ')
    expect(lookBackLine([ran('แพรวา'), ran('ต้น')])).toBe('มี 2 คนดูดวงคู่กับคุณแล้ว คุณยังไม่ได้ดูกลับ')
    expect(lookBackLine([])).toBeNull()
    expect(lookBackLine(null)).toBeNull()
  })
  it('the tap opens the love screen with the pair id, never a member id', () => {
    expect(lookBackHref(PAIR)).toBe(`/v2/service/compatibility/love?with=${PAIR}`)
  })
  it('a malformed answer reads as no friends', () => {
    expect(parseInAppFriends(null)).toBeNull()
    expect(parseInAppFriends({ friends: [{ name: 'x' }, { pairId: PAIR, name: 'a', linked: true }], ranWithMe: 'x' }))
      .toEqual({ friends: [{ pairId: PAIR, name: 'a', pictureUrl: '', linked: true }], ranWithMe: [] })
  })
})

describe('the score comes from the stored result', () => {
  it('pairMatch.overall percent and grade; anything else is null', () => {
    expect(overallOf(JSON.stringify({ pairMatch: { overall: { percent: 82.4, grade: 'A' } } }))).toEqual({ percent: 82.4, grade: 'A' })
    expect(overallOf('{"result":{"score":90}}')).toEqual({ percent: null, grade: null })
    expect(overallOf('not json')).toEqual({ percent: null, grade: null })
  })
})

describe('link', () => {
  const friendRow = (over: Record<string, unknown> = {}) => ({ user_id: 'u-b', pair_id: PAIR, name: 'แพรวา', surname: 'สุขใจ', picture_url: 'p.jpg', friend_row_id: null, ...over })
  const userRow = { name: 'แพรวา', surname: 'สุขใจ', picture_url: 'p.jpg', dob: '1995-04-23', time: '08:30', is_remember_time: true, gender: 'FEMALE', place_name: '' }

  it('a pair id outside my own pairs links nothing', async () => {
    exec.mockResolvedValueOnce([friendRow()])
    expect(await linkInAppFriend('u-a', '99999999-0000-0000-0000-000000000000')).toEqual({ ok: false, reason: 'not-a-friend' })
    expect(createFriend).not.toHaveBeenCalled()
  })

  it('an already linked friend answers my existing row and makes nothing', async () => {
    exec.mockResolvedValueOnce([friendRow({ friend_row_id: 'row-1' })])
    const out = await linkInAppFriend('u-a', PAIR)
    expect(out).toEqual({ ok: true, friend: { id: 'row-1', name: 'แพรวา สุขใจ', surname: '', picture_url: 'p.jpg' } })
    expect(createFriend).not.toHaveBeenCalled()
  })

  it('a first pick makes a member row for that member, with their own birth, under the friend quota', async () => {
    exec.mockResolvedValueOnce([friendRow()]).mockResolvedValueOnce([userRow])
    createFriend.mockResolvedValueOnce({ ok: true, row: { id: 'row-new' } })
    const out = await linkInAppFriend('u-a', PAIR)
    expect(out).toMatchObject({ ok: true, friend: { id: 'row-new' } })
    expect(createFriend).toHaveBeenCalledWith(expect.objectContaining({
      userId: 'u-a', memberId: 'u-b', dob: '1995-04-23', time: '08:30', isRememberTime: true,
    }))
  })

  it('a member with no birth date cannot be picked, and a full list answers the quota refusal', async () => {
    exec.mockResolvedValueOnce([friendRow()]).mockResolvedValueOnce([{ ...userRow, dob: '' }])
    expect(await linkInAppFriend('u-a', PAIR)).toEqual({ ok: false, reason: 'no-birth' })
    exec.mockResolvedValueOnce([friendRow()]).mockResolvedValueOnce([userRow])
    createFriend.mockResolvedValueOnce({ ok: false, reason: 'quota', body: { code: 404, message: 'เกิน Limit การใช้งาน', error: 'Error' } })
    expect(await linkInAppFriend('u-a', PAIR)).toMatchObject({ ok: false, reason: 'quota' })
  })
})

describe('what the code holds to', () => {
  it('partners are both sides of an invite-code redemption; the run-back rule is my own run since theirs', () => {
    const lib = src('lib/v2/friend-link.ts')
    expect(lib).toContain('SELECT referee_anon_id AS id, id::text AS pair_id, created_at FROM bazi_referral_redemption WHERE referrer_anon_id = ${userId}')
    expect(lib).toContain('SELECT referrer_anon_id AS id, id::text AS pair_id, created_at FROM bazi_referral_redemption WHERE referee_anon_id = ${userId}')
    expect(lib).toContain('AND f.is_member AND f.member_id = ${userId}')
    expect(lib).toContain('AND um2.matching_type = um.matching_type AND um2.create_at >= um.create_at)')
  })

  it('the route is session-bound and never answers a member id', () => {
    const route = src('pages/api/v2/friends/in-app.ts')
    expect(route).toContain('resolveRouteMember(req, res)')
    expect(route).toContain('friends.map((f) => ({ pairId: f.pairId, name: f.name, pictureUrl: f.pictureUrl, linked: f.friendRowId !== null }))')
    expect(route).toContain('ranWithMe.map(({ pairId, name, pictureUrl, percent, grade }) => ({ pairId, name, pictureUrl, percent, grade }))')
  })

  it('only friend-link can write a member link: the create route passes the six profile fields', () => {
    expect(src('pages/api/member-with-friend/index.ts')).toContain('createFriend({ ...fields.value, userId: who.userId, pictureUrl: pic as string | null | undefined })')
    expect(src('lib/v2/friend-store.ts')).toContain("isMember: !!input.memberId,")
  })

  it("a member friend's birth stays on the server: list and detail blank it, the engine reads their own profile", () => {
    for (const p of ['pages/api/member-with-friend/index.ts', 'pages/api/member-with-friend/detail.ts']) {
      const s = src(p)
      expect(s).not.toContain('dob: friend.dob')
      expect(s).not.toContain('time: friend.time')
    }
    const flow = src('lib/matching/calculate-flow.ts')
    expect(flow).toContain('await memberFriendBirth(friend.memberId, params.userId)') // slice 19: the viewer is checked for hide/block
    expect(flow).toContain('yourDob: friendBirth.dob,')
  })

  it('06 sits on the love screen only, 04 on home under ดวงสมพงศ์', () => {
    const screenSrc = src('features/v2-service/components/CompatibilityScreen.tsx')
    expect(screenSrc).toContain("config.kind === 'love' && lookBackLine(inApp?.ranWithMe)")
    expect(screenSrc).toContain("onEdit={c.person2?.inApp ? undefined : openEditFriend}")
    const home = src('features/v2-home/components/V2HomeScreen.tsx')
    expect(home).toContain('href={lookBackHref(friend.pairId)}')
    // Figma note 04: the row takes the description's place; the description comes back when nobody is waiting
    expect(home).toMatch(/\{friend && parts \? \([\s\S]*home-ran-with-me[\s\S]*\) : \([\s\S]*เช็คความเข้ากันของคุณกับคนพิเศษ/)
    expect(src('pages/v2/index.tsx')).toContain('ranWithMe={inAppFriends?.ranWithMe ?? null}')
  })
})

describe('rendered', () => {
  it('the row has no chevron, as in Figma', () => {
    render(<FriendFomoRow testId="r" faces={[ran('แพรวา')]}>x</FriendFomoRow>)
    expect(screen.getByTestId('r').querySelector('svg')).toBeNull()
  })

  it('the row is a link on home and a button on the picker', () => {
    const { unmount } = render(<FriendFomoRow testId="r" href={lookBackHref(PAIR)} faces={[ran('แพรวา')]}>{ranWithMeLine(ran('แพรวา'))}</FriendFomoRow>)
    expect(screen.getByTestId('r').getAttribute('href')).toBe(lookBackHref(PAIR))
    expect(screen.getByTestId('r').textContent).toContain('แพรวาดูดวงคู่กับคุณแล้ว ได้ 82%')
    unmount()
    const onClick = vi.fn()
    render(<FriendFomoRow testId="b" onClick={onClick} faces={[]}>x</FriendFomoRow>)
    fireEvent.click(screen.getByTestId('b'))
    expect(onClick).toHaveBeenCalled()
  })

  it('the picker offers in-app friends not on the list yet, by pair id', () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => [] })))
    const onPick = vi.fn()
    render(
      <CompatSelectFriendModal
        title="เลือกคู่รัก" onClose={() => {}} onSelect={() => {}} onAddNew={() => {}}
        friendQuota={{ state: 'unknown' } as never}
        inApp={[{ pairId: PAIR, name: 'แพรวา', pictureUrl: '', linked: false }, { pairId: 'p2', name: 'ต้น', pictureUrl: '', linked: true }]}
        onPickInApp={onPick}
      />,
    )
    expect(screen.getByTestId('compat-inapp-list').textContent).toContain(IN_APP_LABEL)
    expect(screen.queryByTestId('compat-inapp-p2')).toBeNull()
    fireEvent.click(screen.getByTestId(`compat-inapp-${PAIR}`))
    expect(onPick).toHaveBeenCalledWith(PAIR)
  })
})
