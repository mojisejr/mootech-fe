// Every push reads a member's devices through PushRepo.loadSubscriptions; this proves, against a REAL postgres, that
// it hands back none for a deleted or paused account or for a member who turned all notifications off
// (CIEL mumate-home-v3-001 slice 31, part 4; lib/push/allowed). Skipped without TEST_DATABASE_URL.
//   TEST_DATABASE_URL=postgres://postgres@127.0.0.1:5477/fr33 npx vitest run scripts/push-allowed-db.test.ts
//
// MUTANT CONTRACT — each flips real behaviour, each goes RED here:
//   PA1  the deletion check dropped          → "a deleted or paused account" RED
//   PA2  the notifications_all check dropped → "all notifications off" RED
//   PA3  the oldest answer wins, not the latest → "the latest answer wins" RED
//   PA4  loadSubscriptions ignores pushAllowedSql → both RED
import { afterAll, beforeEach, describe, expect, it, vi } from 'vitest'
import { randomUUID } from 'node:crypto'
import postgres from 'postgres'
import { drizzle } from 'drizzle-orm/postgres-js'
import { sql } from 'drizzle-orm'

const URL_ = process.env.TEST_DATABASE_URL
const h = vi.hoisted(() => ({ db: null as any }))
vi.mock('@/lib/db', async () => {
  const schema = await import('@/lib/db/schema')
  if (process.env.TEST_DATABASE_URL) h.db = drizzle(postgres(process.env.TEST_DATABASE_URL, { prepare: false, max: 2, onnotice: () => undefined }), { schema })
  return { get db() { return h.db }, schema }
})

import { db } from '@/lib/db' // loads the mock: repo.ts only names db as a type
import { createDbRepo } from '@/lib/push/repo'
import { NOTIFICATIONS_ALL_KIND } from '@/lib/push/notifications-all'

describe.skipIf(!URL_)('pushes are sent only where they may be, on postgres', () => {
  let me = ''
  const ids: string[] = []
  const devices = async () => (await createDbRepo(db).loadSubscriptions(me)).length
  const gone = (status: 'pending' | 'purged' | 'canceled') =>
    h.db.execute(sql`INSERT INTO bazi_account_deletion (anon_id, status, purge_at) VALUES (${me}, ${status}, now() + interval '30 days')
                     ON CONFLICT (anon_id) DO UPDATE SET status = EXCLUDED.status`)
  const answer = (accepted: boolean, secondsAgo: number) =>
    h.db.execute(sql`INSERT INTO bazi_consent (anon_id, kind, version, accepted, created_at)
                     VALUES (${me}, ${NOTIFICATIONS_ALL_KIND}, 'v', ${accepted}, now() - (interval '1 second' * ${secondsAgo}))`)

  beforeEach(async () => {
    me = randomUUID()
    ids.push(me)
    for (const n of [1, 2]) {
      await h.db.execute(sql`INSERT INTO push_subscription (user_id, endpoint, p256dh, auth) VALUES (${me}, ${`https://push.example/${me}/${n}`}, 'k', 'a')`)
    }
  })
  afterAll(async () => {
    if (!h.db) return
    for (const id of ids) {
      await h.db.execute(sql`DELETE FROM push_subscription WHERE user_id = ${id}`)
      await h.db.execute(sql`DELETE FROM bazi_consent WHERE anon_id = ${id}`)
      await h.db.execute(sql`DELETE FROM bazi_account_deletion WHERE anon_id = ${id}`)
    }
  })

  it('a member with nothing said gets every device', async () => {
    expect(await devices()).toBe(2)
  })
  it('a deleted or paused account gets none; a cancelled deletion gets them back', async () => {
    await gone('pending')
    expect(await devices()).toBe(0)
    await gone('purged')
    expect(await devices()).toBe(0)
    await gone('canceled')
    expect(await devices()).toBe(2)
  })
  it('all notifications off gets none', async () => {
    await answer(false, 0)
    expect(await devices()).toBe(0)
  })
  it('the latest answer wins: off then on gets them back, on then off gets none', async () => {
    await answer(false, 60)
    await answer(true, 0)
    expect(await devices()).toBe(2)
    await answer(false, -60)
    expect(await devices()).toBe(0)
  })
  it('another kind of consent changes nothing', async () => {
    await h.db.execute(sql`INSERT INTO bazi_consent (anon_id, kind, version, accepted) VALUES (${me}, 'friend_activity', 'v', false)`)
    expect(await devices()).toBe(2)
  })
})
