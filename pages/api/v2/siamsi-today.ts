// BFF — GET /api/v2/siamsi-today: today's เซียมซีโป๊ยเซียน draws per stick, Thai day (FOMO 15, plan slice 9).
// Proxies bazi GET /api/immortal-cards/siamsi/today. Aggregate counts only, no member data; signed-in members
// only, like the page that shows it. The badge rule lives in features/v2-fortune/siamsi-rare.ts.
// engine down or malformed → 503, and the page shows no badge (never a made-up percentage).
import type { NextApiRequest, NextApiResponse } from "next"
import { resolveRouteMember } from "@/lib/v2/resolve-user"
import { baziFetch } from "@/lib/bazi/fetch"

export type SiamsiToday = { day: string; total: number; counts: Record<string, number> }

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "GET") return res.status(405).json({ error: "Method not allowed" })
  const who = await resolveRouteMember(req, res)
  if (!who.ok) return res.status(who.status).json(who.body)
  const base = process.env.BAZI_BASE_URL || "http://localhost:3000"
  try {
    const r = await baziFetch(`${base}/api/immortal-cards/siamsi/today`)
    const j = r.ok ? ((await r.json()) as Partial<SiamsiToday>) : null
    if (!j || typeof j.total !== "number" || !j.counts || typeof j.counts !== "object") return res.status(503).json({ error: "unavailable" })
    return res.status(200).json({ day: String(j.day ?? ""), total: j.total, counts: j.counts } satisfies SiamsiToday)
  } catch {
    return res.status(503).json({ error: "unavailable" })
  }
}
