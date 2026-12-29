// features/v2-home/components/PromoPopup.tsx — ป็อปอัปหน้าแรก: โปรฯ "เช็กอินรับ Qi" อย่างเดียว (เอ็ม 2026-09-23).
// (โปรฯ อื่นย้ายไป carousel ในหน้าหลักแล้ว — features/v2-home/components/PromoCarousel.tsx)
//
// ประกาศปิดปรับปรุง (mumate-maintenance-notice-001, 2026-10-06): ก่อน NOTICE.until ป็อปอัปนี้แสดง "ประกาศแจ้ง
// ปิดปรับปรุงระบบ" แทนโปรฯ เช็กอิน — ให้ทุกคนเห็น (ล็อกอินหรือยังก็ได้), ไม่อ่าน wallet, แตะรูป = ปิด (ไม่พาไปไหน),
// "รับทราบ" = ไม่เด้งอีกจนหมดประกาศ. "ครั้งเดียวต่อ session" นับตอนผู้ใช้ปิด ไม่ใช่ตอนเด้ง — deploy ใหม่ทำให้ service
// worker สั่ง reload หน้า 1 ครั้ง (pages/_app.tsx controllerchange) ไม่กี่วินาทีหลังเข้าเว็บ ถ้านับตอนเด้ง ผู้ใช้เห็นแวบเดียวแล้วหาย
// (owner ลองบนมือถือ 2026-10-06). ตั้งแต่ NOTICE.until (เริ่มรอบย้าย server) กลับเป็นโปรฯ เช็กอินตามเดิมเอง —
// ไม่ต้อง deploy ซ้ำ (SHA เดียวกันรันทั้งบน Vercel ก่อนย้ายและบน DigitalOcean หลังย้าย).
// เลื่อนรอบย้าย = แก้ until + รูป แล้ว release ใหม่.
//
// พฤติกรรมโปรฯ เช็กอิน:
//   • เฉพาะสมาชิกที่ล็อกอินแล้ว (useCurrentUser = 'authed') และยังไม่เช็กอินวันนี้ (mumate-promo-popup-auth-001):
//     'anon' ไม่เด้ง, 'loading' รอ (คนที่กลับจาก LINE ค้าง 'loading' ได้ ~17 วิ ระหว่าง mint identity).
//     เช็กใหม่ทุกครั้งที่ status/path เปลี่ยน — /v2/login ส่งสมาชิกไป /v2 ด้วย router.replace (ไม่ remount).
//     อ่าน /api/qi-wallet ครั้งเดียว: เช็กอินวันนี้แล้ว = ไม่เด้ง; อ่านไม่ได้ = เด้ง (แย่สุด = พฤติกรรมเดิม)
//   • เด้งครั้งเดียวต่อ session ในหน้า /v2 แรกที่เข้าเงื่อนไข (ยกเว้นหน้า login/สมัคร/หาธาตุแท้)
//   • ปิด (X / แตะพื้นหลัง) = ปิดรอบนี้ (ไม่เด้งซ้ำใน session นี้)
//   • "ไม่แสดง 7 วัน" = จำใน localStorage 7 วัน
//   • แตะรูป = ไปหน้าเช็กอิน
//
// โปรช่วงเวลา "Limited time" (Home v3 รอบแรก · ประชุม 24 พ.ย. 2569 ข้อ 1):
//   • มีโปร (GET /api/v2/limited-offer ตอบ offer) → ขึ้นก่อนป๊อปอัปเช็กอิน และใช้โควตา "ครั้งเดียวต่อ session" ร่วมกัน
//   • ราคาเดิม/ราคาโปรมาจากเซิร์ฟเวอร์ (ตัวคิดเดียวกับ checkout) · นาฬิกานับถอยหลัง = เวลาที่เหลือจริงถึงวันหมดโค้ด
//     (ไม่ใช่ตัวจับเวลา 15 นาทีแบบในเฟรม — ไม่ทำให้ผู้ใช้เข้าใจว่าโปรหมดทั้งที่ยังใช้ได้) · โค้ดไม่มีวันหมด = ไม่โชว์นาฬิกา
//   • "ซื้อเลย" = ไป checkout พร้อมโค้ด · "ไว้ทีหลัง" = ปิดรอบนี้ · หมดเวลาแล้ว (cache เก่า) = การ์ดหมดเวลา ปุ่มเทากดไม่ได้ (slice 14)
//   • artwork: ตัดจากเฟรม Figma 55755:3390 (slice 21, เจ้าของสั่ง 2026-12-03 ไม่ต้องรอน้องเซิน) · ตัวหนังสือ/ราคา/นาฬิกายังเป็นของจริงจากเซิร์ฟเวอร์
//   • นาฬิกาในเฟรม "15:00" = แค่ตัวอย่าง · "ไว้ทีหลัง" = ปิดรอบนี้
import { useEffect, useState } from 'react'
import Image from 'next/image'
import { useRouter } from 'next/router'
import { useCurrentUser } from '@/lib/auth/use-current-user'
import { checkedInToday, todayBangkok, type Wallet } from '@/features/v2-qi/qi-model'
import { useTourActive } from '@/features/v2-guide/OnboardingTour'
import { formatCountdown, type LimitedOffer } from '../limited-offer'
import { readLimitedOffer, showRenewalOffer } from '../read-limited-offer'
import { track } from '@/lib/analytics/track'
import { isPlannerPack } from '@/lib/planner/config'
import { PLANS } from '@/features/v2-shop/packages'

/** slice 26 (D5, เจ้าของ 2026-12-08): ป๊อปอัปบอกว่าขายแพ็กเกจไหน — ชื่อ + รอบ จากข้อเสนอที่ server ส่งมา เช่น "Mumate Pro รายเดือน" */
export const packageLabel = (o: Pick<LimitedOffer, 'name' | 'period'>): string => (o.period ? `${o.name} ${o.period}` : o.name)

const CHECKIN = { src: '/images/v2/popup/checkin.png', href: '/v2/qi/checkin', alt: 'เช็กอินทุกวัน รับ Qi ฟรี' }
// Figma 55755:3390 (slice 21): ภาพตัดจากเฟรม Limited time popup — มาสคอตถือของขวัญ (โปร) · มาสคอตกับนาฬิกาปลุก (หมดเวลา) · โลโก้
const OFFER_ART = {
  live: '/images/v2/popup/limited-offer-art.png',
  expired: '/images/v2/popup/limited-offer-expired-art.png',
  logo: '/images/v2/popup/limited-offer-logo.png',
}

/** ลายคลื่นเซกาอิฮะที่มุมล่างของการ์ด (Figma) — วาดเป็น SVG แทนการตัดภาพ จะได้คมทุกขนาด */
function OfferWaves({ side }: { side: 'left' | 'right' }) {
  const scales: Array<[number, number]> = [[24, 40], [72, 40], [0, 64], [48, 64], [96, 64]]
  return (
    <svg aria-hidden="true" width="92" height="50" viewBox="0 0 120 64" data-testid={`promo-offer-waves-${side}`}
      className={`pointer-events-none absolute bottom-0 ${side === 'left' ? 'left-0' : 'right-0 -scale-x-100'}`}>
      {scales.map(([cx, cy]) => (
        <g key={`${cx}-${cy}`} fill="#F9F5F3" stroke="#D2E2F8" strokeWidth="2.5">
          <circle cx={cx} cy={cy} r="24" />
          <circle cx={cx} cy={cy} r="16" fill="none" />
          <circle cx={cx} cy={cy} r="8" fill="none" />
        </g>
      ))}
    </svg>
  )
}

const HIDE_KEY = 'mumate:promo-hidden-until' // localStorage: timestamp ที่ให้กลับมาแสดงได้ (ไม่แสดง 7 วัน)
const SHOWN_KEY = 'mumate:promo-shown' // sessionStorage: ตัดสินแล้วรอบนี้ — เด้งไปแล้ว หรือเช็กอินแล้ว (กันอ่าน wallet/เด้งซ้ำทุกครั้งที่เปลี่ยนหน้า)
const HIDE_DAYS = 7

// รูปจากทีม (1040x1300) — ข้อความอยู่ในรูป จึงใส่ครบใน alt ให้ screen reader อ่านได้
export const NOTICE = {
  src: '/images/v2/popup/maintenance-20261009.png',
  alt: 'ประกาศแจ้ง Mumate ปิดปรับปรุงระบบชั่วคราว วันศุกร์ที่ 9 ตุลาคม 2569 เวลา 04.00-10.00 น. ไม่สามารถใช้งานได้ ขออภัยในความไม่สะดวก',
  width: 1040,
  height: 1300,
  until: Date.parse('2026-10-09T04:00:00+07:00'), // เริ่มรอบย้าย: หลังจากนี้ทุกคนเห็นหน้า maintenance อยู่แล้ว
}
const NOTICE_HIDE_KEY = 'mumate:notice-20261009-hidden' // localStorage: กด "รับทราบ" แล้ว
const NOTICE_CLOSED_KEY = 'mumate:notice-20261009-closed' // sessionStorage: ผู้ใช้ปิดแล้วรอบนี้ (X / พื้นหลัง / แตะรูป)
export const noticeActive = (now = Date.now()) => now < NOTICE.until

// ไม่เด้งบนหน้าที่ไม่ใช่แอปหลัก + หน้าหาธาตุแท้ (เอ็ม: ไม่เอา popup ในหน้านี้)
// /v2/policy-update: the updated-policy screen must not be covered by a promotion (CIEL mumate-pdpa-reconsent-001)
const EXCLUDE = ['/v2/login', '/v2/register', '/v2/onboarding', '/v2/first-run', '/v2/first-run-preview', '/v2/element-finder', '/v2/policy-update']
export function isPromoPath(path: string): boolean {
  if (!(path === '/v2' || path.startsWith('/v2/'))) return false
  return !EXCLUDE.some((p) => path === p || path.startsWith(`${p}/`))
}

// Planner uses the shared /v2 payment screens. Wait until their query has hydrated before deciding
// whether a promotion is eligible; the dedicated /planner pages are already outside /v2.
const SHARED_PAYMENT_PATHS = new Set(['/v2/shop/checkout', '/v2/shop/qrcode', '/v2/shop/result'])
export function suppressPlannerPaymentPromo(path: string, packageCode: unknown, routerReady: boolean): boolean {
  return SHARED_PAYMENT_PATHS.has(path) && (!routerReady || (typeof packageCode === 'string' && isPlannerPack(packageCode)))
}

// Mumate+ and Mumate Pro are paid for on the same three screens, and no promotion covers those either: the member
// is already paying. The codes come from the list the package cards are drawn from. As for Planner, an unhydrated
// query counts as a payment in progress, and nothing is marked as seen, so the pop-up comes up on the next page.
const MEMBER_PLAN_CODES = new Set(PLANS.flatMap((p) => [p.codes.monthly, p.codes.annual]).filter((c): c is string => c !== null))
export function suppressMemberPaymentPromo(path: string, packageCode: unknown, routerReady: boolean): boolean {
  return SHARED_PAYMENT_PATHS.has(path) && (!routerReady || (typeof packageCode === 'string' && MEMBER_PLAN_CODES.has(packageCode)))
}

/** The renewal offer (lib/v2/renewal-offer) never covers a payment screen, whatever is being paid for: the member is
 *  already paying. Its clock does not start there either, because the pop-up is not shown. */
export function suppressRenewalOffer(path: string): boolean {
  return SHARED_PAYMENT_PATHS.has(path)
}

function hiddenNow(): boolean {
  try {
    const until = Number(window.localStorage.getItem(HIDE_KEY))
    return Number.isFinite(until) && until > Date.now()
  } catch { return false }
}
function shownThisSession(): boolean {
  try { return window.sessionStorage.getItem(SHOWN_KEY) === '1' } catch { return false }
}
function markShown(): void {
  try { window.sessionStorage.setItem(SHOWN_KEY, '1') } catch { /* private mode */ }
}
function noticeDismissed(): boolean {
  try {
    return window.localStorage.getItem(NOTICE_HIDE_KEY) === '1' || window.sessionStorage.getItem(NOTICE_CLOSED_KEY) === '1'
  } catch { return false }
}

// อ่านไม่ได้ (เครือข่าย/5xx/รูปร่างผิด) = false → เด้ง
async function alreadyCheckedInToday(): Promise<boolean> {
  try {
    const res = await fetch('/api/qi-wallet')
    if (!res.ok) return false
    const wallet = (await res.json()) as Wallet
    return checkedInToday(wallet?.history, todayBangkok())
  } catch { return false }
}

const baht = (n: number): string => `฿${n.toLocaleString('th-TH')}`

/** One line of the renewal card: a package, what it gives, and its price. `onClick` makes it a way to checkout. */
function RenewalRow({ testid, on, name, note, price, list, onClick }: {
  testid: string; on: boolean; name: string; note: string; price: number; list?: number; onClick?: () => void
}) {
  const cls = `mt-2 flex w-full items-center justify-between gap-3 rounded-[16px] border-2 bg-white px-4 py-2 text-left ${on ? 'border-v3-sapphire' : 'border-[#D9E8FB]'}`
  const inner = (
    <>
      <span>
        <b className="block text-[17px] font-black leading-6 text-v3-navy">{name}</b>
        <small className="block text-[13px] leading-5 text-v3-navy">{note}</small>
      </span>
      <strong className="shrink-0 text-right text-[20px] font-black leading-7 text-v3-navy tabular-nums">
        {list !== undefined && <s className="mr-2 text-[15px] font-bold text-[#8C8C8C]" data-testid={`${testid}-list`}>{baht(list)}</s>}
        <span data-testid={`${testid}-price`}>{baht(price)}</span>
      </strong>
    </>
  )
  return onClick
    ? <button type="button" onClick={onClick} data-testid={testid} className={cls}>{inner}</button>
    : <div data-testid={testid} className={cls} {...(on ? { 'data-selected': 'true' } : {})}>{inner}</div>
}

/** The renewal offer's card body (owner-approved sample of 2026-12-27, the 7-day round): the yearly package of the
 *  member's own level at the offer price, with the monthly package at its normal price beside it. Every baht comes
 *  from the server; the words are the sample's. */
function RenewalBody({ offer, renewal, expired, countdown, onYearly, onMonthly, onList, onLater, onClose }: {
  offer: LimitedOffer; renewal: NonNullable<LimitedOffer['renewal']>; expired: boolean; countdown: string
  onYearly: () => void; onMonthly: () => void; onList: () => void; onLater: () => void; onClose: () => void
}) {
  if (expired) {
    return (
      <>
        <span data-testid="promo-offer-ribbon" className="mt-1 inline-block rounded-full bg-v3-lime px-6 py-0.5 text-[28px] font-black leading-10 text-v3-navy">หมดเวลา</span>
        <h2 className="mt-1 text-[28px] font-black leading-[40px] text-v3-navy" data-testid="promo-offer-title">ส่วนลดหมดเวลาแล้ว</h2>
        <p className="mt-0.5 text-[15px] leading-6 text-v3-navy" data-testid="promo-offer-keep">ต่อราคาปกติได้ วันที่เหลือไม่หาย</p>
        <RenewalRow testid="promo-offer-yearly" on name="รายปี" note="ใช้ต่ออีก 1 ปี" price={offer.listBaht} />
        <RenewalRow testid="promo-offer-monthly" on={false} name="รายเดือน" note="ราคาปกติ" price={renewal.monthlyBaht} onClick={onMonthly} />
        <button type="button" onClick={onList} data-testid="promo-offer-list-buy"
          className="mt-3 grid h-14 w-full place-items-center rounded-full bg-v3-sapphire text-[22px] font-black text-white">
          ต่อราคาปกติ
        </button>
        <button type="button" onClick={onClose} data-testid="promo-offer-later"
          className="relative z-10 mx-auto mt-2 block text-[17px] font-bold text-v3-navy underline underline-offset-4">
          ปิด
        </button>
      </>
    )
  }
  return (
    <>
      <span data-testid="promo-offer-ribbon" className="mt-1 inline-block rounded-full bg-v3-lime px-6 py-0.5 text-[26px] font-black leading-10 text-v3-navy">
        {renewal.daysLeft > 0 ? `เหลืออีก ${renewal.daysLeft} วัน` : 'วันสุดท้าย'}
      </span>
      <h2 className="mt-0.5 text-[32px] font-black leading-[44px] text-v3-navy" data-testid="promo-offer-title">
        ต่อรายปีลด <span className="text-[40px] underline decoration-v3-lime decoration-4 underline-offset-[6px]">{offer.percentOff}%</span>
      </h2>
      <p className="mt-0.5 text-[15px] leading-6 text-v3-navy" data-testid="promo-offer-keep">วันที่เหลืออยู่ไม่หาย บวกต่อท้ายให้</p>
      {offer.endsAt && (
        <p className="mx-auto mt-2 w-fit rounded-full bg-[#D9E8FB] px-8 py-1 text-[26px] font-black leading-9 text-v3-sapphire tabular-nums"
          data-testid="promo-offer-countdown" aria-label={`เหลือเวลาอีก ${countdown}`}>
          {countdown.replace(/^00:/, '') /* under an hour the sample shows minutes and seconds: 15:00 */}
        </p>
      )}
      <RenewalRow testid="promo-offer-yearly" on name={`รายปี ลด ${offer.percentOff}%`} note="ใช้ต่ออีก 1 ปี" price={offer.priceBaht} list={offer.listBaht} />
      <RenewalRow testid="promo-offer-monthly" on={false} name="รายเดือน" note="ราคาปกติ" price={renewal.monthlyBaht} onClick={onMonthly} />
      <button type="button" onClick={onYearly} data-testid="promo-offer-buy"
        className="mt-3 grid h-14 w-full place-items-center rounded-full bg-v3-sapphire text-[22px] font-black text-white">
        ต่อรายปี {baht(offer.priceBaht)}
      </button>
      <button type="button" onClick={onLater} data-testid="promo-offer-later"
        className="relative z-10 mx-auto mt-2 block text-[17px] font-bold text-v3-navy underline underline-offset-4">
        ไว้ทีหลัง
      </button>
    </>
  )
}

export function PromoPopup() {
  const router = useRouter()
  const { status } = useCurrentUser()
  const [open, setOpen] = useState<'notice' | 'checkin' | 'limited' | null>(null)
  const [offer, setOffer] = useState<LimitedOffer | null>(null)
  // นาฬิกาของป๊อปอัปโปร — เดินเฉพาะตอนเปิดและเมื่อโค้ดมีวันหมด (เฟรมเดิมของป๊อปอัปเช็กอินไม่มีนาฬิกา)
  const [now, setNow] = useState(() => Date.now())
  // ทัวร์แนะนำแอปกำลังเล่น → ป็อปอัปรอก่อน (ไม่บังส่วนที่ส่อง) แล้วค่อยขึ้นหลังจบทัวร์
  const touring = useTourActive()
  const paymentScreen = suppressPlannerPaymentPromo(router.pathname, router.query?.package_code, router.isReady !== false)
    || suppressMemberPaymentPromo(router.pathname, router.query?.package_code, router.isReady !== false)

  useEffect(() => {
    if (open !== 'limited' || !offer?.endsAt) return
    const t = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(t)
  }, [open, offer?.endsAt])

  useEffect(() => {
    if (paymentScreen) {
      // Clear an already-open promotion and cancel in-flight decisions on entry. Do not count the
      // payment screen as a promotion impression or mutate the session's dismissal preferences.
      setOpen(null)
      setOffer(null)
      return
    }
    if (!isPromoPath(router.pathname)) return
    if (noticeActive()) {
      // ประกาศ: ทุกคน ไม่ดู status/wallet · โปรฯ เช็กอินไม่เด้งช่วงนี้
      if (noticeDismissed()) return
      // ไม่จดตอนเด้ง: ถ้าหน้า reload ก่อนผู้ใช้ปิด (service worker ตัวใหม่) ประกาศต้องเด้งกลับมา
      const t = setTimeout(() => setOpen('notice'), 1200)
      return () => clearTimeout(t)
    }
    if (status !== 'authed') return
    if (shownThisSession()) return
    // slice 31: "ไม่แสดงอีกใน 7 วัน" is a button on the check-in popup only, so it hides the check-in popup only.
    // It used to hide the Limited time offer too, for a week, from a member who had never seen the offer.
    const checkinHidden = hiddenNow()
    let alive = true
    const delay = new Promise((resolve) => setTimeout(resolve, 1200))
    // อ่านครั้งเดียว: มีโปร → เด้งโปรก่อน · ไม่มีโปร → เด้งเช็กอินเมื่อยังไม่เช็กอินวันนี้
    void Promise.all([checkinHidden ? Promise.resolve(true) : alreadyCheckedInToday(), delay, readLimitedOffer()]).then(([done, , limited]) => {
      if (!alive) return
      if (limited?.renewal) {
        // The renewal offer: never over a payment screen (not counted as seen, so it can come up on the next page),
        // and never without the member's own clock behind it. Telling the server it is shown starts that clock once.
        if (suppressRenewalOffer(router.pathname)) return
        void showRenewalOffer().then((mine) => {
          if (!alive) return
          if (!mine) { markShown(); return }
          setOffer(mine)
          setOpen('limited')
          track('promo_offer_view', { offer: mine.packageCode })
        })
        return
      }
      if (limited) {
        // slice 31: the offer counts as seen when the member closes it, not when it pops up (as the maintenance
        // notice does). On a promote day the new service worker reloads the page seconds after it opens, and the
        // offer was gone for the rest of the session before anybody had read it.
        setOffer(limited)
        setOpen('limited')
        track('promo_offer_view', { offer: limited.packageCode })
        return
      }
      markShown()
      if (!done) setOpen('checkin')
    })
    return () => { alive = false }
  }, [status, router.pathname, paymentScreen])

  const close = () => {
    if (open === 'notice') {
      try { window.sessionStorage.setItem(NOTICE_CLOSED_KEY, '1') } catch { /* private mode */ }
    }
    if (open === 'limited') markShown()
    if (open === 'limited' && offer) track('promo_offer_click', { offer: offer.packageCode, action: 'close' })
    setOpen(null)
  }
  const hide7d = () => {
    try { window.localStorage.setItem(HIDE_KEY, String(Date.now() + HIDE_DAYS * 24 * 60 * 60 * 1000)) } catch { /* private mode */ }
    setOpen(null)
  }
  const acknowledge = () => {
    try { window.localStorage.setItem(NOTICE_HIDE_KEY, '1') } catch { /* private mode */ }
    setOpen(null)
  }
  const go = () => { setOpen(null); void router.push(CHECKIN.href) }
  const buyOffer = () => {
    if (!offer) return
    track('promo_offer_click', { offer: offer.packageCode, action: 'buy' })
    track('promo_offer_buy', { offer: offer.packageCode })
    markShown()
    setOpen(null)
    void router.push(offer.href)
  }
  /** the renewal offer's other ways out: the monthly package, or the yearly one at its normal price after time is up */
  const goFromOffer = (href: string, action: string) => {
    if (!offer) return
    track('promo_offer_click', { offer: offer.packageCode, action })
    markShown()
    setOpen(null)
    void router.push(href)
  }
  const laterOffer = () => {
    if (offer) track('promo_offer_click', { offer: offer.packageCode, action: 'later' })
    markShown()
    setOpen(null)
  }

  // Render guard also prevents an existing popup flashing over the QR before the effect runs.
  if (paymentScreen || !open || touring) return null
  if (open === 'limited' && offer?.renewal && suppressRenewalOffer(router.pathname)) return null

  const notice = open === 'notice'
  const limited = open === 'limited' ? offer : null
  const tid = notice ? 'maintenance-notice' : limited ? 'promo-offer' : 'promo-popup'
  const countdown = limited?.endsAt ? formatCountdown(Date.parse(limited.endsAt) - now) : ''
  const expired = limited?.endsAt !== null && limited?.endsAt !== undefined && countdown === ''

  return (
    // slice 31: the offer card is taller than a small phone (about 610px against 568). Centred in a fixed box, its
    // ✕ and ไว้ทีหลัง were off the screen with no scrim left to tap. The scrim now scrolls and centres the card only
    // when it fits (my-auto in a min-h-full column), so the ✕ is always reachable.
    <div className={`fixed inset-0 z-[75] flex flex-col overflow-y-auto overscroll-contain py-4 ${open === 'limited' ? 'bg-black/70 px-4' : `px-8 ${notice ? 'bg-black/60' : 'bg-black/50'}`}`} onClick={close} data-testid={`${tid}-scrim`}>
      <div className={`relative mx-auto my-auto w-full shrink-0 ${open === 'limited' ? 'max-w-[361px]' : 'max-w-[340px]'}`} onClick={(e) => e.stopPropagation()}
        {...(notice || limited ? { role: 'dialog', 'aria-modal': true, 'aria-label': notice ? NOTICE.alt : 'โปรช่วงเวลา' } : {})}>
        {limited ? (
          /* การ์ดโปรช่วงเวลา — Figma 55755:3390 (slice 21, artwork จากเฟรม): โลโก้ · ภาพมาสคอต · ป้าย · หัว · นาฬิกา · ราคา · ปุ่ม
             ภาพ = ตัดเฉพาะส่วนภาพประกอบจากเฟรม (ภาพในเฟรมวาดตัวหนังสือ/ราคาไว้ด้วย) — คำ ราคา % และนาฬิกาเป็นตัวอักษรจริงจากเซิร์ฟเวอร์เสมอ */
          <div data-testid="promo-offer-card" {...(expired ? { 'data-state': 'expired' } : {})}
            className="relative overflow-hidden rounded-[26px] bg-[#F9F5F3] px-5 pb-5 pt-3 text-center shadow-[0_12px_40px_rgba(0,0,0,0.35)]">
            <OfferWaves side="left" />
            <OfferWaves side="right" />
            <button type="button" onClick={close} aria-label="ปิด" data-testid="promo-offer-close"
              className="absolute right-3 top-3 z-10 grid size-9 place-items-center rounded-full text-v3-navy">
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"><path d="m6 6 12 12M18 6 6 18" /></svg>
            </button>
            <div className="relative">
              <Image src={OFFER_ART.logo} alt="Mumate ดูดวงไทย - จีน ครบในแอปเดียว" width={482} height={190} className="mx-auto h-auto w-[164px]" data-testid="promo-offer-logo" />
              <Image src={expired ? OFFER_ART.expired : OFFER_ART.live} alt="" width={923} height={expired ? 532 : 528} priority
                className="mx-auto -mt-1 h-auto w-full" data-testid="promo-offer-art" />
              {limited.renewal ? (
                <RenewalBody offer={limited} renewal={limited.renewal} expired={expired} countdown={countdown}
                  onYearly={buyOffer} onMonthly={() => goFromOffer(limited.renewal!.monthlyHref, 'monthly')}
                  onList={() => goFromOffer(limited.renewal!.listHref, 'list')} onLater={laterOffer} onClose={close} />
              ) : expired ? (
                /* หมดเวลา — Figma 55755:3908 (slice 14): ไม่มีนาฬิกา · ราคาเต็มไม่ขีดฆ่า · ปุ่มเทากดไม่ได้ · ไม่มี "ไว้ทีหลัง" */
                <>
                  <span data-testid="promo-offer-ribbon" className="mt-1 inline-block rounded-full bg-v3-lime px-6 py-0.5 text-[28px] font-black leading-10 text-v3-navy">หมดเวลา</span>
                  <h2 className="mt-1 text-[32px] font-black leading-[44px] text-v3-navy" data-testid="promo-offer-title">
                    ข้อเสนอ<span className="underline decoration-v3-lime decoration-4 underline-offset-[6px]">หมดเวลา</span>
                  </h2>
                  <p className="mt-0.5 text-[15px] font-bold leading-6 text-v3-sapphire" data-testid="promo-offer-package">{packageLabel(limited)}</p>
                  <p className="mt-0.5 text-[15px] leading-6 text-v3-navy">ข้อเสนอพิเศษเฉพาะช่วงเวลานี้เท่านั้น</p>
                  <p className="mx-auto mt-3 inline-block rounded-full bg-[#D9E8FB] px-9 py-1 text-[30px] font-black leading-10 text-v3-sapphire" data-testid="promo-offer-price">
                    ฿{limited.listBaht.toLocaleString('th-TH')}
                  </p>
                  <button type="button" disabled aria-disabled="true" data-testid="promo-offer-expired-buy"
                    className="mt-6 mb-6 grid h-14 w-full cursor-not-allowed place-items-center rounded-full bg-[#D9D9D9] text-[22px] font-bold text-[#8C8C8C]">
                    ซื้อเลย
                  </button>
                </>
              ) : (
                <>
                  <span data-testid="promo-offer-ribbon" className="mt-1 inline-block rounded-full bg-v3-lime px-6 py-0.5 text-[26px] font-black leading-10 text-v3-navy">เวลาจำกัด</span>
                  <h2 className="mt-0.5 text-[32px] font-black leading-[44px] text-v3-navy" data-testid="promo-offer-title">
                    {limited.percentOff > 0 ? (
                      <>ซื้อตอนนี้ลด <span className="text-[40px] underline decoration-v3-lime decoration-4 underline-offset-[6px]">{limited.percentOff}%</span></>
                    ) : 'ซื้อตอนนี้ราคาพิเศษ'}
                  </h2>
                  <p className="mt-0.5 text-[15px] font-bold leading-6 text-v3-sapphire" data-testid="promo-offer-package">{packageLabel(limited)}</p>
                  <p className="mt-0.5 text-[15px] leading-6 text-v3-navy" data-testid="promo-offer-off">ข้อเสนอพิเศษเฉพาะช่วงเวลานี้เท่านั้น</p>
                  {limited.endsAt && (
                    <p className="mx-auto mt-2 flex w-fit items-center gap-3 rounded-full bg-[#D9E8FB] px-8 py-1 text-[26px] font-black leading-9 text-v3-sapphire tabular-nums"
                      data-testid="promo-offer-countdown" aria-label={`เหลือเวลาอีก ${countdown}`}>
                      <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" aria-hidden="true"><circle cx="12" cy="13.5" r="7.5" /><path d="M12 9.5v4M9.5 2.5h5M18.5 6.5l1.5-1.5" /></svg>
                      {countdown}
                    </p>
                  )}
                  <div className="mt-2 flex items-center justify-center gap-3">
                    <s className="text-[26px] font-bold text-[#8C8C8C] decoration-v3-lime decoration-[3px]" data-testid="promo-offer-list">฿{limited.listBaht.toLocaleString('th-TH')}</s>
                    <span className="h-7 w-px bg-[#C9C9C9]" aria-hidden="true" />
                    <span className="rounded-[16px] bg-v3-lime px-3 text-[40px] font-black leading-[52px] text-v3-navy" data-testid="promo-offer-price">฿{limited.priceBaht.toLocaleString('th-TH')}</span>
                  </div>
                  <button type="button" onClick={buyOffer} data-testid="promo-offer-buy"
                    className="mt-3 grid h-14 w-full place-items-center rounded-full bg-v3-sapphire text-[22px] font-black text-white">
                    {limited.percentOff > 0 ? `ซื้อเลย ลด ${limited.percentOff}%` : 'ซื้อเลย'}
                  </button>
                  <button type="button" onClick={laterOffer} data-testid="promo-offer-later"
                    className="relative z-10 mx-auto mt-2 block text-[17px] font-bold text-v3-navy underline underline-offset-4">
                    ไว้ทีหลัง
                  </button>
                </>
              )}
            </div>
          </div>
        ) : (
        <button type="button" onClick={notice ? close : go} data-testid={`${tid}-image`} aria-label={notice ? NOTICE.alt : CHECKIN.alt}
          className={notice ? 'block w-full drop-shadow-[0_8px_20px_rgba(0,0,0,0.25)]' : 'block w-full overflow-hidden rounded-[24px] shadow-[0_12px_40px_rgba(0,0,0,0.35)]'}>
          {notice
            ? <Image src={NOTICE.src} alt={NOTICE.alt} width={NOTICE.width} height={NOTICE.height} priority className="h-auto w-full object-contain" />
            : <Image src={CHECKIN.src} alt={CHECKIN.alt} width={1000} height={1300} priority className="h-auto w-full object-contain" />}
        </button>
        )}

        {!limited && (
          <button type="button" onClick={close} aria-label="ปิด" data-testid={`${tid}-close`}
            className="absolute -top-3 -right-3 grid size-9 place-items-center rounded-full bg-white text-v3-navy shadow-lg">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><path d="m6 6 12 12M18 6 6 18" /></svg>
          </button>
        )}

        {notice && (
          <button type="button" onClick={acknowledge} data-testid="maintenance-notice-ack"
            className="mt-2 block w-full text-center text-[12px] font-medium text-white/80 underline">
            รับทราบ
          </button>
        )}

        {!notice && !limited && (
          <button type="button" onClick={hide7d} data-testid="promo-popup-hide"
            className="mt-2 block w-full text-center text-[12px] font-medium text-white/80 underline">
            ไม่แสดงอีกใน 7 วัน
          </button>
        )}
      </div>
    </div>
  )
}
