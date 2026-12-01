import { useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { fromLocalDate, localDate, monthDates, shiftDate } from './dates'
import type { LocalDate, TrainingData } from './model'
import { weekDates } from './training'
import { monthlyPractice, weeklyPractice } from './trainingDays'

const monthLabel = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long' })

export function MonthlyProgress({ data, today, children }: { data: TrainingData; today: LocalDate; children?: ReactNode }) {
  const [period, setPeriod] = useState<'week' | 'month'>('week')
  const [selected, setSelected] = useState<LocalDate>()
  const shown = selected ?? today
  const date = fromLocalDate(shown)
  const [start, end] = weekDates(date)
  const { planned, actual, extra, rate } = period === 'week'
    ? weeklyPractice(data, shown, today) : monthlyPractice(data, shown, today)
  function move(offset: number) {
    setSelected(period === 'week' ? localDate(shiftDate(date, 7 * offset)) : monthDates(date, offset).start)
  }

  return <section className="status-strip monthly-progress" aria-labelledby="practice-progress-title">
    <h2 id="practice-progress-title">練習実施状況</h2>
    <div className="form-actions" role="group" aria-label="集計期間">
      <button className="action" type="button" aria-pressed={period === 'week'} onClick={() => setPeriod('week')}>週間</button>
      <button className="action" type="button" aria-pressed={period === 'month'} onClick={() => setPeriod('month')}>月間</button>
    </div>
    <div className="monthly-month">
      <button type="button" className="action" aria-label="前の期間" onClick={() => move(-1)}><ChevronLeft size={18} aria-hidden="true" /></button>
      <span aria-live="polite">{period === 'week' ? start + ' 〜 ' + end : monthLabel.format(date)}</span>
      <button type="button" className="action" aria-label="次の期間" onClick={() => move(1)}><ChevronRight size={18} aria-hidden="true" /></button>
    </div>
    <ul className="compact-list" aria-live="polite">
      <li>練習予定 <strong>{planned}日</strong></li>
      <li>実際の練習 <strong>{actual}日</strong></li>
      <li>予定外の練習 <strong>{extra}日</strong></li>
      <li>現時点の予定消化率 <strong>{rate === null ? '―' : rate + '%'}</strong></li>
    </ul>
    {children}
  </section>
}
