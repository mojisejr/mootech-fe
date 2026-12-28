// POST /api/v2/payment/preview (mootech-fe#361) — price a package (+ optional discount code) WITHOUT
// charging, and hand back a server-fixed quote_id that charge must present.
//
// Session-gated like the rest of /api/v2. The body carries only { package_code, code? }: any amount /
// discount / percent a client sends is ignored — the money is computed here from the package and code rows
// the SERVER looked up (rule 1). A code that cannot be honoured is REFUSED with a reason (never silently
// priced at full).
import type { NextApiRequest, NextApiResponse } from 'next'
import { resolveSessionUserId } from '@/lib/v2/resolve-user'
import { isPlannerPack } from '@/lib/planner/config'
import { resolveBuyer } from '@/lib/planner/buyer'
import { priceFor } from '@/lib/discount/preview-flow'
import { insertQuote } from '@/lib/discount/repo'
import { memberCodeRefusal } from '@/lib/v2/renewal-offer'
import { decidePurchaseFor } from '@/lib/payment/repo'
import { gatewayNameFromEnv, selectGateway } from '@/lib/payment/select-gateway'
import { isCoursePackage } from '@/lib/course/content'

// A quote is only good for a short while — the price it froze (VAT, code status, code quota) can move.
export const QUOTE_TTL_MS = 15 * 60 * 1000

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Method not allowed' })

  const body = (req.body ?? {}) as Record<string, unknown>
  const packageCode = typeof body.package_code === 'string' ? body.package_code : ''
  // Planner sells without sign-in (lib/planner/buyer); every other package still needs a member.
  const who = isPlannerPack(packageCode) ? await resolveBuyer(req, res, { create: true }) : await resolveSessionUserId(req, res)
  if (!who.ok) return res.status(who.status).json({ error: who.error })
  const codeStr = typeof body.code === 'string' && body.code.trim() !== '' ? body.code.trim() : null
  if (!packageCode) return res.status(400).json({ error: 'missing package_code' })

  const now = new Date()
  const priced = await priceFor(packageCode, codeStr, now)
  if (!priced.ok) {
    return res.status(priced.status).json({ error: priced.error, codeError: priced.codeError })
  }

  // bug report 7 — the comeback code is honoured only for a member in their own 7 days (lib/v2/comeback-offer),
  // and the renewal code only while that member's own clock runs (lib/v2/renewal-offer). No quote here: no grace.
  const notTheirs = await memberCodeRefusal(priced, who.userId, now)
  if (notTheirs) {
    return res.status(400).json({ error: 'code cannot be used', codeError: notTheirs })
  }

  // 🔴 #456 — REPORT the repurchase verdict here; do NOT enforce it here. Preview's job is to let a screen
  // render truthfully, and a screen that must say "คุณเป็น PLUS อยู่แล้ว" needs the price AND the reason in
  // the same answer (มุน needs exactly this for mootech-fe#457). The ENFORCEMENT lives at the door in
  // lib/payment/charge-flow.ts, before any money moves — refusing here as well would only mean a client
  // that skips preview walks straight past the check, which is how a screen-shaped gate becomes no gate.
  // Same function, same answer, one copy of the rule.
  // 🔴 QI PACK (buy-qi) อยู่นอก matrix สมาชิก — ซื้อได้ทุก tier, ไม่มี repurchase refusal
  // (เหตุผลเดียวกับ charge-flow; อนุญาตตรงนี้เพื่อให้จอซื้อชี่รายงานราคาได้ครบไม่โดน 409)
  // 🔴 QI / SINSAE อยู่นอก matrix สมาชิก — ซื้อ/จองได้ทุก tier ไม่มี repurchase refusal (เหตุผลเดียวกับ charge-flow)
  const purchase =
    // คอร์สปฏิทิน (tier PLUS) — คนที่ถือ PRO (เช่น ได้ฟรีจากโค้ดกิจกรรม = ไม่มีสิทธิ์คอร์ส) ต้องซื้อได้: ไม่ใช่การ
    // ลดระดับ — settle ไม่เขียนแถว PLUS ทับ PRO (decideSettlement → REPLACED) แต่ v2_payment APPROVED = สิทธิ์คอร์สตลอดชีพ
    priced.tierCode === 'QI' || priced.tierCode === 'SINSAE' || priced.tierCode === 'BOOK' || priced.tierCode === 'COURSE' || isCoursePackage(priced.packageCode)
      ? ({ allow: true } as const)
      : await decidePurchaseFor(who.userId, priced.tierCode, now)

  const expiresAt = new Date(now.getTime() + QUOTE_TTL_MS)
  const quoteId = await insertQuote({
    userId: who.userId,
    packageCode: priced.packageCode,
    codeId: priced.code?.id ?? null,
    listSatang: priced.listSatang,
    discountSatang: priced.discountSatang,
    amountSatang: priced.amountSatang,
    vatPercent: priced.vatPercent,
    expiresAt,
  })

  return res.status(200).json({
    quoteId,
    packageCode: priced.packageCode,
    // slice 30 — the package's own length ("1M", "1Y"), so the screen never states one of its own
    expire: priced.expire,
    listSatang: priced.listSatang,
    discountSatang: priced.discountSatang,
    amountSatang: priced.amountSatang,
    vatSatang: priced.vatSatang,
    vatPercent: priced.vatPercent,
    codeApplied: priced.code ? priced.code.code : null,
    expiresAt: expiresAt.toISOString(),
    // Beam lane slice 4 — which gateway will take this quote and how a card is entered for it. Read at
    // request time from PAYMENT_GATEWAY (select-gateway.ts), so a flip or a rollback reaches the screen on
    // the next quote without a rebuild. A client that ignores both behaves exactly as before (Omise).
    gateway: gatewayNameFromEnv(),
    cardEntry: selectGateway().cardEntry ?? 'token',
    // #456 — { allow: true, carryOverDays } | { allow: false, reason }. A client that ignores this field
    // behaves exactly as before and is still refused at charge; it is here so the screen does not have to
    // find out by trying to pay.
    purchase,
  })
}
