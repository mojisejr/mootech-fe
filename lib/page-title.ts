// lib/page-title.ts — ชื่อหน้าสำรองให้ทุกหน้าที่ไม่ได้ตั้ง <title> เอง (home v3 slice 28 · GA "(not set)"). PURE
//
// GA4 อ่านชื่อหน้าจาก document.title: หน้าที่ไม่มี <title> ขึ้น "(not set)" — 38% ของการเปิดหน้า 28 วันถึง 9 ธ.ค. 2569
// ส่วนใหญ่คือ /v2 (หน้าแรก) และ /v2/login. _app ใส่ชื่อนี้ก่อน <Component/>; หน้าไหนตั้ง <title> เอง next/head
// เก็บอันหลังสุด → ชื่อของหน้านั้นชนะ ชื่อนี้จึงเป็นแค่ค่าสำรอง ไม่ทับของเดิม
export const PAGE_TITLE_SUFFIX = ' · MuMate'

const TITLES: Record<string, string> = {
  '/v2': 'หน้าแรก',
  '/v2/login': 'เข้าสู่ระบบ',
  '/v2/register': 'สมัครสมาชิก',
  '/v2/onboarding': 'แนะนำแอป',
  '/v2/first-run': 'เริ่มต้นใช้งาน',
  '/v2/chat': 'ถามซินแส',
}

/** pathname ของ next/router (เช่น "/v2/friends/[id]") → ชื่อหน้าสำรอง · ไม่รู้จัก = "MuMate" (ไม่ปล่อยว่าง) */
export function fallbackTitle(pathname: string): string {
  const t = TITLES[pathname]
  return t ? `${t}${PAGE_TITLE_SUFFIX}` : 'MuMate'
}
