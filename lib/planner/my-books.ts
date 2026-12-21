// lib/planner/my-books.ts — "Planner ของฉัน" ในโปรไฟล์: แถวของเล่มที่สมาชิกจ่ายแล้ว. PURE (client + server).
// ทางกลับมาโหลดเล่มที่ไม่พึ่งอีเมล: ปิดหน้ารับเล่มไปแล้วก็ยังโหลดได้จากโปรไฟล์.
export type MyBook = { token: string; coverName: string; theme: number; status: 'NEW' | 'BUILDING' | 'READY' | 'FAILED'; progress: number }

export type MyBookRow = { title: string; detail: string; action: string; href: string; ready: boolean }

/** READY → ลิงก์โหลดตรง (กดได้ไม่จำกัดครั้ง) · อย่างอื่น → หน้ารับเล่มที่บอกความคืบหน้า */
export function myBookRow(b: MyBook): MyBookRow {
  const title = `MU MY PLAN 2027 · ${b.coverName}`
  const page = `/planner/o/${b.token}`
  if (b.status === 'READY') return { title, detail: `ธีม ${b.theme} · พร้อมดาวน์โหลด`, action: 'ดาวน์โหลด', href: `/api/v2/planner/download?t=${b.token}`, ready: true }
  if (b.status === 'FAILED') return { title, detail: `ธีม ${b.theme} · ทีมงานกำลังตรวจสอบเล่มนี้`, action: 'ดูสถานะ', href: page, ready: false }
  const pct = b.status === 'BUILDING' && b.progress > 0 ? ` ${Math.min(99, Math.round(b.progress))}%` : ''
  return { title, detail: `ธีม ${b.theme} · กำลังทำเล่ม${pct}`, action: 'ดูสถานะ', href: page, ready: false }
}

const STATUSES = ['NEW', 'BUILDING', 'READY', 'FAILED']
/** คำตอบของ /api/v2/planner/mine → รายการเล่ม (รูปร่างผิด/ล้ม = ไม่มีเล่ม การ์ดไม่ขึ้น) */
export function parseMyBooks(j: unknown): MyBook[] {
  const list = (j as { books?: unknown } | null)?.books
  if (!Array.isArray(list)) return []
  return list.filter((b): b is MyBook => !!b && typeof b.token === 'string' && typeof b.coverName === 'string' && typeof b.theme === 'number' && STATUSES.includes(b.status))
    .map((b) => ({ token: b.token, coverName: b.coverName, theme: b.theme, status: b.status, progress: Number(b.progress) || 0 }))
}
