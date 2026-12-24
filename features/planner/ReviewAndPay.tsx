// ขั้น "ตรวจสอบและชำระเงิน" ของ /planner/order. แยกเป็น component เพราะ useCheckout ออกแบบมาสำหรับแพ็กเดียวต่อหนึ่งหน้า:
// mount ใหม่ทุกครั้งที่เข้าขั้นนี้ = ขอราคาของแพ็กที่เลือกจริงเสมอ (สลับแพ็กในฟอร์มแล้วราคาแพ็กเก่าจะมาทับไม่ได้).
import { useState } from 'react'
import { useRouter } from 'next/router'
import { useCheckout } from '@/features/v2-shop/useCheckout'
import { DiscountCodeField } from '@/features/v2-shop/components/DiscountCodeField'
import { PaymentMethodPicker, type PayMethod } from '@/features/v2-shop/components/PaymentMethodPicker'
import { CardForm, type CardState } from '@/features/v2-shop/components/CardForm'
import { createCardToken, OmiseTokenError } from '@/features/v2-shop/omise-token'
import { validateCard } from '@/features/v2-shop/card-rules'
import { payReady } from '@/features/v2-shop/pay-ready'
import { formatSatang } from '@/features/v2-shop/usePackagePrice'
import { gatewayLabel } from '@/features/v2-shop/gateway-label'
import { payDestination, tokenizationFailedDestination, type PayBody, type PayLane } from '@/features/v2-shop/pay-destination'
import { useCurrentUser } from '@/lib/auth/use-current-user'
import { PLANNER_PACKS, PLANNER_THEMES, type PlannerPackCode, type PlannerTheme } from '@/lib/planner/config'
import type { PlannerForm } from '@/lib/planner/order-rules'
import { saveDraft } from '@/lib/planner/draft'
import { thaiDate } from './BirthFields'
import { Cover } from './Cover'
import { CARD, PRIMARY } from './styles'

type Props = { form: PlannerForm; orderId: string | null; onOrderSaved: (id: string) => void; onEdit: () => void; onLogin: () => void }

export function ReviewAndPay({ form, orderId, onOrderSaved, onEdit, onLogin }: Props) {
  const router = useRouter()
  const { status: auth } = useCurrentUser()
  const co = useCheckout(form.packageCode)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [method, setMethod] = useState<PayMethod>('promptpay')
  const [card, setCard] = useState<CardState>({ name: '', number: '', expiry: '', cvc: '' })
  const [now] = useState(() => new Date())
  const pack = PLANNER_PACKS[form.packageCode as PlannerPackCode]
  const hosted = co.quote?.cardEntry === 'hosted'
  const validation = validateCard(card, now)
  const canPay = payReady({ hasQuote: !!co.quote, loading: co.loading || co.busy, method, card, now, cardEntry: co.quote?.cardEntry })
  const total = co.quote ? formatSatang(co.quote.amountSatang) : ''

  async function pay() {
    if (auth === 'loading' || !co.quote || busy || !canPay) return
    setBusy(true); setError(null)
    try {
      const saved = await fetch('/api/v2/planner/order', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...form, orderId }) })
      const s = (await saved.json().catch(() => ({}))) as { id?: string; missing?: string[] }
      if (!saved.ok || !s.id) { setBusy(false); setError(s.missing ? `ข้อมูลยังไม่ครบ: ${s.missing.join(', ')}` : 'บันทึกคำสั่งซื้อไม่สำเร็จ ยังไม่มีการตัดเงิน ลองอีกครั้ง'); return }
      onOrderSaved(s.id)
      saveDraft({ form, orderId: s.id })

      const lane: PayLane = method === 'promptpay' ? 'promptpay' : 'card'
      const body: Record<string, unknown> = { package_code: form.packageCode, quote_id: co.quote.quoteId, planner_order_id: s.id, ...(co.quote.codeApplied ? { code: co.quote.codeApplied } : {}) }
      if (lane === 'card' && !hosted) {
        const [mm, yy] = card.expiry.split('/')
        try {
          body.token = await createCardToken({ name: card.name, number: card.number, expMonth: (mm ?? '').trim(), expYear: (yy ?? '').trim(), cvc: card.cvc })
        } catch (e) {
          setBusy(false)
          void router.push(tokenizationFailedDestination(form.packageCode, e instanceof OmiseTokenError ? e.code : null).href)
          return
        }
      }
      const r = await fetch(lane === 'promptpay' ? '/api/v2/payment/promptpay' : '/api/v2/payment/charge', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
      if (r.status === 401) { onLogin(); return } // เบราว์เซอร์ไม่เก็บคุกกี้ผู้ซื้อ: เหลือทางเดียวคือล็อกอิน
      const d = (await r.json()) as PayBody & { plannerError?: string; quoteChanged?: boolean }
      if (d.plannerError === 'paid') { setBusy(false); setError('คำสั่งซื้อนี้ชำระเงินแล้ว ไม่มีการเก็บเงินซ้ำ เปิดดูเล่มได้จาก Planner ของฉัน'); return }
      if (d.quoteChanged) { setBusy(false); setError('ราคาหมดเวลาแล้ว เราโหลดราคาล่าสุดให้ใหม่ กดชำระเงินอีกครั้ง'); co.clearCode(); return }
      const dest = payDestination({ lane, status: r.status, ok: r.ok, body: d, packageCode: form.packageCode, amountSatang: co.quote.amountSatang })
      if (!dest.keepPaying) setBusy(false)
      if (dest.kind === 'external') { window.location.href = dest.href; return }
      void router.push(dest.href)
    } catch {
      setBusy(false)
      setError('เชื่อมต่อไม่ได้ ลองอีกครั้ง')
    }
  }

  const summary: Array<[string, string]> = [
    ['แพ็ก', pack.title], ['ธีมปก', PLANNER_THEMES[form.theme as PlannerTheme].name], ['ชื่อบนปก', form.coverName.trim()],
    ['อีเมลติดต่อ', form.deliveryEmail.trim()], ['วันเกิด', thaiDate(form.birthDate)],
    ['เวลาเกิด', form.birthTimeUnknown ? 'ไม่ทราบ' : `${form.birthTime} น.`], ['เพศกำเนิด', form.sexAtBirth === 'male' ? 'ชาย' : 'หญิง'],
  ]

  return (
    <>
      <section className={CARD}>
        <Cover theme={form.theme as PlannerTheme} name={form.coverName} />
        <dl className="flex flex-col gap-2 text-[15px]">
          {summary.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4"><dt className="flex-none">{k}</dt><dd className="min-w-0 break-words text-right font-semibold text-v3-navy">{v}</dd></div>
          ))}
        </dl>
        <p className="text-[13px]">อีเมลใช้ค้นหาคำสั่งซื้อเมื่อขอความช่วยเหลือ ไม่ได้ส่งไฟล์ทางอีเมล</p>
        <p role="note" className="rounded-xl bg-[#FFF7D6] px-3 py-2.5 text-sm text-[#5C4600]">ตรวจวันเกิดและชื่อให้ถูกต้อง หลังชำระเงินแล้วแก้ไม่ได้</p>
        <button type="button" onClick={onEdit} className="min-h-11 font-semibold text-v3-sapphire underline underline-offset-4">แก้ไขข้อมูล</button>
      </section>

      <section className={CARD}>
        <h2 className="text-lg font-bold text-v3-navy">ยอดชำระ</h2>
        {co.fatal && <p role="alert" className="text-sm text-v3-error">แพ็กนี้ยังสั่งซื้อไม่ได้ในตอนนี้ ยังไม่มีการตัดเงิน</p>}
        {co.quote && (
          <>
            <div className="flex justify-between text-[15px]"><span>ราคา</span><b className="tabular-nums text-v3-navy">{formatSatang(co.quote.listSatang)}</b></div>
            <DiscountCodeField state={co.codeState} value={co.code} onChange={co.setCode} onApply={co.applyCode} onClear={co.clearCode} errorText={co.codeError} busy={co.busy} savedText={co.quote.discountSatang ? formatSatang(co.quote.discountSatang) : undefined} />
            <div className="flex items-end justify-between border-t border-v3-border-card pt-3"><span className="font-semibold text-v3-navy">รวม</span><b className="text-2xl tabular-nums text-v3-text-price">{total}</b></div>
          </>
        )}
      </section>

      <section className={CARD}>
        <h2 className="text-lg font-bold text-v3-navy">วิธีชำระเงิน</h2>
        <PaymentMethodPicker value={method} onChange={setMethod} />
        {method === 'card' && !hosted && <CardForm value={card} onChange={setCard} validation={validation} />}
        {method === 'card' && hosted && <p className="text-sm">กดชำระเงินแล้วระบบจะพาไปกรอกบัตรบนหน้าของ {gatewayLabel(co.quote?.gateway)}</p>}
      </section>

      <div className="flex flex-col gap-2">
        {error && <p role="alert" data-testid="pay-error" className="rounded-xl bg-[#FDECEC] px-3 py-2.5 text-sm text-v3-error-legacy">{error}</p>}
        <button type="button" data-testid="pay" disabled={!canPay || busy} onClick={() => void pay()} className={PRIMARY}>{busy ? 'กำลังไปหน้าชำระเงิน' : `ยืนยันและชำระเงิน ${total}`}</button>
        <p className="text-center text-[13px]">ชำระผ่าน {gatewayLabel(co.quote?.gateway)}</p>
      </div>
    </>
  )
}
