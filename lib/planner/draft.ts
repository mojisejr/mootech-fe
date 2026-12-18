// ร่างฟอร์มสั่ง Planner ในเครื่องลูกค้า — กันข้อมูลหายตอนเด้งไปล็อกอินหรือหน้าจ่ายเงิน. อายุ 24 ชม. ลบเมื่อจ่ายสำเร็จ.
import type { PlannerForm } from './order-rules'
const KEY = 'planner:draft'
export type Draft = { form: PlannerForm; orderId: string | null }

export function saveDraft(d: Draft): void {
  try { localStorage.setItem(KEY, JSON.stringify({ ...d, at: Date.now() })) } catch { /* โหมดส่วนตัว: ไม่มีร่างก็ยังสั่งได้ */ }
}
export function loadDraft(): Draft | null {
  try {
    const d = JSON.parse(localStorage.getItem(KEY) ?? 'null') as (Draft & { at: number }) | null
    if (!d?.form || typeof d.form.coverName !== 'string' || Date.now() - d.at > 86_400_000) return null
    return { form: d.form, orderId: d.orderId ?? null }
  } catch { return null }
}
export function clearDraft(): void {
  try { localStorage.removeItem(KEY) } catch { /* ignore */ }
}
