// features/v2-home/hooks/useWeekStrip.ts — data for home's seven-day strip (Home v3 slice 5).
//
// useWeekStrip: the seven days' grades, from the calendar's month route (one read per month the window
//   covers — two at a month end), in parallel. Undefined while loading; on any failure the days still come
//   back with their numbers and no grade, so the strip draws neutral dots instead of disappearing.
// useDayFortune: one day's card, from the calendar's day route, only for a day other than today (today is
//   home-fortune's). Answers are remembered per page load, so tapping back and forth asks once per day.
//
// Both send the same `person` home-fortune sends; the routes resolve the member from the session and
// apply the calendar's gates, so home receives exactly what the calendar would give this member.
import { useEffect, useRef, useState } from 'react'
import type { FeCalcInput } from '@/lib/bazi-bridge/input'
import type { CalendarDay } from '@/lib/v2-calendar/month'
import { fetchCalendarMonth } from '@/features/v2-calendar/hooks/fetch-month'
import { fetchDayDetail } from '@/features/v2-calendar/hooks/fetch-day-detail'
import { buildWeek, dayDetailToCard, monthsOf, weekDates, type DayCard, type WeekDay } from '../fortune-week'

const weekMemo = new Map<string, WeekDay[]>()
const dayMemo = new Map<string, DayCard | null>()

/** test seam */
export function resetWeekMemo() {
  weekMemo.clear()
  dayMemo.clear()
}

const personKey = (p: FeCalcInput | null | undefined) => (p ? JSON.stringify(p) : '')

export function useWeekStrip(person: FeCalcInput | null | undefined, today: string): WeekDay[] | undefined {
  const key = `${personKey(person)}|${today}`
  const [week, setWeek] = useState<WeekDay[] | undefined>(() => weekMemo.get(key))
  // the caller builds `person` afresh on each render; the effect keys on its CONTENT (key), never its identity
  const personRef = useRef(person)
  personRef.current = person
  useEffect(() => {
    const person = personRef.current
    const dates = weekDates(today)
    if (!person || dates.length === 0) {
      setWeek(undefined)
      return
    }
    const hit = weekMemo.get(key)
    if (hit) {
      setWeek(hit)
      return
    }
    let alive = true
    const ac = new AbortController()
    setWeek(undefined)
    Promise.all(monthsOf(dates).map((m) => fetchCalendarMonth(person, m.year, m.month, ac.signal)))
      .then((months) => {
        const days: CalendarDay[] = months.flatMap((m) => (m.allowed ? m.days : []))
        const next = buildWeek(dates, days)
        // remember only a complete, non-degraded answer; a failure is asked again on the next visit
        if (months.every((m) => m.allowed && !m.degraded)) weekMemo.set(key, next)
        if (alive) setWeek(next)
      })
      .catch(() => {
        if (alive) setWeek(buildWeek(dates, []))
      })
    return () => {
      alive = false
      ac.abort()
    }
  }, [key, today])
  return week
}

export type DayFortuneState = { card: DayCard | null; loading: boolean }
type Held = DayFortuneState & { key: string }

export function useDayFortune(person: FeCalcInput | null | undefined, date: string, enabled: boolean): DayFortuneState {
  const key = `${personKey(person)}|${date}`
  const [held, setHeld] = useState<Held>({ key: '', card: null, loading: false })
  const personRef = useRef(person)
  personRef.current = person
  useEffect(() => {
    const person = personRef.current
    if (!enabled || !person || !date || dayMemo.has(key)) return
    let alive = true
    const ac = new AbortController()
    fetchDayDetail(person, date, ac.signal).then((r) => {
      const card = dayDetailToCard(r.detail)
      if (card) dayMemo.set(key, card)
      if (alive) setHeld({ key, card, loading: false })
    })
    return () => {
      alive = false
      ac.abort()
    }
  }, [key, date, enabled])
  // derived in render, never one render late: a day just tapped reads as loading on the very render that
  // selected it, so the caller cannot mistake "not asked yet" for "failed"
  if (!enabled || !person || !date) return { card: null, loading: false }
  if (dayMemo.has(key)) return { card: dayMemo.get(key) ?? null, loading: false }
  if (held.key === key) return { card: held.card, loading: false }
  return { card: null, loading: true }
}
