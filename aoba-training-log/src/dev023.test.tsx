import { renderToStaticMarkup } from 'react-dom/server'
import { expect, test } from 'vitest'
import { ActivityCalendar } from './ActivityCalendar'
import { fromLocalDate } from './dates'
import { calendarDateTone, japaneseHoliday } from './japaneseHolidays'

test('内閣府CSVの祝日、特例、休日、収録範囲を反映する', () => {
  expect(japaneseHoliday('1955-01-01')).toBe('元日')
  expect(japaneseHoliday('2026-03-20')).toBe('春分の日')
  expect(japaneseHoliday('2026-05-06')).toBe('休日')
  expect(japaneseHoliday('2026-09-22')).toBe('休日')
  expect(japaneseHoliday('2026-09-23')).toBe('秋分の日')
  expect(japaneseHoliday('2027-03-22')).toBe('休日')
  expect(japaneseHoliday('2021-08-09')).toBe('休日')
  expect(japaneseHoliday('2019-05-01')).toBe('休日（祝日扱い）')
  expect(japaneseHoliday('1954-01-01')).toBeUndefined()
  expect(japaneseHoliday('2028-01-01')).toBeUndefined()
})

test('日曜と土曜を区別し、土曜は祝日の赤を優先する', () => {
  expect(calendarDateTone(fromLocalDate('2027-01-02'))).toBe('blue')
  expect(calendarDateTone(fromLocalDate('2027-01-03'))).toBe('red')
  expect(calendarDateTone(fromLocalDate('2026-12-31'))).toBeUndefined()
  expect(calendarDateTone(fromLocalDate('2023-02-11'), japaneseHoliday('2023-02-11'))).toBe('red')
})

test('月間カレンダーは年またぎの祝日名と活動ラベルを併記する', () => {
  const activity = new Map([['2027-01-01' as const, { plans: new Set(['自主練' as const]), actual: new Set(['自主練' as const]) }]])
  const props = { month: fromLocalDate('2026-12-01'), today: '2026-12-31' as const,
    selected: '2027-01-01' as const, activity, onMonth: () => {}, onDate: () => {} }
  const schedule = renderToStaticMarkup(<ActivityCalendar {...props} skipped={new Set()} />)
  const records = renderToStaticMarkup(<ActivityCalendar {...props} />)
  expect(schedule).toContain('元日、予定・実績：自主練')
  expect(records).toContain('元日、実績：自主練')
  for (const markup of [schedule, records]) expect(markup).toContain('class="calendar-holiday-name" aria-live="polite">元日')
})
