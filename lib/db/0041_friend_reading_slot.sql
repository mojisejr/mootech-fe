-- 0041 — friend_reading_slot: เพื่อนที่สมาชิก "เปิดดูดวงแล้ว" (ประชุม 24 พ.ย. 2569 ข้อ 2 · home v3 slice 20)
-- กติกาเจ้าของ 2026-12-02: 30 QI ครั้งเดียวต่อเพื่อน 1 คน แล้วดูซ้ำได้ฟรี · สิทธิ์ฟรี Free 0 / Plus 3 / Pro 10 คน
--   · เพื่อนที่ชวนกันเข้าแอปดูกันฟรีและไม่มีแถว (ไม่นับสิทธิ์)
--   user_id   = เจ้าของรายชื่อ ("user"(user_id) เส้นเดียวกับ member_with_friend.user_id / promo_share_*)
--   friend_id = member_with_friend.id ของเพื่อนคนนั้น (pk ร่วม = เปิดได้ครั้งเดียว ไม่มีทางหักซ้ำ)
--   basis     = 'included' (สิทธิ์ฟรีของแพ็กเกจ — นับสิทธิ์จากแถวชนิดนี้) | 'qi' (จ่าย QI)
--   qi        = ชีที่หักจริง (แถว 'qi' ที่ยังเป็น 0 = จองไว้ระหว่างหัก — หักไม่สำเร็จ route ลบทิ้ง)
-- ADDITIVE ONLY · idempotent (IF NOT EXISTS) ตาม house style · ไม่มี db:apply ใน FE
-- 0041 ฉบับแรก (สล็อต Pro ล้วน ไม่มี basis/qi) ยังไม่เคยรันที่ไหน — ALTER ด้านล่างเผื่อเครื่องที่รันฉบับนั้นไปแล้ว
-- ต้องรันก่อนเปิดสวิตช์ FRIEND_READING_ENABLED: ถ้าตารางยังไม่มี route ตอบ 503 (ไม่หักชี)

CREATE TABLE IF NOT EXISTS friend_reading_slot (
  user_id    text        NOT NULL REFERENCES "user"(user_id),
  friend_id  varchar(36) NOT NULL,
  basis      text        NOT NULL DEFAULT 'included' CHECK (basis IN ('included', 'qi')),
  qi         integer     NOT NULL DEFAULT 0 CHECK (qi >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, friend_id)
);

ALTER TABLE friend_reading_slot ADD COLUMN IF NOT EXISTS basis text NOT NULL DEFAULT 'included' CHECK (basis IN ('included', 'qi'));
ALTER TABLE friend_reading_slot ADD COLUMN IF NOT EXISTS qi integer NOT NULL DEFAULT 0 CHECK (qi >= 0);
