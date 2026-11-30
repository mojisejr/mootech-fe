// features/v2-home/hooks/useHomeQi.ts — the QI wallet for home's header (Home v3 รอบแรก · ประชุม 24 พ.ย. 2569 ข้อ 1)
// and, since slice 3, its two FOMO lines (features/v2-home/fomo-qi.ts).
// qi: undefined = ยังไม่รู้ (กำลังโหลด → บล็อกเทา) · null = อ่านไม่ได้ (ไม่โชว์ชิป — ไม่โชว์ 0 ปลอม) · number = ยอดจริงจากกระเป๋า
// fomo: null = unknown or unreadable → no FOMO line.
// The wallet is read the way the check-in screen reads it (/api/qi-wallet, its default history), so the
// streak home shows is the number /v2/qi/checkin shows. The catalog only gives the +N; without it there is
// no badge, and the streak line does not need it.
import { useEffect, useState } from 'react'
import { todayBangkok, type QiCatalog, type Wallet } from '@/features/v2-qi/qi-model'
import { dailyLoginQi, qiFomo, type QiFomo } from '../fomo-qi'

export type HomeQi = { qi: number | null | undefined; fomo: QiFomo | null }

async function readJson<T>(url: string): Promise<T | null> {
  try {
    const res = await fetch(url)
    if (!res.ok) return null
    return ((await res.json().catch(() => null)) as T | null) ?? null
  } catch {
    return null
  }
}

export function useHomeQi(enabled: boolean): HomeQi {
  const [state, setState] = useState<HomeQi>({ qi: undefined, fomo: null })

  // Idempotent effect (alive guard, no latch): ยิงหลัง user row มาแล้วเท่านั้น — ระหว่าง mint identity
  // (คนกลับจาก LINE ค้าง 'loading' ได้ ~17 วิ) endpoint ตอบ 401 จะกลายเป็น "อ่านไม่ได้" โดยไม่ควร
  useEffect(() => {
    if (!enabled) return
    let alive = true
    void (async () => {
      const [wallet, catalog] = await Promise.all([readJson<Wallet>('/api/qi-wallet'), readJson<QiCatalog>('/api/qi-catalog')])
      if (!alive) return
      const qi = typeof wallet?.qi === 'number' && Number.isFinite(wallet.qi) ? wallet.qi : null
      setState({ qi, fomo: qi === null ? null : qiFomo(wallet, dailyLoginQi(catalog), todayBangkok()) })
    })()
    return () => {
      alive = false
    }
  }, [enabled])

  return state
}
