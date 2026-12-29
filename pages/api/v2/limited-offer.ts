// BFF — GET /api/v2/limited-offer: โปรช่วงเวลา ("Limited time") สำหรับป๊อปอัปหน้าแรก (Home v3 รอบแรก · ประชุม 24 พ.ย. ข้อ 1).
// ปิดไว้จนกว่าเจ้าของจะตั้ง env ทั้งสองตัว: LIMITED_OFFER_PACKAGE (รหัสแพ็กใน payment_package) + LIMITED_OFFER_CODE (รหัสส่วนลด)
// ราคามาจาก priceFor — ตัวคิดเดียวกับหน้า checkout (list/discount/amount) จึงไม่มีทางป๊อปอัปบอกราคาหนึ่งแล้วหน้าจ่ายอีกแบบ
// โค้ดใช้ไม่ได้ (หมดอายุ/หยุด/ไม่ตรงแพ็ก) หรือไม่มีส่วนลด → { offer: null } = ป๊อปอัปทำงานแบบเดิม (ไม่มีข้อความ "ลดราคา" ปลอม)
// slice 31: the answer is now per member (lib/v2/limited-offer-member): only for a member the part is open for
// (LIMITED_OFFER_OPEN), whom it would move up, and who has not used the code. So nothing may cache it for another.
import type { NextApiRequest, NextApiResponse } from 'next'
import { priceFor } from '@/lib/discount/preview-flow'
import { limitedOfferConfig, limitedOfferFrom } from '@/features/v2-home/limited-offer'
import { releaseOpen } from '@/lib/release/parts'
import { resolveOptionalRouteMember } from '@/lib/v2/resolve-user'
import { offerIsForMember } from '@/lib/v2/limited-offer-member'
import { memberOffer, renewalOffer } from '@/lib/v2/renewal-offer'

export default async function handler(req: NextApiRequest, res: NextApiResponse) {
  if (req.method !== 'GET' && req.method !== 'PUT') {
    res.status(405).json({ error: 'Method not allowed' })
    return
  }
  res.setHeader('Cache-Control', 'private, no-store')
  const none = () => res.status(200).json({ offer: null })
  const cfg = limitedOfferConfig(process.env.LIMITED_OFFER_PACKAGE, process.env.LIMITED_OFFER_CODE)
  try {
    const userId = await resolveOptionalRouteMember(req, res)
    if (!userId) return void none()
    const now = new Date()
    // bug report 7: a member whose bought package just ended is offered that package first, for their own 7 days
    // then the renewal offer, for a member whose bought monthly package is about to end (lib/v2/renewal-offer).
    // PUT = "the pop-up is on the member's screen now": the only call that starts their clock, and only once.
    if (req.method === 'PUT') {
      const shown = await renewalOffer(userId, now, true)
      return void res.status(200).json({ offer: shown === 'quiet' ? null : shown })
    }
    const own = await memberOffer(userId, now)
    if (own === 'quiet') return void none()
    if (own) return void res.status(200).json({ offer: own })
    if (!cfg || !releaseOpen('limitedOffer', userId)) return void none()
    const priced = await priceFor(cfg.pkg, cfg.code, now)
    const offer = priced.ok ? limitedOfferFrom(priced, cfg.pkg, cfg.code) : null
    if (!priced.ok || !offer) return void none()
    if (!(await offerIsForMember(userId, offer.tier, priced.code?.id ?? null, now))) return void none()
    res.status(200).json({ offer })
  } catch {
    res.status(502).json({ error: 'limited offer unreachable' })
  }
}
