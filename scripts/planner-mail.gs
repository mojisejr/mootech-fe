/**
 * ส่งเมลเล่ม Planner จาก Gmail ของทีม (Google Apps Script) — เว็บเรียกเมื่อเล่มเสร็จ (lib/planner/email.ts)
 * ใช้แทน SMTP เพราะ DigitalOcean ปิดพอร์ต 25/465/587 บน droplet. โควตา Gmail ธรรมดา 100 ผู้รับ/วัน
 *
 * ติดตั้ง (ล็อกอินด้วยบัญชีที่จะให้เป็นผู้ส่ง):
 *  1. script.google.com → โปรเจกต์ใหม่ → วางไฟล์นี้ทับของเดิม → บันทึก
 *  2. เลือกฟังก์ชัน setup → เรียกใช้ → กดอนุญาต → คัดลอกรหัสจากบันทึกการดำเนินการ = PLANNER_MAIL_SECRET
 *  3. ทำให้ใช้งานได้ → การทำให้ใช้งานได้รายการใหม่ → เว็บแอป → เรียกใช้ในฐานะ: ฉัน · ผู้ที่มีสิทธิ์เข้าถึง: ทุกคน
 *     → URL ที่ลงท้าย /exec = PLANNER_MAIL_URL
 */
function setup() {
  var props = PropertiesService.getScriptProperties()
  var secret = props.getProperty('SECRET')
  if (!secret) {
    secret = (Utilities.getUuid() + Utilities.getUuid()).replace(/-/g, '')
    props.setProperty('SECRET', secret)
  }
  Logger.log('PLANNER_MAIL_SECRET=' + secret)
  Logger.log('ส่งได้อีกวันนี้ ' + MailApp.getRemainingDailyQuota() + ' ฉบับ')
}

function doPost(e) {
  try {
    var m = JSON.parse(e.postData.contents)
    var secret = PropertiesService.getScriptProperties().getProperty('SECRET')
    if (!secret || m.secret !== secret) return reply({ ok: false, error: 'unauthorized' })
    // ผู้รับทีละคนเท่านั้น: รหัสหลุดก็ใช้ยิงเมลหว่านในคำขอเดียวไม่ได้
    if (!/^[^\s@,;]+@[^\s@,;]+$/.test(m.to)) return reply({ ok: false, error: 'bad recipient' })
    MailApp.sendEmail(m.to, m.subject, m.text, { htmlBody: m.html, name: 'MuMate' })
    return reply({ ok: true })
  } catch (err) {
    return reply({ ok: false, error: String(err) })
  }
}

function reply(o) {
  return ContentService.createTextOutput(JSON.stringify(o)).setMimeType(ContentService.MimeType.JSON)
}
