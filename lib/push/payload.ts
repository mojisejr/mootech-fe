// MuMate v2 · push payload builder (goo · #288 phase 4). PURE — a reminder row → the notification
// JSON the service worker renders. sw.ts (#285) already reads exactly { title, body, url }:
//   - title/body carry the ยาม name + time (DoD "บอกชื่อยาม กับ เวลา")
//   - url is the deep-link the notificationclick handler opens (DoD "กด → เปิดหน้าวันนั้น")
// NO note field — that lives in #331 (ฟีมเคาะ 2026-08-19: เอา A ก่อน), not this ticket.

export interface ReminderNotice {
  date: string // reminderDate "YYYY-MM-DD" — the ยาม START's Bangkok day
  yamLabel: string
  window: string // "HH:MM-HH:MM" — display window of the ยาม
}

export interface PushPayload {
  title: string
  body: string
  url: string
}

/** slice 28 (GA): every push link names its push, so GA's acquisition report counts the opens per push with no
 *  new event. utm_source/medium/campaign only — never anything about the member. Keeps a #fragment last. */
export function withPushUtm(url: string, campaign: string): string {
  const [base, hash] = url.split('#', 2)
  const sep = base.includes('?') ? '&' : '?'
  const q = `utm_source=push&utm_medium=web_push&utm_campaign=${encodeURIComponent(campaign)}`
  return `${base}${sep}${q}${hash !== undefined ? `#${hash}` : ''}`
}

export function buildReminderPayload(r: ReminderNotice): PushPayload {
  return {
    title: `⏰ ${r.yamLabel}`,
    body: `ยามมงคลจะเริ่มเวลา ${r.window}`,
    // Deep-link straight to that day's calendar page (pages/v2/calendar/[date].tsx). A relative path
    // resolves against the SW's own origin in openWindow() — no host to hardcode across env.
    url: withPushUtm(`/v2/calendar/${r.date}`, 'yam_reminder'),
  }
}

// #359 (ซินแสนุ้ย 2026-09-15) — manifest morning nudge. ทั่วไป (ไม่ดึงเนื้อ goal จาก engine): เตือนให้
// กลับมาตั้งจิต/เช็คอินความปรารถนาของวันนี้. deep-link → หน้ามานิเฟส.
export function buildManifestPayload(): PushPayload {
  return {
    title: "🌱 ถึงเวลาตั้งจิตวันนี้",
    body: "เปิดมานิเฟสต์ เช็คอินความปรารถนาของคุณสักครู่",
    url: withPushUtm("/v2/service/manifest", "manifest_morning"),
  }
}

// ประชุม 24 พ.ย. 2569 ข้อ 6 — แจ้งเตือน "ดวงประจำวัน" (สวิตช์เดิมในจอแจ้งเตือน · ส่งโดย /api/cron/daily-fortune).
// ทั่วไปโดยตั้งใจ: ไม่ส่งเนื้อหาดวงใน push (ดวงอยู่ในแอปและ lock หน้าจอไม่ควรโชว์ของส่วนตัว) · deep-link → หน้าหลักที่มีดวงวันนี้
// FOMO 10 (plan slice 10): on a day with something to avoid (lib/push/avoid-day.ts) the title is the design's teaser,
// which still says nothing personal on the lock screen; every other day keeps the message members already get.
// Both open home at today's fortune card.
export const DAILY_FORTUNE_URL = "/v2#today-fortune"
export const AVOID_DAY_TITLE = "วันนี้มี 1 เรื่องที่คุณไม่ควรทำเด็ดขาด"
export function buildDailyFortunePayload(avoidDay: boolean | null = null): PushPayload {
  if (avoidDay === true) {
    return { title: AVOID_DAY_TITLE, body: "แตะเพื่อดูดวงวันนี้ของคุณ", url: withPushUtm(DAILY_FORTUNE_URL, "daily_fortune_avoid") }
  }
  return {
    title: "🌞 ถึงเวลาดูดวงวันนี้",
    body: "เปิดดูดวงประจำวันของคุณก่อนเริ่มวัน",
    url: withPushUtm(DAILY_FORTUNE_URL, "daily_fortune"),
  }
}
