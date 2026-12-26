// @vitest-environment jsdom
// The notice before a member's package ends (bug report 2): who is due, the words, once per date, and the switch.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'

const h = vi.hoisted(() => ({
  rows: [] as Array<Record<string, unknown>>,
  written: new Set<string>(),
  devices: [{ id: 's1' }] as Array<{ id: string }>,
  sent: [] as Array<{ title: string; url: string }>,
}))
vi.mock('@/lib/db', () => ({
  db: {
    execute: async (q: { queryChunks: unknown[] }) => {
      const text = JSON.stringify(q.queryChunks)
      if (text.includes('INSERT INTO member_notification')) {
        const key = q.queryChunks.find((c) => typeof c === 'string' && c.startsWith('plan_expiry:')) as string
        if (h.written.has(key)) return []
        h.written.add(key)
        return [{ id: key }]
      }
      return text.includes('FROM member_subscription s') ? h.rows : []
    },
  },
}))
vi.mock('@/lib/push/repo', () => ({ createDbRepo: () => ({ loadSubscriptions: async () => h.devices, deleteSubscription: async () => undefined }) }))
vi.mock('@/lib/push/send', () => ({ sendPush: async (_s: unknown, p: { title: string; url: string }) => { h.sent.push(p); return { status: 'ok' } } }))
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), query: {}, pathname: '/', asPath: '/' }) }))
vi.mock('next/head', () => ({ default: () => null }))

import { dueExpiry, expiryNotice, expiryStage } from '@/lib/push/plan-expiry'
import cron from '@/pages/api/cron/plan-expiry'
import { NotificationsScreen } from '@/features/v2-settings/components/NotificationsScreen'

const NOW = new Date('2027-01-10T03:00:00Z') // 10:00 Bangkok
const row = (expireAt: string, o: Record<string, unknown> = {}) =>
  ({ id: 'a', tierCode: 'PRO', status: 'ACTIVE', startAt: '2026-12-17', expireAt, createdAt: '2026-12-17T00:00:00Z', ...o })
const shadow = (expireAt: string) => ({ planCode: 'MEMBER', expireAt })

describe('who is due', () => {
  it('a week before (5–7 days) and the day before (0–1), nothing between', () => {
    expect([8, 7, 6, 5, 4, 3, 2, 1, 0, -1].map(expiryStage)).toEqual([null, 'week', 'week', 'week', null, null, null, 'day', 'day', null])
    expect(dueExpiry([row('2027-01-17')], shadow('2027-01-17'), NOW)).toEqual({ stage: 'week', daysLeft: 7, tier: 'PRO', expireAt: '2027-01-17' })
    expect(dueExpiry([row('2027-01-11')], shadow('2027-01-11'), NOW)?.stage).toBe('day')
    expect(dueExpiry([row('2027-01-14')], null, NOW)).toBeNull()
  })
  it('a renewed member, or one an older membership still covers, is told nothing', () => {
    expect(dueExpiry([row('2027-01-17'), row('2027-02-17', { id: 'b' })], shadow('2027-02-17'), NOW)).toBeNull()
    expect(dueExpiry([row('2027-01-17')], shadow('2027-06-01'), NOW)).toBeNull()
  })
  it('a replaced or free row is not a package; one that began this week skips the week notice only', () => {
    expect(dueExpiry([row('2027-01-17', { status: 'REPLACED' })], null, NOW)).toBeNull()
    expect(dueExpiry([row('2027-01-17', { tierCode: 'FREE' })], null, NOW)).toBeNull()
    expect(dueExpiry([row('2027-01-17', { startAt: '2027-01-10' })], null, NOW)).toBeNull()
    expect(dueExpiry([row('2027-01-11', { startAt: '2027-01-08' })], null, NOW)?.stage).toBe('day')
  })
  it('the words name the package and the days, and never promise an automatic renewal', () => {
    expect(expiryNotice({ daysLeft: 7, tier: 'PRO' })).toEqual({ title: 'แพ็กเกจ Pro ของคุณจะหมดในอีก 7 วัน', body: 'ต่ออายุก่อนหมดได้ วันที่เหลือจะบวกต่อให้', url: '/v2/shop' })
    expect(expiryNotice({ daysLeft: 1, tier: 'PLUS' }).title).toBe('แพ็กเกจ Plus ของคุณจะหมดพรุ่งนี้')
    expect(expiryNotice({ daysLeft: 0, tier: 'PLUS' }).title).toBe('แพ็กเกจ Plus ของคุณหมดวันนี้')
  })
})

async function run(query: Record<string, string> = {}, secret = 'Bearer sec') {
  const res = { statusCode: 0, body: null as Record<string, unknown> | null, status(c: number) { this.statusCode = c; return this }, json(b: Record<string, unknown>) { this.body = b; return this } }
  await cron({ method: 'GET', headers: { authorization: secret }, query } as never, res as never)
  return res
}

describe('the job', () => {
  beforeEach(() => {
    vi.useFakeTimers({ now: NOW, toFake: ['Date'] })
    vi.stubEnv('CRON_SECRET', 'sec')
    vi.stubEnv('PLAN_EXPIRY_NOTICE_OPEN', 'on')
    vi.stubEnv('DAILY_FORTUNE_TEST_ONLY_USER_IDS', '')
    h.rows = [{ id: 'a', user_id: 'u1', tier_code: 'PRO', status: 'ACTIVE', start_at: '2026-12-17', expire_at: '2027-01-17', created_at: '2026-12-17 00:00:00', plan_code: 'MEMBER', legacy_expire_at: '2027-01-17' }]
    h.written.clear(); h.sent = []; h.devices = [{ id: 's1' }]
  })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs() })

  it('sends once; a second run the same day sends nothing', async () => {
    expect((await run()).body).toMatchObject({ due: 1, sent: 1, pushed: 1, already: 0 })
    expect(h.sent[0].url).toContain('/v2/shop?utm_source=push')
    expect((await run()).body).toMatchObject({ due: 1, sent: 0, already: 1 })
    expect(h.sent).toHaveLength(1)
  })
  it('a member with no device still gets the row in the notification centre', async () => {
    h.devices = []
    expect((await run()).body).toMatchObject({ sent: 1, pushed: 0 })
    expect(h.written.size).toBe(1)
  })
  it('needs the secret, keeps to its hour, and is closed on production until opened', async () => {
    expect((await run({}, 'Bearer no')).statusCode).toBe(401)
    vi.setSystemTime(new Date('2027-01-10T05:00:00Z'))
    expect((await run({ any_time: '1' })).body).toMatchObject({ skipped: 'not this hour' })
    vi.setSystemTime(NOW)
    vi.stubEnv('PLAN_EXPIRY_NOTICE_OPEN', '')
    vi.stubEnv('NEXTAUTH_URL', 'https://bazichart.mumate.co')
    expect((await run()).body).toEqual({ ok: true, skipped: 'not open' })
    expect(h.written.size).toBe(0)
  })
})

describe('the settings switch', () => {
  let consents: unknown[] = []
  let posts: Array<Record<string, unknown>> = []
  let ok = true
  beforeEach(() => {
    window.localStorage.clear(); consents = []; posts = []; ok = true
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string; body?: string }) => {
      if (url === '/api/consent' && init?.method === 'POST') { posts.push(JSON.parse(init.body!)); return { ok, status: ok ? 200 : 502, json: async () => ({}) } }
      if (url === '/api/consent') return { ok: true, status: 200, json: async () => ({ consents }) }
      if (url === '/api/notification-prefs') return { ok: true, status: 200, json: async () => ({ dailyFortune: false, reminders: false, updates: false }) }
      return { ok: false, status: 404, json: async () => ({}) }
    }))
  })
  afterEach(() => { cleanup(); vi.unstubAllGlobals() })
  const isOn = () => screen.getByTestId('notif-billing').getAttribute('aria-checked')

  it('turning it off is saved on the server, and a failed save puts it back', async () => {
    render(<NotificationsScreen />)
    await screen.findByTestId('notif-billing')
    fireEvent.click(screen.getByTestId('notif-billing'))
    await waitFor(() => expect(posts).toEqual([{ kind: 'plan_expiry_notice', version: '2026-12-26', accepted: false }]))
    await waitFor(() => expect(isOn()).toBe('false'))
    ok = false
    fireEvent.click(screen.getByTestId('notif-billing'))
    await waitFor(() => expect(posts).toHaveLength(2))
    await waitFor(() => expect(isOn()).toBe('false'))
  })
  it("the server's answer wins; an off kept only on this phone is sent up once", async () => {
    consents = [{ kind: 'plan_expiry_notice', accepted: false, createdAt: '2027-01-01T00:00:00Z' }]
    render(<NotificationsScreen />)
    await screen.findByTestId('notif-billing')
    await waitFor(() => expect(isOn()).toBe('false'))
    expect(posts).toEqual([])
    cleanup(); consents = []
    window.localStorage.setItem('mumate:notif-prefs-v1', JSON.stringify({ billing: false }))
    render(<NotificationsScreen />)
    await waitFor(() => expect(posts).toEqual([{ kind: 'plan_expiry_notice', version: '2026-12-26', accepted: false }]))
  })
})
