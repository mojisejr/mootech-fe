-- 0049 · renewal_offer_clock (the renewal pop-up, 7-day round)
-- HAND-AUTHORED per the DRIZZLE WORKFLOW CONTRACT (schema.ts header): reviewed, applied BY HAND on staging first, then
-- on production before the setting RENEWAL_OFFER_OPEN is set there (owner-gated). NEVER run blind / via drizzle push.
-- ADDITIVE ONLY: one new table, nothing existing is touched · idempotent (IF NOT EXISTS)
--
-- When one member was first shown the renewal offer for one ending package. The offer's short clock runs from
-- started_at, so closing and reopening the pop-up does not start it again. One row per member per package end:
-- package_expire_at is member_subscription.expire_at of the package that is about to end. No row = never shown.

CREATE TABLE IF NOT EXISTS renewal_offer_clock (
  user_id            text        NOT NULL,
  package_expire_at  date        NOT NULL,
  started_at         timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, package_expire_at)
);
