// @vitest-environment jsdom
// FOMO set 3 (plan slice 10, revision 1.2) — Figma FOMO page 55755:7253, notes 02 and 10.
//
// Pins:
//   02 · "วันนี้มี N คนเปิดดวงแล้ว" from the real count of today's rows in the home fortune cache (one row per member,
//        keyed "…|<Bangkok date>"); a count under 2 (only the reader) or an unread count shows nothing.
//   10 · The daily push says "วันนี้มี 1 เรื่องที่คุณไม่ควรทำเด็ดขาด" only on a วันชงดิถี or a day whose lowest facet is
//        under 40% — the engine names a lowest facet every day, so that alone does not count; unreadable → today's
//        message. Both open /v2#today-fortune. DAILY_FORTUNE_TEST_ONLY_USER_IDS (staging only) limits every claim
//        to those members; unset, the claim is exactly as before and ?any_time is ignored.
import React from 'react'
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const h = vi.hoisted(() => ({
  executes: [] as Array<{ text: string; values: unknown[] }>,
  countRow: [{ n: 37 }] as unknown,
  dbFail: false,
  session: true,
  claimed: [] as Array<{ userId: string }>,
  avoid: {} as Record<string, boolean | null>,
  sent: [] as Array<{ title: string; url: string }>,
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
    execute: vi.fn(async (q: unknown) => {
      const s = sqlOf(q as { queryChunks?: unknown })
      h.executes.push(s)
      if (h.dbFail) throw new Error('db down')
      if (s.text.includes('bazi_home_fortune_cache')) return h.countRow
      if (s.text.includes('UPDATE daily_fortune_reminder')) return h.claimed
      return []
    }),
  },
}))
vi.mock('@/lib/v2/resolve-user', () => ({
  resolveRouteMember: async () => (h.session ? { ok: true, userId: 'me' } : { ok: false, status: 401, body: { error: 'not signed in' } }),
}))
vi.mock('@/lib/v2/daily-fortune-reminder', async (orig) => ({
  ...(await orig<typeof import('@/lib/v2/daily-fortune-reminder')>()),
  resolveDailyReminderAccess: async () => ({ allowed: true, daysLeft: null, reason: 'member' }),
  dailyFortunePrefOn: async () => true,
}))
vi.mock('@/lib/push/repo', () => ({ createDbRepo: () => ({ loadSubscriptions: async () => [{ id: 's1', endpoint: 'e', p256dh: 'p', auth: 'a' }], deleteSubscription: async () => {} }) }))
vi.mock('@/lib/push/send', () => ({ sendPush: async (_t: unknown, payload: { title: string; url: string }) => { h.sent.push(payload); return { status: 'ok' } } }))
vi.mock('@/lib/push/avoid-day', async (orig) => ({
  ...(await orig<typeof import('@/lib/push/avoid-day')>()),
  avoidDayFor: async (userId: string) => (userId in h.avoid ? h.avoid[userId] : null),
}))
vi.mock('next/image', () => ({ default: () => null }))
vi.mock('next/link', () => ({ default: ({ href, children, className, 'data-testid': tid }: { href: string; children: React.ReactNode; className?: string; 'data-testid'?: string }) => <a href={href} className={className} data-testid={tid}>{children}</a> }))

import { opensTodayLine, OPENS_MIN } from '@/features/v2-home/fomo-opens'
import opensHandler from '@/pages/api/v2/fortune-opens-today'
import { isAvoidDay, AVOID_FACET_BELOW } from '@/lib/push/avoid-day'
import { buildDailyFortunePayload, AVOID_DAY_TITLE, DAILY_FORTUNE_URL } from '@/lib/push/payload'
import cronHandler, { testOnlyUserIds } from '@/pages/api/cron/daily-fortune'
import { bkkDateStr } from '@/lib/usage-core'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
const call = async (handler: (req: never, res: never) => unknown, req: Record<string, unknown>) => {
  const res = { statusCode: 0, body: undefined as unknown, setHeader() {}, status(c: number) { this.statusCode = c; return this }, json(b: unknown) { this.body = b; return this } }
  await handler({ method: 'GET', headers: {}, query: {}, cookies: {}, ...req } as never, res as never)
  return res
}

beforeEach(() => {
  h.executes = []; h.countRow = [{ n: 37 }]; h.dbFail = false; h.session = true; h.claimed = []; h.avoid = {}; h.sent = []
  vi.unstubAllEnvs()
})

describe('02 · today\'s open count', () => {
  it('the line shows the real count from two members up, Thai digits grouped', () => {
    expect(OPENS_MIN).toBe(2)
    expect(opensTodayLine(37)).toBe('วันนี้มี 37 คนเปิดดวงแล้ว')
    expect(opensTodayLine(12450)).toBe('วันนี้มี 12,450 คนเปิดดวงแล้ว')
  })

  it('only the reader, nothing, or garbage → no line', () => {
    for (const n of [1, 0, null, undefined, Number.NaN]) expect(opensTodayLine(n as number)).toBeNull()
  })

  it('the route counts today\'s rows of the home fortune cache for a signed-in member', async () => {
    const res = await call(opensHandler as never, {})
    expect(res.statusCode).toBe(200)
    // slice 11 adds `friends` (FOMO 03); the mock's rows carry no name, so the list is empty
    expect(res.body).toEqual({ day: bkkDateStr(new Date()), members: 37, friends: [] })
    const q = h.executes.find((e) => e.text.includes('bazi_home_fortune_cache'))!
    expect(q.text).toContain('cache_key LIKE')
    expect(q.values).toContain(`%|${bkkDateStr(new Date())}`)
  })

  it('not signed in → 401 and no query; a database failure → 503', async () => {
    h.session = false
    expect((await call(opensHandler as never, {})).statusCode).toBe(401)
    expect(h.executes).toHaveLength(0)
    h.session = true
    h.dbFail = true
    expect((await call(opensHandler as never, {})).statusCode).toBe(503)
  })

  it('home reads the count once its own fortune is in, and the card draws the line', async () => {
    expect(src('pages/v2/index.tsx')).toContain('useHomeOpens(!!user && !loading.profile && !fortuneLoading && !!fortune)')
    const { HomeFortuneCard } = await import('@/features/v2-home/components/HomeFortuneCard')
    const card = src('features/v2-home/components/HomeFortuneCard.tsx')
    expect(card).toContain('data-testid="home-fortune-opens"')
    expect(card).toContain('id="today-fortune"')
    expect(HomeFortuneCard).toBeTypeOf('function')
  })
})

describe('10 · the avoid-day rule', () => {
  it('a วันชงดิถี, or a lowest facet under 40%', () => {
    expect(AVOID_FACET_BELOW).toBe(40)
    expect(isAvoidDay({ dayClash: true, facets: [{ percent: 90 }] })).toBe(true)
    expect(isAvoidDay({ dayClash: false, facets: [{ percent: 70 }, { percent: 39 }] })).toBe(true)
  })

  it('a lowest facet of 40% or more is not an avoid day, even though the engine names one', () => {
    expect(isAvoidDay({ dayClash: false, facets: [{ percent: 80 }, { percent: 40 }] })).toBe(false)
  })

  it('no scored facet or no day → null (unknown)', () => {
    expect(isAvoidDay({ dayClash: false, facets: [{ percent: null }] })).toBeNull()
    expect(isAvoidDay(null)).toBeNull()
  })

  it('the teaser on avoid days, today\'s message otherwise; both open the card; no fortune content', () => {
    const t = buildDailyFortunePayload(true)
    expect(t.title).toBe(AVOID_DAY_TITLE)
    expect(t.title).toBe('วันนี้มี 1 เรื่องที่คุณไม่ควรทำเด็ดขาด')
    for (const p of [t, buildDailyFortunePayload(false), buildDailyFortunePayload(null)]) {
      // slice 28: the push link names its push for GA, and still opens today's card
      expect(p.url.startsWith('/v2?utm_source=push&utm_medium=web_push&utm_campaign=daily_fortune')).toBe(true)
      expect(p.url.endsWith('#today-fortune')).toBe(true)
      expect(`${p.title} ${p.body}`).not.toMatch(/ธาตุ|ดาว|%|เกรด/)
    }
    expect(buildDailyFortunePayload(false).title).toBe('🌞 ถึงเวลาดูดวงวันนี้')
    expect(DAILY_FORTUNE_URL).toBe('/v2#today-fortune')
  })
})

describe('10 · the cron', () => {
  const auth = { authorization: 'Bearer s3cret' }

  it('each member gets the title their own day calls for', async () => {
    vi.stubEnv('CRON_SECRET', 's3cret')
    h.claimed = [{ userId: 'clash' }, { userId: 'calm' }, { userId: 'unread' }]
    h.avoid = { clash: true, calm: false, unread: null }
    const res = await call(cronHandler as never, { headers: auth })
    expect(res.statusCode).toBe(200)
    expect(res.body).toMatchObject({ claimed: 3, sent: 3, avoidDays: 1, testOnly: 0 })
    expect(h.sent.map((p) => p.title)).toEqual([AVOID_DAY_TITLE, '🌞 ถึงเวลาดูดวงวันนี้', '🌞 ถึงเวลาดูดวงวันนี้'])
  })

  it('without the test switch the claim is the time-based one and ?any_time is ignored', async () => {
    vi.stubEnv('CRON_SECRET', 's3cret')
    expect(testOnlyUserIds({})).toBeNull()
    await call(cronHandler as never, { headers: auth, query: { any_time: '1' } })
    const claim = h.executes.find((e) => e.text.includes('UPDATE daily_fortune_reminder'))!
    expect(claim.text).toContain('hour =')
    expect(claim.text).not.toContain('user_id IN')
  })

  it('with the test switch, every claim is limited to the listed members; ?any_time claims them now', async () => {
    vi.stubEnv('CRON_SECRET', 's3cret')
    vi.stubEnv('DAILY_FORTUNE_TEST_ONLY_USER_IDS', ' owner-1 ')
    expect(testOnlyUserIds()).toEqual(['owner-1'])
    await call(cronHandler as never, { headers: auth })
    let claim = h.executes.find((e) => e.text.includes('UPDATE daily_fortune_reminder'))!
    expect(claim.text).toContain('hour =')
    expect(claim.text).toContain('user_id IN')
    expect(claim.values).toContain('owner-1')
    h.executes = []
    await call(cronHandler as never, { headers: auth, query: { any_time: '1' } })
    claim = h.executes.find((e) => e.text.includes('UPDATE daily_fortune_reminder'))!
    expect(claim.text).not.toContain('hour =')
    expect(claim.text).toContain('user_id IN')
    expect(claim.values).toEqual([expect.any(String), 'owner-1'])
  })

  it('no secret → 401 and no claim', async () => {
    vi.stubEnv('CRON_SECRET', 's3cret')
    const res = await call(cronHandler as never, {})
    expect(res.statusCode).toBe(401)
    expect(h.executes).toHaveLength(0)
  })
})

describe('02 · rendered on the card', () => {
  it('draws three mascots and the line under the buttons', async () => {
    const { HomeFortuneCard } = await import('@/features/v2-home/components/HomeFortuneCard')
    render(<HomeFortuneCard grade="B+" percent={72} verdict="good" headline="วันนี้ดี" dateLine="ดวงวันนี้" date="2026-12-01" suitable="งาน" avoid="เงิน" dayColors={[]} chartColors={[]} opensLine={opensTodayLine(37)} />)
    expect(screen.getByTestId('home-fortune-opens').textContent).toContain('วันนี้มี 37 คนเปิดดวงแล้ว')
  })
})
