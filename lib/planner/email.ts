// lib/planner/email.ts — เมลส่งเล่ม Planner ผ่าน SendGrid (บริการเดียวกับ mootech-be เดิม). SERVER ONLY.
// ส่งเป็นลิงก์ ไม่แนบไฟล์: เล่ม ~25 MB แปลงเป็น base64 แล้วเกินเพดาน 30 MB ของ SendGrid และเกิน 25 MB ของ Gmail.
import { PLANNER_PACKS, STICKER_URL, isPlannerPack } from './config'
import { REDEEM_STEPS } from './redeem-steps'
import type { PlannerOrder } from './repo'

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)
/** ที่อยู่เว็บสำหรับลิงก์ในเมล — มาจาก config เสมอ ห้ามอ่านจาก Host header ของ request */
export function siteOrigin(): string {
  return new URL(process.env.NEXTAUTH_URL || 'https://bazichart.mumate.co').origin
}

export function buildEmail(o: PlannerOrder, code: string, origin: string): { subject: string; html: string; text: string } {
  const member = isPlannerPack(o.packageCode) ? PLANNER_PACKS[o.packageCode].member.label : 'Mumate Plus'
  const page = `${origin}/planner/o/${o.token}`
  const btn = (href: string, label: string, main: boolean) =>
    `<a href="${href}" style="display:block;margin:0 0 12px;padding:14px 20px;border-radius:999px;text-align:center;text-decoration:none;font-weight:700;font-size:16px;${main ? 'background:#1455A4;color:#E1FF00' : 'border:1.5px solid #1455A4;color:#1455A4'}">${label}</a>`
  const html = `<!doctype html><html lang="th"><body style="margin:0;background:#F7F4FC;font-family:'IBM Plex Sans Thai',Tahoma,sans-serif;color:#464646;line-height:1.6">
<div style="max-width:520px;margin:0 auto;padding:24px 16px">
<div style="background:#fff;border-radius:20px;padding:28px 22px">
<h1 style="margin:0 0 8px;font-size:24px;color:#24104C">Planner ของ${esc(o.coverName.startsWith('คุณ') ? o.coverName : `คุณ${o.coverName}`)} เสร็จแล้ว</h1>
<p style="margin:0 0 20px">MU MY PLAN 2027 ทำจากวันเกิดของคุณ พร้อมให้ดาวน์โหลดแล้ว ไฟล์มีขนาดราว 25 MB</p>
${btn(`${origin}/api/v2/planner/download?t=${o.token}`, 'ดาวน์โหลด Planner (PDF)', true)}
${btn(STICKER_URL, 'โหลดสติกเกอร์แถม', false)}
<h2 style="margin:24px 0 8px;font-size:18px;color:#24104C">โค้ด ${esc(member)}</h2>
<p style="margin:0 0 8px;padding:14px;border-radius:12px;background:#F1F5FD;text-align:center;font-size:20px;font-weight:700;letter-spacing:1px;color:#24104C">${esc(code)}</p>
<p style="margin:0 0 8px;font-size:14px">ใช้ได้ 1 ครั้ง 1 บัญชี ไม่ต้องจ่ายเพิ่ม แลกได้ถึง 31 ธันวาคม 2027</p>
<ol style="margin:0;padding-left:20px;font-size:15px">${REDEEM_STEPS.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
<p style="margin:20px 0 0;font-size:14px">เปิดหน้าคำสั่งซื้อของคุณได้ทุกเมื่อที่ <a href="${page}" style="color:#1455A4">หน้ารับ Planner</a> ใครมีลิงก์นี้จะเปิดเล่มของคุณได้ จึงไม่ควรส่งต่อ</p>
</div></div></body></html>`
  const text = [`Planner ของ ${o.coverName} เสร็จแล้ว`, `ดาวน์โหลด: ${origin}/api/v2/planner/download?t=${o.token}`, `สติกเกอร์แถม: ${STICKER_URL}`,
    `โค้ด ${member}: ${code} (ใช้ได้ 1 ครั้ง 1 บัญชี ถึง 31 ธันวาคม 2027)`, ...REDEEM_STEPS.map((s, i) => `${i + 1}. ${s}`), `หน้าคำสั่งซื้อ: ${page}`].join('\n')
  return { subject: 'MU MY PLAN 2027 ของคุณพร้อมดาวน์โหลดแล้ว', html, text }
}

/** true = SendGrid รับไว้ส่ง. ไม่ throw: เมลล้มต้องไม่ทำให้เล่มที่เสร็จแล้วกลายเป็นล้มเหลว (หน้ารับเล่มยังโหลดได้) */
export async function sendPlannerEmail(o: PlannerOrder, code: string): Promise<boolean> {
  const key = process.env.SENDGRID_API_KEY
  const from = process.env.SENDGRID_FROM_EMAIL
  if (!key || !from) { console.error('[planner] SENDGRID_API_KEY / SENDGRID_FROM_EMAIL not set — email not sent', { order: o.id }); return false }
  const m = buildEmail(o, code, siteOrigin())
  try {
    const r = await fetch(`${(process.env.SENDGRID_API_BASE || 'https://api.sendgrid.com').replace(/\/+$/, '')}/v3/mail/send`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        personalizations: [{ to: [{ email: o.deliveryEmail }] }],
        from: { email: from, name: process.env.SENDGRID_FROM_NAME || 'Mumate' },
        subject: m.subject,
        content: [{ type: 'text/plain', value: m.text }, { type: 'text/html', value: m.html }],
        // ลิงก์มี token ของลูกค้า — ห้ามให้ SendGrid เขียนทับเป็นลิงก์ติดตาม
        tracking_settings: { click_tracking: { enable: false, enable_text: false } },
      }),
    })
    if (!r.ok) console.error('[planner] SendGrid refused the email', { order: o.id, status: r.status })
    return r.ok
  } catch (e) {
    console.error('[planner] email failed', { order: o.id, error: e instanceof Error ? e.message : String(e) })
    return false
  }
}
