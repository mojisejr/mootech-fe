// ปก MU MY PLAN 2027 พร้อมชื่อลูกค้า — ตำแหน่งช่องชื่อเท่ากับ .cname ในหน้าขายของ gafiw
import { PLANNER_THEMES, type PlannerTheme } from '@/lib/planner/config'

export function Cover({ theme, name }: { theme: PlannerTheme; name: string }) {
  return (
    <div className="relative w-full overflow-hidden rounded-[14px] bg-white" style={{ containerType: 'inline-size' }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={PLANNER_THEMES[theme].cover} width={1000} height={703} alt={`ปก MU MY PLAN 2027 ${PLANNER_THEMES[theme].name}`} className="block h-auto w-full" />
      <span className="absolute flex items-center justify-center overflow-hidden whitespace-nowrap font-bold leading-none text-[#15142a]" style={{ left: '31%', width: '38%', top: '87.2%', height: '6.8%', fontSize: '3.1cqw' }}>
        {name.trim() || 'ชื่อของคุณ'}
      </span>
    </div>
  )
}
