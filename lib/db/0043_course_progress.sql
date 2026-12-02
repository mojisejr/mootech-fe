-- 0043 · course_progress — บทที่สมาชิกเรียนแล้วในคอร์ส (FOMO ข้อ 16 · CIEL mumate-home-v3-001 slice 12, 2026-12-02)
-- HAND-AUTHORED per the DRIZZLE WORKFLOW CONTRACT (schema.ts header): reviewed, applied BY HAND on staging first,
-- then production only as part of the home v3 release (slice 13, owner-gated). NEVER run blind / via drizzle push.
-- ADDITIVE ONLY: one new table, nothing existing is touched · idempotent (IF NOT EXISTS)
--
-- หน้าที่: 1 แถว = สมาชิก 1 คนเรียนบท 1 บทของคอร์สหนึ่งแล้ว (คลิปเล่นถึง 90% หรือจบ). เขียนครั้งเดียว ไม่แก้ทับ
-- (ON CONFLICT DO NOTHING) — learned_at คือครั้งแรกที่เรียนจบ. รางวัลเรียนครบคอร์สจ่ายที่ engine (earn line
-- course_done_<slug>, limit once) จึงไม่เก็บสถานะรางวัลซ้ำที่นี่

CREATE TABLE IF NOT EXISTS course_progress (
  user_id     varchar(36) NOT NULL,
  course      varchar(32) NOT NULL,   -- slug ของคอร์ส (lib/course/content.ts COURSES)
  ep          integer     NOT NULL,   -- เลขบท (1..จำนวนบท)
  learned_at  timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, course, ep)
);
