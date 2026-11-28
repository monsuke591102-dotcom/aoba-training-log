import type { DayKind, LocalDate, TrainingData } from './model'

export function trainingDays(data: TrainingData) {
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
  return days
}

export function monthlyPractice(data: TrainingData, month: LocalDate, today: LocalDate) {
  let planned = 0
  let actual = 0
  let extra = 0
  let due = 0
  let completed = 0
  const isPractice = (kinds: Set<DayKind>) => kinds.has('自主練') || kinds.has('チーム練習')
  for (const [date, day] of trainingDays(data)) {
    if (date.slice(0, 7) !== month.slice(0, 7)) continue
    const scheduled = isPractice(day.plans)
    const practiced = date <= today && isPractice(day.actual)
    if (scheduled) planned++
    if (practiced) actual++
    if (practiced && !scheduled) extra++
    if (scheduled && (date < today || practiced)) {
      due++
      if (practiced) completed++
    }
  }
  return { planned, actual, extra, rate: due ? Math.round(100 * completed / due) : null }
}
