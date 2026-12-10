// BFF — POST /api/qi-spend { code }: ใช้ชี่แลกสิทธิ์ (anonId = user_id ของผู้เรียก จาก session — resolveRouteMember).
// Engine: POST {BAZI_BASE_URL}/api/qi/spend — แต้มไม่พอ → 409 "แต้ม Qi ไม่พอ" ·
// มอบสิทธิ์ล้ม → engine refund แต้มเองแล้วตอบ 500 (ไม่มีทางเสียแต้มเปล่า).
// สถานะ upstream ผ่านไปตรง ๆ เพื่อให้จอแยก "ไม่พอ (409)" กับ "ระบบล้ม (5xx)" ได้จริง.
import type { NextApiRequest, NextApiResponse } from "next"
import { resolveRouteMember } from '@/lib/v2/resolve-user'
import { baziFetch } from '@/lib/bazi/fetch'
import { SPEND_AT_FEATURE } from '@/features/v2-qi/qi-model'

const CODE_RE = /^[a-z0-9_]{1,64}$/i

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" })
    return
  }
  const who = await resolveRouteMember(req, res)
  if (!who.ok) {
    res.status(who.status).json(who.body)
    return
  }
  const memberId = who.userId
  const code = String((req.body ?? {}).code ?? "")
  if (!CODE_RE.test(code)) {
    res.status(400).json({ error: "code is required" })
    return
  }
  // slice 29: these take QI and grant nothing here; the feature's own route charges them
  if (Object.hasOwn(SPEND_AT_FEATURE, code.toLowerCase())) {
    res.status(400).json({ error: "รายการนี้ใช้ QI ที่หน้าของบริการโดยตรง — ยังไม่มีการหัก QI" })
    return
  }
  const base = process.env.BAZI_BASE_URL || "http://localhost:3000"
  try {
    const upstream = await baziFetch(`${base}/api/qi/spend`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ anonId: memberId, code }),
    })
    const payload = await upstream.json().catch(() => ({}))
    res.status(upstream.ok ? 200 : upstream.status).json(payload)
  } catch {
    res.status(502).json({ error: "qi spend unreachable" })
  }
}
