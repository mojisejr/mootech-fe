// Paid result -> owner-checked server redirect. Bearer never appears in JS on payment screen.
import { useEffect } from 'react'
export function PlannerPaid({ charge, order }: { charge: string; order: string }) {
  useEffect(() => {
    if (!charge && !order) return
    const ref=charge?'charge='+encodeURIComponent(charge):'order='+encodeURIComponent(order)
    window.location.replace('/api/v2/planner/order?'+ref+'&redirect=1')
  }, [charge, order])
  return <div role="status" className="max-w-sm text-center font-ibm text-v3-text-body">
    <p className="text-xl font-bold text-v3-navy">ชำระเงินสำเร็จ</p>
    <p className="mt-2 text-sm">กำลังพาไปหน้ารับ Planner ของคุณ</p>
    <button type="button" onClick={()=>window.location.assign('/planner/my')} className="mt-4 h-12 rounded-pill bg-v3-sapphire px-6 font-bold text-v3-lime">Planner ของฉัน</button>
  </div>
}
