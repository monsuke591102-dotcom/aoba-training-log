import { fromLocalDate, localDate, monthDates, shiftDate } from './dates'
import { weekDates } from './training'
import { dailyRoutine } from './routines'
import type { DayKind, LocalDate, TrainingData } from './model'

export function trainingDays(data: TrainingData, month?: LocalDate, range?: { start: LocalDate; end: LocalDate }, today = localDate(new Date())) {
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
  if (range || month) {
    const { start, end } = range ?? monthDates(fromLocalDate(month!))
    const restDays = new Set(data.rests.map(row => row.date))
    for (let day = fromLocalDate(start); localDate(day) <= end; day = shiftDate(day, 1)) {
      const date = localDate(day)
      if (restDays.has(date) || days.get(date)?.plans.has('休養日')) {
        days.get(date)?.plans.delete('自主練')
        days.get(date)?.plans.delete('チーム練習')
        continue
      }
      const skipped = new Set(data.skippedMenus.filter(row => row.date === date).map(row => row.menuId))
      const routine = dailyRoutine(data, date, today).selected.some(item => !item.menuId || !skipped.has(item.menuId))
      if (routine) add(date, 'plans', '自主練')
      const explicit = data.plans.find(row => row.date === date && row.kind === '自主練')
      if (explicit?.kind === '自主練' && explicit.menuIds.length && explicit.menuIds.every(id => skipped.has(id)) &&
        !routine) days.get(date)?.plans.delete('自主練')
    }
  }
  return days
}

export function monthlyPractice(data: TrainingData, month: LocalDate, today: LocalDate) {
  return practiceInRange(data, monthDates(fromLocalDate(month)), today)
}

export function weeklyPractice(data: TrainingData, date: LocalDate, today: LocalDate) {
  const [start, end] = weekDates(fromLocalDate(date))
  return practiceInRange(data, { start, end }, today)
}

function practiceInRange(data: TrainingData, range: { start: LocalDate; end: LocalDate }, today: LocalDate) {
  let planned = 0
  let actual = 0
  let extra = 0
  let due = 0
  let completed = 0
  const isPractice = (kinds: Set<DayKind>) => kinds.has('自主練') || kinds.has('チーム練習')
  for (const [date, day] of trainingDays(data, undefined, range, today)) {
    if (date < range.start || date > range.end) continue
    const scheduled = isPractice(day.plans)
    const practiced = date <= today && isPractice(day.actual)
    if (scheduled) planned++
    if (practiced) actual++
    if (practiced && !scheduled) extra++
    const fulfilled = date <= today && matchingPractice(day.plans, day.actual)
    if (scheduled && (date < today || fulfilled)) {
      due++
      if (fulfilled) completed++
    }
  }
  return { planned, actual, extra, completed, due, rate: due ? Math.round(100 * completed / due) : null }
}

export function completedPracticeWeek(data: TrainingData, start: LocalDate, end: LocalDate, today: LocalDate) {
  if (end >= today) return false
  const planned = [...trainingDays(data, undefined, { start, end }, today)].filter(([date, day]) =>
    date >= start && date <= end && (day.plans.has('自主練') || day.plans.has('チーム練習')))
  return planned.length > 0 && planned.every(([, day]) => matchingPractice(day.plans, day.actual))
}

function matchingPractice(plans: Set<DayKind>, actual: Set<DayKind>) {
  return (plans.has('自主練') && actual.has('自主練')) || (plans.has('チーム練習') && actual.has('チーム練習'))
}
