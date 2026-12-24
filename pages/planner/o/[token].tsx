// /planner/o/<token> — หน้ารับเล่ม MU MY PLAN 2027: ความคืบหน้า → ดาวน์โหลด · สติกเกอร์ · โค้ดสมาชิก · ส่งเมลซ้ำ.
// เปิดจากอีเมลได้โดยไม่ล็อกอิน (token คือกุญแจ) จึงห้าม index และห้ามส่ง URL นี้ออกไปกับ Referer.
import { useCallback, useEffect, useRef, useState } from 'react'
import Head from 'next/head'
import Link from 'next/link'
import { useRouter } from 'next/router'
import { Cover } from '@/features/planner/Cover'
import { formatSatang } from '@/features/v2-shop/usePackagePrice'
import { PLANNER_PACKS, PLANNER_SUPPORT_LINE_ID, PLANNER_SUPPORT_LINE_URL, STICKER_URL, type PlannerPackCode, type PlannerTheme } from '@/lib/planner/config'
import { REDEEM_STEPS } from '@/lib/planner/redeem-steps'
import { clearDraft } from '@/lib/planner/draft'
import { useCurrentUser } from '@/lib/auth/use-current-user'
import { rememberPendingCheckout } from '@/lib/v2/pending-checkout'

type Paid = {
  paid: true
  /** ซื้อไว้ตอนยังไม่ล็อกอิน และยังไม่มีบัญชีไหนเก็บไป */
  guest: boolean
  status: 'NEW' | 'BUILDING' | 'READY' | 'FAILED'
  progress: number
  packageCode: PlannerPackCode
  theme: PlannerTheme
  coverName: string
  memberCode: string
  receipt: { orderId: string; amountSatang: number; method: string; paidAt: string }
}
type Status = { paid: false } | Paid

const CARD = 'flex w-full flex-col gap-3 rounded-[20px] bg-white p-4 shadow-[0_4px_15px_rgba(26,38,77,0.10)]'
const BTN = 'grid min-h-[52px] w-full place-items-center rounded-pill px-5 text-center text-base font-bold'
const MAIN = `${BTN} bg-v3-sapphire text-v3-lime hover:bg-v3-sapphire-hover`
const GHOST = `${BTN} border border-v3-sapphire text-v3-sapphire disabled:opacity-50`

// token อยู่ใน URL: ไม่ทำหน้านิ่งไว้แคช
export async function getServerSideProps() {
  return { props: { oneClick: process.env.PLANNER_ONE_CLICK_ENABLED === '1' } }
}

// ทางกลับมาโหลดที่ไม่พึ่งอีเมล: การ์ด "Planner ของฉัน" ใน /v2/account
const AGAIN = 'กลับมาโหลดได้อีกที่ Planner ของฉัน'
const KEEP = 'บันทึกลิงก์ส่วนตัวนี้ไว้ หรือกลับมาในเบราว์เซอร์เดิมที่ Planner ของฉัน'

function headline(s: Paid): [string, string] {
  if (s.status === 'READY') return ['Planner ของคุณเสร็จแล้ว', `ดาวน์โหลดได้เลยจากปุ่มด้านล่าง ${s.guest ? KEEP : AGAIN}`]
  if (s.status === 'FAILED') return ['ทำเล่มไม่สำเร็จ', `เงินของคุณเข้าระบบแล้ว แจ้งเลขที่คำสั่งซื้อ ${s.receipt.orderId} กับทีมงานได้เลย`]
  return ['ชำระเงินสำเร็จ กำลังทำเล่มของคุณ', s.guest ? `ก่อนปิดหน้านี้ ${KEEP}` : 'ปิดหน้านี้ได้ เล่มเสร็จแล้วดาวน์โหลดได้ที่โปรไฟล์ของคุณ ใน Planner ของฉัน']
}

export default function PlannerDeliveryPage({oneClick}: {oneClick:boolean}) {
  const router = useRouter()
  const token = typeof router.query.token === 'string' ? router.query.token : ''
  const [s, setS] = useState<Status | null>(null)
  const [gone, setGone] = useState(false)
  const [note, setNote] = useState('')
  const [confirmRedeem, setConfirmRedeem] = useState(false)
  const [preview,setPreview]=useState<{account:string;start:string;days:number;eligible:boolean;challenge:string}|null>(null)
  const [redeeming, setRedeeming] = useState(false)
  const [redeemed, setRedeemed] = useState(false)
  const [showQr,setShowQr]=useState(false)
  const qrCanvas=useRef<HTMLCanvasElement>(null)
  const { status: auth } = useCurrentUser()

  const load = useCallback(async () => {
    if (!token) return
    try {
      const r = await fetch(`/api/v2/planner/status?t=${encodeURIComponent(token)}`)
      if (r.status === 404) { setGone(true); return }
      if (!r.ok) return
      const j = (await r.json()) as Status
      setS(j)
      if (j.paid) clearDraft()
    } catch { /* เน็ตหลุดชั่วคราว รอบหน้าลองใหม่ */ }
  }, [token])
  const settled = gone || (s?.paid === true && (s.status === 'READY' || s.status === 'FAILED'))
  useEffect(() => {
    if (settled) return
    void load()
    const id = setInterval(() => void load(), 5000)
    return () => clearInterval(id)
  }, [load, settled])

  // ซื้อก่อน ล็อกอินทีหลัง: กลับมาจากหน้าล็อกอินพร้อม ?save=1 → เก็บเข้าบัญชีให้เลย
  const save = useCallback(async () => {
    try {
      const r = await fetch('/api/v2/planner/claim', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ t: token }) })
      setNote(r.ok ? 'เก็บเล่มไว้ในโปรไฟล์ของคุณแล้ว' : 'เก็บเข้าบัญชีไม่สำเร็จ ลองอีกครั้ง')
      if (r.ok) await load()
    } catch { setNote('เชื่อมต่อไม่ได้ ลองอีกครั้ง') }
  }, [token, load])
  const guest = s?.paid === true && s.guest
  const autoSave = guest && auth === 'authed' && router.query.save === '1'
  useEffect(() => { if (autoSave) void save() }, [autoSave, save])
  useEffect(() => { if (oneClick && auth === 'authed' && router.query.redeem === '1') setConfirmRedeem(true) }, [auth, router.query.redeem,oneClick])
  useEffect(()=>{
    if(!confirmRedeem||!token) {setPreview(null);return}
    let live=true
    fetch('/api/v2/planner/redeem',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'preview',t:token})})
    .then(async r=>{if(!r.ok)throw Error('preview');return r.json()}).then(j=>{if(live)setPreview(j)})
    .catch(()=>{if(live){setNote('ตรวจสอบบัญชีไม่ได้ กรุณาเข้าสู่ระบบใหม่');setConfirmRedeem(false)}})
    return()=>{live=false}
  },[confirmRedeem,token])
  function beginRedeem() {
    if (auth !== 'authed') {
      void login('redeem')
    } else setConfirmRedeem(true)
  }
  async function grantMembership() {
    if (!confirmRedeem || !preview?.eligible || redeeming || redeemed) return
    setRedeeming(true)
    try {
      const r = await fetch('/api/v2/planner/redeem', {method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({t:token,confirm:true,challenge:preview.challenge})})
      const j = await r.json()
      if(r.ok && j.ok) {setRedeemed(true);setConfirmRedeem(false);setNote('รับสิทธิ์สมาชิกสำเร็จแล้ว')}
      else if(j.reason==='active'||j.reason==='unknown') {setConfirmRedeem(false);setNote('บัญชีนี้มีสมาชิกอยู่หรือยังตรวจสิทธิ์ไม่ได้ เก็บโค้ดไว้ก่อนเพื่อไม่กระทบสิทธิ์เดิม')}
      else if(j.reason==='expired') {setConfirmRedeem(false);setNote('โค้ดหมดอายุแล้ว')}
      else setNote('รับสิทธิ์ไม่สำเร็จ โค้ดอาจถูกใช้แล้ว กรุณาตรวจสอบสิทธิ์ในบัญชีหรือแจ้งทีมงาน')
    } catch {setNote('เชื่อมต่อไม่ได้ ลองอีกครั้ง')} finally {setRedeeming(false)}
  }
  async function login(action:'save'|'redeem'='save') {
    try {
      const r=await fetch('/api/v2/planner/handoff',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({t:token,action})})
      if(!r.ok)throw Error('handoff')
      rememberPendingCheckout('/planner/resume')
      window.location.assign('/v2/login')
    }catch{setNote('เปิดหน้าล็อกอินไม่ได้ กรุณาคัดลอกลิงก์ส่วนตัวไว้ก่อน แล้วลองอีกครั้ง')}
  }

  async function copy(code: string) {
    try { await navigator.clipboard.writeText(code); setNote('คัดลอกแล้ว') } catch { setNote('คัดลอกไม่ได้ แตะค้างที่โค้ดเพื่อคัดลอก') }
  }

  // A successful copy is transient feedback, not a sticky bar obscuring the next action.
  // Keep actionable errors visible; don't clear a newer message when the timer fires.
  useEffect(() => {
    if (note !== 'คัดลอกแล้ว') return
    const id = setTimeout(() => setNote(current => current === 'คัดลอกแล้ว' ? '' : current), 3000)
    return () => clearTimeout(id)
  }, [note])

  useEffect(()=>{
    if(!showQr||!token||!qrCanvas.current)return
    let live=true
    import('qrcode').then(qr=>{
      if(live&&qrCanvas.current) return qr.toCanvas(qrCanvas.current,window.location.origin+'/planner/o/'+token,{width:220,margin:4,errorCorrectionLevel:'M'})
    }).catch(()=>{if(live){setShowQr(false);setNote('สร้าง QR ไม่สำเร็จ ใช้ปุ่มคัดลอกลิงก์แทนได้')}})
    return()=>{live=false}
  },[showQr,token])
  let body: React.ReactNode
  if (gone) {
    body = <section className={CARD}><h1 className="text-xl font-bold text-v3-navy">ไม่พบคำสั่งซื้อนี้</h1><p>ตรวจลิงก์ส่วนตัว หรือกลับไปที่ Planner ของฉัน</p><Link href="/planner/my" prefetch={false} className={GHOST}>Planner ของฉัน</Link><a href={PLANNER_SUPPORT_LINE_URL} target="_blank" rel="noopener noreferrer" className={GHOST}>ติดต่อทีมงานทาง LINE {PLANNER_SUPPORT_LINE_ID}</a></section>
  } else if (!s) {
    body = <p role="status" className="py-24 text-center">กำลังเปิดคำสั่งซื้อ</p>
  } else if (!s.paid) {
    body = <section className={CARD}><h1 className="text-xl font-bold text-v3-navy">ยังไม่พบการชำระเงิน</h1><p>ถ้าเพิ่งจ่าย หน้านี้จะอัปเดตเองเมื่อเงินเข้า</p><button type="button" onClick={() => window.location.assign('/planner/order')} className={GHOST}>กลับไปชำระเงิน</button></section>
  } else {
    const [title, sub] = headline(s)
    const receipt: Array<[string, string]> = [
      ['แพ็ก', PLANNER_PACKS[s.packageCode].title], ['เลขที่คำสั่งซื้อ', s.receipt.orderId],
      ['วันที่', new Date(s.receipt.paidAt).toLocaleString('th-TH', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Bangkok' })],
      ['วิธีชำระ', s.receipt.method === 'promptpay' ? 'พร้อมเพย์' : 'บัตร'], ['ยอดชำระ', formatSatang(s.receipt.amountSatang)],
    ]
    body = (
      <>
        <header className="text-center">
          <h1 role="status" aria-live="polite" className="text-2xl font-bold text-v3-navy">{title}</h1>
          <p className="mt-1 text-[15px]">{sub}</p>
        </header>

        <section className={CARD} data-testid="book">
          <Cover theme={s.theme} name={s.coverName} />
          {s.status === 'READY' && (
            <>
              <a data-testid="download" href={`/api/v2/planner/download?t=${token}`} className={MAIN}>ดาวน์โหลด Planner (PDF)</a>
            </>
          )}
          {(s.status === 'NEW' || s.status === 'BUILDING') && (
            <div>
              <div role="progressbar" aria-label="ความคืบหน้าการทำเล่ม" aria-valuemin={0} aria-valuemax={100} aria-valuenow={s.progress} className="h-2.5 overflow-hidden rounded-full bg-v3-border-input">
                <div className="h-full rounded-full bg-v3-sapphire transition-[width] duration-700" style={{ width: `${Math.max(3, s.progress)}%` }} />
              </div>
              <p className="mt-2 text-sm">{s.status === 'NEW' ? 'อยู่ในคิวทำเล่ม ระยะเวลาขึ้นอยู่กับจำนวนคิว' : `ทำไปแล้ว ${s.progress}% ติดตามความคืบหน้าได้ที่นี่`}</p>
            </div>
          )}
        </section>

        <section className={CARD}>
          <h2 className="text-lg font-bold text-v3-navy">กลับมารับเล่มภายหลัง</h2>
          <p>ในเบราว์เซอร์เดิม เปิด Planner ของฉันได้เลย หากเปลี่ยนเครื่องให้เก็บลิงก์ส่วนตัวไว้ ลิงก์นี้เป็นกุญแจเข้าถึงเล่มและโค้ดสมาชิก อย่าส่งให้คนอื่น</p>
          <button type="button" onClick={()=>window.location.assign("/planner/my")} className={GHOST}>Planner ของฉัน</button>
          <button type="button" onClick={() => void copy(window.location.origin + '/planner/o/' + token)} className={GHOST}>คัดลอกลิงก์ส่วนตัว</button>
          <button type="button" onClick={()=>setShowQr(v=>!v)} className={GHOST}>{showQr?'ซ่อน QR ส่วนตัว':'แสดง QR ส่วนตัว'}</button>
          {showQr&&<div className="grid justify-items-center gap-2"><canvas ref={qrCanvas} data-testid="private-recovery-qr" aria-label="QR ลิงก์ส่วนตัวสำหรับรับเล่ม" width={220} height={220}/><p className="text-sm">สแกนด้วยเครื่องของคุณเท่านั้น ไม่ให้ผู้อื่นถ่ายหรือแชร์</p></div>}
          <button type="button" onClick={() => void copy(s.receipt.orderId)} className={GHOST}>คัดลอกเลขคำสั่งซื้อ (ใช้ติดต่อทีมงาน)</button>
          <a href={PLANNER_SUPPORT_LINE_URL} target="_blank" rel="noopener noreferrer" className={GHOST}>ติดต่อทีมงานทาง LINE {PLANNER_SUPPORT_LINE_ID}</a>
        </section>
        {s.guest && (
          <section className={CARD} data-testid="keep-book">
            <h2 className="text-lg font-bold text-v3-navy">เก็บเล่มนี้ไว้ในบัญชี</h2>
            <p className="text-[15px]">กลับมาโหลดซ้ำได้จากโปรไฟล์ และใช้โค้ดสมาชิกด้านล่างได้เลย</p>
            <button type="button" disabled={auth === 'loading'} onClick={() => (auth === 'authed' ? void save() : login())} className={GHOST}>{auth === 'authed' ? 'เก็บไว้ในบัญชีของฉัน' : 'เข้าสู่ระบบหรือสมัคร'}</button>
          </section>
        )}

        <section className={CARD}>
          <h2 className="text-lg font-bold text-v3-navy">สติกเกอร์แถม</h2>
          <p className="text-[15px]">สติกเกอร์ 2 แผ่น และตัวละคร 65 ตัว ไว้แปะใน Planner</p>
          <a href={STICKER_URL} target="_blank" rel="noopener noreferrer" className={GHOST}>โหลดสติกเกอร์</a>
        </section>

        <section className={CARD} data-testid="member-code">
          <h2 className="text-lg font-bold text-v3-navy">โค้ด {PLANNER_PACKS[s.packageCode].member.label}</h2>
          <button type="button" onClick={() => void copy(s.memberCode)} className="flex min-h-[56px] items-center justify-between gap-3 rounded-[14px] bg-v3-endeavour-100 px-4 text-left">
            <b className="select-all break-all text-lg tracking-wide text-v3-navy">{s.memberCode}</b><span className="flex-none text-sm font-semibold text-v3-sapphire">คัดลอก</span>
          </button>
          <p className="text-sm">ใช้ได้ 1 ครั้ง 1 บัญชี ไม่ต้องจ่ายเพิ่ม แลกได้ถึง 31 ธันวาคม 2570</p>
          {oneClick && <button type="button" disabled={auth==='loading'||redeemed} onClick={beginRedeem} className={MAIN}>{redeemed?'รับสิทธิ์แล้ว':'รับสิทธิ์สมาชิกเลย'}</button>}
          {oneClick && confirmRedeem && <div className="space-y-2 rounded border p-3">
            <p>ยืนยันรับสิทธิ์เข้าในบัญชีที่ล็อกอินอยู่ ใช้ได้ครั้งเดียวและไม่มีค่าใช้จ่ายเพิ่ม หากมีสมาชิกปัจจุบันจะไม่เปลี่ยนสิทธิ์เดิม</p>
            {preview ? <p>บัญชี {preview.account} · เริ่มวันที่ {preview.start} · {preview.days} วัน {!preview.eligible&&'· ยังรับสิทธิ์ไม่ได้ เก็บโค้ดไว้ก่อน'}</p> : <p>กำลังตรวจสอบบัญชี…</p>}
            <button type="button" disabled={redeeming||!preview?.eligible} onClick={()=>void grantMembership()} className={MAIN}>{redeeming?'กำลังตรวจสิทธิ์…':'ยืนยันรับสิทธิ์'}</button>
            <button type="button" disabled={redeeming} onClick={()=>setConfirmRedeem(false)} className={GHOST}>ยกเลิก</button>
          </div>}
          <ol className="flex list-decimal flex-col gap-1 pl-5 text-[15px]">{REDEEM_STEPS.map((t) => <li key={t}>{t}</li>)}</ol>
          <button type="button" onClick={()=>window.location.assign("/v2/account")} className={GHOST}>เปิดหน้าบัญชี Mumate</button>
        </section>

        <section className={CARD}>
          <h2 className="text-lg font-bold text-v3-navy">สรุปคำสั่งซื้อ</h2>
          <dl className="flex flex-col gap-2 text-[15px]">
            {receipt.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4"><dt className="flex-none">{k}</dt><dd className="min-w-0 break-words text-right font-semibold text-v3-navy">{v}</dd></div>
            ))}
          </dl>
        </section>
      </>
    )
  }

  return (
    <div className="min-h-screen w-full bg-v3-bg-cream font-ibm text-v3-text-body">
      <Head><title>Planner ของคุณ · Mumate</title><meta name="robots" content="noindex" /><meta name="referrer" content="no-referrer" /></Head>
      <main className="mx-auto flex w-full max-w-md flex-col gap-4 px-4 pb-16 pt-8">
        {body}
        <p role="status" aria-live="polite" className={note ? 'sticky bottom-4 rounded-xl bg-v3-navy px-4 py-3 text-center text-sm text-white' : 'sr-only'}>{note}</p>
      </main>
    </div>
  )
}
