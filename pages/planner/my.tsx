import Head from 'next/head'
import { useEffect, useState } from 'react'
import { MyPlannersCard } from '@/features/v2-account/components/MyPlannersCard'
import { parseMyBooks, type MyBook } from '@/lib/planner/my-books'
import { PLANNER_SUPPORT_LINE_ID, PLANNER_SUPPORT_LINE_URL } from '@/lib/planner/config'
import { rememberPendingCheckout } from '@/lib/v2/pending-checkout'

export default function MyPlannerPage() {
  const [books, setBooks] = useState<MyBook[] | null>(null)
  const [failure, setFailure] = useState(false)
  useEffect(() => {
    let alive = true
    fetch('/api/v2/planner/mine', { cache: 'no-store' }).then(async r => {
      if (r.status === 401) return []
      if (!r.ok) throw Error('load')
      return parseMyBooks(await r.json())
    }).then(b => { if (alive) setBooks(b) }).catch(() => { if (alive) setFailure(true) })
    return () => { alive = false }
  }, [])
  return <main className="mx-auto flex min-h-screen max-w-md flex-col gap-4 bg-v3-bg-cream px-4 py-8 font-ibm text-v3-text-body">
    <Head><title>Planner ของฉัน · Mumate</title><meta name="robots" content="noindex" /><meta name="referrer" content="no-referrer" /></Head>
    <h1 className="text-2xl font-bold text-v3-navy">Planner ของฉัน</h1>
    {failure ? <p role="alert">เปิดรายการไม่ได้ กรุณาลองใหม่</p> : books === null ? <p role="status">กำลังโหลด...</p> : books.length ? <MyPlannersCard books={books} /> : <p>ยังไม่พบเล่มในเบราว์เซอร์หรือบัญชีนี้ หากซื้อแล้วให้เปิดลิงก์ส่วนตัว หรือเข้าสู่ระบบบัญชีเดิม</p>}
    <button className="min-h-[52px] rounded-pill bg-v3-sapphire font-bold text-v3-lime" onClick={() => { rememberPendingCheckout('/planner/my'); window.location.assign('/v2/login') }}>เข้าสู่ระบบหรือสมัคร</button>
    <a href={PLANNER_SUPPORT_LINE_URL} target="_blank" rel="noopener noreferrer">ติดต่อทีมงานทาง LINE {PLANNER_SUPPORT_LINE_ID} หากหาลิงก์ไม่พบ (แจ้งเลขคำสั่งซื้อ)</a>
    <a href="/planner">กลับหน้าสั่ง Planner</a>
  </main>
}
