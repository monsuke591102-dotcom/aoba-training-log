import { useState, type ReactNode } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { fromLocalDate, localDate, monthDates, shiftDate } from './dates'
import type { LocalDate, TrainingData } from './model'
import { weekDates } from './training'
import { monthlyPractice, weeklyPractice } from './trainingDays'

const dayLabel = new Intl.DateTimeFormat('ja-JP', { month: 'numeric', day: 'numeric' })
const monthLabel = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long' })

export function MonthlyProgress({ data, today, children }: { data: TrainingData; today: LocalDate; children?: ReactNode }) {
  const [period, setPeriod] = useState<'week' | 'month'>('week')
  const [selected, setSelected] = useState<LocalDate>()
  const shown = selected ?? today
  const date = fromLocalDate(shown)
  const [start, end] = weekDates(date)
  const { planned, actual, extra, completed, due, rate } = period === 'week'
    ? weeklyPractice(data, shown, today) : monthlyPractice(data, shown, today)
  function move(offset: number) {
    setSelected(period === 'week' ? localDate(shiftDate(date, 7 * offset)) : monthDates(date, offset).start)
  }

  return <section className="status-strip monthly-progress" aria-labelledby="practice-progress-title">
    <h2 id="practice-progress-title">練習実施状況</h2>
    <div className="practice-period-toggle" role="group" aria-label="集計期間">
      <button className="action" type="button" aria-pressed={period === 'week'} onClick={() => setPeriod('week')}>週間</button>
      <button className="action" type="button" aria-pressed={period === 'month'} onClick={() => setPeriod('month')}>月間</button>
    </div>
    <div className="monthly-month">
      <button type="button" className="action" aria-label="前の期間" onClick={() => move(-1)}><ChevronLeft size={18} aria-hidden="true" /></button>
      <span aria-live="polite">{period === 'week' ? dayLabel.format(fromLocalDate(start)) + '〜' + dayLabel.format(fromLocalDate(end)) : monthLabel.format(date)}</span>
      <button type="button" className="action" aria-label="次の期間" onClick={() => move(1)}><ChevronRight size={18} aria-hidden="true" /></button>
    </div>
    <div aria-live="polite">
      <dl className="practice-days">
        <div><dt>練習予定</dt><dd><strong>{planned}</strong> 日</dd></div>
        <div><dt>練習実績</dt><dd><strong>{actual}</strong> 日</dd></div>
        <div><dt>予定外</dt><dd><strong>{extra}</strong> 日</dd></div>
      </dl>
      <div className="practice-rate">
        <div><span>現時点の予定消化率</span><strong>{rate === null ? '—' : rate + '%'}</strong></div>
        {rate === null
          ? <div className="meter practice-rate-empty" aria-hidden="true" />
          : <progress className="meter" aria-label="現時点の予定消化率" value={rate} max={100} />}
        <p className="hint">{due ? `予定どおり実施 ${completed}日 / 対象 ${due}日` : '現時点の対象予定は0日'}</p>
      </div>
    </div>
    {children}
  </section>
}
