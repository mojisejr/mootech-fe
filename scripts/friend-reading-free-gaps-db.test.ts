// Home v3 slice 31 — friend reading's two free-reading gaps, against a REAL postgres.
//
// `describe.skipIf(!TEST_DATABASE_URL)`. The database needs friend_reading_slot (lib/db/0041_friend_reading_slot.sql):
//   TEST_DATABASE_URL=postgres://postgres:postgres@localhost:5433/<db with 0041> \
//   DATABASE_URL=postgres://postgres:postgres@localhost:5433/<db with 0041> \
//   npx vitest run scripts/friend-reading-free-gaps-db.test.ts
//
// What only a real database shows: the age test in SQL, ON CONFLICT … DO UPDATE … WHERE taking over only a dead
// reservation, and the profile edit reading the slot table.
//
// 🔴 MUTANT CONTRACT (each reddens this file):
//   FG1  a reserved 'qi' row at 0 counts as unlocked again          → ① reddens (pending reads as open)
//   FG2  claimPaid takes over any row, or never takes one over       → ③ reddens
//   FG3  the birth lock compares nothing / is dropped                → ④ reddens (the edit goes through)
//   FG4  the lock refuses a name-only edit                           → ④ reddens (name edit refused)
import { describe, it, expect, beforeAll, afterAll, beforeEach, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'

const TEST_URL = process.env.TEST_DATABASE_URL

vi.mock('@/lib/db', async () => {
  const schema = await import('@/lib/db/schema')
  const db = process.env.TEST_DATABASE_URL ? drizzle(postgres(process.env.TEST_DATABASE_URL, { prepare: false, max: 1 }), { schema }) : null
  return { db, schema }
})

const who = vi.hoisted(() => ({ value: { ok: true, userId: '' } as { ok: true; userId: string } }))
vi.mock('@/lib/v2/resolve-user', () => ({
  resolveSessionUserId: vi.fn(async () => who.value),
  memberCookieMismatch: vi.fn(() => false),
}))

import { claimPaid, friendOpened, friendUnlockState, settlePaid, PENDING_STALE_MINUTES } from '@/lib/v2/friend-reading-slots'
import { createFriend, updateFriendProfile } from '@/lib/v2/friend-store'
import profileHandler from '../pages/api/member-with-friend/profile'

describe.skipIf(!TEST_URL)('slice 31 · friend reading free gaps · real pg', () => {
  let sql: ReturnType<typeof postgres>
  let userId: string
  const stamp = '2026-12-13 09:00:00'
  // "user".user_id is varchar(36): the prefix plus 32 hex is exactly 36.
  const newId = () => `fg3-${randomUUID().replace(/-/g, '')}`
  const form = { dob: '1995-05-05', time: '07:30', isRememberTime: true, gender: 'FEMALE', name: 'Mali', surname: '' }

  async function age(friendId: string, minutes: number) {
    await sql`UPDATE friend_reading_slot SET created_at = now() - make_interval(mins => ${minutes}::int)
               WHERE user_id = ${userId} AND friend_id = ${friendId}`
  }

  beforeAll(async () => {
    sql = postgres(TEST_URL as string, { prepare: false, max: 2 })
  })
  afterAll(async () => {
    await sql`DELETE FROM friend_reading_slot WHERE user_id LIKE 'fg3-%'`
    await sql`DELETE FROM member_with_friend WHERE user_id LIKE 'fg3-%'`
    await sql`DELETE FROM "user" WHERE user_id LIKE 'fg3-%'`
    await sql.end()
  })
  beforeEach(async () => {
    userId = newId()
    await sql`INSERT INTO "user" (user_id, create_at, update_at, login_at, name, dob, time, is_remember_time,
                                  gender, result_code, place_name, used_point, total_point, is_refresh,
                                  share_img_profile_url)
              VALUES (${userId}, ${stamp}, ${stamp}, ${stamp}, 'Tester', '1990-01-01', '08:00', true,
                      'MALE', '0000', '', 0, 20, false, '')`
    who.value = { ok: true, userId }
  })

  it('🔴 ① a reservation being paid for is pending, not open; a second claim is refused; settling opens it', async () => {
    expect(await claimPaid(userId, 'f1')).toBe(true)
    expect(await friendUnlockState(userId, 'f1')).toEqual({ unlocked: false, pending: true, stale: false, includedUsed: 0 })
    expect(await claimPaid(userId, 'f1')).toBe(false)
    await settlePaid(userId, 'f1', 30)
    expect(await friendUnlockState(userId, 'f1')).toEqual({ unlocked: true, pending: false, stale: false, includedUsed: 0 })
  })

  it('② a free-allowance row is open at once and counts against the allowance', async () => {
    await sql`INSERT INTO friend_reading_slot (user_id, friend_id, basis) VALUES (${userId}, 'f2', 'included')`
    expect(await friendUnlockState(userId, 'f2')).toEqual({ unlocked: true, pending: false, stale: false, includedUsed: 1 })
  })

  it(`🔴 ③ only a reservation older than ${PENDING_STALE_MINUTES} minutes is taken over; a paid or free row never is`, async () => {
    expect(await claimPaid(userId, 'f3')).toBe(true)
    await age('f3', PENDING_STALE_MINUTES - 1)
    expect(await claimPaid(userId, 'f3')).toBe(false) // its request may still be paying
    await age('f3', PENDING_STALE_MINUTES + 1)
    expect((await friendUnlockState(userId, 'f3')).stale).toBe(true)
    expect(await claimPaid(userId, 'f3')).toBe(true) // dead request: taken over, clock restarted
    expect(await friendUnlockState(userId, 'f3')).toMatchObject({ pending: true, stale: false })

    expect(await claimPaid(userId, 'f4')).toBe(true)
    await settlePaid(userId, 'f4', 30)
    await age('f4', 60)
    expect(await claimPaid(userId, 'f4')).toBe(false)
    await sql`INSERT INTO friend_reading_slot (user_id, friend_id, basis, created_at) VALUES (${userId}, 'f5', 'included', now() - interval '1 day')`
    expect(await claimPaid(userId, 'f5')).toBe(false)
    const [r] = await sql`SELECT basis, qi FROM friend_reading_slot WHERE user_id = ${userId} AND friend_id = 'f4'`
    expect(r).toEqual({ basis: 'qi', qi: 30 })
  })

  it('🔴 ④ an opened friend keeps their birth: date, known time and gender are refused, the name is not', async () => {
    const f = await createFriend({ ...form, userId })
    if (!f.ok) throw new Error('fixture')
    const id = f.row.id
    expect(await friendOpened(userId, id)).toBe(false)
    expect((await updateFriendProfile({ userId, friendId: id, ...form, dob: '1996-06-06' })).ok).toBe(true) // not opened: free to fix
    await sql`UPDATE member_with_friend SET place_name = 'เชียงใหม่' WHERE id = ${id}`

    expect(await claimPaid(userId, id)).toBe(true) // a reservation already locks the birth
    expect(await friendOpened(userId, id)).toBe(true)
    for (const change of [{ dob: '1997-07-07' }, { time: '18:00' }, { gender: 'MALE' }, { isRememberTime: false }]) {
      const out = await updateFriendProfile({ userId, friendId: id, ...form, dob: '1996-06-06', ...change })
      expect(out, JSON.stringify(change)).toEqual({ ok: false, reason: 'opened' })
    }
    const renamed = await updateFriendProfile({ userId, friendId: id, ...form, dob: '1996-06-06', name: 'Mali B' })
    expect(renamed.ok).toBe(true)
    const [row] = await sql`SELECT name, dob, time, gender, is_remember_time, place_name FROM member_with_friend WHERE id = ${id}`
    expect(row).toEqual({ name: 'Mali B', dob: '1996-06-06', time: '07:30', gender: 'FEMALE', is_remember_time: true, place_name: 'เชียงใหม่' })
  })

  it('④b a friend with no known time may have the unused time field change — the reading does not read it', async () => {
    const f = await createFriend({ ...form, userId, isRememberTime: false, time: '' })
    if (!f.ok) throw new Error('fixture')
    await sql`INSERT INTO friend_reading_slot (user_id, friend_id, basis) VALUES (${userId}, ${f.row.id}, 'included')`
    const out = await updateFriendProfile({ userId, friendId: f.row.id, ...form, isRememberTime: false, time: '00:00' })
    expect(out.ok).toBe(true)
  })

  it('🔴 ⑤ PUT /profile answers 409 reason opened and leaves the row as it was', async () => {
    const f = await createFriend({ ...form, userId })
    if (!f.ok) throw new Error('fixture')
    await sql`INSERT INTO friend_reading_slot (user_id, friend_id, basis, qi) VALUES (${userId}, ${f.row.id}, 'qi', 30)`
    const res: { statusCode: number; body: unknown; status: (c: number) => unknown; json: (b: unknown) => unknown; setHeader: () => void } = {
      statusCode: 0,
      body: undefined,
      status(c) { res.statusCode = c; return res },
      json(b) { res.body = b; return res },
      setHeader() {},
    }
    await profileHandler(
      { method: 'PUT', body: { friend_id: f.row.id, dob: '2000-01-02', time: '07:30', is_remember_time: true, gender: 'FEMALE', name: 'Other' }, cookies: {}, headers: {} } as never,
      res as never,
    )
    expect(res.statusCode).toBe(409)
    expect(res.body).toMatchObject({ reason: 'opened' })
    const [row] = await sql`SELECT name, dob FROM member_with_friend WHERE id = ${f.row.id}`
    expect(row).toEqual({ name: 'Mali', dob: '1995-05-05' })
  })
})
