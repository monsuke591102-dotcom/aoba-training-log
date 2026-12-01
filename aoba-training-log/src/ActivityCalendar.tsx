import { ChevronLeft, ChevronRight, Dumbbell, Flag, Moon, Users } from 'lucide-react'
import { fromLocalDate, monthGrid } from './dates'
import { calendarDateTone, japaneseHoliday } from './japaneseHolidays'
import type { DayKind, LocalDate } from './model'

const icons = { 自主練: Dumbbell, チーム練習: Users, 試合: Flag, 休養日: Moon }
const colors = { 自主練: 'solo', チーム練習: 'team', 試合: 'game', 休養日: 'rest' }
const kinds = ['自主練', 'チーム練習', '試合', '休養日'] as const
const monthLabel = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long' })
const dateLabel = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' })

export function ActivityIcon({ kind }: { kind: DayKind }) {
  const Icon = icons[kind]
  return <Icon size={15} aria-hidden="true" className={'activity-icon ' + colors[kind]} />
}

export function ActivityCalendar({ month, today, selected, activity, skipped, onMonth, onDate, busy }: {
  month: Date; today: LocalDate; selected: LocalDate
  activity: Map<LocalDate, { plans: Set<DayKind>; actual: Set<DayKind> }>
  skipped?: Set<LocalDate>; onMonth: (offset: number) => void; onDate: (date: LocalDate) => void; busy?: boolean
}) {
  const selectedHoliday = japaneseHoliday(selected)
  return <>
    <div className="month-toolbar">
      <button className="action" aria-label="前の月" disabled={busy} onClick={() => onMonth(-1)}><ChevronLeft size={20} /></button>
      <h2 aria-live="polite">{monthLabel.format(month)}</h2>
      <button className="action" aria-label="次の月" disabled={busy} onClick={() => onMonth(1)}><ChevronRight size={20} /></button>
    </div>
    <div className="calendar-grid">
      {[...'日月火水木金土'].map((day, index) => <span className="calendar-weekday" data-weekday={index} key={day}>{day}</span>)}
      {monthGrid(month).map(date => {
        const day = fromLocalDate(date)
        const holiday = japaneseHoliday(date)
        const entry = activity.get(date)
        const markers = kinds.flatMap(kind => {
          const planned = !!skipped && entry?.plans.has(kind)
          const actual = entry?.actual.has(kind)
          return planned || actual ? [{ kind, planned, actual }] : []
        })
        const skippedDay = skipped?.has(date)
        return <button type="button" key={date} className={'calendar-day' + (day.getMonth() !== month.getMonth() ? ' outside' : '')}
          data-weekday={day.getDay()} aria-current={date === today ? 'date' : undefined} aria-pressed={date === selected} disabled={busy}
          aria-label={[dateLabel.format(day), ...(holiday ? [holiday] : []), ...markers.map(({kind, planned, actual}) =>
            (planned ? actual ? '予定・実績：' : '予定：' : '実績：') + kind), ...(skippedDay ? ['見送りあり'] : [])].join('、')}
          onClick={() => onDate(date)}>
          <span className="calendar-number" data-date-tone={calendarDateTone(day, holiday)}>{day.getDate()}</span>
          <span className="calendar-markers" aria-hidden="true">{markers.map(({kind, planned, actual}) =>
            <span key={kind} className={planned && !actual ? 'scheduled-icon' : undefined}>
              <ActivityIcon kind={kind} />{skipped && kind !== '休養日' && <small>{planned ? actual ? '✓' : '予' : '実'}</small>}
            </span>)}{skippedDay && <span className="skip-marker">−</span>}</span>
        </button>
      })}
    </div>
    {selectedHoliday && <p className="calendar-holiday-name" aria-live="polite">{selectedHoliday}</p>}
    {skipped && <p className="hint calendar-key">予 予定 ／ ✓ 予定した活動の記録あり ／ 実 予定外の実績 ／ − 見送り</p>}
    <ul className="calendar-legend">{kinds.map(kind => <li key={kind}><ActivityIcon kind={kind} />{kind}</li>)}</ul>
  </>
}
