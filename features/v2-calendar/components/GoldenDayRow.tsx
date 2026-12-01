// features/v2-calendar/components/GoldenDayRow.tsx — FOMO 05 on the calendar month (Figma fomo-05, plan slice 9).
// Figma fomo-row: lime ground #F6FFC4, a #D6F05A hairline, an 8 px #789600 dot, 13 px medium #16202D text, and a
// #16202D pill with lime 11 px bold "ตั้งเตือน". Paid members only; the page decides that and passes the day.
// The pill opens that day's reminder sheet (the member picks the ยาม and where it rings, and saving registers the
// device for push, #298); the rest of the row opens the day.
import Link from 'next/link'

import { GOLDEN_DAY_PILL, goldenDayText, nextGoldenDay, type GoldenDay } from '../golden-day'
import { useReminders } from '../hooks/useReminders'
import type { CalendarDay } from '../types'

export function GoldenDayRow({ golden }: { golden: GoldenDay }) {
  return (
    <div data-testid="calendar-golden-day" className="flex items-center gap-2 rounded-[14px] border border-[#D6F05A] bg-[#F6FFC4] px-3 py-2.5 font-ibm">
      <Link href={`/v2/calendar/${golden.date}`} data-testid="calendar-golden-day-open" className="flex min-w-0 flex-1 items-center gap-2">
        <span aria-hidden className="size-2 shrink-0 rounded-full bg-[#789600]" />
        <span className="min-w-0 flex-1 text-[13px] font-medium text-[#16202D]">{goldenDayText(golden.inDays)}</span>
      </Link>
      <Link
        href={`/v2/calendar/${golden.date}?remind=1`}
        data-testid="calendar-golden-day-remind"
        className="shrink-0 whitespace-nowrap rounded-full bg-[#16202D] px-2 py-[3px] text-[11px] font-bold text-v3-lime"
      >
        {GOLDEN_DAY_PILL}
      </Link>
    </div>
  )
}

/** Reads the member's reminders and shows the row for the nearest golden day without one. Mount it only for paid
 *  members: the reminder list answers 403 to anyone else. Until the list lands, or if it fails, nothing shows, so
 *  the row never offers a day that already has a reminder. */
export function GoldenDayFomo({ days, todayISO }: { days: CalendarDay[]; todayISO: string | null }) {
  const reminders = useReminders()
  if (reminders.loading || reminders.error) return null
  const golden = nextGoldenDay(days, todayISO, reminders.hasReminderFor)
  return golden ? <GoldenDayRow golden={golden} /> : null
}

export default GoldenDayRow
