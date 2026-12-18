// เงินเข้าแล้ว → หาลิงก์หน้ารับเล่มของคำสั่งซื้อนี้แล้วพาไป. หาไม่เจอให้บอกตรงๆ ว่าเงินเข้าแล้ว ไม่ปล่อยจอหมุนค้าง.
import { useEffect, useState } from 'react'

export function PlannerPaid({ charge, order }: { charge: string; order: string }) {
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!charge && !order) return
    let alive = true
    fetch(`/api/v2/planner/order?${charge ? `charge=${encodeURIComponent(charge)}` : `order=${encodeURIComponent(order)}`}`)
      .then((r) => (r.ok ? (r.json() as Promise<{ token: string }>) : Promise.reject(new Error())))
      .then(({ token }) => { if (alive) window.location.replace(`/planner/o/${token}`) })
      .catch(() => { if (alive) setFailed(true) })
    return () => { alive = false }
  }, [charge, order])
  return (
    <div role="status" className="max-w-sm text-center font-ibm text-v3-text-body">
      <p className="text-xl font-bold text-v3-navy">ชำระเงินสำเร็จ</p>
      {failed ? (
        <>
          <p className="mt-2 text-sm">เงินเข้าแล้ว แต่เปิดหน้ารับเล่มไม่ได้ในตอนนี้ ลองอีกครั้งได้เลย</p>
          <button type="button" onClick={() => window.location.reload()} className="mt-4 h-12 rounded-pill bg-v3-sapphire px-6 font-bold text-v3-lime">เปิดหน้ารับเล่ม</button>
        </>
      ) : <p className="mt-2 text-sm">กำลังพาไปหน้ารับ Planner ของคุณ</p>}
    </div>
  )
}
