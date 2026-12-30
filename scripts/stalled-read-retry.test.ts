// A database read that stalls is answered on the second try instead of failing the member's page.
// lib/db/resilient-sql.ts retires a stalled pool and throws DbStallError; it never replays by itself,
// because it cannot tell a read from a write. These call sites are pure reads and opt in.
//
// MUTANT CONTRACT:
//   SR1 the identity lookup, the subscription read and the home favourites read survive ONE stall
//   SR2 a second stall still fails: at most two attempts, never a loop
//   SR3 any other database error is not retried
//   SR4 a WRITE (favourites PUT) is never sent twice
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { NextApiRequest, NextApiResponse } from 'next'

const h = vi.hoisted(() => ({ run: vi.fn() }))
vi.mock('@/lib/db', () => ({
  db: {
    execute: (q: unknown) => h.run('execute', q),
    select: () => ({ from: () => ({ where: () => h.run('select') }) }),
  },
}))
vi.mock('@/pages/api/auth/[...nextauth]', () => ({ authOptions: {} }))
vi.mock('next-auth/next', () => ({ getServerSession: vi.fn(async () => ({ providerId: 'p1', provider: 'line' })) }))

import { DbStallError } from '@/lib/db/resilient-sql'
import { resolveSessionUserId } from '@/lib/v2/resolve-user'
import { resolveSubscription } from '@/lib/v2/subscription'
import favourites from '@/pages/api/v2/home-favourites'

const USER = '11111111-1111-4111-8111-111111111111'
// Drizzle wraps the driver's failure, so the stall arrives as a cause.
const stall = () => Object.assign(new Error('Failed query'), { cause: new DbStallError(5000) })
const identity = [{ user_id: USER }]
const paid = [{ tierCode: 'PRO', packageCode: 'PRO_MONTHLY', status: 'ACTIVE', startAt: '2026-12-01', expireAt: '2099-01-01', createdAt: '2026-12-01' }]

const req = (method = 'GET', body?: unknown) => ({ method, body, cookies: {}, headers: {}, query: {} }) as unknown as NextApiRequest
function res() {
  const out: any = { code: 0, body: undefined, headersSent: false, getHeader: () => undefined, setHeader: () => out }
  out.status = (c: number) => { out.code = c; return out }
  out.json = (b: unknown) => { out.body = b; return out }
  return out as NextApiResponse & { code: number; body: any }
}

beforeEach(() => { h.run.mockReset(); vi.spyOn(console, 'error').mockImplementation(() => {}) })

describe('a stalled read is tried once more', () => {
  it('SR1 identity lookup', async () => {
    h.run.mockRejectedValueOnce(stall()).mockResolvedValueOnce(identity)
    expect(await resolveSessionUserId(req(), res())).toEqual({ ok: true, userId: USER })
    expect(h.run).toHaveBeenCalledTimes(2)
  })

  it('SR1 subscription: a paying member stays a paying member', async () => {
    h.run.mockRejectedValueOnce(stall()).mockResolvedValueOnce(paid)
    expect((await resolveSubscription(USER)).isPaid).toBe(true)
    expect(h.run).toHaveBeenCalledTimes(2)
  })

  it('SR1 home favourites', async () => {
    h.run.mockResolvedValueOnce(identity).mockRejectedValueOnce(stall()).mockResolvedValueOnce([])
    const r = res()
    await favourites(req(), r)
    expect([r.code, r.body]).toEqual([200, { keys: null }])
  })

  it('SR2 a second stall still fails after exactly two attempts', async () => {
    h.run.mockImplementation(async () => { throw stall() })
    await expect(resolveSessionUserId(req(), res())).rejects.toThrow('Failed query')
    expect(h.run).toHaveBeenCalledTimes(2)
  })

  it('SR3 another database error is not retried', async () => {
    h.run.mockImplementation(async () => { throw new Error('syntax error') })
    await expect(resolveSessionUserId(req(), res())).rejects.toThrow('syntax error')
    expect(h.run).toHaveBeenCalledTimes(1)
  })

  it('SR4 a stalled favourites write is never sent twice', async () => {
    h.run.mockResolvedValueOnce(identity).mockImplementation(async () => { throw stall() })
    const r = res()
    await favourites(req('PUT', { keys: [] }), r)
    expect(r.code).toBe(503)
    expect(h.run).toHaveBeenCalledTimes(2)
  })
})
