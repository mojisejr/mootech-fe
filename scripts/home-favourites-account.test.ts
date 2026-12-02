// Favourites saved to the account (CIEL mumate-home-v3-001 slice 14).
// The device stays the first read; the account wins once it answers; an account that never saved takes the device's
// pins once; every change goes to both; the route cleans the list with parseFavourites.
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'

const h = vi.hoisted(() => ({ executes: [] as Array<{ text: string; values: unknown[] }>, row: null as null | { keys: unknown }, session: true, fail: false }))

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
  db: { execute: async (q: { queryChunks?: unknown }) => { const s = sqlOf(q); h.executes.push(s); if (h.fail) throw new Error('down'); return s.text.includes('SELECT keys') ? (h.row ? [h.row] : []) : [] } },
}))
vi.mock('@/lib/v2/resolve-user', () => ({
  resolveRouteMember: async () => (h.session ? { ok: true, userId: 'me' } : { ok: false, status: 401, body: { error: 'not signed in' } }),
}))

import { pickFavourites } from '@/features/v2-home/favourites-sync'
import handler from '@/pages/api/v2/home-favourites'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')
async function call(method: string, body?: unknown) {
  const res = { statusCode: 200, body: undefined as unknown, status(c: number) { this.statusCode = c; return this }, json(b: unknown) { this.body = b; return this }, setHeader() {} }
  await handler({ method, body } as never, res as never)
  return res
}
beforeEach(() => { h.executes = []; h.row = null; h.session = true; h.fail = false })

describe('which list shows', () => {
  it('the account wins once it answers; never saved → the device\'s pins move up once; unreachable → the device', () => {
    expect(pickFavourites(['calendar'], ['love', 'calendar'])).toEqual({ keys: ['love', 'calendar'], moveUp: false })
    expect(pickFavourites(['calendar'], null)).toEqual({ keys: ['calendar'], moveUp: true })
    expect(pickFavourites([], null)).toEqual({ keys: [], moveUp: false })
    expect(pickFavourites(['calendar'], undefined)).toEqual({ keys: ['calendar'], moveUp: false })
  })
  it('the bar reads the device first, then the account, and a change made meanwhile keeps it', () => {
    const bar = src('features/v2-home/components/ShortcutBar.tsx')
    expect(bar).toContain('if (!alive || touched.current) return')
    expect(bar).toContain('if (pick.moveUp) void saveAccountFavourites(local)')
    expect(bar).toContain('  saveLocal(keys)\n  void saveAccountFavourites(keys)')
  })
})

describe('the route', () => {
  it('GET: null when never saved, the cleaned list otherwise', async () => {
    expect((await call('GET')).body).toEqual({ keys: null })
    h.row = { keys: ['calendar', 'nope', 'calendar'] }
    const got = (await call('GET')).body as { keys: string[] }
    expect(got.keys).toEqual(['calendar'])
  })
  it('PUT: cleans to catalog keys, max 4, and upserts the member\'s own row', async () => {
    const res = await call('PUT', { keys: ['calendar', 'x', 'calendar'] })
    expect(res.body).toEqual({ keys: ['calendar'] })
    const up = h.executes.find((e) => e.text.includes('INSERT INTO home_favourite'))!
    expect(up.text).toContain('ON CONFLICT (user_id) DO UPDATE SET keys = EXCLUDED.keys')
    expect(up.values).toEqual(['me', JSON.stringify(['calendar'])])
  })
  it('not signed in 401, failure 503, other methods 405', async () => {
    h.session = false
    expect((await call('GET')).statusCode).toBe(401)
    h.session = true; h.fail = true
    expect((await call('GET')).statusCode).toBe(503)
    expect((await call('DELETE')).statusCode).toBe(405)
  })
  it('migration 0044 is additive', () => {
    const m = src('lib/db/0044_home_favourite.sql')
    expect(m).toContain('CREATE TABLE IF NOT EXISTS home_favourite')
    expect(m).not.toMatch(/\b(DROP|ALTER|DELETE|UPDATE)\b/)
  })
})
