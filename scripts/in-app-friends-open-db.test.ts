// Friends in the app before it opens to everyone, against a REAL postgres (CIEL mumate-home-v3-001 slice 31,
// revision 2.11). Skipped without TEST_DATABASE_URL. The schema: the testenv's, plus lib/db/0041–0047.
//   TEST_DATABASE_URL=postgres://postgres:…@127.0.0.1:5433/fr33 npx vitest run scripts/in-app-friends-open-db.test.ts
// Every row is written under ids made for this run, and removed after it.
//
// MUTANT CONTRACT — each flips real behaviour, each goes RED here:
//   IA1  partnersSql drops accountGoneSql                       → "a deleted or paused account" RED
//   IA2  mayPairWith or mayReadMember ignores a gone account   → "a deleted or paused account" RED
//   IA3  the list route falls back to the row's copy for a gone friend → "the friend list never sends" RED
//   IA4  the list or detail route sends the friend's place_name → "the friend list never sends" / "detail" RED
//   IA5  listFriendsOpenedToday ignores the hide switch         → "opened today" RED
//   IA6  createFriend makes a member row without looking first  → "two quick picks" RED
//   IA7  recent history keeps a pair result whose friend row is gone → "a removed friend's result" RED
//   IA8  the result route answers 200 for a removed friend      → "a removed friend's result" RED
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { sql } from 'drizzle-orm'

const URL_ = process.env.TEST_DATABASE_URL
const h = vi.hoisted(() => ({ me: '', db: null as any }))
vi.mock('@/lib/db', async () => {
  const schema = await import('@/lib/db/schema')
  if (process.env.TEST_DATABASE_URL) h.db = drizzle(postgres(process.env.TEST_DATABASE_URL, { prepare: false, max: 4, onnotice: () => undefined }), { schema })
  return { get db() { return h.db }, schema }
})
vi.mock('@/lib/bazi-bridge/engine-birth', () => ({ mergeEngineBirth: async (_: string, b: unknown) => b }))
vi.mock('@/lib/v2/resolve-user', () => ({
  resolveRouteMember: async () => ({ ok: true, userId: h.me }),
  resolveSessionUserId: async () => ({ ok: true, userId: h.me }),
  memberCookieMismatch: () => false,
  namesAnotherMember: () => false,
  IDENTITY_MISMATCH_BODY: {},
}))

import { answerRequest, SHARE_ALL } from '@/lib/v2/friend-share'
import { linkInAppFriend, listFriendsOpenedToday, listInAppFriends } from '@/lib/v2/friend-link'
import { mayPairWith, mayReadMember, setHidden } from '@/lib/v2/friend-privacy'
import { listRecentHistory } from '@/lib/matching/recent-history'
import friendsRoute from '@/pages/api/member-with-friend/index'
import detailRoute from '@/pages/api/member-with-friend/detail'
import resultRoute from '@/pages/api/v2/matching/[id]'

async function call(handler: unknown, me: string, req: Record<string, unknown>): Promise<{ statusCode: number; body: any }> {
  h.me = me
  const res = { statusCode: 200, body: undefined as any, status(c: number) { this.statusCode = c; return this }, json(b: unknown) { this.body = b; return this }, setHeader() { return this } }
  await (handler as (a: unknown, b: unknown) => Promise<void>)({ headers: {}, cookies: {}, query: {}, method: 'GET', ...req }, res)
  return res
}
const rowsOf = (r: any): any[] => (Array.isArray(r) ? r : r.rows)
const DAY = '2026-12-14'

describe.skipIf(!URL_)('friends in the app, opening to everyone, on postgres', () => {
  let a = '', b = '', pair = ''
  const ids: string[] = []
  const matchings: string[] = []
  async function member(name: string, dob: string, place = ''): Promise<string> {
    const id = randomUUID()
    ids.push(id)
    await h.db.execute(sql`INSERT INTO "user" (user_id, name, create_at, update_at, login_at, dob, "time", result_code, place_name, share_img_profile_url)
      VALUES (${id}, ${name}, '', '', '', ${dob}, '07:15', '', ${place}, '')`)
    return id
  }
  async function invite(from: string, to: string): Promise<string> {
    const r = await h.db.execute(sql`INSERT INTO bazi_referral_redemption (code, referrer_anon_id, referee_anon_id) VALUES ('T', ${from}, ${to}) RETURNING id::text AS id`)
    return String(rowsOf(r)[0].id)
  }
  async function befriend(x: string, y: string, p: string) {
    expect((await answerRequest(x, p, true, SHARE_ALL)).ok).toBe(true)
    expect((await answerRequest(y, p, true, SHARE_ALL)).ok).toBe(true)
  }
  const gone = (id: string, status: 'pending' | 'purged' | 'canceled') =>
    h.db.execute(sql`INSERT INTO bazi_account_deletion (anon_id, status, purge_at) VALUES (${id}, ${status}, now() + interval '30 days')
                     ON CONFLICT (anon_id) DO UPDATE SET status = EXCLUDED.status`)
  const names = async (u: string) => (await listInAppFriends(u)).map((f) => f.name)
  const rowCount = async (u: string, m: string) =>
    Number(rowsOf(await h.db.execute(sql`SELECT count(*)::int AS n FROM member_with_friend WHERE user_id = ${u} AND is_member AND member_id = ${m}`))[0].n)

  beforeEach(async () => {
    vi.unstubAllEnvs()
    // production, with both parts on: the state this change opens
    vi.stubEnv('NEXTAUTH_URL', 'https://bazichart.mumate.co')
    vi.stubEnv('IN_APP_FRIENDS_OPEN', 'on')
    vi.stubEnv('FRIEND_REQUESTS_OPEN', 'on')
    a = await member('แพรวา', '1995-08-26')
    b = await member('มานพ', '1990-01-05', 'เชียงใหม่')
    pair = await invite(a, b)
    await befriend(a, b, pair)
  })
  afterAll(async () => {
    if (!h.db) return
    for (const m of matchings) {
      await h.db.execute(sql`DELETE FROM log_matching WHERE matching_id = ${m}`)
      await h.db.execute(sql`DELETE FROM user_matching WHERE id = ${m}`)
    }
    for (const id of ids) {
      for (const t of ['friend_share', 'friend_block', 'friend_privacy', 'member_with_friend']) await h.db.execute(sql`DELETE FROM ${sql.raw(t)} WHERE user_id = ${id} OR member_id = ${id}`)
      await h.db.execute(sql`DELETE FROM bazi_referral_redemption WHERE referrer_anon_id = ${id} OR referee_anon_id = ${id}`)
      await h.db.execute(sql`DELETE FROM bazi_account_deletion WHERE anon_id = ${id}`)
      await h.db.execute(sql`DELETE FROM bazi_consent WHERE anon_id = ${id}`)
      await h.db.execute(sql`DELETE FROM bazi_home_fortune_cache WHERE user_id = ${id}`)
      await h.db.execute(sql`DELETE FROM "user" WHERE user_id = ${id}`)
    }
    vi.unstubAllEnvs()
  })

  it('a deleted or paused account is not offered, not linkable and not read; a cancelled deletion is a friend again', async () => {
    expect(await names(a)).toEqual(['มานพ'])
    for (const status of ['pending', 'purged'] as const) {
      await gone(b, status)
      expect(await names(a)).toEqual([])
      expect(await linkInAppFriend(a, pair)).toEqual({ ok: false, reason: 'not-a-friend' })
      expect(await mayPairWith(a, b)).toBe(false)
      expect(await mayReadMember(a, b)).toBe(false) // friend reading reads no gone member's birth
    }
    await gone(b, 'canceled')
    expect(await names(a)).toEqual(['มานพ'])
    expect(await mayPairWith(a, b)).toBe(true)
    expect(await mayReadMember(a, b)).toBe(true)
  })

  it('the friend list never sends a member friend\'s birth or birth province, and drops one whose account is gone', async () => {
    expect((await linkInAppFriend(a, pair)).ok).toBe(true)
    const alive = (await call(friendsRoute, a, {})).body as any[]
    const row = alive.find((r) => r.is_member)
    expect(row).toMatchObject({ name: 'มานพ', dob: '', time: '', place_name: '' })
    expect(JSON.stringify(alive)).not.toContain('เชียงใหม่')
    expect(JSON.stringify(alive)).not.toContain('1990')

    await gone(b, 'pending')
    const paused = (await call(friendsRoute, a, {})).body as any[]
    expect(paused.some((r) => r.is_member || r.name === 'มานพ')).toBe(false)

    await gone(b, 'canceled')
    await h.db.execute(sql`DELETE FROM "user" WHERE user_id = ${b}`) // the /ops delete: the user row itself goes
    const deleted = (await call(friendsRoute, a, {})).body as any[]
    expect(deleted.some((r) => r.name === 'มานพ')).toBe(false)
    expect(JSON.stringify(deleted)).not.toContain('1990-01-05') // the row's copy of the birth stays on the server
    expect(JSON.stringify(deleted)).not.toContain('07:15')
  })

  it('detail: no birth province while the friend is here, nothing once the account is gone', async () => {
    const linked = await linkInAppFriend(a, pair)
    expect(linked.ok).toBe(true)
    const rowId = linked.ok ? linked.friend.id : ''
    const alive = (await call(detailRoute, a, { query: { id: rowId } })).body
    expect(alive).toMatchObject({ name: 'มานพ', dob: '', time: '', place_name: '', is_member: true })
    await gone(b, 'pending')
    expect((await call(detailRoute, a, { query: { id: rowId } })).body).toBeNull()
    await gone(b, 'canceled')
    await h.db.execute(sql`DELETE FROM "user" WHERE user_id = ${b}`)
    const after = (await call(detailRoute, a, { query: { id: rowId } })).body
    expect(after).toBeNull()
  })

  it('opened today: a friend who hid their reading from me is not shown', async () => {
    await h.db.execute(sql`INSERT INTO bazi_consent (anon_id, kind, version, accepted) VALUES (${b}, 'friend_activity', 'v1', true)`)
    await h.db.execute(sql`INSERT INTO bazi_home_fortune_cache (user_id, cache_key, payload) VALUES (${b}, ${'x|' + DAY}, '{}'::jsonb)`)
    expect((await listFriendsOpenedToday(a, DAY)).map((f) => f.name)).toEqual(['มานพ'])
    await setHidden(b, a, true)
    expect(await listFriendsOpenedToday(a, DAY)).toEqual([])
  })

  it('two quick picks of one friend make one row', async () => {
    const [x, y] = await Promise.all([linkInAppFriend(a, pair), linkInAppFriend(a, pair)])
    expect(x.ok && y.ok).toBe(true)
    expect(await rowCount(a, b)).toBe(1)
    expect(x.ok && y.ok && x.friend.id === y.friend.id).toBe(true)
  })

  it('a removed friend\'s pair result leaves the history and answers 404 (D9)', async () => {
    const linked = await linkInAppFriend(a, pair)
    const rowId = linked.ok ? linked.friend.id : ''
    const m = randomUUID()
    matchings.push(m)
    await h.db.execute(sql`INSERT INTO user_matching (id, user_id, friend_id, matching_type, create_at) VALUES (${m}, ${a}, ${rowId}, 'LOVE', '2026-12-14 10:00:00')`)
    await h.db.execute(sql`INSERT INTO log_matching (matching_id, user_id, "createAt", type, name, dob, "time", your_name, your_dob, your_time, result, friend_id)
      VALUES (${m}, ${a}, '2026-12-14 10:00:00', 'LOVE', 'แพรวา', '1995-08-26', '07:15', 'มานพ', '', '', '{}', ${rowId})`)
    expect((await listRecentHistory(a)).some((r) => r.id === m)).toBe(true)
    expect((await call(resultRoute, a, { query: { id: m } })).statusCode).toBe(200)

    expect((await call(friendsRoute, a, { method: 'DELETE', query: { id: rowId } })).statusCode).toBe(200)
    expect((await listRecentHistory(a)).some((r) => r.id === m)).toBe(false)
    expect((await call(resultRoute, a, { query: { id: m } })).statusCode).toBe(404)
  })
})
