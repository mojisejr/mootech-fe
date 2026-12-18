-- 0048 · planner_order + แพ็ก MU MY PLAN 2027 (หน้าขาย Planner, gafiw 2026-12-16)
-- HAND-AUTHORED · ADDITIVE ONLY · idempotent. รันมือบน staging ก่อน แล้ว production ก่อน merge (เจ้าของ/ทีม).
-- tier_code = 'BOOK': เลน settle เดิมของหนังสือ (จ่ายแล้วไม่เขียน member_*) — สิทธิ์ Plus/Pro ให้ผ่านโค้ดครั้งเดียวใน activity_coupon.
-- 🔴 is_active = false: ยังไม่เปิดขาย. เปิดจาก /ops หลังเครื่องสร้างเล่มและอีเมลพร้อมแล้วเท่านั้น.
INSERT INTO payment_package (plan_code, package_code, description, buffer_day, amount, expire, max_user, tier_code, is_active)
SELECT v.plan_code, v.package_code, v.description, v.buffer_day, v.amount, v.expire, v.max_user, v.tier_code, v.is_active
  FROM (VALUES
    ('MEMBER', 'PLANNER_2027',      'MU MY PLAN 2027 (PDF) + Mumate Plus 1 เดือน', 0::bigint, 790::double precision,  '1D', 1::bigint, 'BOOK', false),
    ('MEMBER', 'PLANNER_2027_PLUS', 'MU MY PLAN 2027 (PDF) + Mumate Plus 1 ปี',    0::bigint, 1150::double precision, '1D', 1::bigint, 'BOOK', false),
    ('MEMBER', 'PLANNER_2027_PRO',  'MU MY PLAN 2027 (PDF) + Mumate Pro 1 ปี',     0::bigint, 1750::double precision, '1D', 1::bigint, 'BOOK', false)
  ) AS v(plan_code, package_code, description, buffer_day, amount, expire, max_user, tier_code, is_active)
 WHERE NOT EXISTS (SELECT 1 FROM payment_package p WHERE p.package_code = v.package_code);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS planner_order (
  id              uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         varchar(36) NOT NULL,
  token           text        NOT NULL,              -- ลิงก์หน้ารับเล่ม /planner/o/<token> (สุ่ม 24 ไบต์ ใครมีลิงก์เปิดได้)
  package_code    text        NOT NULL,
  theme           smallint    NOT NULL,
  cover_name      text        NOT NULL,
  delivery_email  text        NOT NULL,
  birth_date      date        NOT NULL,              -- ค.ศ.
  birth_time      text,                              -- HH:mm · NULL = ไม่ทราบเวลาเกิด
  sex_at_birth    text        NOT NULL,
  payment_ids     text[]      NOT NULL DEFAULT '{}', -- v2_payment.id ทุกครั้งที่กดจ่าย (จ่าย QR ใบเก่าก็ยังนับ)
  status          text        NOT NULL DEFAULT 'NEW',-- NEW → BUILDING → READY | FAILED
  attempts        integer     NOT NULL DEFAULT 0,
  claimed_at      timestamptz,
  progress        integer     NOT NULL DEFAULT 0,    -- 0-100
  last_error      text,
  pdf_key         text,
  ready_at        timestamptz,
  member_code     text,                              -- activity_coupon.code (ใช้ครั้งเดียว)
  emailed_at      timestamptz,
  email_count     integer     NOT NULL DEFAULT 0,
  created_at      timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT planner_order_status_check CHECK (status IN ('NEW','BUILDING','READY','FAILED')),
  CONSTRAINT planner_order_theme_check CHECK (theme IN (1,2)),
  CONSTRAINT planner_order_sex_check CHECK (sex_at_birth IN ('male','female'))
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS uq_planner_order_token ON planner_order (token);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_planner_order_user_id ON planner_order (user_id);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_planner_order_queue ON planner_order (created_at) WHERE status IN ('NEW','BUILDING');
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS idx_planner_order_payment_ids ON planner_order USING gin (payment_ids);
