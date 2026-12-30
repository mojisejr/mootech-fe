// /api/v2/home-favourites — ฟีเจอร์โปรดของฉัน จำไว้กับบัญชี (CIEL mumate-home-v3-001 slice 14).
//   GET          → { keys: string[] | null }   null = this account never saved favourites (the device's move up once)
//   PUT { keys } → { keys }                    the list is cleaned by parseFavourites (catalog keys, no repeats, max 4)
// Signed-in members only. A failed read or write answers 503 and the home page keeps the device's pins.
import type { NextApiRequest, NextApiResponse } from 'next'
import { sql } from 'drizzle-orm'
import { db } from '@/lib/db'
import { retrySafeRead } from '@/lib/db/resilient-sql'
import { resolveRouteMember } from '@/lib/v2/resolve-user'
import { parseFavourites } from '@/features/v2-home/shortcuts'

const rowsOf = (r: unknown): Array<Record<string, unknown>> =>
  Array.isArray(r) ? (r as Array<Record<string, unknown>>) : ((r as { rows?: Array<Record<string, unknown>> })?.rows ?? [])

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'PUT') {
    res.setHeader('Allow', 'GET, PUT')
    return res.status(405).json({ error: 'method not allowed' })
  }
  const who = await resolveRouteMember(req, res)
  if (!who.ok) return res.status(who.status).json(who.body)
  res.setHeader('Cache-Control', 'private, no-store')
  try {
    if (req.method === 'PUT') {
      const raw = (req.body as { keys?: unknown } | null)?.keys
      const keys = parseFavourites(JSON.stringify(Array.isArray(raw) ? raw : []))
      await db.execute(sql`
        INSERT INTO home_favourite (user_id, keys, updated_at) VALUES (${who.userId}, ${JSON.stringify(keys)}::jsonb, now())
        ON CONFLICT (user_id) DO UPDATE SET keys = EXCLUDED.keys, updated_at = now()`)
      return res.status(200).json({ keys })
    }
    const [row] = rowsOf(await retrySafeRead(() => db.execute(sql`SELECT keys FROM home_favourite WHERE user_id = ${who.userId} LIMIT 1`)))
    if (!row) return res.status(200).json({ keys: null })
    return res.status(200).json({ keys: parseFavourites(typeof row.keys === 'string' ? row.keys : JSON.stringify(row.keys)) })
  } catch (e) {
    console.error('[v2][home-favourites] failed:', e)
    return res.status(503).json({ error: 'unavailable' })
  }
}
