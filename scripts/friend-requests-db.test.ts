// Friend requests against a REAL postgres (CIEL mumate-home-v3-001 slice 33). Skipped without TEST_DATABASE_URL.
//   TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5477/fr33 npx vitest run scripts/friend-requests-db.test.ts
// The schema: the testenv's, plus lib/db/0041–0047. Every row is written under ids made for this run.
//
// MUTANT CONTRACT — each flips real behaviour, each goes RED here:
//   FQ1  pairOpenSql lets a pair through on one acceptance          → "both must accept" RED
//   FQ2  declinedSql looks one way only                             → "declining" RED
//   FQ3  linkedSql dropped                                          → "already friends" RED
//   FQ4  matchOffSql dropped from pairHidSql                        → "match off" RED
//   FQ5  linking asks for an open match again                       → "match off" RED (no row can be made)
//   FQ6  shareRecorded() ignored                                    → "production, never set" RED (the table is absent)
//   FQ7  answerRequest takes any pair id                            → "somebody else's pair" RED
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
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

import { answerRequest, listPairs, pairOpenSql, SHARE_ALL } from '@/lib/v2/friend-share'
import { linkInAppFriend, listInAppFriends, memberFriendBirth } from '@/lib/v2/friend-link'
import { mayPairWith, mayReadMember, privacyOfMyRows } from '@/lib/v2/friend-privacy'
import { listCentre } from '@/lib/v2/notification-centre'
import route from '@/pages/api/v2/friends/requests'
import friendsRoute from '@/pages/api/member-with-friend/index'

async function call(handler: unknown, me: string, req: Record<string, unknown>): Promise<{ statusCode: number; body: any }> {
  h.me = me
  const res = { statusCode: 200, body: undefined as any, status(c: number) { this.statusCode = c; return this }, json(b: unknown) { this.body = b; return this }, setHeader() { return this } }
  await (handler as (a: unknown, b: unknown) => Promise<void>)({ headers: {}, cookies: {}, query: {}, method: 'GET', ...req }, res)
  return res
}
const post = (me: string, body: unknown) => call(route, me, { method: 'POST', body })
const PROD = 'https://bazichart.mumate.co'

describe.skipIf(!URL_)('friend requests, on postgres', () => {
  let a = '', b = '', c = '', pair = '', pairAC = ''
  const ids: string[] = []
  async function member(name: string, dob: string): Promise<string> {
    const id = randomUUID()
    ids.push(id)
    await h.db.execute(sql`INSERT INTO "user" (user_id, name, create_at, update_at, login_at, dob, "time", result_code, place_name, share_img_profile_url)
      VALUES (${id}, ${name}, '', '', '', ${dob}, '07:15', '', '', '')`)
    return id
  }
  async function invite(from: string, to: string): Promise<string> {
    const r = await h.db.execute(sql`INSERT INTO bazi_referral_redemption (code, referrer_anon_id, referee_anon_id) VALUES ('T', ${from}, ${to}) RETURNING id::text AS id`)
    return String((Array.isArray(r) ? r : r.rows)[0].id)
  }
  const names = async (u: string) => (await listInAppFriends(u)).map((f) => f.name)
  const state = async (u: string, p: string) => (await listPairs(u)).find((x) => x.pairId === p)?.state

  beforeAll(() => vi.stubEnv('NEXTAUTH_URL', 'https://app.staging.mumate.co'))
  beforeEach(async () => {
    vi.unstubAllEnvs()
    vi.stubEnv('NEXTAUTH_URL', 'https://app.staging.mumate.co')
    a = await member('แพรวา', '1995-08-26')
    b = await member('มานพ', '1990-01-05')
    c = await member('วันเพ็ญ', '1988-03-09')
    pair = await invite(a, b) // b signed up with a's code
    pairAC = await invite(a, c)
  })
  afterAll(async () => {
    for (const id of ids) {
      for (const t of ['friend_share', 'friend_block', 'friend_privacy', 'member_with_friend']) await h.db.execute(sql`DELETE FROM ${sql.raw(t)} WHERE user_id = ${id} OR member_id = ${id}`)
      await h.db.execute(sql`DELETE FROM bazi_referral_redemption WHERE referrer_anon_id = ${id} OR referee_anon_id = ${id}`)
      await h.db.execute(sql`DELETE FROM "user" WHERE user_id = ${id}`)
    }
    vi.unstubAllEnvs()
  })

  it('an unanswered pair is asked on both sides and is nobody\'s friend yet', async () => {
    expect(await names(a)).toEqual([])
    expect(await names(b)).toEqual([])
    expect(await state(a, pair)).toBe('pending')
    expect(await state(b, pair)).toBe('pending')
    expect((await linkInAppFriend(a, pair)).ok).toBe(false)
    const mine = (await listCentre(a)).items.find((i) => i.pairId === pair)!
    expect(mine).toMatchObject({ kind: 'friend_request', title: 'คุณมานพขอเป็นเพื่อนกับคุณ', body: 'สมัครด้วยโค้ดของคุณ' })
    const theirs = (await listCentre(b)).items.find((i) => i.pairId === pair)!
    expect(theirs).toMatchObject({ kind: 'friend_request', title: 'คุณแพรวาชวนคุณเป็นเพื่อน' })
    expect((await listCentre(a)).items.some((i) => i.kind === 'friend_joined')).toBe(false)
    expect(JSON.stringify(await listCentre(a))).not.toContain(b) // no member's id leaves
  })

  it('both must accept: one acceptance opens nothing, the second makes them friends', async () => {
    expect((await post(a, { pairId: pair, action: 'accept', share: SHARE_ALL })).body).toEqual({ ok: true, state: 'waiting' })
    expect(await names(a)).toEqual([])
    expect(await names(b)).toEqual([])
    expect((await listCentre(a)).items.find((i) => i.pairId === pair)).toMatchObject({ kind: 'friend_waiting', title: 'ตอบรับคุณมานพแล้ว' })
    expect((await post(b, { pairId: pair, action: 'accept', share: { element: true, birthday: false, match: true } })).body).toEqual({ ok: true, state: 'friends' })
    expect(await names(a)).toEqual(['มานพ'])
    expect(await names(b)).toEqual(['แพรวา'])
    expect((await listInAppFriends(b))[0].friendRowId).not.toBeNull() // in both lists, whoever answered last
    expect((await listInAppFriends(a))[0].friendRowId).not.toBeNull()
    expect((await listCentre(b)).items.find((i) => i.pairId === pair)).toMatchObject({ kind: 'friend_accepted', body: 'แชร์ธาตุและความเข้ากันให้เขาเห็น' })
    expect(await state(a, pairAC)).toBe('pending') // the other pair is untouched
  })

  it('declining closes it both ways, and the other side is never told', async () => {
    await post(b, { pairId: pair, action: 'decline' })
    await post(a, { pairId: pair, action: 'accept', share: SHARE_ALL })
    expect(await state(a, pair)).toBe('waiting') // the same as not answered yet
    expect(await names(a)).toEqual([])
    expect(await names(b)).toEqual([])
    expect(await mayReadMember(a, b)).toBe(false)
    expect(await memberFriendBirth(b, a)).toBeNull()
    expect((await listCentre(a)).items.find((i) => i.pairId === pair)!.body).not.toContain('ไม่รับ')
    expect((await post(b, { pairId: pair, action: 'accept', share: SHARE_ALL })).body.state).toBe('friends') // a slip of the finger can be undone
    expect(await names(a)).toEqual(['มานพ'])
  })

  it('already friends before this opened: stay friends, not asked, and cannot be declined by mistake', async () => {
    vi.stubEnv('FRIEND_REQUESTS_OPEN', 'off')
    expect((await linkInAppFriend(a, pair)).ok).toBe(true)
    vi.stubEnv('FRIEND_REQUESTS_OPEN', 'on')
    expect(await names(a)).toEqual(['มานพ'])
    expect(await names(b)).toEqual(['แพรวา'])
    expect(await state(a, pair)).toBe('linked')
    const row = (await listInAppFriends(a))[0].friendRowId!
    await post(a, { friendId: row, action: 'share', share: { element: true, birthday: false, match: true } })
    expect(await state(a, pair)).toBe('linked') // choosing what to share is not a new friendship
    expect((await post(a, { pairId: pair, action: 'decline' })).statusCode).toBe(409)
    expect((await listCentre(a)).items.find((i) => i.id === `join-${pair}`)).toMatchObject({ kind: 'friend_joined' })
  })

  it('match off: still a friend and still readable, but no pair with them, by any road', async () => {
    await post(a, { pairId: pair, action: 'accept', share: SHARE_ALL })
    await post(b, { pairId: pair, action: 'accept', share: { element: true, birthday: true, match: false } })
    expect(await names(a)).toEqual([]) // not in the pair picker
    const link = await linkInAppFriend(a, pair)
    expect(link.ok).toBe(true)
    expect(await mayReadMember(a, b)).toBe(true)
    expect(await mayPairWith(a, b)).toBe(false)
    expect(await memberFriendBirth(b, a)).toBeNull()
    expect(await mayPairWith(b, a)).toBe(true) // the other direction is a's own choice
    const row = (await call(friendsRoute, a, {})).body[0]
    expect(row).toMatchObject({ private: false, birth_dm: '5 ม.ค.', is_disable: true, dob: '', time: '' })
  })

  it('birthday off: the list gives none; nothing at all shared: ส่วนตัว', async () => {
    await post(a, { pairId: pair, action: 'accept', share: SHARE_ALL })
    await post(b, { pairId: pair, action: 'accept', share: { element: true, birthday: false, match: true } })
    const link = await linkInAppFriend(a, pair)
    const rowId = link.ok ? link.friend.id : ''
    const list = (await call(friendsRoute, a, {})).body
    expect(list[0]).toMatchObject({ id: rowId, birth_dm: '', private: false })
    expect(JSON.stringify(list)).not.toContain('ม.ค.')
    expect((await privacyOfMyRows(a)).get(rowId)!.share).toEqual({ element: true, birthday: false, match: true })
    // the friend changes it later, from their own list
    const mine = (await listInAppFriends(b))[0].friendRowId!
    expect((await call(route, b, { query: { friendId: mine } })).body.share).toEqual({ element: true, birthday: false, match: true })
    expect((await post(b, { friendId: mine, action: 'share', share: { element: false, birthday: false, match: true } })).statusCode).toBe(200)
    expect((await call(route, b, { query: { friendId: mine } })).body.share).toEqual({ element: false, birthday: false, match: false }) // a match names the element
    expect(await state(b, pair)).toBe('friends') // the answer itself is not touched
    expect((await call(friendsRoute, a, {})).body[0]).toMatchObject({ private: true, birth_dm: '' })
    expect(await mayReadMember(a, b)).toBe(false)
  })

  it('somebody else\'s pair, a missing choice and a blocked member get nowhere', async () => {
    expect((await post(c, { pairId: pair, action: 'accept', share: SHARE_ALL })).statusCode).toBe(404)
    expect((await post(a, { pairId: pair, action: 'accept' })).statusCode).toBe(400)
    expect((await post(a, { pairId: pair, action: 'accept', share: { element: 'yes', birthday: true, match: true } })).statusCode).toBe(400)
    expect((await post(a, { friendId: randomUUID(), action: 'share', share: SHARE_ALL })).statusCode).toBe(404)
    await h.db.execute(sql`INSERT INTO friend_block (user_id, member_id) VALUES (${b}, ${a})`)
    expect(await answerRequest(a, pair, true, SHARE_ALL)).toEqual({ ok: false, reason: 'not-found' })
  })

  it('a friend who shares nothing is still in my list, where I choose what they see', async () => {
    await post(b, { pairId: pair, action: 'accept', share: { element: false, birthday: false, match: false } })
    await post(a, { pairId: pair, action: 'accept', share: SHARE_ALL })
    const list = (await call(friendsRoute, a, {})).body
    expect(list[0]).toMatchObject({ private: true, birth_dm: '', can_choose_share: true })
    expect((await post(a, { friendId: list[0].id, action: 'share', share: { element: true, birthday: false, match: false } })).statusCode).toBe(200)
  })

  it('until they answer, an acceptance can be taken back', async () => {
    await post(a, { pairId: pair, action: 'accept', share: { element: true, birthday: false, match: false } })
    expect((await listCentre(a)).items.find((i) => i.pairId === pair)!.share).toEqual({ element: true, birthday: false, match: false })
    await post(a, { pairId: pair, action: 'decline' })
    await post(b, { pairId: pair, action: 'accept', share: SHARE_ALL })
    expect(await names(a)).toEqual([])
    expect(await names(b)).toEqual([])
  })

  it('opened for one member first: the other side cannot become their friend without them', async () => {
    vi.stubEnv('NEXTAUTH_URL', PROD)
    vi.stubEnv('IN_APP_FRIENDS_OPEN', 'on')
    vi.stubEnv('FRIEND_REQUESTS_OPEN', b)
    expect(await names(a)).toEqual(['วันเพ็ญ']) // c is not on the list: as before. b is: asked first
    expect((await linkInAppFriend(a, pair)).ok).toBe(false)
    expect(await state(b, pair)).toBe('pending')
  })

  it('more than 100 invites: an old request can still be answered', async () => {
    const friend = await member('คนแรก', '1990-01-01')
    const old = await invite(a, friend)
    await h.db.execute(sql`UPDATE bazi_referral_redemption SET created_at = '2020-01-01' WHERE id::text = ${old}`)
    for (let i = 0; i < 101; i++) await invite(a, await member(`คน${i}`, '1990-01-01'))
    expect((await post(a, { pairId: old, action: 'accept', share: SHARE_ALL })).body).toEqual({ ok: true, state: 'waiting' })
  })

  it('production, never set: nothing of it runs, with the table absent', async () => {
    await h.db.execute(sql`ALTER TABLE friend_share RENAME TO friend_share_away`)
    try {
      vi.stubEnv('NEXTAUTH_URL', PROD)
      vi.stubEnv('IN_APP_FRIENDS_OPEN', 'on')
      expect(await names(a)).toEqual(['มานพ', 'วันเพ็ญ'])
      expect((await linkInAppFriend(a, pair)).ok).toBe(true)
      expect(await mayPairWith(a, b)).toBe(true)
      expect((await call(friendsRoute, a, {})).body[0]).toMatchObject({ private: false, birth_dm: '5 ม.ค.', is_disable: false, can_choose_share: false })
      const items = (await listCentre(a)).items
      expect(items.filter((i) => i.kind === 'friend_joined')).toHaveLength(2)
      expect(items.some((i) => i.kind === 'friend_request')).toBe(false)
      expect((await post(a, { pairId: pair, action: 'accept', share: SHARE_ALL })).statusCode).toBe(404)
    } finally {
      await h.db.execute(sql`ALTER TABLE friend_share_away RENAME TO friend_share`)
    }
  })

  it('closed again with off: nobody is asked, and what a member chose still holds', async () => {
    await post(a, { pairId: pair, action: 'accept', share: SHARE_ALL })
    await post(b, { pairId: pair, action: 'decline' })
    vi.stubEnv('NEXTAUTH_URL', PROD)
    vi.stubEnv('IN_APP_FRIENDS_OPEN', 'on')
    vi.stubEnv('FRIEND_REQUESTS_OPEN', 'off')
    expect(await names(a)).toEqual(['วันเพ็ญ']) // c was never answered: as before. b declined: still not friends
    expect(await mayReadMember(a, b)).toBe(false)
    expect(await listPairs(a)).toEqual([])
    // asked from either side, the pair alone says no (who opened today reads nothing else)
    for (const [me, other] of [[a, b], [b, a]]) {
      const r = await h.db.execute(sql`SELECT ${pairOpenSql(me, other)} AS ok`)
      expect((Array.isArray(r) ? r : r.rows)[0].ok).toBe(false)
    }
  })
})
