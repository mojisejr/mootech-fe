// features/v2-account/components/MyPlannersCard.tsx — "Planner ของฉัน" ในหน้าโปรไฟล์ (เอ็ม 2026-12-21)
// เฉพาะคนที่ซื้อแล้ว: โหลดเล่มซ้ำได้จากที่นี่โดยไม่ต้องหาอีเมล. ยังไม่เคยซื้อ → ไม่ขึ้นการ์ด.
import { myBookRow, type MyBook } from "@/lib/planner/my-books"

export function MyPlannersCard({ books }: { books: MyBook[] }) {
  if (books.length === 0) return null
  return (
    <section data-testid="account-my-planners" className="v3-shadow-card flex w-full flex-col overflow-hidden rounded-[24px] bg-white">
      <p className="px-4 pt-3.5 text-[14px] font-bold text-v3-navy">📒 Planner ของฉัน</p>
      {books.map((b) => {
        const r = myBookRow(b)
        return (
          // <a> ธรรมดา: ลิงก์โหลดเป็น API ที่ redirect ไปไฟล์ ไม่ใช่หน้าในแอป
          <a key={b.token} href={r.href} data-testid="account-planner" className="flex items-center gap-3 px-4 py-3.5">
            <span aria-hidden className="grid size-[38px] flex-none place-items-center rounded-[12px] bg-v3-sky-tint text-[18px]">{r.ready ? "⬇" : "⏳"}</span>
            <div className="flex min-w-0 flex-1 flex-col gap-0.5">
              <p className="truncate text-[14px] font-medium leading-5 text-v3-navy">{r.title}</p>
              <p className="text-[12px] leading-[18px] text-v3-text-body">{r.detail}</p>
            </div>
            <span className={r.ready
              ? "flex-none rounded-full bg-v3-sapphire px-3 py-1.5 text-[12px] font-bold text-v3-lime"
              : "flex-none rounded-full border border-v3-sapphire px-3 py-1.5 text-[12px] font-bold text-v3-sapphire"}>{r.action}</span>
          </a>
        )
      })}
    </section>
  )
}
