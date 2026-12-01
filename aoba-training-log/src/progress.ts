import { completedPracticeWeek } from './trainingDays'
import { hasReflection } from './activities'
import { fromLocalDate, localDate, monthDates, shiftDate } from './dates'
import type { LocalDate, TrainingData } from './model'
import { dailyRoutine, plannedMenuIds } from './routines'
import { currentGoal, weekDates } from './training'

function dailyGoalEntries(data: TrainingData, date: LocalDate, today: LocalDate) {
  if (date > today || data.rests.some(row => row.date === date) ||
    data.plans.some(row => row.date === date && row.kind === '休養日')) return []
  const items = dailyRoutine(data, date, today).selected
  const ids = plannedMenuIds(data, date, today)
  const skipped = new Set(data.skippedMenus.filter(row => row.date === date).map(row => row.menuId))
  const records = data.records.filter(row => row.date === date && row.kind === '自主練')
  const entries = [...data.menus, ...(data.deletedMenus ?? [])].flatMap(menu => {
    if (!ids.has(menu.id) || skipped.has(menu.id)) return []
    const item = items.find(row => row.menuId === menu.id)
    const goal = item ? item.target : currentGoal(data.goals, 'daily-menu', date, menu.id)
    if (item?.recordUnit && goal && item.recordUnit !== goal.unit) return []
    const unit = goal?.unit ?? item?.recordUnit ?? menu.unit
    const matching = records.filter(row => row.menuId === menu.id && row.unit === unit)
    const amount = matching.reduce((sum, row) => sum + row.amount, 0)
    const target = goal?.amount ?? 1
    return [{ id: menu.id, name: menu.name, unit, amount, target,
      hasTarget: Boolean(goal?.amount), score: goal?.amount ? Math.min(amount / target, 1) : Number(matching.length > 0) }]
  })
  for (const item of items) {
    if (item.mode !== 'check') continue
    const amount = Number(data.routineCompletions?.some(row => row.date === date && row.itemId === item.id) ?? false)
    entries.push({ id: item.id, name: item.name, unit: '回', amount, target: 1, hasTarget: false, score: amount })
  }
  const order = new Map([...ids].map((id, index) => [id, index]))
  return entries.sort((a, b) => (order.get(a.id) ?? order.size) - (order.get(b.id) ?? order.size))
}

function achievementRate(entries: readonly { score: number }[]) {
  if (!entries.length) return null
  const average = entries.reduce((sum, entry) => sum + entry.score, 0) / entries.length
  return entries.every(entry => entry.score === 1) ? 100 : Math.min(99, Math.round(average * 100))
}

export function dailyStats(data: TrainingData, date: LocalDate, today = localDate(new Date())) {
  const entries = dailyGoalEntries(data, date, today)
  return { entries, rate: achievementRate(entries) }
}

// The caller supplies both inclusive boundaries. Keep each date's quantities
// separate so the period denominator and weighting can be decided independently.
export function goalEntriesInRange(data: TrainingData, start: LocalDate, end: LocalDate, today = localDate(new Date())) {
  const days = []
  const last = fromLocalDate(end)
  for (let day = fromLocalDate(start); day <= last; day = shiftDate(day, 1)) {
    const date = localDate(day)
    days.push({ date, entries: dailyGoalEntries(data, date, today) })
  }
  return days
}

export function periodAchievement(data: TrainingData, period: 'week' | 'month', today: LocalDate) {
  const reference = fromLocalDate(today)
  const start = period === 'week' ? weekDates(reference)[0] : monthDates(reference).start
  const entries = goalEntriesInRange(data, start, today, today).flatMap(day => day.entries)
  return { start, end: today, rate: achievementRate(entries) }
}

export function levelThreshold(level: number) {
  // Each next level adds 50 more points to the previous step.
  return 25 * (level - 1) * (level + 2)
}

export function levelProgress(points: number) {
  const level = Math.floor((Math.sqrt(9 + 4 * points / 25) - 1) / 2)
  return { level, remaining: levelThreshold(level + 1) - points, start: levelThreshold(level), end: levelThreshold(level + 1) }
}

export const practicePointsStart: LocalDate = '2026-12-07'

const badgeDefinitions = [
  { id: 'first', label: 'はじめの一歩', condition: '初めての練習記録' },
  { id: 'ten', label: '記録の達人', condition: '異なる10日分の練習記録' },
  { id: 'thirty', label: '継続の証', condition: '異なる30日分の練習記録' },
  { id: 'goal', label: '目標クリア', condition: '初めての週間ポイント獲得' },
  { id: 'reflection', label: '振り返り名人', condition: '初めての週次振り返り' },
  { id: 'rest', label: 'コンディション管理', condition: '初めての休養日記録' },
] as const

export function managementProgress(data: TrainingData, today: Date) {
  const todayKey = localDate(today)
  const days = new Map<LocalDate, string | undefined>()
  const weeks = new Map<LocalDate, { end: LocalDate; dates: LocalDate[] }>()
  for (const record of data.records) {
    if (record.date > todayKey) continue
    const first = days.get(record.date)
    if (first === undefined || record.createdAt < first) days.set(record.date, record.createdAt)
  }
  for (const row of data.routineCompletions ?? []) if (row.date <= todayKey && !days.has(row.date)) days.set(row.date, undefined)
  for (const date of [...days.keys()].sort()) {
    const [start, end] = weekDates(fromLocalDate(date))
    const week = weeks.get(start) ?? { end, dates: [] }
    week.dates.push(date)
    weeks.set(start, week)
  }
  const achievements: (string | undefined)[] = []
  let completedWeeks = 0
  for (const [start, week] of weeks) {
    if (start >= practicePointsStart) {
      if (completedPracticeWeek(data, start, week.end, todayKey)) completedWeeks++
      continue
    }
    const cutoff = week.end < todayKey ? week.end : todayKey
    const goal = currentGoal(data.goals, 'weekly', cutoff)
    if (goal?.days && week.dates.length >= goal.days) {
      const qualifying = week.dates.map(date => days.get(date))
      achievements.push(qualifying.some(value => value === undefined) ? undefined : [goal.changedAt, ...qualifying.sort().slice(0, goal.days)].sort().at(-1))
    }
  }
  const entries = data.reflections.filter(item => item.date <= todayKey && hasReflection(item))
  const daily = new Set(entries.filter(item => item.period === 'day').map(item => item.date))
  const weekly = entries.filter(item => item.period === 'week')
  const rests = data.rests.filter(item => item.date <= todayKey)
  const points = days.size * 10 + daily.size * 5 + new Set(weekly.map(item => item.date)).size * 20
    + (achievements.length + completedWeeks) * 30 + new Set(rests.map(item => item.date)).size * 5
  const recordDates = [...days.values()].sort()
  const hasUnknownRecordTime = recordDates.includes(undefined)
  const earned = [
    hasUnknownRecordTime ? undefined : recordDates[0], hasUnknownRecordTime ? undefined : recordDates[9],
    hasUnknownRecordTime ? undefined : recordDates[29], achievements.includes(undefined) ? undefined : achievements.sort()[0],
    weekly.map(item => item.createdAt ?? item.updatedAt).sort()[0], rests.map(item => item.createdAt).sort()[0],
  ]
  const badges = badgeDefinitions.map((badge, index) => ({ ...badge, earned: [days.size >= 1, days.size >= 10, days.size >= 30, achievements.length + completedWeeks > 0, weekly.length > 0, rests.length > 0][index], earnedAt: earned[index] }))
  return { points, ...levelProgress(points), badges }
}




