import Head from 'next/head'
import { useState } from 'react'
import type { GetServerSideProps } from 'next'
import { isOpsAuthenticated } from '@/lib/ops/gate'
export const getServerSideProps: GetServerSideProps = async (ctx) => {
  ctx.res.setHeader('Cache-Control','no-store')
  return isOpsAuthenticated(ctx.req) ? { props:{} } : { redirect: { destination:'/ops', permanent:false } }
}
type Row = {reference:string;email:string;status:string;amount:number;paid:boolean}
export default function PlannerOps() {
  const [q,setQ]=useState(''), [rows,setRows]=useState<Row[]>([]), [note,setNote]=useState(''), [busy,setBusy]=useState(false)
  const [verified,setVerified]=useState(''), [path,setPath]=useState('')
  async function request(body:object) {
    setBusy(true);setNote('');setPath('')
    try {
      const r=await fetch('/api/ops/planner',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)})
      const j=await r.json()
      if(!r.ok) {setNote('ไม่สำเร็จ: ตรวจสอบสิทธิ์ หลักฐาน และสถานะชำระเงิน');return}
      if(j.orders) {setRows(j.orders);setVerified('')}
      if(j.path) setPath(j.path)
    } catch {setNote('เชื่อมต่อไม่สำเร็จ')} finally {setBusy(false)}
  }
  return <main className="mx-auto max-w-2xl space-y-4 p-6">
    <Head><title>Planner support · Mumate Ops</title><meta name="robots" content="noindex"/><meta name="referrer" content="no-referrer"/></Head>
    <button type="button" onClick={()=>window.location.assign("/ops")}>กลับ Ops</button><h1 className="text-xl font-bold">ค้นหาคำสั่งซื้อ Planner</h1>
    <form onSubmit={e=>{e.preventDefault();setRows([]);setVerified('');void request({action:'search',query:q})}}>
      <label>เลขคำสั่งซื้อหรืออีเมลตรงตัว <input className="border p-2" value={q} onChange={e=>setQ(e.target.value)}/></label>
      <button disabled={busy||!q.trim()} className="border p-2">ค้นหา</button>
    </form>
    {rows.map(r=><section key={r.reference} className="space-y-2 rounded border p-3">
      <p>{r.reference} · {r.email} · {r.status} · {r.amount/100} บาท · {r.paid?'ชำระแล้ว':'ยังไม่ชำระ/คืนเงิน'}</p>
      {r.paid&&<><label><input type="checkbox" checked={verified===r.reference} onChange={e=>{setVerified(e.target.checked?r.reference:'');setPath('')}}/> ตรวจหลักฐานการชำระต้นฉบับและยืนยันเจ้าของกับผู้ติดต่อแล้ว ไม่ใช่แค่อีเมล</label>
      <button disabled={busy||verified!==r.reference} className="border p-2" onClick={()=>void request({action:'recover',query:r.reference,verified:true,evidence:'payment_receipt_checked'})}>เปิดลิงก์ส่วนตัวสำหรับส่งให้เจ้าของเท่านั้น</button></>}
    </section>)}
    {path&&<section><p>ส่งให้เจ้าของที่ยืนยันแล้วเท่านั้น ห้ามแชร์กลุ่ม</p><button className="border p-2" onClick={async()=>{try{await navigator.clipboard.writeText(window.location.origin+path);setNote('คัดลอกแล้ว');setPath('')}catch{setNote('คัดลอกไม่ได้')}}}>คัดลอกลิงก์ส่วนตัว</button></section>}
    <p role="status">{note}</p>
  </main>
}
