// features/v2-destiny/destiny-parts.ts — the parts of ดวงฉัน's design that the friend page shares (home v3 slice 36:
// Figma friends-02-detail uses the ดวงฉัน layout). Moved here unchanged from DestinyScreen.tsx so both pages read
// one copy. PURE.
import { GRADE_STEP_COLOR, type GradeStep } from "@/lib/v2/grade-scale"

// ป้ายตามดีไซน์ Figma: สกิลเรียกทรัพย์ (การเงิน) · สกิลสัมพันธ์ (เพื่อน) — แถวที่สองในดีไซน์
// อ่านได้ไม่คลีย์ ("ตัวกิ๊บ") จึงยังใช้ป้าย engine ของ career/learning (ดู docs/duang-chan-spec.md)
// ป้าย 4 ด้านตาม Figma hero (node 55349:3104–3153)
export const DOMAIN_TH: Record<string, string> = {
  wealth: "สกิลเรียกทรัพย์",
  career: "ตัวท็อป",
  friends: "สกิลอินฟลู",
  learning: "สกิลเรียนรู้",
}
// ไอคอน 4 ด้านจริงจาก Figma (svg export node 55349:3105/3130/3142/3154)
// career: node เดิมเป็นหัวใจ → ใช้ดาว (ตัวท็อป) ให้สื่อความหมายตรง
export const DOMAIN_ICON: Record<string, string> = {
  wealth: "/images/v2/destiny/icons/wealth.svg",
  career: "/images/v2/destiny/ic-star.png",
  friends: "/images/v2/destiny/icons/friends.svg",
  learning: "/images/v2/destiny/icons/learning.svg",
}
// อาชีพเด่นตามธาตุ day-master (五行職業) — derive per-chart (เปลี่ยนตามธาตุของแต่ละคน)
// TODO(engine): matchCareer จริงพิจารณา strength/month ด้วย; ตอนนี้ใช้ธาตุ day-master
export const ELEMENT_CAREERS: Record<string, string[]> = {
  wood: ["การศึกษา", "สิ่งทอ", "กระดาษ", "เฟอร์นิเจอร์", "เกษตร/ป่าไม้", "สุขภาพ", "สิ่งพิมพ์"],
  fire: ["พลังงาน", "ไฟฟ้า", "อาหาร", "ความงาม", "บันเทิง", "การตลาด", "โฆษณา"],
  earth: ["อสังหาฯ", "ก่อสร้าง", "เกษตร", "ประกันภัย", "เซรามิก", "ที่ปรึกษา", "เหมืองแร่"],
  metal: ["การเงิน", "โลหะ", "เทคโนโลยี", "ยานยนต์", "อัญมณี", "เครื่องมือแพทย์", "เครื่องจักร"],
  water: ["การค้า", "โลจิสติกส์", "ท่องเที่ยว", "สื่อสาร", "ประมง", "เครื่องดื่ม", "การเงินระหว่างประเทศ"],
}
// ธาตุไทย → key อังกฤษของ ELEMENT_CAREERS (engine career-finance คืนธาตุไทย เช่น "ไฟ")
export const EL_TH_TO_EN: Record<string, string> = { "ไม้": "wood", "ไฟ": "fire", "ดิน": "earth", "ทอง": "metal", "น้ำ": "water" }
// ลำดับแถว hero ตายตัวตาม Figma (เรียกทรัพย์ → ตัวท็อป → อินฟลู → เรียนรู้) ไม่ sort ตามคะแนน
export const DOMAIN_ORDER = ["wealth", "career", "friends", "learning"]
// หยิน/หยาง จากราศีวัน (甲乙丙丁戊己庚辛壬癸) — คู่ = หยิน
const YIN_STEMS = new Set(["乙", "丁", "己", "辛", "癸"])
export function polarityOf(dayMaster?: string): string {
  if (!dayMaster) return ""
  return YIN_STEMS.has(dayMaster[0]) ? "หยิน" : "หยาง"
}
// เกรดละเอียด 10 ขั้น ตามสเกลดีไซน์ Figma (lib/v2/grade-scale.ts GRADE_STEP_COLOR) — เดิม 4 ช่วงกว้างไป
// (ฟิว 2026-09-21: 15% เป็น C-, 63% เป็น C+ กว้างไป). ตอนนี้: 15%→D-, 63%→B-. สีพิลใช้ ink ของแต่ละขั้น
// (saturated), อักษรเข้มเฉพาะไลม์/เขียวอ่อนที่สว่าง (C+ #CDDC39, B- #8BC34A) ให้อ่านชัด.
export function gradeStyle(score: number): { grade: string; color: string; badgeText: string } {
  const s = Math.max(0, Math.min(100, score))
  const step: GradeStep =
    s >= 90 ? "A" : s >= 80 ? "B+" : s >= 70 ? "B" : s >= 60 ? "B-" :
    s >= 50 ? "C+" : s >= 45 ? "C" : s >= 40 ? "C-" : s >= 35 ? "D+" :
    s >= 25 ? "D" : "D-"
  const darkInk = step === "C+" || step === "B-"
  return { grade: step, color: GRADE_STEP_COLOR[step].ink, badgeText: darkInk ? "#374151" : "#ffffff" }
}
// มาสคอต 5 ธาตุจาก designer (Drive "ตัวละคร 5 ธาตุ", 256px พื้นโปร่ง) — manifest ใน duang-chan-spec.md
export const ELEMENT_MASCOT: Record<string, string> = {
  wood: "/images/v2/destiny/el-wood.png",
  fire: "/images/v2/destiny/el-fire.png",
  earth: "/images/v2/destiny/el-earth.png",
  metal: "/images/v2/destiny/el-metal.png",
  water: "/images/v2/destiny/el-water.png",
}

export const MASCOT_FALLBACK = "/images/v2/destiny/mascot-card@2x.png"

const CAUTION_NOISE = /ช่วงวัย|ยุคทอง|ยุคจร|พยากรณ์รายปี|เฝ้าระวัง อายุ|ปีปัจจุบัน|เกรด \d|พ\.ศ\.|ค\.ศ\.|→|อายุ \d/
/** engine ส่ง cautions มายาวมาก + มีก้อน "ช่วงวัยจร/พยากรณ์รายปี" หลุดมาปน + ติด markdown **bold** ดิบ ⇒ โชว์แค่ "สรุป":
 *  แตกเป็นข้อย่อย ตัด noise ตัดความยาว ไม่เกิน 4 ข้อ. ซินแสนุ้ย 2026-09-14 (รูป 7): "เอาแต่ความหมาย ไม่ต้องโชว์หัว"
 *  engine ประกอบเป็น "**ชื่อปะทะ** คำอธิบาย" (blockToParagraph) → ตัดหัวข้อ **...** นำหน้าออก เหลือเฉพาะคำอธิบาย */
export function summarizeCautions(fromEngine: readonly unknown[]): string[] {
  return fromEngine
    .flatMap((c) => (typeof c === "string" ? c.split(/\n{2,}|\s*·\s*/) : [])) // แตกทั้งย่อหน้า (\n\n) และ "·"
    .map((s) => s.replace(/^\s*\*\*[^*]+\*\*\s*/, "").replace(/\*\*/g, "").trim()) // ตัด **หัวข้อ** นำหน้า แล้วลบ ** ที่เหลือ
    .filter((s) => s.length > 0 && !CAUTION_NOISE.test(s) && !/^\(\d\)\s/.test(s) /* ป้ายเกรดวัยจร เช่น (0) เฝ้าระวัง หลุดมาจากการแตก · */)
    .map((s) => (s.length > 140 ? s.slice(0, 140).replace(/\s+\S*$/, "") + "…" : s))
    .slice(0, 4)
}
