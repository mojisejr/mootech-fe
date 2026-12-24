// /planner/order?pack=planner|planner-plus|planner-pro&theme=1&name=… — สั่ง MU MY PLAN 2027 (แบบของ gafiw: กรอกข้อมูล → ตรวจสอบ → ชำระเงิน).
// ราคาที่เก็บจริงมาจาก server (features/planner/ReviewAndPay) · ตัวตัดสินข้อมูลครบคือ lib/planner/order-rules.ts ทั้งสองฝั่ง · อยู่ใน CSP ของเลนจ่ายเงิน (middleware).
import { useEffect, useRef, useState } from 'react'
import Head from 'next/head'
import { useRouter } from 'next/router'
import { useCurrentUser } from '@/lib/auth/use-current-user'
import { rememberPendingCheckout } from '@/lib/v2/pending-checkout'
import { formatSatang } from '@/features/v2-shop/usePackagePrice'
import { Cover } from '@/features/planner/Cover'
import { BirthDatePicker, TimePicker } from '@/features/planner/BirthFields'
import { CARD, PRIMARY } from '@/features/planner/styles'
import { ReviewAndPay } from '@/features/planner/ReviewAndPay'
import { COVER_NAME_MAX, OPEN_THEMES, PLANNER_PACKS, PLANNER_PACK_CODES, PLANNER_THEMES, packCodeFromId, type PlannerPackCode, type PlannerTheme } from '@/lib/planner/config'
import { bkkToday, missingFields, type PlannerForm } from '@/lib/planner/order-rules'
import { loadDraft, saveDraft } from '@/lib/planner/draft'

const EMPTY: PlannerForm = {
  packageCode: 'PLANNER_2027', theme: OPEN_THEMES[0], coverName: '', deliveryEmail: '', birthDate: '', birthTime: '', birthTimeUnknown: false, sexAtBirth: '',
}
const INPUT = 'h-[52px] w-full rounded-[14px] border border-v3-border-input bg-white px-4 text-base text-v3-text-filled placeholder:text-v3-placeholder focus:border-v3-sapphire focus:outline-none focus:ring-2 focus:ring-v3-sapphire/20'
const LABEL = 'text-sm font-semibold text-v3-navy'
const str = (v: unknown) => (typeof v === 'string' ? v : '')

export default function PlannerOrderPage() {
  const router = useRouter()
  const { status: auth } = useCurrentUser()
  const [form, setForm] = useState<PlannerForm>(EMPTY)
  const [orderId, setOrderId] = useState<string | null>(null)
  const [step, setStep] = useState<'form' | 'review'>('form')
  const [now] = useState(() => new Date())
  const [restored, setRestored] = useState(false)
  const started = useRef(false)
  const pack = PLANNER_PACKS[form.packageCode as PlannerPackCode] ?? PLANNER_PACKS.PLANNER_2027
  const set = (p: Partial<PlannerForm>) => setForm((f) => ({ ...f, ...p }))

  // ร่างเดิมก่อน แล้วให้ค่าจากลิงก์หน้าขายทับ (เพิ่งเลือกมาสดๆ)
  useEffect(() => {
    if (!router.isReady || started.current) return
    started.current = true
    const d = loadDraft()
    const code = packCodeFromId(str(router.query.pack)) ?? PLANNER_PACK_CODES.find((c) => c === router.query.package_code)
    const theme = OPEN_THEMES.find((t) => t === Number(router.query.theme))
    const name = Array.from(str(router.query.name)).slice(0, COVER_NAME_MAX).join('')
    setForm((f) => ({ ...f, ...d?.form, ...(code ? { packageCode: code } : {}), ...(theme ? { theme } : {}), ...(name ? { coverName: name } : {}) }))
    setOrderId(d?.orderId ?? null)
    setRestored(true)
  }, [router.isReady, router.query])
  useEffect(() => { if (restored) saveDraft({ form, orderId }) }, [restored, form, orderId])

  // ล็อกอินอยู่ → เติมช่องที่ยังว่างจากบัญชี
  useEffect(() => {
    if (auth !== 'authed' || !restored) return
    fetch('/api/v2/planner/order').then((r) => (r.ok ? r.json() : null)).then((j: { prefill?: Partial<PlannerForm> } | null) => {
      const p = j?.prefill
      if (p) setForm((f) => ({
        ...f,
        deliveryEmail: f.deliveryEmail || p.deliveryEmail || '',
        // วันเกิดชุดเดียวกันเท่านั้น: ไม่เอาเวลาเกิดของบัญชีไปผสมกับวันเกิดที่ลูกค้าพิมพ์ให้คนอื่น
        ...(!f.birthDate && !f.birthTime && !f.sexAtBirth ? { birthDate: p.birthDate || '', birthTime: p.birthTime || '', sexAtBirth: p.sexAtBirth || '' } : {}),
      }))
    }).catch(() => { /* เติมให้ไม่ได้ก็กรอกเอง */ })
  }, [auth, restored])

  const missing = missingFields(form, bkkToday(now))
  const total = formatSatang(pack.baht * 100) // ราคาป้าย; ยอดที่เก็บจริงมาจาก server ในขั้นตรวจสอบ

  function login() {
    saveDraft({ form, orderId })
    rememberPendingCheckout('/planner/order')
    window.location.replace('/v2/login') // full load: ทิ้ง CSP ของหน้าจ่ายเงิน (เหตุผลเดียวกับ /v2/shop/checkout)
  }
  function toReview() {
    if (missing.length) return
    setStep('review'); window.scrollTo(0, 0)
  }

  return (
    <div className="min-h-screen w-full bg-v3-bg-cream font-ibm text-v3-text-body">
      <Head><title>{step === 'form' ? 'สั่ง MU MY PLAN 2027 · Mumate' : 'ตรวจสอบคำสั่งซื้อ · Mumate'}</title><meta name="robots" content="noindex" /></Head>
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pb-16 pt-[max(0.75rem,env(safe-area-inset-top))]">
        <header className="flex items-center gap-2 py-2">
          <button type="button" aria-label="ย้อนกลับ" onClick={() => (step === 'review' ? setStep('form') : window.location.assign('/planner'))} className="grid size-11 place-items-center rounded-full text-2xl text-v3-navy">‹</button>
          <h1 className="flex-1 text-xl font-bold text-v3-navy">{step === 'form' ? 'สั่ง Planner ของคุณ' : 'ตรวจสอบคำสั่งซื้อ'}</h1>
          <span className="rounded-pill bg-v3-lime px-3 py-1 text-xs font-bold text-v3-navy">{pack.badge}</span>
        </header>
        <ol aria-label="ขั้นตอน" className="grid grid-cols-3 gap-2 text-center text-xs">
          {['กรอกข้อมูล', 'ตรวจสอบ', 'ชำระเงิน'].map((t, i) => {
            const at = step === 'form' ? 0 : 1
            return (
              <li key={t} aria-current={i === at ? 'step' : undefined} className={i <= at ? 'font-bold text-v3-sapphire' : ''}>
                <span className={`mb-1.5 block h-1 rounded-full ${i <= at ? 'bg-v3-sapphire' : 'bg-v3-border-input'}`} />{t}
              </li>
            )
          })}
        </ol>

        {step === 'form' ? (
          <form className="flex flex-col gap-4" onSubmit={(e) => { e.preventDefault(); toReview() }}>
            <section className={CARD}>
              <h2 className="text-lg font-bold text-v3-navy">แพ็กของคุณ</h2>
              <div role="radiogroup" aria-label="แพ็ก" className="flex flex-col gap-2">
                {PLANNER_PACK_CODES.map((c) => {
                  const p = PLANNER_PACKS[c], on = form.packageCode === c
                  return (
                    <button key={c} type="button" role="radio" aria-checked={on} data-testid={`pack-${p.id}`} onClick={() => set({ packageCode: c })} className={`flex items-center gap-3 rounded-[14px] border-2 p-3 text-left ${on ? 'border-v3-sapphire bg-v3-endeavour-100' : 'border-v3-border-input'}`}>
                      <span className="min-w-0 flex-1"><b className="block text-[15px] leading-5 text-v3-navy">{p.title}</b><span className="text-[13px] leading-5">{p.detail}</span></span>
                      <b className="flex-none text-lg tabular-nums text-v3-text-price">{formatSatang(p.baht * 100)}</b>
                    </button>
                  )
                })}
              </div>
            </section>

            <section className={CARD}>
              <h2 className="text-lg font-bold text-v3-navy">ปรับแต่ง Planner ของคุณ</h2>
              <Cover theme={form.theme as PlannerTheme} name={form.coverName} />
              <div role="radiogroup" aria-label="ธีมปก" className="grid grid-cols-2 gap-2">
                {([1, 2] as const).map((t) => {
                  const open = OPEN_THEMES.includes(t), on = form.theme === t
                  return (
                    <button key={t} type="button" role="radio" aria-checked={on} disabled={!open} data-testid={`theme-${t}`} onClick={() => set({ theme: t })} className={`rounded-[14px] border-2 p-2 text-left text-[13px] leading-[18px] disabled:opacity-55 ${on ? 'border-v3-sapphire bg-v3-endeavour-100' : 'border-v3-border-input'}`}>
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img src={PLANNER_THEMES[t].cover} alt="" width={300} height={211} className="mb-2 h-auto w-full rounded-lg" />
                      <b className="block text-sm text-v3-navy">{PLANNER_THEMES[t].name}{open ? '' : ' เร็วๆ นี้'}</b>{PLANNER_THEMES[t].detail}
                    </button>
                  )
                })}
              </div>
              <div className="flex flex-col gap-1.5">
                <div className="flex justify-between"><label htmlFor="p-name" className={LABEL}>ชื่อบนปก</label><span className="text-xs tabular-nums">{Array.from(form.coverName).length}/{COVER_NAME_MAX}</span></div>
                <input id="p-name" className={INPUT} value={form.coverName} maxLength={COVER_NAME_MAX} placeholder="เช่น มูมู่" onChange={(e) => set({ coverName: e.target.value })} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="p-email" className={LABEL}>อีเมลติดต่อ (สำหรับค้นหาคำสั่งซื้อ)</label>
                <input id="p-email" type="email" inputMode="email" className={INPUT} value={form.deliveryEmail} autoComplete="email" placeholder="name@example.com" onChange={(e) => set({ deliveryEmail: e.target.value })} />
                <p className="text-[13px]">ใช้ค้นหาคำสั่งซื้อเมื่อขอความช่วยเหลือ ไม่ได้ส่งไฟล์ทางอีเมล</p>
              </div>
            </section>

            <section className={CARD}>
              <div><h2 className="text-lg font-bold text-v3-navy">ข้อมูลเกิดสำหรับทำดวง</h2><p className="text-[13px]">ปฏิทินและคำแนะนำในเล่มคำนวณจากข้อมูลนี้</p></div>
              <BirthDatePicker value={form.birthDate} onChange={(birthDate) => set({ birthDate })} />
              <TimePicker value={form.birthTime} disabled={form.birthTimeUnknown} onChange={(birthTime) => set({ birthTime })} />
              <label className="flex min-h-11 items-center gap-3 text-[15px]">
                <input type="checkbox" className="size-5 accent-v3-sapphire" checked={form.birthTimeUnknown} onChange={(e) => set({ birthTimeUnknown: e.target.checked, ...(e.target.checked ? { birthTime: '' } : {}) })} />ไม่ทราบเวลาเกิด
              </label>
              <fieldset>
                <legend className={`${LABEL} mb-1.5`}>เพศกำเนิด</legend>
                <div className="grid grid-cols-2 gap-2">
                  {([['male', 'ชาย'], ['female', 'หญิง']] as const).map(([v, t]) => (
                    <button key={v} type="button" aria-pressed={form.sexAtBirth === v} onClick={() => set({ sexAtBirth: v })} className={`h-12 rounded-[14px] border-2 font-semibold ${form.sexAtBirth === v ? 'border-v3-sapphire bg-v3-endeavour-100 text-v3-navy' : 'border-v3-border-input'}`}>{t}</button>
                  ))}
                </div>
                <p className="mt-1.5 text-[13px]">มีผลต่อการคำนวณเส้นทางชีวิตในเล่ม</p>
              </fieldset>
            </section>

            <div className="flex flex-col gap-2">
              <button type="submit" data-testid="to-review" disabled={missing.length > 0} className={PRIMARY}>
                {missing.length ? `ยังขาด ${missing.join(', ')}` : `ตรวจสอบคำสั่งซื้อ ${total}`}
              </button>
              {auth === 'anon' && <p className="text-center text-[13px]">สั่งซื้อได้เลยโดยไม่ต้องเข้าสู่ระบบ <button type="button" onClick={login} className="min-h-11 px-1 font-semibold text-v3-sapphire underline underline-offset-4">มีบัญชีแล้ว เข้าสู่ระบบ</button></p>}
            </div>
          </form>
        ) : (
          <ReviewAndPay form={form} orderId={orderId} onOrderSaved={setOrderId} onEdit={() => setStep('form')} onLogin={login} />
        )}
      </main>
    </div>
  )
}
