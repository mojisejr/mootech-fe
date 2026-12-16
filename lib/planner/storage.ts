// lib/planner/storage.ts — เก็บเล่ม PDF (~25 MB) ใน Supabase Storage. SERVER ONLY (service role).
// 🔴 bucket แยกและต้องเป็น PRIVATE: bucket เดิม ('mootech') เป็นสาธารณะ แต่เล่มมีวันเกิดและดวงของลูกค้า.
// เครื่องสร้างเล่มไม่ถือ service role: ได้แค่ URL อัปโหลดของเล่มนั้น. ลูกค้าได้ลิงก์โหลดอายุสั้น.
import { readStorageConfig } from '@/lib/storage/friend-photo'

function cfg() {
  const c = readStorageConfig()
  if (!c) throw new Error('planner storage is not configured (SUPABASE_PROJECT_URL / SUPABASE_SERVICE_ROLE_KEY)')
  return { ...c, bucket: (process.env.PLANNER_STORAGE_BUCKET ?? '').trim() || 'planner-books' }
}
async function sign(path: string, body: object): Promise<{ base: string; url: string }> {
  const c = cfg()
  const r = await fetch(`${c.projectUrl}/storage/v1/object/${path.replace('{bucket}', c.bucket)}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${c.serviceRoleKey}`, apikey: c.serviceRoleKey, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const j = (await r.json().catch(() => ({}))) as { url?: string; signedURL?: string }
  const url = j.url ?? j.signedURL
  if (!r.ok || !url) throw new Error(`planner storage sign failed (http ${r.status})`)
  return { base: `${c.projectUrl}/storage/v1`, url }
}

/** ให้เครื่องสร้างเล่ม PUT ไฟล์ขึ้นตรง */
export async function signUpload(key: string): Promise<string> {
  const { base, url } = await sign(`upload/sign/{bucket}/${key}`, {})
  return base + url
}
/** ลิงก์โหลดอายุ 5 นาที — ชื่อไฟล์ตั้งให้อ่านออกในเครื่องลูกค้า */
export async function signDownload(key: string, filename: string): Promise<string> {
  const { base, url } = await sign(`sign/{bucket}/${key}`, { expiresIn: 300 })
  return `${base}${url}&download=${encodeURIComponent(filename)}`
}
