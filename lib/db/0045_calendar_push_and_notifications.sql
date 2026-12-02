-- 0045 · calendar_push · member_notification · notification_read
-- (CIEL mumate-home-v3-001 slices 17 and 18, 2026-12-02)
-- HAND-AUTHORED per the DRIZZLE WORKFLOW CONTRACT (schema.ts header): reviewed, applied BY HAND on staging first,
-- then production only as part of the home v3 release (slice 13, owner-gated). NEVER run blind / via drizzle push.
-- ADDITIVE ONLY: three new tables, nothing existing is touched · idempotent (IF NOT EXISTS)
--
-- calendar_push: the two calendar pushes of Figma noti-06 (55717:178757) per member. No row = Figma's defaults:
--   วันดีของคุณ ON (20:00 the evening before) · วันที่ควรระวัง OFF (07:00 that morning). *_sent_date guards
--   at-most-once per day (claimed before sending, like daily_fortune_reminder).
-- member_notification: what the app told a member (each calendar push sent), read by the notification centre.
-- notification_read: when the member last pressed อ่านทั้งหมด; later items show as unread.

CREATE TABLE IF NOT EXISTS calendar_push (
  user_id            varchar(36) PRIMARY KEY,
  good_day           boolean     NOT NULL DEFAULT true,
  caution_day        boolean     NOT NULL DEFAULT false,
  good_sent_date     varchar(10),
  caution_sent_date  varchar(10),
  updated_at         timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS member_notification (
  id          uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id     varchar(36) NOT NULL,
  kind        varchar(24) NOT NULL,   -- good_day | caution_day
  title       text        NOT NULL,
  body        text        NOT NULL DEFAULT '',
  url         text        NOT NULL DEFAULT '',
  created_at  timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_member_notification_user_time ON member_notification (user_id, created_at DESC);

CREATE TABLE IF NOT EXISTS notification_read (
  user_id  varchar(36) PRIMARY KEY,
  read_at  timestamptz NOT NULL DEFAULT now()
);
