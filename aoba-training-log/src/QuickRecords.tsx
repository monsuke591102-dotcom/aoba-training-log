import { PlanMenuStatus } from './PlanMenuStatus'
import { useEffect, useRef, useState } from 'react'
import { ChevronDown, House, Layers, Sun } from 'lucide-react'
import { dailyStats } from './progress'
import { browserCategorySettings, categoryIdForMenu, planGroupKey } from './menuCategories'
import { Equipment } from './BaseballArt'
import type { LocalDate, Menu, PracticeLocation, RoutineItem, TrainingData, TrainingKind } from './model'
import { quickBaseline, quickMetrics, saveQuickBatch, type QuickDraft } from './quickRecord'
import { errorMessage, type Commit } from './recordFeedback'
import { dailyRoutine, plannedMenuIds, setRoutineAddition, setRoutineCompletion } from './routines'

const quantity = new Intl.NumberFormat('ja-JP', { maximumSignificantDigits: 15 })
const locationGroups = [
  { id: 'outdoor', title: '屋外トレーニング', Icon: Sun },
  { id: 'indoor', title: '屋内トレーニング', Icon: House },
  { id: 'shared', title: '共通・未分類メニュー', Icon: Layers },
] as const

function RoutineNote({ item }: { item: RoutineItem }) {
  return <>{item.condition && <p className="hint">{item.condition}</p>}{item.note && <p className="hint">{item.note}</p>}</>
}

export function QuickRecords({ data, commit, date, today = date, kind, onDraft, groupByLocation = false, onSettings, showSkipActions = false }: {
  data: TrainingData; commit: Commit; date: LocalDate; today?: LocalDate; kind: TrainingKind; onDraft?: (pending: boolean) => void
  groupByLocation?: boolean; onSettings?: () => void; showSkipActions?: boolean
}) {
  const [extra, setExtra] = useState<string[]>([])
  const [picked, setPicked] = useState<string[]>([])
  const [category, setCategory] = useState('')
  const [location, setLocation] = useState<PracticeLocation>()
  const canRecord = date <= today && !data.rests.some(row => row.date === date) && !data.plans.some(row => row.date === date && row.kind === '休養日')
  const achievement = dailyStats(data, date, today)
  const { rate } = achievement
  const categorySettings = browserCategorySettings()
  const [drafts, setDrafts] = useState<Record<string, QuickDraft>>({})
  const submitting = useRef(false)
  const changed = Object.keys(drafts).length
  useEffect(() => {
    if (!changed) return
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [changed])
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const { selected: scheduled, optional, additions } = dailyRoutine(data, date, today)
  const ids = plannedMenuIds(data, date, today)
  const enabled = data.menus.filter(menu => menu.enabled)
  const visible = [...data.menus, ...(data.deletedMenus ?? [])].filter(menu => ids.has(menu.id))
  const conditional = optional.filter(item => item.mode === 'check' || !item.menuId || !ids.has(item.menuId))
  const other = enabled.filter(menu => !ids.has(menu.id))
  const notesOnly = scheduled.filter(item => item.mode === 'check' || !visible.some(menu => menu.id === item.menuId))
  const selectedDay = date === today ? '今日' : '選択日'

  function itemLabel(item: RoutineItem) {
    const menu = data.menus.find(menu => menu.id === item.menuId)
    return menu?.name ?? ((item.group ? item.group + ' · ' : '') + item.name)
  }

  async function add(item: RoutineItem, selected: boolean) {
    setBusy(true)
    setError('')
    try { await commit(current => setRoutineAddition(current, date, item.id, selected)) }
    catch (error) { setError(errorMessage(error)) }
    finally { setBusy(false) }
  }

  async function complete(item: RoutineItem, done: boolean) {
    setBusy(true)
    setError('')
    try { await commit(current => setRoutineCompletion(current, date, item.id, done)) }
    catch (error) { setError(errorMessage(error)) }
    finally { setBusy(false) }
  }

  const recent = [...data.records].filter(record => record.date < date && record.kind === '自主練').sort((a, b) => b.date.localeCompare(a.date))
  const included = (menu: Menu) => extra.includes(menu.id) || data.records.some(row => row.date === date && row.kind === '自主練' && row.menuId === menu.id)
  const remaining = other.filter(included)
  const choicesByMenu = other.filter(menu => !conditional.some(item => item.menuId === menu.id))
  const added = scheduled.filter(item => additions.has(item.id))
  const menuLocations = new Map([...data.menus, ...(data.deletedMenus ?? [])].map(menu => [menu.id, menu.practiceLocation]))
  function itemLocation(item: RoutineItem): PracticeLocation {
    return item.practiceLocation ?? (item.menuId ? menuLocations.get(item.menuId) : undefined) ?? 'shared'
  }

  function stage(menu: Menu, value: string) {
    onDraft?.(true)
    setDrafts(current => ({ ...current, [menu.id]: {
      menuId: menu.id, unit: menu.unit, value, baseline: current[menu.id]?.baseline ?? quickBaseline(data, date, menu),
    } }))
  }

  async function save() {
    if (submitting.current || busy || !changed) return
    submitting.current = true
    setBusy(true)
    setError('')
    try {
      await commit(current => saveQuickBatch(current, date, kind, Object.values(drafts)))
      setDrafts({})
      onDraft?.(false)
    } catch (failure) {
      setError(errorMessage(failure))
    } finally {
      submitting.current = false
      setBusy(false)
    }
  }

  function rows(menus: Menu[], unplanned = false) {
    return <ul className="quick-list">{menus.map(menu => {
      const metrics = quickMetrics(data, date, menu)
      const evaluation = achievement.entries.find(entry => entry.id === menu.id)
      const { floor, skipped } = metrics
      const total = evaluation?.amount ?? metrics.total
      const target = unplanned ? null : evaluation ? evaluation.hasTarget ? evaluation.target : null : metrics.target
      const historicalUnit = evaluation?.unit !== undefined && evaluation.unit !== menu.unit
      const unit = evaluation?.unit ?? menu.unit
      const value = drafts[menu.id]?.value ?? String(total)
      const draftAmount = value.trim() ? Number(value) : NaN
      const score = evaluation?.score
      const rate = score === undefined || target === null ? null : score === 1 ? 100 : Math.min(99, Math.round(score * 100))
      const previous = recent.find(record => record.menuId === menu.id && record.unit === menu.unit)
      const previousAmount = previous && quickMetrics(data, previous.date, menu).total
      const increment = menu.unit === '球' || menu.unit === '回' ? 10 : 5
      return <li className="quick-row" key={menu.id}>
        <div className="kind-line"><Equipment category={menu.category} /> <strong>{menu.name}</strong>{unplanned && <small>予定外</small>}</div>
        <p className="hint">{date <= today && ((total > 0 ? (target === null ? '実施済み ' : '記録済み ') + quantity.format(total) + unit : '未記録'))}
          {target !== null && (date <= today ? ' / ' : '目標 ') + quantity.format(target) + unit}
          {rate !== null && ' · ' + rate + '%'}{drafts[menu.id] && ' · 未保存'}</p>
        {rate !== null && <progress className="meter" max={100} value={Math.min(100, rate)} aria-label={menu.name + 'の達成率 ' + rate + '%'} />}
        {!canRecord || historicalUnit || !menu.enabled || !enabled.some(row => row.id === menu.id) ? null : skipped ? <p className="hint">見送り中 · 予定から解除できます。</p> : <fieldset className="quick-quantity" disabled={busy}>
          <label className="quick-amount">
            <input aria-label={menu.name + 'の実施量（' + menu.unit + '）'} type="text" inputMode={menu.unit === '分' ? 'decimal' : 'numeric'} value={value}
              onChange={event => stage(menu, event.target.value)} /><span aria-hidden="true">{menu.unit}</span>
          </label>
          <div className="quick-steps">
            {[-1, 1, increment].map(step => <button type="button" className="action" key={step}
              aria-label={menu.name + (step === 1 ? 'を増やす' : step === -1 ? 'を減らす' : 'を' + step + '増やす')}
              disabled={!Number.isFinite(draftAmount) || (step < 0 && draftAmount <= floor)}
              onClick={() => stage(menu, String(Math.max(floor, Number((draftAmount + step).toPrecision(15)))))}>
              {step > 0 ? '+' : ''}{step}
            </button>)}
            {target !== null && <button type="button" className="action" disabled={target < floor}
              onClick={() => stage(menu, String(target))}>目標の数量</button>}
            {previousAmount !== undefined && <button type="button" className="action" disabled={previousAmount < floor}
              onClick={() => stage(menu, String(previousAmount))}>前回の数量</button>}
          </div>
          {floor > 0 && <details className="quick-floor"><summary>詳細入力分を含む</summary><p className="hint">詳細入力の {quantity.format(floor)}{menu.unit} は記録画面で編集できます。</p></details>}
        </fieldset>}
        {showSkipActions && !unplanned && <PlanMenuStatus date={date} menuId={menu.id} name={menu.name} commit={commit} readOnly={date > today}
          skipped={data.skippedMenus.find(row => row.date === date && row.menuId === menu.id)} compact />}
        {scheduled.find(item => item.menuId === menu.id) && <RoutineNote item={scheduled.find(item => item.menuId === menu.id)!} />}
      </li>
    })}</ul>
  }

  function sections(planned: Menu[], checks: RoutineItem[], removals: RoutineItem[], options: RoutineItem[], others: Menu[]) {
    return <>
      {date === today && planned.length > 0 && rows(planned)}
      {checks.length > 0 && <ul className="quick-list">{checks.map(item => <li className="quick-row" key={item.id}>
        <div className="quick-check-line"><strong>{itemLabel(item)}</strong>
        {item.mode === 'check'
          ? <label className="routine-check" hidden={date > today}><input type="checkbox" aria-label={itemLabel(item) + "の完了"} disabled={busy || !canRecord}
            checked={data.routineCompletions?.some(row => row.date === date && row.itemId === item.id) ?? false}
            onChange={event => complete(item, event.target.checked)} />完了</label>
          : null}</div><RoutineNote item={item} />
      </li>)}</ul>}
      {canRecord && removals.length > 0 && <div className="form-actions">
        {removals.map(item => <button key={item.id} type="button" className="action"
          disabled={busy} onClick={() => add(item, false)}>{itemLabel(item)}を{selectedDay}の計画から外す</button>)}
      </div>}
      {canRecord && options.length > 0 && <details className="quick-help">
        <summary>条件付き・任意のメニュー</summary>
        <ul className="entries">{options.map(item => <li key={item.id}><strong>{itemLabel(item)}</strong><RoutineNote item={item} />
          <button type="button" className="action edit-menu" disabled={busy} aria-label={itemLabel(item) + 'を' + selectedDay + 'に追加'}
            onClick={() => add(item, true)}>{selectedDay}に追加</button>
        </li>)}</ul>
      </details>}
      {date !== today && planned.length > 0 && rows(planned)}
      {others.length > 0 && rows(others, true)}
    </>
  }

  const available = choicesByMenu.filter(menu => !included(menu))
  const place = location ?? locationGroups.find(group => available.some(menu => (menu.practiceLocation ?? 'shared') === group.id))?.id ?? 'outdoor'
  const choices = available.filter(menu => (menu.practiceLocation ?? 'shared') === place &&
    (!category || categoryIdForMenu(categorySettings, menu) === category))
  const selectedMenus = available.filter(menu => picked.includes(menu.id))

  const categoryName = (menu?: Menu) => menu && categorySettings.categories.find(row => row.id === categoryIdForMenu(categorySettings, menu))?.name
  const categoryFor = (item?: RoutineItem, menu?: Menu) =>
    item?.group?.trim() || categoryName(menu ?? data.menus.find(row => row.id === item?.menuId)) || '未分類'

  function categories(planned: Menu[], checks: RoutineItem[], removals: RoutineItem[], options: RoutineItem[], others: Menu[]) {
    const plannedCategory = (menu: Menu) => categoryFor(scheduled.find(item => item.menuId === menu.id), menu)
    const names = new Map<string, string>()
    const used = [...planned.map(plannedCategory), ...checks.map(item => categoryFor(item)),
      ...removals.map(item => categoryFor(item)), ...options.map(item => categoryFor(item)), ...others.map(menu => categoryFor(undefined, menu))]
    for (const name of [...categorySettings.categories.map(row => row.name), ...used]) {
      const key = planGroupKey(name)
      if (!names.has(key)) names.set(key, name)
    }
    return [...names].flatMap(([key, name]) => {
      const is = (value: string) => planGroupKey(value) === key
      const p = planned.filter(menu => is(plannedCategory(menu)))
      const c = checks.filter(item => is(categoryFor(item)))
      const r = removals.filter(item => is(categoryFor(item)))
      const o = options.filter(item => is(categoryFor(item)))
      const x = others.filter(menu => is(categoryFor(undefined, menu)))
      const count = p.length + c.length + o.length + x.length
      return count || r.length ? [<details className="quick-location quick-category" key={key}>
        <summary><span>{name}</span><small>{count}種目</small><ChevronDown size={16} className="quick-chevron" aria-hidden="true" /></summary>
        {sections(p, c, r, o, x)}
      </details>] : []
    })
  }

  const content = <>
    {canRecord && (choicesByMenu.length > 0 || onSettings) && <details className="quick-help">
      <summary>＋ 予定外の練習を追加</summary>
      <div className="location-picker" role="group" aria-label="練習場所">
        {locationGroups.map(({ id, Icon }) => <button type="button" className="action" key={id}
          aria-pressed={place === id} onClick={() => setLocation(id)}><Icon size={16} aria-hidden="true" />
          {{ outdoor: '屋外', indoor: '屋内', shared: '共通・未分類' }[id]}</button>)}
      </div>
      <label className="picker-category">カテゴリー<select value={category} onChange={event => setCategory(event.target.value)}>
        <option value="">すべて</option>
        {categorySettings.categories.filter(row => choicesByMenu.some(menu => categoryIdForMenu(categorySettings, menu) === row.id)).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></label>
      {choices.length > 0 ? <fieldset><legend className="sr-only">追加するメニュー</legend>{choices.map(menu =>
        <label className="routine-check picker-choice" key={menu.id}><input type="checkbox" checked={picked.includes(menu.id)}
          onChange={event => { const checked = event.target.checked; setPicked(current => checked ? [...current, menu.id] : current.filter(id => id !== menu.id)) }} />{menu.name}</label>)}</fieldset>
        : <p className="hint">この条件で追加できるメニューはありません。</p>}
      <p className="hint" role="status">選択中 {selectedMenus.length}件</p>
      <button type="button" className="action" disabled={!selectedMenus.length} onClick={() => {
        setExtra(current => [...current, ...selectedMenus.map(menu => menu.id)])
        setPicked([])
      }}>選んだメニューを追加</button>
      {onSettings && <button type="button" className="action" onClick={onSettings}>メニュー登録を開く</button>}
    </details>}
    {!visible.length && !notesOnly.length && <p className="hint">予定された自主練メニューはありません。</p>}
    {groupByLocation ? locationGroups.map(({ id, title, Icon }) => {
      const planned = visible.filter(menu => {
        const item = scheduled.find(item => item.menuId === menu.id)
        return (item ? itemLocation(item) : menu.practiceLocation ?? 'shared') === id
      })
      const checks = notesOnly.filter(item => itemLocation(item) === id)
      const removals = added.filter(item => itemLocation(item) === id)
      const options = conditional.filter(item => itemLocation(item) === id)
      const others = remaining.filter(menu => (menu.practiceLocation ?? 'shared') === id)
      if (!planned.length && !checks.length && !removals.length && !options.length && !others.length) return null
      const unsaved = [...planned, ...others].filter(menu => !!drafts[menu.id]).length
      return <details className="quick-location" data-location={id} key={id}>
        <summary><Icon size={19} aria-hidden="true" /><span>{title}</span>
          {unsaved > 0 && <small>未保存 {unsaved}件</small>}<ChevronDown size={16} className="quick-chevron" aria-hidden="true" /></summary>
        {categories(planned, checks, removals, options, others)}
      </details>
    }) : sections(visible, notesOnly, added, conditional, remaining)}
    {canRecord && <div className="form-actions">
      <button type="button" className="action filled" disabled={busy || !changed} onClick={() => void save()}>一括保存{changed ? '（' + changed + '件）' : ''}</button>
      {changed > 0 && <button type="button" className="action" disabled={busy} onClick={() => { setDrafts({}); onDraft?.(false); setError('') }}>入力を取り消す</button>}
    </div>}
    <details className="quick-help"><summary>操作と記録の扱い</summary>
      <p className="hint">目標は日次目標です。詳細入力分を減らす場合は練習履歴で編集してください。</p>
    </details>
    {error && <p className="error" role="alert">{error}</p>}
  </>

  return <section className="club-panel quick-panel" id="home-quick-records" tabIndex={-1} aria-labelledby="home-quick-title">
    {groupByLocation ? <details className="quick-today">
      <summary id="home-quick-title"><span>{selectedDay}の自主練</span><small>{rate === null ? '—' : rate + '%'}</small>
        {changed > 0 && <small>未保存 {changed}件</small>}<ChevronDown size={18} className="quick-chevron" aria-hidden="true" /></summary>
      {content}
    </details> : <>
      <h2 id="home-quick-title">{date === today ? '今日の自主練' : date + ' の自主練'}</h2>
      {content}
    </>}
  </section>
}

