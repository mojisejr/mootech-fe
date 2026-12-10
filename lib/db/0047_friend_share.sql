-- 0047 · friend_share (CIEL mumate-home-v3-001 slice 33, 2026-12-11)
-- HAND-AUTHORED per the DRIZZLE WORKFLOW CONTRACT (schema.ts header): reviewed, applied BY HAND on staging first, then
-- on production before the setting FRIEND_REQUESTS_OPEN is set there (owner-gated). NEVER run blind / via drizzle push.
-- ADDITIVE ONLY: one new table, nothing existing is touched · idempotent (IF NOT EXISTS)
--
-- Figma noti-02-accept-consent (55726:3441): what one member answered to one friend request, and what that friend may
-- see of them. user_id is the member who chose; member_id is the friend it is about. No row = not answered yet.
--   accepted        ยอมรับ / ไม่รับ
--   share_element   ธาตุและนิสัยโดยรวม
--   share_birthday  วันและเดือนเกิด (ไม่มีปี)
--   share_match     ให้เขาดูความเข้ากันกับคุณ (a match names the element, so it is never on without share_element)

CREATE TABLE IF NOT EXISTS friend_share (
  user_id         varchar(36) NOT NULL,
  member_id       varchar(36) NOT NULL,
  accepted        boolean     NOT NULL,
  share_element   boolean     NOT NULL DEFAULT true,
  share_birthday  boolean     NOT NULL DEFAULT true,
  share_match     boolean     NOT NULL DEFAULT true,
  decided_at      timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, member_id)
);
CREATE INDEX IF NOT EXISTS idx_friend_share_member ON friend_share (member_id);
