// @vitest-environment jsdom
// What stays closed on production, and the checkout's plan length (CIEL mumate-home-v3-001 slice 30).
//
// MUTANT CONTRACT — each flips real behaviour, each goes RED here:
//   P1  an unset part is open on production                        → "parts" RED
//   P2  a part opened for one member opens for another             → "parts" RED
//   P3  an in-app friend read skips the part                       → "friends in the app" RED
//   P4  a closed push still claims members                         → "pushes" RED
//   P5  a closed push is still offered in the settings             → "pushes" RED
//   P6  the checkout states a length of its own                    → "checkout" RED
import React from 'react'
import { CookiesProvider } from 'react-cookie'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { cleanup, render, screen, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const h = vi.hoisted(() => ({ executes: 0, params: [] as unknown[] }))
vi.mock('next/config', () => ({ default: () => ({ publicRuntimeConfig: {}, serverRuntimeConfig: {} }) }))
vi.mock('@/lib/db', () => ({
  db: {
    execute: async (q: unknown) => {
      h.executes += 1
      const walk = (n: unknown): void => {
        if (Array.isArray(n)) return n.forEach(walk)
        if (n && typeof n === 'object' && 'queryChunks' in n) return walk((n as { queryChunks: unknown }).queryChunks)
        if (typeof n === 'string') h.params.push(n)
      }
      walk(q)
      return []
    },
  },
}))
vi.mock('@/lib/v2/resolve-user', () => ({
  resolveRouteMember: async () => ({ ok: true, userId: 'me' }),
  resolveSessionUserId: async () => ({ ok: true, userId: 'me' }),
}))

import { releaseAudience, releaseOpen } from '@/lib/release/parts'
import { linkInAppFriend, listFriendsOpenedToday, listInAppFriends, listRanWithMe } from '@/lib/v2/friend-link'
import { friendReadingEnabled } from '@/features/v2-friends/reading-policy'
import { validForLine } from '@/features/v2-shop/valid-for'
import { OrderSummaryCard } from '@/features/v2-shop/components/OrderSummaryCard'
import { NotificationsScreen } from '@/features/v2-settings/components/NotificationsScreen'
import prefsRoute from '@/pages/api/v2/calendar-push-prefs'
import reminderRoute from '@/pages/api/v2/daily-fortune-reminder'
import fortuneCron from '@/pages/api/cron/daily-fortune'
import calendarCron from '@/pages/api/cron/calendar-days'

const PRODUCTION = 'https://bazichart.mumate.co'
const STAGING = 'https://app.staging.mumate.co'
const PAIR = '11111111-2222-4333-8444-555555555555'
const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

async function call(route: unknown, req: Record<string, unknown> = {}) {
  const res = { statusCode: 200, body: undefined as any, status(c: number) { this.statusCode = c; return this }, json(b: unknown) { this.body = b; return this }, setHeader() { return this } }
  await (route as (a: unknown, b: unknown) => Promise<void>)({ method: 'GET', headers: {}, cookies: {}, query: {}, ...req }, res)
  return res
}
beforeEach(() => { cleanup(); h.executes = 0; h.params = []; vi.stubEnv('NEXTAUTH_URL', PRODUCTION) })
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })

describe('parts', () => {
  const at = (NEXTAUTH_URL: string | undefined, IN_APP_FRIENDS_OPEN?: string, NODE_ENV = 'production') => ({ NEXTAUTH_URL, IN_APP_FRIENDS_OPEN, NODE_ENV })
  it('P1 · unset: closed on production, open on staging and in development', () => {
    expect(releaseAudience('inAppFriends', at(PRODUCTION))).toEqual([])
    expect(releaseAudience('inAppFriends', at(PRODUCTION, '  '))).toEqual([])
    expect(releaseAudience('inAppFriends', at(STAGING))).toBe('everyone')
    expect(releaseAudience('inAppFriends', at(undefined, undefined, 'development'))).toBe('everyone')
  })
  it('a built server that does not say where it is stays closed', () => {
    expect(releaseAudience('inAppFriends', at(undefined))).toEqual([])
    expect(releaseAudience('inAppFriends', at("'https://bazichart.mumate.co'"))).toEqual([])
  })
  it('P2 · on opens everyone, off closes staging too, ids open those members, a typo opens nobody', () => {
    expect(releaseAudience('inAppFriends', at(PRODUCTION, ' On '))).toBe('everyone')
    expect(releaseAudience('inAppFriends', at(STAGING, 'off'))).toEqual([])
    expect(releaseOpen('inAppFriends', 'm1', at(PRODUCTION, 'm1, m2'))).toBe(true)
    expect(releaseOpen('inAppFriends', 'm3', at(PRODUCTION, 'm1, m2'))).toBe(false)
    expect(releaseOpen('inAppFriends', '', at(PRODUCTION, 'm1,'))).toBe(false)
    expect(releaseOpen('inAppFriends', 'm1', at(PRODUCTION, 'onn'))).toBe(false)
  })
  it('each part reads its own setting', () => {
    expect(releaseOpen('calendarPush', 'm1', { NEXTAUTH_URL: PRODUCTION, DAILY_FORTUNE_PUSH_OPEN: 'on' })).toBe(false)
    expect(releaseOpen('dailyFortunePush', 'm1', { NEXTAUTH_URL: PRODUCTION, DAILY_FORTUNE_PUSH_OPEN: 'on' })).toBe(true)
    expect(releaseOpen('calendarPush', 'm1', { NEXTAUTH_URL: PRODUCTION, CALENDAR_PUSH_OPEN: 'on' })).toBe(true)
  })
  it('friend reading can be opened for named members', () => {
    expect(friendReadingEnabled('m1,m2', 'm2')).toBe(true)
    expect(friendReadingEnabled('m1,m2', 'm3')).toBe(false)
    expect(friendReadingEnabled('m1,m2')).toBe(false)
    expect(friendReadingEnabled(undefined, 'm1')).toBe(false)
    expect(friendReadingEnabled('', '')).toBe(false)
    expect(src('pages/api/v2/friends/reading.ts')).toContain('friendReadingEnabled(process.env.FRIEND_READING_ENABLED, memberId)')
  })
})

describe('friends in the app', () => {
  it('P3 · closed: nothing is listed, nobody can be linked, and the database is not asked', async () => {
    expect(await listInAppFriends('me')).toEqual([])
    expect(await listRanWithMe('me')).toEqual([])
    expect(await listFriendsOpenedToday('me', '2026-12-10')).toEqual([])
    expect(await linkInAppFriend('me', PAIR)).toEqual({ ok: false, reason: 'not-a-friend' })
    expect(h.executes).toBe(0)
  })
  it('open for me: all three are read', async () => {
    vi.stubEnv('IN_APP_FRIENDS_OPEN', 'me')
    await listInAppFriends('me'); await listRanWithMe('me'); await listFriendsOpenedToday('me', '2026-12-10')
    expect(h.executes).toBe(3)
    await listInAppFriends('someone-else')
    expect(h.executes).toBe(3)
  })
})

describe('pushes', () => {
  it('P5 · closed: both settings routes answer 404 and write nothing', async () => {
    expect((await call(prefsRoute)).statusCode).toBe(404)
    expect((await call(prefsRoute, { method: 'PUT', body: { goodDay: true } })).statusCode).toBe(404)
    expect((await call(reminderRoute)).statusCode).toBe(404)
    expect((await call(reminderRoute, { method: 'POST', body: { time: '08:00' } })).statusCode).toBe(404)
    expect(h.executes).toBe(0)
    vi.stubEnv('CALENDAR_PUSH_OPEN', 'on')
    expect((await call(prefsRoute)).statusCode).toBe(200)
  })
  it('P4 · closed: the crons claim nobody', async () => {
    vi.stubEnv('CRON_SECRET', 's')
    const headers = { authorization: 'Bearer s' }
    expect((await call(fortuneCron, { headers })).body).toEqual({ ok: true, skipped: 'not open' })
    expect((await call(calendarCron, { headers, query: { kind: 'good_day' } })).body).toEqual({ ok: true, skipped: 'not open' })
    expect(h.executes).toBe(0)
  })
  it('P4 · open for one member: only they are claimed, and a test list cannot widen it', async () => {
    vi.stubEnv('CRON_SECRET', 's'); vi.stubEnv('DAILY_FORTUNE_PUSH_OPEN', 'm1')
    const headers = { authorization: 'Bearer s' }
    await call(fortuneCron, { headers })
    expect(h.executes).toBe(1)
    expect(h.params).toContain('m1')
    vi.stubEnv('DAILY_FORTUNE_TEST_ONLY_USER_IDS', 'm2')
    expect((await call(fortuneCron, { headers })).body).toEqual({ ok: true, skipped: 'not open' })
  })
  it('P5 · closed: the settings screen offers neither, and keeps the rest', async () => {
    vi.stubGlobal('Notification', { permission: 'default' })
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const closed = /daily-fortune-reminder|calendar-push-prefs/.test(String(url))
      return { ok: !closed, status: closed ? 404 : 200, json: async () => (String(url).includes('/api/notification-prefs') ? { dailyFortune: true, reminders: true, updates: false } : { error: 'not open' }) }
    }))
    render(<CookiesProvider><NotificationsScreen /></CookiesProvider>)
    await waitFor(() => expect(screen.getByTestId('notif-group-fortune')).toBeTruthy())
    await waitFor(() => expect(screen.getByTestId('notif-daily').getAttribute('aria-checked') ?? 'true').toBe('true'))
    expect(screen.queryByTestId('notif-group-calendar')).toBeNull()
    expect(screen.queryByTestId('notif-daily-time')).toBeNull()
    expect(screen.getByTestId('notif-group-billing')).toBeTruthy()
  })
})

describe('checkout', () => {
  it('P6 · the length is the package\'s own', () => {
    expect(validForLine('1M')).toBe('ใช้งานได้ 1 เดือนนับจากวันที่ชำระเงิน')
    expect(validForLine('1Y')).toBe('ใช้งานได้ 1 ปีนับจากวันที่ชำระเงิน')
    expect(validForLine('30D')).toBe('ใช้งานได้ 30 วันนับจากวันที่ชำระเงิน')
    for (const bad of [undefined, null, '', '0M', 'M', '1W', 1]) expect(validForLine(bad)).toBeNull()
    expect(src('pages/v2/shop/checkout.tsx')).toContain('validForLine(co.quote.expire)')
    expect(src('pages/v2/shop/checkout.tsx')).not.toContain('1 ปีนับจากวันที่ชำระเงิน')
    expect(src('pages/api/v2/payment/preview.ts')).toContain('expire: priced.expire,')
  })
  it('no length, no line', () => {
    const quote = { listSatang: 100, discountSatang: 0, amountSatang: 100, vatSatang: 0, vatPercent: 0, codeApplied: null }
    const discount = { state: 'default' as const, value: '', onChange: () => {}, onApply: () => {}, onClear: () => {} }
    const { rerender } = render(<OrderSummaryCard planName="x" validLine={null} quote={quote} onChangePlan={() => {}} discount={discount} />)
    expect(screen.queryByTestId('summary-valid-until')).toBeNull()
    rerender(<OrderSummaryCard planName="x" validLine={validForLine('1M')} quote={quote} onChangePlan={() => {}} discount={discount} />)
    expect(screen.getByTestId('summary-valid-until').textContent).toBe('ใช้งานได้ 1 เดือนนับจากวันที่ชำระเงิน')
  })
})
