import { fromLocalDate, localDate, monthDates, shiftDate } from './dates'
import { dailyRoutine } from './routines'
import type { DayKind, LocalDate, TrainingData } from './model'

export function trainingDays(data: TrainingData, month?: LocalDate) {
  const days = new Map<LocalDate, { plans: Set<DayKind>; actual: Set<DayKind> }>()
  function add(date: LocalDate, section: 'plans' | 'actual', kind: DayKind) {
    let day = days.get(date)
    if (!day) {
      day = { plans: new Set(), actual: new Set() }
      days.set(date, day)
    }
    day[section].add(kind)
  }
  for (const plan of data.plans) add(plan.date, 'plans', plan.kind)
  for (const record of data.records) add(record.date, 'actual', record.kind)
  for (const match of data.matches ?? []) add(match.date, 'actual', '試合')
  for (const rest of data.rests) add(rest.date, 'actual', '休養日')
  for (const row of data.routineCompletions ?? []) add(row.date, 'actual', '自主練')
  if (month) {
    const { start, end } = monthDates(fromLocalDate(month))
    const restDays = new Set(data.rests.map(row => row.date))
    for (let day = fromLocalDate(start); localDate(day) <= end; day = shiftDate(day, 1)) {
      const date = localDate(day)
      if (restDays.has(date) || days.get(date)?.plans.has('休養日')) {
        days.get(date)?.plans.delete('自主練')
        days.get(date)?.plans.delete('チーム練習')
        continue
      }
      const skipped = new Set(data.skippedMenus.filter(row => row.date === date).map(row => row.menuId))
      if (dailyRoutine(data, date).selected.some(item => !item.menuId || !skipped.has(item.menuId))) add(date, 'plans', '自主練')
      const explicit = data.plans.find(row => row.date === date && row.kind === '自主練')
      if (explicit?.kind === '自主練' && explicit.menuIds.length && explicit.menuIds.every(id => skipped.has(id)) &&
        !dailyRoutine(data, date).selected.some(item => !item.menuId || !skipped.has(item.menuId))) days.get(date)?.plans.delete('自主練')
    }
  }
  return days
}

export function monthlyPractice(data: TrainingData, month: LocalDate, today: LocalDate) {
  let planned = 0
  let actual = 0
  let extra = 0
  let due = 0
  let completed = 0
  const isPractice = (kinds: Set<DayKind>) => kinds.has('自主練') || kinds.has('チーム練習')
  for (const [date, day] of trainingDays(data, month)) {
    if (date.slice(0, 7) !== month.slice(0, 7)) continue
    const scheduled = isPractice(day.plans)
    const practiced = date <= today && isPractice(day.actual)
    if (scheduled) planned++
    if (practiced) actual++
    if (practiced && !scheduled) extra++
    const fulfilled = date <= today && [...day.plans].some(kind => kind !== '試合' && kind !== '休養日' && day.actual.has(kind))
    if (scheduled && (date < today || fulfilled)) {
      due++
      if (fulfilled) completed++
    }
  }
  return { planned, actual, extra, rate: due ? Math.round(100 * completed / due) : null }
}
