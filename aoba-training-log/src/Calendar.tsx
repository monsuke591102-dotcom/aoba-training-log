import { CalendarDays } from 'lucide-react'
import { PlanMenuStatus } from './PlanMenuStatus'
import { ScreenTitle } from './ScreenTitle'
import { useId, useRef, useState, type FormEvent } from 'react'
import { Check, ChevronLeft, ChevronRight, Dumbbell, Flag, Moon, Users } from 'lucide-react'
import { deletePlan, savePlan, setRest } from './activities'
import { fromLocalDate, localDate, monthGrid } from './dates'
import type { DayKind, LocalDate, Plan, TrainingData, TrainingKind } from './model'
import { errorMessage, type Commit } from './Records'
import { trainingDays } from './trainingDays'
import { QuickRecords } from './QuickRecords'
import { trainingKinds } from './training'
import { isMenuDeleted, isMenuHidden, plannedMenuIds, routineCompletionsForDate } from './routines'

const activityIcons = { 自主練: Dumbbell, チーム練習: Users, 試合: Flag, 休養日: Moon }
const activityClasses = { 自主練: 'solo', チーム練習: 'team', 試合: 'game', 休養日: 'rest' }
const kinds: DayKind[] = [...trainingKinds, '休養日']
const months = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long' })
const longDate = new Intl.DateTimeFormat('ja-JP', { year: 'numeric', month: 'long', day: 'numeric', weekday: 'short' })

export function ActivityIcon({ kind }: { kind: DayKind }) {
  const Icon = activityIcons[kind]
  return <Icon size={15} aria-hidden="true" className={'activity-icon ' + activityClasses[kind]} />
}

function PlanEditor({ data, date, existing, commit, close }: {
  data: TrainingData; date: LocalDate; existing?: Plan; commit: Commit; close: () => void
}) {
  const [kind, setKind] = useState<DayKind>(existing?.kind ?? '自主練')
  const [original] = useState(existing)
  const [menuIds, setMenuIds] = useState(existing && existing.kind !== '休養日' ? existing.menuIds : [])
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const kindName = useId()
  const isPast = date < localDate(new Date())
  const candidates = [
    ...data.menus.filter(menu => menu.enabled || (isPast && menuIds.includes(menu.id))),
    ...(isPast ? (data.deletedMenus ?? []).filter(menu => menuIds.includes(menu.id)) : []),
  ]

  async function submit(event: FormEvent) {
    event.preventDefault()
    setBusy(true)
    setError('')
    try {
      await commit(data => savePlan(data, kind === '休養日' ? { date, kind } : { date, kind, menuIds }, { expected: original }))
      close()
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <form className="editor" onSubmit={submit}>
      <fieldset className="fields" disabled={busy}>
        <fieldset className="plan-kind-field calendar-plan-kinds">
          <legend>予定の種類</legend>
          <div className="plan-kind-grid">
            {kinds.map(value => <label className="plan-choice" key={value}>
              <input type="radio" name={kindName} value={value} checked={kind === value}
                onChange={() => setKind(value)} />
              <span className="plan-choice-face">
                <ActivityIcon kind={value} />
                <span>{value}</span>
                <Check size={16} className="calendar-plan-check" aria-hidden="true" />
              </span>
            </label>)}
          </div>
        </fieldset>
        {kind !== '休養日' && <fieldset className="plan-menus">
          <legend>予定メニュー（任意）</legend>
          {candidates.map(menu =>
            <label className="checkbox" key={menu.id}>
              <input type="checkbox" checked={menuIds.includes(menu.id)} onChange={event =>
                setMenuIds(event.target.checked ? [...menuIds, menu.id] : menuIds.filter(id => id !== menu.id))} />
              {menu.name}
            </label>,
          )}
        </fieldset>}
        <div className="form-actions">
          <button className="action filled" type="submit">予定を保存</button>
          <button className="action" type="button" onClick={close}>キャンセル</button>
        </div>
      </fieldset>
      {error && <p className="error" role="alert">{error}</p>}
    </form>
  )
}

export function Calendar({ data, commit, onRecord, onReflection, initialDate, onDraft }: {
  data: TrainingData
  commit: Commit
  initialDate: LocalDate
  onRecord: (date: LocalDate, kind?: TrainingKind, id?: string) => void
  onReflection: (date: LocalDate) => void
  onDraft?: (pending: boolean) => void
}) {
  const draftPending = useRef(false)
  const [selected, select] = useState(initialDate)
  const [month, setMonth] = useState(() => fromLocalDate(initialDate))
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const today = localDate(new Date())
  const plan = data.plans.find(item => item.date === selected)
  const records = data.records.filter(item => item.date === selected)
  const additionalMatches = (data.matches ?? []).filter(match => match.date === selected && !records.some(record => record.id === match.recordId))
  const completions = routineCompletionsForDate(data, selected)
  const rest = data.rests.some(item => item.date === selected)
  const skips = data.skippedMenus.filter(item => item.date === selected)
  const visibleMenu = (id: string) => !isMenuDeleted(data, selected, id) && (selected < today || !isMenuHidden(data.menus, id))
  const plannedIds = plan && plan.kind !== '休養日' ? plan.menuIds.filter(visibleMenu) : []
  const visibleSkips = skips.filter(item => visibleMenu(item.menuId))
  const routineIds = plan?.kind === '休養日' || rest ? [] : [...plannedMenuIds(data, selected, today)]
    .filter(id => !plannedIds.includes(id))
  const menus = [...data.menus, ...(data.deletedMenus ?? [])]
  const routineMenus = routineIds.flatMap(id => {
    const menu = menus.find(item => item.id === id)
    return menu && !visibleSkips.some(skip => skip.menuId === id) ? [menu] : []
  })
  const skippedDates = new Set(data.skippedMenus.map(item => item.date))
  const activity = trainingDays(data)

  function choose(date: LocalDate) {
    if (date !== selected && draftPending.current && !window.confirm('クイック記録の未保存の入力を破棄しますか？')) return
    if (date !== selected) { draftPending.current = false; onDraft?.(false) }
    select(date)
    setMonth(fromLocalDate(date))
    setEditing(false)
    setError('')
  }

  async function change(action: Parameters<Commit>[0]) {
    setBusy(true)
    setError('')
    try {
      await commit(action)
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      setBusy(false)
    }
  }

  return (
    <>
      <ScreenTitle title="練習カレンダー" icon={CalendarDays} />
      <section className="card">
        <div className="month-toolbar">
          <button className="action" aria-label="前の月" disabled={busy} onClick={() => choose(localDate(new Date(month.getFullYear(), month.getMonth() - 1, 1)))}><ChevronLeft size={20} /></button>
          <h2 aria-live="polite">{months.format(month)}</h2>
          <button className="action" aria-label="次の月" disabled={busy} onClick={() => choose(localDate(new Date(month.getFullYear(), month.getMonth() + 1, 1)))}><ChevronRight size={20} /></button>
        </div>
        <div className="calendar-grid">
          {'月火水木金土日'.split('').map(day => <span className="calendar-weekday" key={day}>{day}</span>)}
          {monthGrid(month).map(date => {
            const day = fromLocalDate(date)
            const activityDay = activity.get(date)
            const markers = kinds.flatMap(kind => (['plans', 'actual'] as const)
              .filter(group => activityDay?.[group].has(kind))
              .map(group => ({ kind, label: (group === 'plans' ? '予定' : '実績') + '：' + kind, group })))
            return <button key={date} className={'calendar-day ' + (day.getMonth() !== month.getMonth() ? 'outside' : '')}
              aria-current={date === today ? 'date' : undefined} aria-pressed={date === selected} disabled={busy}
              aria-label={[longDate.format(day), ...markers.map(marker => marker.label), ...(skippedDates.has(date) ? ['見送りあり'] : [])].join('、')} onClick={() => choose(date)}>
              {day.getDate()}
              <span className="calendar-markers">{markers.map(marker => <span key={marker.label} className={marker.group === "plans" ? "scheduled-icon" : undefined}><ActivityIcon kind={marker.kind} /><small>{marker.group === "plans" ? "予" : "実"}</small></span>)}{skippedDates.has(date) && <span className="skip-marker" aria-hidden="true">−</span>}</span>
            </button>
          })}
        </div>
        <p className="hint">予＝予定／実＝実績</p><ul className="calendar-legend">{kinds.map(kind => <li key={kind}><ActivityIcon kind={kind} />{kind}</li>)}</ul>
      </section>

      <section className="card">
        <h2>{longDate.format(fromLocalDate(selected))}</h2>
        <div className="day-section">
          <h3>当日の予定</h3>
          {plan ? <><p className="kind-line"><ActivityIcon kind={plan.kind} />{plan.kind}</p>
            </> : <p className="hint">{routineIds.length ? '予定区分なし' : '予定なし'}</p>}
          {editing ? <PlanEditor key={selected} data={data} date={selected} existing={plan} commit={commit} close={() => setEditing(false)} />
            : <div className="form-actions">
              <button className="action" disabled={busy} onClick={() => setEditing(true)}>{plan ? '予定を編集' : '予定を追加'}</button>
              {plan && <button className="action" disabled={busy} onClick={() => change(data => deletePlan(data, selected))}>予定を削除</button>}
            </div>}
        </div>
        {routineMenus.length > 0 && <div className="day-section">
          <h3>練習計画のメニュー</h3>
          <ul className="compact-list">{routineMenus.map(menu => <li key={menu.id}>{menu.name}</li>)}</ul>
        </div>}
        {(plannedIds.length > 0 || visibleSkips.length > 0) && <div className="day-section">
          <h3>予定メニュー・見送り</h3>
          <ul>
            {[...new Set([...plannedIds, ...visibleSkips.map(skip => skip.menuId)])].map(menuId => {
              const skip = skips.find(item => item.menuId === menuId)
              const name = skip?.menuName ?? menus.find(menu => menu.id === menuId)?.name
              return name && <PlanMenuStatus key={selected + ':' + menuId} date={selected} menuId={menuId}
                name={name} skipped={skip} commit={commit} />
            })}
          </ul>
        </div>}
        <div className="day-section">
          <h3>実績</h3>
          {rest && <p className="kind-line"><ActivityIcon kind="休養日" />休養日を記録済み</p>}
          {!rest && records.length === 0 && additionalMatches.length === 0 && completions.length === 0 && <p className="hint">まだ記録がありません。</p>}
          {completions.length > 0 && <div>
            <h4>完了チェック済み</h4>
            <ul className="compact-list">{completions.map(item => <li key={item.id}>{item.name}</li>)}</ul>
          </div>}
          <ul className="entries">{records.map(record => <li key={record.id}>
            <p className="kind-line hint"><ActivityIcon kind={record.kind} />{record.kind}</p>
            <p className="entry-title">{record.menuName} <span className="record-amount">{record.amount}{record.unit}</span></p>
            {skips.some(skip => skip.menuId === record.menuId) && <p className="hint">見送り中 · 日次達成率の集計対象外</p>}
            {record.note && <p className="entry-note">{record.note}</p>}
            <button className="action edit-menu" aria-label={record.menuName + 'の記録を編集'} onClick={() => onRecord(selected, record.kind, record.id)}>記録を編集</button>
          </li>)}{additionalMatches.map(match => <li key={'match:' + match.id}>
            <p className="kind-line"><ActivityIcon kind="試合" />試合{match.details?.opponent && ' · 対 ' + match.details.opponent}</p>
            {match.recordId && <p className="hint">関連する練習記録がありません</p>}
          </li>)}</ul>
          {selected <= today && <div className="form-actions">
            <button className="action filled" onClick={() => onRecord(selected, plan && plan.kind !== '休養日' ? plan.kind : undefined)}>練習を記録</button>
            <button className="action" disabled={busy} onClick={() => change(data => setRest(data, selected, !rest))}>{rest ? '休養日記録を取り消す' : '休養日を記録'}</button>
            <button className="action" onClick={() => onReflection(selected)}>振り返りを書く</button>
          </div>}
        </div>
        {selected <= today && !rest && plan?.kind !== "休養日" && <QuickRecords key={selected} data={data} commit={commit} date={selected} today={today} onDraft={value => { draftPending.current = value; onDraft?.(value) }} kind={plan?.kind ?? "自主練"} />}
        {error && <p className="error" role="alert">{error}</p>}
      </section>
    </>
  )
}



