// features/v2-shop/valid-for.ts — how long a plan lasts, in words, from the package's own length (CIEL mumate-home-v3-001
// slice 30). The checkout used to write "1 ปี" for every plan, the monthly ones included. null = not a length we know,
// and the screen then says nothing rather than something wrong.
const UNIT: Record<string, string> = { D: 'วัน', M: 'เดือน', Y: 'ปี' }

export function validForLine(expire: unknown): string | null {
  const m = typeof expire === 'string' ? /^([1-9]\d*)([DMY])$/.exec(expire.trim()) : null
  return m ? `ใช้งานได้ ${m[1]} ${UNIT[m[2]]}นับจากวันที่ชำระเงิน` : null
}
