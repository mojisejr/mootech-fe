-- 0044 · home_favourite — ฟีเจอร์โปรดของฉันบนหน้าแรก จำไว้กับบัญชี (CIEL mumate-home-v3-001 slice 14, 2026-12-02)
-- HAND-AUTHORED per the DRIZZLE WORKFLOW CONTRACT (schema.ts header): reviewed, applied BY HAND on staging first,
-- then production only as part of the home v3 release (slice 13, owner-gated). NEVER run blind / via drizzle push.
-- ADDITIVE ONLY: one new table, nothing existing is touched · idempotent (IF NOT EXISTS)
--
-- หน้าที่: 1 แถวต่อสมาชิก = รายการ key ที่ปักไว้ ตามลำดับช่อง (สูงสุด 4, ตรวจกับ FAVOURITE_CATALOG ก่อนเขียน).
-- ไม่มีแถว = ยังไม่เคยบันทึกบนบัญชี → หน้าแรกย้ายที่ปักไว้ในเครื่องขึ้นมาให้ครั้งแรก (features/v2-home/hooks/useFavourites)

CREATE TABLE IF NOT EXISTS home_favourite (
  user_id     varchar(36) PRIMARY KEY,
  keys        jsonb       NOT NULL DEFAULT '[]'::jsonb,
  updated_at  timestamptz NOT NULL DEFAULT now()
);
