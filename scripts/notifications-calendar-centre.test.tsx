// @vitest-environment jsdom
// Good-day / caution-day pushes (slice 17, Figma noti-06) and the notification centre (slice 18, Figma noti-01).
//   17 · good day (tomorrow golden A+ A A−) at 20:00, default ON; caution day (today an avoid day) at 07:00, default
//        OFF; claimed before sending (at-most-once a day); each push sent is recorded for the centre.
//   18 · the bell opens /v2/notifications: calendar pushes sent, friends who ran a reading on you, members who
//        joined with your code; tabs with counts; วันนี้ / เมื่อวาน; unread on #F6FAFF; อ่านทั้งหมด.
import React from 'react'
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const h = vi.hoisted(() => ({
  executes: [] as Array<{ text: string; values: unknown[] }>,
  claim: [] as Array<{ userId: string }>,
  prefRow: null as null | Record<string, unknown>,
  sent: [] as Array<{ title: string; url: string }>,
  day: null as unknown,
  ran: [] as unknown[],
  reminderRow: false,
  access: true,
  pref: true as boolean | null,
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
      if (s.text.includes('INSERT INTO calendar_push (user_id, good_sent_date)') || s.text.includes('INSERT INTO calendar_push (user_id, caution_sent_date)')) return h.claim
      if (s.text.includes('SELECT good_day, caution_day')) return h.prefRow ? [h.prefRow] : []
      if (s.text.includes('FROM daily_fortune_reminder')) return h.reminderRow ? [{ one: 1 }] : []
      return []
    },
  },
}))
vi.mock('@/lib/push/repo', () => ({ createDbRepo: () => ({ loadSubscriptions: async () => [{ id: 's1' }], deleteSubscription: async () => undefined }) }))
vi.mock('@/lib/push/send', () => ({ sendPush: async (_s: unknown, p: { title: string; url: string }) => { h.sent.push(p); return { status: 'ok' } } }))
vi.mock('@/lib/v2/resolve-user', () => ({ resolveRouteMember: async () => ({ ok: true, userId: 'me' }) }))
vi.mock('@/lib/v2/friend-link', async (orig) => ({ ...(await orig<typeof import('@/lib/v2/friend-link')>()), listRanWithMe: async () => h.ran }))
vi.mock('@/lib/push/calendar-days', async (orig) => {
  const real = await orig<typeof import('@/lib/push/calendar-days')>()
  return { ...real, readMemberDay: async () => h.day }
})
vi.mock('@/lib/v2/daily-fortune-reminder', () => ({
  resolveDailyReminderAccess: async () => ({ allowed: h.access }),
  dailyFortunePrefOn: async () => h.pref,
}))
vi.mock('next/router', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn(), back: vi.fn(), query: {}, pathname: '/v2/notifications', asPath: '/v2/notifications' }) }))
vi.mock('next/head', () => ({ default: () => null }))

import { cautionDayNotice, cautionDayTeaser, goodDayNotice, thaiDayLabel } from '@/lib/push/calendar-days'
import cron from '@/pages/api/cron/calendar-days'
import prefs from '@/pages/api/v2/calendar-push-prefs'
import { listCentre } from '@/lib/v2/notification-centre'
import { groupByDay, isUnread, tabCounts, timeLabel, type CentreView } from '@/features/v2-notifications/centre'
import { NotificationCentreScreen } from '@/features/v2-notifications/NotificationCentreScreen'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
async function call(handler: (req: never, res: never) => unknown, req: Record<string, unknown>) {
  const res = { statusCode: 200, body: undefined as unknown, status(c: number) { this.statusCode = c; return this }, json(b: unknown) { this.body = b; return this }, setHeader() {} }
  await handler(req as never, res as never)
  return res
}
beforeEach(() => { h.executes = []; h.claim = []; h.prefRow = null; h.sent = []; h.day = null; h.ran = []; h.reminderRow = false; h.access = true; h.pref = true; vi.unstubAllEnvs() })
afterEach(() => { cleanup(); vi.unstubAllGlobals(); vi.useRealTimers() })

describe('17 · the words', () => {
  const golden = { grade: 'A', overallPercent: 85.4, summaryItems: [{ key: 'best', text: 'การเจรจาและเซ็นสัญญา' }] }
  it('good day: Figma\'s title and "<day> เหมาะกับ…", only on a golden day', () => {
    expect(thaiDayLabel('2026-07-15')).toBe('พุธที่ 15 ก.ค.')
    expect(goodDayNotice(golden, '2026-07-15')).toEqual({ title: 'พรุ่งนี้เป็นวันดีของคุณ 85%', body: 'พุธที่ 15 ก.ค. เหมาะกับการเจรจาและเซ็นสัญญา', url: '/v2/calendar/2026-07-15' })
    expect(goodDayNotice({ ...golden, grade: 'B+' }, '2026-07-15')).toBeNull()
    expect(goodDayNotice(null, '2026-07-15')).toBeNull()
  })
  it('caution day: "วันนี้เป็นวันที่ควรระวัง N%" and "เลี่ยง…", only on an avoid day', () => {
    const avoid = { grade: 'D', overallPercent: 34, dayClash: true, summaryItems: [{ key: 'worst', text: 'การตัดสินใจเรื่องเงินก้อนใหญ่' }] }
    expect(cautionDayNotice(avoid, '2026-07-14')).toEqual({ title: 'วันนี้เป็นวันที่ควรระวัง 34%', body: 'เลี่ยงการตัดสินใจเรื่องเงินก้อนใหญ่', url: '/v2/calendar/2026-07-14' })
    expect(cautionDayNotice({ grade: 'B', overallPercent: 70, facets: [{ percent: 60 }] }, '2026-07-14')).toBeNull()
  })
})

describe('17 · the cron', () => {
  it('secret gate, kind check, and nothing outside its hour', async () => {
    vi.stubEnv('CRON_SECRET', 'sec')
    expect((await call(cron, { method: 'GET', headers: {}, query: { kind: 'good_day' } })).statusCode).toBe(401)
    expect((await call(cron, { method: 'GET', headers: { authorization: 'Bearer sec' }, query: { kind: 'x' } })).statusCode).toBe(400)
    vi.useFakeTimers({ now: new Date('2026-07-14T05:00:00Z') }) // 12:00 Bangkok
    const r = await call(cron, { method: 'GET', headers: { authorization: 'Bearer sec' }, query: { kind: 'good_day' } })
    expect((r.body as { skipped?: string }).skipped).toBe('not this hour')
    expect(h.executes).toHaveLength(0)
  })
  it('good day at 20:00: claims switched-on members once, reads tomorrow, sends and records', async () => {
    vi.stubEnv('CRON_SECRET', 'sec')
    vi.useFakeTimers({ now: new Date('2026-07-14T13:00:00Z') }) // 20:00 Bangkok
    h.claim = [{ userId: 'u1' }]
    h.day = { grade: 'A', overallPercent: 85, summaryItems: [{ key: 'best', text: 'งาน' }] }
    const r = await call(cron, { method: 'GET', headers: { authorization: 'Bearer sec' }, query: { kind: 'good_day' } })
    expect(r.body).toMatchObject({ ok: true, kind: 'good_day', day: '2026-07-15', claimed: 1, sent: 1 })
    const claim = h.executes.find((e) => e.text.includes('INSERT INTO calendar_push (user_id, good_sent_date)'))!
    expect(claim.text).toContain('COALESCE(cp.good_day, true)')
    expect(claim.text).toContain('cp.good_sent_date <> ?')
    // slice 28: the push link carries utm naming the push; the notification centre row keeps the plain link
    expect(h.sent).toEqual([{ title: 'พรุ่งนี้เป็นวันดีของคุณ 85%', body: 'พุธที่ 15 ก.ค. เหมาะกับงาน', url: '/v2/calendar/2026-07-15?utm_source=push&utm_medium=web_push&utm_campaign=good_day' }])
    const centre = h.executes.find((e) => e.text.includes('INSERT INTO member_notification'))!
    expect(centre).toBeTruthy()
    expect(centre.values).toContain('/v2/calendar/2026-07-15')
    expect(JSON.stringify(centre.values)).not.toContain('utm_')
  })
  it('caution day defaults off; a day that is not one sends nothing', async () => {
    vi.stubEnv('CRON_SECRET', 'sec')
    vi.useFakeTimers({ now: new Date('2026-07-14T00:00:00Z') }) // 07:00 Bangkok
    h.claim = [{ userId: 'u1' }]
    h.day = { grade: 'B', overallPercent: 70, facets: [{ percent: 60 }] }
    const r = await call(cron, { method: 'GET', headers: { authorization: 'Bearer sec' }, query: { kind: 'caution_day' } })
    expect(r.body).toMatchObject({ claimed: 1, sent: 0, notThatDay: 1 })
    expect(h.executes.find((e) => e.text.includes('caution_sent_date)'))!.text).toContain('COALESCE(cp.caution_day, false)')
  })
})

describe('17 · the switches', () => {
  it('no row → Figma\'s defaults; PUT keeps the other switch', async () => {
    expect((await call(prefs, { method: 'GET' })).body).toEqual({ goodDay: true, cautionDay: false })
    h.prefRow = { good_day: true, caution_day: true }
    const r = await call(prefs, { method: 'PUT', body: { cautionDay: true } })
    expect(r.body).toEqual({ goodDay: true, cautionDay: true })
    expect(h.executes.find((e) => e.text.includes('INSERT INTO calendar_push (user_id, good_day, caution_day'))!.text).toContain('calendar_push.good_day)')
    expect((await call(prefs, { method: 'PUT', body: {} })).statusCode).toBe(400)
  })
  it('the settings screen has Figma\'s ปฏิทินดวง group', () => {
    const s = src('features/v2-settings/components/NotificationsScreen.tsx')
    expect(s).toContain("{ title: 'วันดีของคุณ', sub: 'เตือนล่วงหน้า 1 วัน ตอน 20:00 น.', src: 'calendar', key: 'goodDay'")
    expect(s).toContain("{ title: 'วันที่ควรระวัง', sub: 'เตือนเช้าวันนั้น ตอน 07:00 น.', src: 'calendar', key: 'cautionDay'")
  })
  it('migration 0045 is additive', () => {
    const m = src('lib/db/0045_calendar_push_and_notifications.sql')
    for (const t of ['calendar_push', 'member_notification', 'notification_read']) expect(m).toContain(`CREATE TABLE IF NOT EXISTS ${t}`)
    expect(m).not.toMatch(/\b(DROP|ALTER|DELETE|UPDATE)\b/)
  })
})

describe('18 · the centre', () => {
  const now = new Date('2026-07-14T05:00:00Z') // 12:00 Bangkok
  const item = (id: string, group: 'friend' | 'calendar', at: string): CentreView => ({ id, group, kind: group === 'friend' ? 'friend_ran' : 'good_day', title: id, body: '', url: '/x', at })
  it('groups by Bangkok day, counts tabs, times and unread', () => {
    const items = [item('a', 'friend', '2026-07-14T03:00:00Z'), item('b', 'calendar', '2026-07-13T13:00:00Z'), item('c', 'calendar', '2026-07-10T01:00:00Z')]
    expect(groupByDay(items, now).map((g) => [g.label, g.items.map((i) => i.id)])).toEqual([['วันนี้', ['a']], ['เมื่อวาน', ['b']], ['ก่อนหน้านี้', ['c']]])
    expect(tabCounts(items)).toEqual({ all: 3, friend: 1, calendar: 2 })
    expect(timeLabel('2026-07-14T03:00:00Z', now)).toBe('2 ชม.')
    expect(timeLabel('2026-07-13T13:00:00Z', now)).toBe('20:00')
    expect(timeLabel('2026-07-10T01:00:00Z', now)).toBe('10 ก.ค.')
    expect(isUnread(items[0], '2026-07-14T02:00:00Z')).toBe(true)
    expect(isUnread(items[1], '2026-07-14T02:00:00Z')).toBe(false)
    expect(isUnread(items[1], null)).toBe(true)
  })
  it('the server list: own rows only, friends who ran a reading, members who joined with your code', async () => {
    vi.stubEnv('FRIEND_REQUESTS_OPEN', 'off') // slice 33: closed, the list is what it was
    h.ran = [{ memberId: 'x', pairId: 'p1', name: 'แพรวา สุขใจ', pictureUrl: '', percent: 82.4, grade: 'B+', at: '2026-07-14 10:24:00' }]
    const out = await listCentre('me')
    expect(out.items).toEqual([expect.objectContaining({ id: 'ran-p1', group: 'friend', title: 'คุณแพรวาดูดวงคู่กับคุณ', body: 'ความเข้ากัน 82% แตะเพื่อดูกลับ', url: '/v2/service/compatibility/love?with=p1' })])
    const texts = h.executes.map((e) => e.text).join('\n')
    expect(texts).toContain('FROM member_notification')
    expect(texts).toContain('WHERE r.referrer_anon_id = ?')
    expect(texts).toContain('FROM notification_read')
    expect(h.executes.every((e) => e.values.includes('me'))).toBe(true)
  })
  it('the screen: tabs with counts, unread rows, อ่านทั้งหมด', async () => {
    const posts: string[] = []
    vi.stubGlobal('fetch', vi.fn(async (url: string, init?: { method?: string }) => {
      if (init?.method === 'POST') { posts.push(String(url)); return { ok: true, json: async () => ({ ok: true }) } }
      return { ok: true, json: async () => ({ readAt: null, items: [
        { id: 'ran-p1', group: 'friend', kind: 'friend_ran', title: 'คุณแพรวาดูดวงคู่กับคุณ', body: 'ความเข้ากัน 82%', url: '/x', at: new Date().toISOString(), name: 'แพรวา' },
        { id: 'n-1', group: 'calendar', kind: 'good_day', title: 'พรุ่งนี้เป็นวันดีของคุณ 85%', body: '', url: '/v2/calendar/2026-07-15', at: new Date().toISOString() },
      ] }) }
    }))
    render(<NotificationCentreScreen />)
    await waitFor(() => expect(screen.getByTestId('notif-item-ran-p1')).toBeTruthy())
    expect(screen.getByTestId('notif-tab-friend').textContent).toBe('เพื่อน 1')
    expect(screen.getByTestId('notif-tab-calendar').textContent).toBe('ปฏิทิน 1')
    expect(screen.getByTestId('notif-item-ran-p1').getAttribute('data-unread')).toBe('true')
    fireEvent.click(screen.getByTestId('notif-tab-calendar'))
    expect(screen.queryByTestId('notif-item-ran-p1')).toBeNull()
    fireEvent.click(screen.getByTestId('notif-centre-readall'))
    await waitFor(() => expect(posts).toEqual(['/api/v2/notifications/read']))
    await waitFor(() => expect(screen.getByTestId('notif-item-n-1').getAttribute('data-unread')).toBe('false'))
  })
  it('the bell opens the centre', () => {
    expect(src('features/v2-home/components/V2HomeScreen.tsx')).toContain('<TopBarBell variant="solid" href="/v2/notifications" />')
    expect(src('features/v2-shell/components/AppHeader.tsx')).toContain("bellHref = '/v2/notifications'")
  })
})

describe('17 · caution push follow-ups (owner, 2026-12-03)', () => {
  const avoid = { grade: 'C-', overallPercent: 34, facets: [{ percent: 30, label: 'การเงิน' }], summaryItems: [{ key: 'worst', text: 'การตัดสินใจเรื่องเงินก้อนใหญ่' }] }
  const run = async () => {
    vi.stubEnv('CRON_SECRET', 'sec')
    vi.useFakeTimers({ now: new Date('2026-07-14T00:00:00Z') }) // 07:00 Bangkok
    h.claim = [{ userId: 'u1' }]
    h.day = avoid
    return call(cron, { method: 'GET', headers: { authorization: 'Bearer sec' }, query: { kind: 'caution_day' } })
  }
  it('the lock screen gets a teaser only; the centre keeps the full words', async () => {
    const r = await run()
    expect(r.body).toMatchObject({ claimed: 1, sent: 1, coveredByMorning: 0 })
    expect(h.sent).toEqual([{ title: 'วันนี้เป็นวันที่ควรระวัง', body: 'แตะเพื่อดูว่าวันนี้ควรเลี่ยงอะไร', url: '/v2/calendar/2026-07-14?utm_source=push&utm_medium=web_push&utm_campaign=caution_day' }])
    expect(JSON.stringify(h.sent)).not.toMatch(/34|เลี่ยงการ/)
    const rec = h.executes.find((e) => e.text.includes('INSERT INTO member_notification'))!
    expect(rec.values).toEqual(expect.arrayContaining(['caution_day', 'วันนี้เป็นวันที่ควรระวัง 34%', 'เลี่ยงการตัดสินใจเรื่องเงินก้อนใหญ่']))
  })
  it('teaser is pure and keeps the link', () => {
    expect(cautionDayTeaser({ title: 'x 1%', body: 'เลี่ยงy', url: '/v2/calendar/2026-07-14' })).toEqual({ title: 'วันนี้เป็นวันที่ควรระวัง', body: 'แตะเพื่อดูว่าวันนี้ควรเลี่ยงอะไร', url: '/v2/calendar/2026-07-14' })
  })
  it('skipped when the morning push already says it: reminder row, entitled, switch on', async () => {
    h.reminderRow = true
    const r = await run()
    expect(r.body).toMatchObject({ claimed: 1, sent: 0, coveredByMorning: 1 })
    expect(h.sent).toEqual([])
    expect(h.executes.some((e) => e.text.includes('INSERT INTO member_notification'))).toBe(false)
  })
  it.each([
    ['no reminder row', { reminderRow: false, access: true, pref: true }],
    ['not entitled today', { reminderRow: true, access: false, pref: true }],
    ['daily switch off', { reminderRow: true, access: true, pref: false }],
    ['daily switch unreadable', { reminderRow: true, access: true, pref: null }],
  ])('still sent when the morning push will not say it: %s', async (_n, st) => {
    Object.assign(h, st)
    const r = await run()
    expect(r.body).toMatchObject({ sent: 1, coveredByMorning: 0 })
  })
  it('the good-day push is unchanged by these rules', async () => {
    h.reminderRow = true
    vi.stubEnv('CRON_SECRET', 'sec')
    vi.useFakeTimers({ now: new Date('2026-07-14T13:00:00Z') })
    h.claim = [{ userId: 'u1' }]
    h.day = { grade: 'A', overallPercent: 85, summaryItems: [{ key: 'best', text: 'งาน' }] }
    const r = await call(cron, { method: 'GET', headers: { authorization: 'Bearer sec' }, query: { kind: 'good_day' } })
    expect(r.body).toMatchObject({ sent: 1, coveredByMorning: 0 })
    expect(h.sent[0].title).toBe('พรุ่งนี้เป็นวันดีของคุณ 85%')
  })
})

describe('18 · a blocked member is not listed (owner, 2026-12-03)', () => {
  it('the joined-with-your-code list excludes a block either way', async () => {
    vi.stubEnv('FRIEND_REQUESTS_OPEN', 'off')
    await listCentre('me')
    const joined = h.executes.find((e) => e.text.includes('WHERE r.referrer_anon_id = ?'))!
    expect(joined.text).toContain('NOT EXISTS (SELECT 1 FROM friend_block fb WHERE (fb.user_id = ? AND fb.member_id = r.referee_anon_id) OR (fb.user_id = r.referee_anon_id AND fb.member_id = ?))')
    expect(joined.values.filter((v) => v === 'me').length).toBe(3)
  })
})
