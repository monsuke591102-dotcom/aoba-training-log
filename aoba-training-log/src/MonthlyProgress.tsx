import { useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import { fromLocalDate, monthDates } from './dates'
import type { LocalDate, TrainingData } from './model'
import { monthlyPractice } from './trainingDays'

const monthLabel = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long' })

export function MonthlyProgress({ data, today }: { data: TrainingData; today: LocalDate }) {
  const [selected, setSelected] = useState<LocalDate>()
  const current = monthDates(fromLocalDate(today)).start
  const shown = selected ?? current
  const month = fromLocalDate(shown)
  const { planned, actual, extra, rate } = monthlyPractice(data, shown, today)
  function changeMonth(offset: number) {
    const next = monthDates(month, offset).start
    setSelected(next === current ? undefined : next)
  }

  return <section className="status-strip monthly-progress" aria-labelledby="monthly-progress-title">
    <h2 id="monthly-progress-title">月間練習日数</h2>
    <div className="monthly-month">
      <button type="button" className="action" aria-label="月間進捗の前の月" onClick={() => changeMonth(-1)}>
        <ChevronLeft size={18} aria-hidden="true" />
      </button>
      <time dateTime={shown.slice(0, 7)} aria-live="polite">{monthLabel.format(month)}</time>
      <button type="button" className="action" aria-label="月間進捗の次の月" onClick={() => changeMonth(1)}>
        <ChevronRight size={18} aria-hidden="true" />
      </button>
    </div>
    <ul className="compact-list" aria-live="polite">
      <li>練習予定 <strong>{planned}日</strong></li>
      <li>実際の練習 <strong>{actual}日</strong></li>
      <li>予定外の練習 <strong>{extra}日</strong></li>
      <li>現時点の予定消化率 <strong>{rate === null ? '―' : rate + '%'}</strong></li>
    </ul>
  </section>
}
