// MuMate v2 — จอ checkout (mootech-fe#363). Behind the v2 gate.
//
// This page is GLUE. Every rule it depends on lives somewhere with teeth on it: the money comes from
// useCheckout (server-priced, never recomputed), the words come from result-state / QR_COPY, the methods
// come from PaymentMethodPicker, and the card token comes from omise-token (v2 key, set at call time).
// Keeping the page thin is deliberate — a page is the one place nobody writes unit tests for, so it should
// hold as few decisions as possible.
import { useEffect, useState } from 'react'
import Head from 'next/head'
import { useRouter } from 'next/router'
import type { GetServerSideProps } from 'next'
import { v2RedirectIfUnauthed, isV2TeamPreview } from '@/lib/v2/gate'
import { useV2AuthGate } from '@/features/auth/hooks/useV2AuthGate'
import { rememberPendingCheckout } from '@/lib/v2/pending-checkout'
import { AuthLoadingGate } from '@/features/v2-shell/components/AuthLoadingGate'
import { AppHeader } from '@/features/v2-shell/components/AppHeader'
import { useClientTier } from '@/features/v2-shell/hooks/useClientTier'
import { OrderSummaryCard } from '@/features/v2-shop/components/OrderSummaryCard'
import { COURSE_PACKAGES, isCoursePackage } from '@/lib/course/content'
import { qiQtyOf, sinsaeLabelOf } from '@/lib/payment/catalog'
import { PaymentMethodPicker, type PayMethod } from '@/features/v2-shop/components/PaymentMethodPicker'
import { CardForm, type CardState } from '@/features/v2-shop/components/CardForm'
import { useCheckout } from '@/features/v2-shop/useCheckout'
import { createCardToken, OmiseTokenError } from '@/features/v2-shop/omise-token'
import { validateCard } from '@/features/v2-shop/card-rules'
import { payReady } from '@/features/v2-shop/pay-ready'
import { formatSatang } from '@/features/v2-shop/usePackagePrice'
import { PLANS, planNameForTier } from '@/features/v2-shop/packages'
import { validForLine } from '@/features/v2-shop/valid-for'
import { payDestination, tokenizationFailedDestination, type PayBody, type PayLane } from '@/features/v2-shop/pay-destination'
import { gatewayLabel } from '@/features/v2-shop/gateway-label'

export const getServerSideProps: GetServerSideProps = async (ctx) => {
  ctx.res.setHeader('Cache-Control', 'no-store, must-revalidate')
  const redirect = v2RedirectIfUnauthed(ctx.req)
  if (redirect) return redirect
  return { props: { teamPreview: isV2TeamPreview(ctx.req) } }
}

const EMPTY_CARD: CardState = { name: '', number: '', expiry: '', cvc: '' }

export default function V2CheckoutPage({ teamPreview }: { teamPreview: boolean }) {
  const router = useRouter()
  // เอ็มพบ 2026-09-20: SSR gate เดิม (v2RedirectIfUnauthed) เป็น team preview gate ไม่ใช่ auth ราย user จริง
  // → คนไม่ได้ login "กดไปจ่ายเงินได้" (เช่น logout แล้วกด back). server ปฏิเสธ charge (401) แต่ UX เพี้ยน.
  // เช็ค login จริงฝั่ง client: anon → เด้งไป /v2/login (หน้าต้อนรับ/สมัคร). guard ที่ pay() ซ้ำอีกชั้น.
  const { status: authStatus, showLoading } = useV2AuthGate()
  // เด้ง anon ไป login (เส้นทางที่ทำงานเสถียร — ไม่ยุ่งกับ OAuth/return เพื่อไม่ให้ LINE login พัง, 2026-09-28)
  useEffect(() => {
    if (authStatus === 'anon') {
      // จำหน้านี้ (รวม ?code=) → useV2Home เด้งกลับมาหลังผู้ใช้พร้อม (ไม่แตะ OAuth)
      rememberPendingCheckout(router.asPath)
      window.location.replace('/v2/login') // full load: ทิ้ง CSP form-action 'self' ของหน้าจ่ายเงิน (ไม่งั้นบล็อก redirect ไป access.line.me → ปุ่ม LINE ค้าง)
    }
  }, [authStatus, router])
  const packageCode = typeof router.query.package_code === 'string' ? router.query.package_code : ''
  // โปรฯ landing: ?code=MUMATE100 (หรือ ?coupon=) → พรีฟิล+auto-apply ให้เหลือราคาลดทันที กดจ่ายได้เลย
  const promoCode =
    typeof router.query.code === 'string' ? router.query.code
    : typeof router.query.coupon === 'string' ? router.query.coupon
    : null
  const tier = useClientTier(teamPreview)
  const co = useCheckout(packageCode, promoCode)
  const [method, setMethod] = useState<PayMethod>('card')
  const [card, setCard] = useState<CardState>(EMPTY_CARD)
  // One clock for the page. Held in state so a re-render cannot silently move the month boundary
  // underneath a buyer who is mid-form.
  const [now] = useState(() => new Date())
  const [paying, setPaying] = useState(false)

  const plan = PLANS.find((p) => Object.values(p.codes).includes(packageCode))
  // 🔴 แพ็กชี่ (tier QI) — ห้ามโชว์โค้ดดิบ "QI_200" หรือ "อายุ 1 ปี" ที่ไม่มีความหมายกับชี่:
  // ชี่ไม่มีวันหมด ชำระแล้วเข้าบัญชีทันที (จำนวนจาก QI_PACK_QTY เดียวกับ grant ฝั่ง engine)
  const qiQty = qiQtyOf(packageCode)
  // 🔴 จองซินแส (tier SINSAE) — ห้ามโชว์โค้ดดิบ "SINSAE_60" หรือ "อายุ 1 ปี": การจองไม่มีอายุ ยืนยันวันเวลาทางไลน์
  const sinsaeLabel = sinsaeLabelOf(packageCode)
  // คอร์สปฏิทิน (tier PLUS — lib/course/calendar-content) — ชื่อ + อายุ Plus ที่แถม (490 = 1 เดือน, 790 = 1 ปี)
  const courseOffer = isCoursePackage(packageCode) ? COURSE_PACKAGES[packageCode] : null
  const planName = courseOffer
    ? courseOffer.title
    : plan
    ? `${plan.name} · ${packageCode.endsWith('YEARLY') ? 'รายปี' : 'รายเดือน'}`
    : qiQty !== null
      ? `แพ็กชี่ ${qiQty.toLocaleString('th-TH')} ชี่`
      : sinsaeLabel
        ? `จองซินแส · ${sinsaeLabel}`
        : packageCode

  // 🔴 #466 round 2 — THE PAGE HOLDS NO ROUTING DECISION AT ALL ANY MORE (ตู๋, review of 983d3b0).
  // Round 1 moved WHERE a refusal goes into a pure function but left WHEN it is asked as a line of ordering
  // here — and ตู๋ proved that half was still unguarded: deleting the refusal check, or moving `!r.ok`
  // above it, both kept `npm test` green and both put "ธนาคารปฏิเสธการชำระเงิน" back in front of a paying
  // member. So the order came out too. Everything below is transport; the answer comes from payDestination.
  async function pay() {
    if (authStatus !== 'authed') { window.location.replace('/v2/login'); return }
    if (!co.quote || paying || !ready) return
    setPaying(true)
    try {
      const lane: PayLane = method === 'promptpay' ? 'promptpay' : 'card'
      const body: Record<string, unknown> = {
        package_code: packageCode,
        quote_id: co.quote.quoteId,
        ...(co.quote.codeApplied ? { code: co.quote.codeApplied } : {}),
      }
      // slice 4 — a hosted-card gateway (Beam) takes no token: the buyer enters the card on Beam's page,
      // which the server answers as authorizeUri and payDestination opens as an external destination.
      if (lane === 'card' && !hostedCard) {
        const [mm, yy] = card.expiry.split('/')
        body.token = await createCardToken({
          name: card.name, number: card.number,
          expMonth: (mm ?? '').trim(), expYear: (yy ?? '').trim(), cvc: card.cvc,
        })
      }
      const r = await fetch(lane === 'promptpay' ? '/api/v2/payment/promptpay' : '/api/v2/payment/charge', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      })
      const d = (await r.json()) as PayBody

      const dest = payDestination({
        lane, status: r.status, ok: r.ok, body: d,
        packageCode, amountSatang: co.quote.amountSatang,
        // the plan they tried to buy · and the plan they already hold — the only two things this page knows
        // that the server's 409 deliberately does not say (it names the SITUATION, not the tier).
        targetPlanName: plan?.name,
        heldPlanName: planNameForTier(tier.tier),
      })
      if (!dest.keepPaying) setPaying(false)
      // 🔴 #439 — window.location, not router.push: an external destination is not Next's to route.
      if (dest.kind === 'external') { window.location.href = dest.href; return }
      void router.push(dest.href)
  } catch (e) {
      // Tokenisation refused, or omise.js is missing. The bank never saw a charge and no request was ever
      // made — so there is no server answer to reason about. It gets its own pure answer rather than an
      // invented status code passed to payDestination.
      // #438 — package_code rides along so the result screen can offer a way BACK to this same checkout.
      // 🔴 #492 — and the REASON rides along too. This was a bare `catch {}`: every refusal, from a
      // mistyped digit to our own key being wrong, arrived here as the same nothing and the buyer was
      // told their BANK declined. Omise sends a code; we were discarding it at this exact line.
      setPaying(false)
      const code = e instanceof OmiseTokenError ? e.code : null
      void router.push(tokenizationFailedDestination(packageCode, code).href)
    }
  }

  // 🔴 #492 — THE ONE CALL SITE. Before this, `ready` asked only whether the four boxes were non-empty,
  // so "a" in every field could press Pay. The form no longer computes this for itself; it is handed the
  // result below, so the button and the red borders can never disagree about the same card.
  // `now` lives here and only here — see the CardForm props for why it is not a defaulted prop there.
  //
  // 🔴 `payReady` is IMPORTED, not written out here (ตู๋, review r1 B2). The first version inlined this
  // condition and the test inlined its own copy, so deleting the rule from this page kept every lane
  // green. Sharing the function makes that deletion a compile error instead of a silent pass.
  // slice 4 — read from the quote (server-decided per request), never from a build-time constant.
  const hostedCard = co.quote?.cardEntry === 'hosted'
  const issuer = gatewayLabel(co.quote?.gateway)
  const validation = validateCard(card, now)
  // slice 31: a code being applied is a price not yet known — paying now would charge the quote it replaces
  const ready = payReady({ hasQuote: !!co.quote, loading: co.loading || co.busy, method, card, now, cardEntry: co.quote?.cardEntry })

  // ยังไม่ authed (loading/anon) → ไม่แสดงหน้าจ่ายเงิน (anon กำลังถูก effect เด้งไป /v2/login)
  // showLoading also holds the first client paint on the server's loading screen (no hydration mismatch)
  if (showLoading || authStatus !== 'authed') return <AuthLoadingGate />

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-v3-bg-cream font-ibm">
      <Head><title>ชำระเงิน · MuMate</title></Head>
      {/* 55159:5301 Main Content — 20px between the header, the two cards and the button group. */}
      <div className="relative z-10 mx-auto flex w-full max-w-md flex-col gap-5 px-4 pb-36 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <AppHeader testId="checkout-header" title="ชำระเงิน" backHref="/v2/shop" membership={tier} upgradeCta={false} className="items-center py-4" />

        {co.fatal && <p data-testid="checkout-fatal" role="alert" className="rounded-2xl bg-white p-5 text-sm text-v3-text-body">ตอนนี้ยังดึงราคาไม่ได้ ลองใหม่อีกครั้ง</p>}

        {co.quote && (
          <OrderSummaryCard
            planName={planName}
            validLine={courseOffer
              ? courseOffer.plusLabel
                ? `เรียนได้ตลอดชีพ · แถม Mumate + ${courseOffer.plusLabel} นับจากวันที่ชำระเงิน`
                : 'เรียนได้ตลอดชีพ'
              : qiQty !== null
                ? 'ชี่เข้าบัญชีทันทีหลังชำระเงินสำเร็จ'
                : sinsaeLabel
                  ? 'ชำระแล้วทักไลน์เพื่อยืนยันวันเวลากับซินแส (คนจริง)'
                  : plan
                    ? validForLine(co.quote.expire)
                    : null}
            quote={co.quote}
            onChangePlan={() => router.push('/v2/shop')}
            discount={{ state: co.codeState, value: co.code, onChange: co.setCode, onApply: co.applyCode, onClear: co.clearCode, errorText: co.codeError, busy: co.busy }}
          />
        )}

        {/* เอ็มเคาะ 2026-10-01: ลิงก์โปรฯ พาสมาชิกเดิมมาตรงนี้โดยไม่ผ่านการ์ดร้าน → เตือนที่ checkout ด้วย
            Plus → Pro = สิทธิ์ Plus ที่เหลือสิ้นสุด (ไม่ top-up) · ระดับเดิม = ต่ออายุ วันที่เหลือบวกต่อท้าย */}
        {co.quote && tier.isPaid && plan?.id === 'pro' && tier.tier === 'PLUS' ? (
          <p data-testid="checkout-upgrade-warn" role="note" className="rounded-2xl bg-white p-4 text-sm font-semibold leading-5 text-v3-error">
            คุณเป็นสมาชิก Mumate + อยู่ · เมื่ออัปเกรดเป็น Pro สิทธิ์ Mumate + ที่เหลือจะสิ้นสุดทันที ไม่ถูกบวกเพิ่ม และเริ่มนับ Pro ตั้งแต่วันที่ชำระ
          </p>
        ) : co.quote && tier.isPaid && plan && tier.tier === (plan.id === 'pro' ? 'PRO' : plan.id === 'plus' ? 'PLUS' : null) ? (
          <p data-testid="checkout-renew-note" role="note" className="rounded-2xl bg-white p-4 text-sm font-semibold leading-5 text-v3-sapphire">
            ต่ออายุแพ็กเกจเดิม · วันที่เหลือของแพ็กเกจปัจจุบันจะถูกบวกต่อท้ายให้ ไม่หายไป
          </p>
        ) : null}

        {/* 55159:5346 Payment Card Box — H3 18/24 title, a hairline under it, then the picker + form. */}
        <section className="flex w-full flex-col gap-4 rounded-[20px] bg-white p-4 drop-shadow-[0_4px_15px_rgba(26,38,77,0.12)]">
          <h2 className="text-lg font-bold leading-6 text-v3-navy">วิธีชำระเงิน</h2>
          <hr className="w-full border-t border-v3-border-card" />
          <PaymentMethodPicker value={method} onChange={setMethod} />
          {method === 'card' && !hostedCard && <CardForm value={card} onChange={setCard} validation={validation} />}
          {method === 'card' && hostedCard && (
            <p data-testid="hosted-card-note" className="text-sm leading-5 text-v3-text-body">
              กดชำระเงินแล้วระบบจะพาไปกรอกบัตรบนหน้าชำระเงินที่ปลอดภัยของ {issuer} จากนั้นจะพากลับมาที่นี่
            </p>
          )}
        </section>

        {/* 55159:5548 — Primary Buttons (sapphire · lime 16/24 bold) + 16px + the reassurance line. */}
        <div className="flex w-full flex-col items-center gap-4">
          <button
            type="button"
            data-testid="checkout-pay"
            disabled={!ready || paying}
            onClick={pay}
            className="w-full rounded-pill bg-v3-sapphire px-5 py-[14px] text-base font-bold leading-6 text-v3-lime disabled:opacity-50"
          >
            {paying ? 'กำลังดำเนินการ…' : `ชำระเงิน ${co.quote ? formatSatang(co.quote.amountSatang) : ''}`.trim()}
          </button>

          {/* 55159:5551-5555 — shield 16 · "Secured by" 12/16 medium #BFBFBF · Omise wordmark 56×12.
              Both marks are the frame's own exports (public/images/v2/shop), not redrawn. */}
          <p data-testid="checkout-secured" className="flex items-center justify-center gap-1.5 text-xs font-medium leading-4 text-[#BFBFBF]">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/images/v2/shop/icon-shield.svg" alt="" width={16} height={16} className="size-4 shrink-0" />
            <span>Secured by</span>
            {co.quote?.gateway === 'beam' ? (
              <span data-testid="checkout-gateway-mark" className="font-semibold">Beam Checkout</span>
            ) : (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img src="/images/v2/shop/omise-logo.png" alt="Omise" width={56} height={12} className="h-3 w-14 shrink-0 object-contain" />
            )}
          </p>
        </div>
      </div>
    </div>
  )
}
