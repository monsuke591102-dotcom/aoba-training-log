import holidays from './japaneseHolidays.json'
import type { LocalDate } from './model'

const names: Readonly<Record<string, string | undefined>> = holidays

export function japaneseHoliday(date: LocalDate) {
  return Object.hasOwn(names, date) ? names[date] : undefined
}

export function calendarDateTone(date: Date, holiday?: string) {
  if (holiday || date.getDay() === 0) return 'red'
  if (date.getDay() === 6) return 'blue'
}
