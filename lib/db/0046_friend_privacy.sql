-- 0046 · friend_privacy · friend_block · friend_report (CIEL mumate-home-v3-001 slice 19, 2026-12-02)
-- HAND-AUTHORED per the DRIZZLE WORKFLOW CONTRACT (schema.ts header): reviewed, applied BY HAND on staging first,
-- then production only as part of the home v3 release (slice 13, owner-gated). NEVER run blind / via drizzle push.
-- ADDITIVE ONLY: three new tables, nothing existing is touched · idempotent (IF NOT EXISTS)
--
-- Figma friends-03-manage-sheet (55726:2269), owner decisions 2026-12-02 (plan revision 1.5):
--   friend_privacy  ซ่อนดวงของฉันจากเพื่อนคนนี้ — user_id hides their reading from member_id; that friend sees ส่วนตัว
--   friend_block    บล็อก — neither side finds the other or reads a pair with them any more
--   friend_report   รายงานพฤติกรรม — kept for the team to review; the other side is not told

CREATE TABLE IF NOT EXISTS friend_privacy (
  user_id     varchar(36) NOT NULL,
  member_id   varchar(36) NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, member_id)
);

CREATE TABLE IF NOT EXISTS friend_block (
  user_id     varchar(36) NOT NULL,
  member_id   varchar(36) NOT NULL,
  created_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, member_id)
);

CREATE TABLE IF NOT EXISTS friend_report (
  id                  uuid        PRIMARY KEY DEFAULT gen_random_uuid(),
  reporter_id         varchar(36) NOT NULL,
  reported_member_id  varchar(36) NOT NULL,
  reason              text        NOT NULL DEFAULT '',
  created_at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_friend_report_time ON friend_report (created_at DESC);
