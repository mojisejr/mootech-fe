// POST /api/v2/planner/worker — เครื่องสร้างเล่ม (planner-canva/worker.js) เรียกเข้ามาเอง ไม่ต้องเปิดพอร์ตที่เครื่องนั้น.
//   { action:'claim' }                              → { job } | { job:null }
//   { action:'progress', id, attempt, progress }    → { ok }
//   { action:'done', id, attempt }                  → { ok }      (อัปโหลด PDF ไปที่ job.uploadUrl แล้ว)
//   { action:'fail', id, attempt, error }           → { ok, next }
// 🔴 ประตูเดียวคือ PLANNER_WORKER_SECRET (middleware ยกเว้น cookie ให้) — ไม่ตั้งค่า = ปิด.
import type { NextApiRequest, NextApiResponse } from 'next'
import { safeEqual } from '@/lib/security/constant-time'
import { claimNext, markFailed, markReady, reportProgress } from '@/lib/planner/repo'
import { signUpload } from '@/lib/planner/storage'
import { deliverEmail } from '@/lib/planner/deliver'
import { PLANNER_YEAR } from '@/lib/planner/config'

const keyOf = (id: string, attempt: number) => `${PLANNER_YEAR}/${id}/${attempt}.pdf`

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })
  const secret = process.env.PLANNER_WORKER_SECRET
  if (!secret) return res.status(503).json({ error: 'PLANNER_WORKER_SECRET is not configured' })
  if (!safeEqual(req.headers.authorization, `Bearer ${secret}`)) return res.status(401).json({ error: 'unauthorized' })

  const b = (req.body ?? {}) as Record<string, unknown>
  if (b.action === 'claim') {
    const o = await claimNext()
    if (!o) return res.status(200).json({ job: null })
    try {
      return res.status(200).json({
        job: {
          id: o.id, attempt: o.attempts, uploadUrl: await signUpload(keyOf(o.id, o.attempts)),
          name: o.coverName, birth: o.birthDate, time: o.birthTime, gender: o.sexAtBirth, theme: o.theme, year: PLANNER_YEAR,
        },
      })
    } catch (e) {
      // ขอ URL ไม่ได้ = เล่มนี้ยังไม่ได้เริ่ม → คืนคิวทันที ไม่ปล่อยค้างจนหมด lease
      await markFailed(o.id, o.attempts, e instanceof Error ? e.message : String(e))
      throw e
    }
  }

  const id = typeof b.id === 'string' ? b.id : ''
  const attempt = Number(b.attempt)
  if (!/^[0-9a-f-]{36}$/i.test(id) || !Number.isInteger(attempt)) return res.status(400).json({ error: 'id and attempt are required' })
  if (b.action === 'progress') return res.status(200).json({ ok: await reportProgress(id, attempt, Number(b.progress)) })
  if (b.action === 'done') {
    const o = await markReady(id, attempt, keyOf(id, attempt))
    if (!o) return res.status(409).json({ error: 'this attempt no longer holds the order' })
    return res.status(200).json({ ok: true, email: await deliverEmail(o) })
  }
  if (b.action === 'fail') {
    const next = await markFailed(id, attempt, typeof b.error === 'string' ? b.error : 'unknown')
    return res.status(next ? 200 : 409).json({ ok: next !== null, next })
  }
  return res.status(400).json({ error: 'unknown action' })
}
