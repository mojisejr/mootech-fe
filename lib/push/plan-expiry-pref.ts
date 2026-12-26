// lib/push/plan-expiry-pref.ts — the consent kind that holds the "ใบเสร็จและการต่ออายุ" switch on the server.
// Client-safe constants only: the settings screen writes it through /api/consent, and lib/push/plan-expiry reads it.
export const PLAN_EXPIRY_KIND = 'plan_expiry_notice'
export const PLAN_EXPIRY_VERSION = '2026-12-26'
