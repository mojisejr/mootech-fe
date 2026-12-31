-- 0050 · member_first_source + member_app_open (the business team's customer table on bdash)
-- HAND-AUTHORED per the DRIZZLE WORKFLOW CONTRACT (schema.ts header): reviewed, applied BY HAND on staging first, then
-- on production (owner-gated). NEVER run blind / via drizzle push.
-- ADDITIVE ONLY: two new tables, nothing existing is touched · idempotent (IF NOT EXISTS)
--
-- Nothing writes here until MEMBER_TRACE_OPEN is set (lib/release/parts), and bdash (bazi-sft-dataset) reads both only
-- when they exist.
--   member_first_source  where a member came from, written once when they sign up: the utm tags of the first link, or
--                        the site that sent them. No row = not known.
--   member_app_open      one row per member per Bangkok day the app was opened.

CREATE TABLE IF NOT EXISTS member_first_source (
  user_id     text        PRIMARY KEY,
  source      text,
  medium      text,
  campaign    text,
  referrer    text,
  created_at  timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS member_app_open (
  user_id  text NOT NULL,
  day      date NOT NULL,
  PRIMARY KEY (user_id, day)
);
