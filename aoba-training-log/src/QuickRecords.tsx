import { useEffect, useRef, useState } from 'react'
import { ChevronDown, House, Layers, Sun } from 'lucide-react'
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

export function QuickRecords({ data, commit, date, today = date, kind, onDraft, groupByLocation = false }: {
  data: TrainingData; commit: Commit; date: LocalDate; today?: LocalDate; kind: TrainingKind; onDraft?: (pending: boolean) => void
  groupByLocation?: boolean
}) {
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
  const visible = enabled.filter(menu => ids.has(menu.id))
  const conditional = optional.filter(item => item.mode === 'check' || !item.menuId || !ids.has(item.menuId))
  const other = enabled.filter(menu => !ids.has(menu.id) && !conditional.some(item => item.menuId === menu.id))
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

  const recent = [...data.records].filter(record => record.date < date).sort((a, b) => b.date.localeCompare(a.date))
  const favorites = other.map(menu => ({
    menu, uses: recent.filter(record => record.menuId === menu.id && record.unit === menu.unit),
  })).filter(item => item.uses.length)
    .sort((a, b) => b.uses.length - a.uses.length || b.uses[0].date.localeCompare(a.uses[0].date))
    .slice(0, 4).map(item => item.menu)
  const favoriteIds = new Set(favorites.map(menu => menu.id))
  const remaining = other.filter(menu => !favoriteIds.has(menu.id))
  const added = scheduled.filter(item => additions.has(item.id))
  const menuLocations = new Map(data.menus.map(menu => [menu.id, menu.practiceLocation]))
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

  function rows(menus: Menu[]) {
    return <ul className="quick-list">{menus.map(menu => {
      const { total, target, floor, skipped } = quickMetrics(data, date, menu)
      const value = drafts[menu.id]?.value ?? String(total)
      const draftAmount = value.trim() ? Number(value) : NaN
      const rate = target !== null && !skipped ? Math.round(total / target * 100) : null
      const previous = recent.find(record => record.menuId === menu.id && record.unit === menu.unit)
      const previousAmount = previous && quickMetrics(data, previous.date, menu).total
      const increment = menu.unit === '球' || menu.unit === '回' ? 10 : 5
      return <li className="quick-row" key={menu.id}>
        <div className="kind-line"><Equipment category={menu.category} /> <strong>{menu.name}</strong></div>
        <p className="hint">{total > 0 ? '記録済み ' + quantity.format(total) + menu.unit : '未記録'}
          {' / '}{target === null ? '目標未設定' : quantity.format(target) + menu.unit}
          {rate !== null && ' · ' + rate + '%'}{drafts[menu.id] && ' · 未保存'}</p>
        {rate !== null && <progress className="meter" max={100} value={Math.min(100, rate)} aria-label={menu.name + 'の達成率 ' + rate + '%'} />}
        {skipped ? <p className="hint">見送り中 · カレンダーから解除できます。</p> : <fieldset className="fields" disabled={busy}>
          <label>{menu.name}の実施量（{menu.unit}）
            <input type="text" inputMode={menu.unit === '分' ? 'decimal' : 'numeric'} value={value}
              onChange={event => stage(menu, event.target.value)} />
          </label>
          <div className="form-actions">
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
          {floor > 0 && <p className="hint">詳細入力の {quantity.format(floor)}{menu.unit} を含みます。詳細入力では同日に別の練習も記録できます。</p>}
        </fieldset>}
        {scheduled.find(item => item.menuId === menu.id) && <RoutineNote item={scheduled.find(item => item.menuId === menu.id)!} />}
      </li>
    })}</ul>
  }

  function sections(planned: Menu[], checks: RoutineItem[], removals: RoutineItem[], options: RoutineItem[], others: Menu[], frequent: Menu[]) {
    return <>
      {date === today && planned.length > 0 && rows(planned)}
      {checks.length > 0 && <div className="day-section"><h3>完了チェック・計画内容</h3><ul className="entries">{checks.map(item => <li key={item.id}>
        <strong>{itemLabel(item)}</strong><RoutineNote item={item} />
        {item.mode === 'check'
          ? <label className="routine-check"><input type="checkbox" aria-label={itemLabel(item) + "の完了"} disabled={busy || date > today}
            checked={data.routineCompletions?.some(row => row.date === date && row.itemId === item.id) ?? false}
            onChange={event => complete(item, event.target.checked)} />完了</label>
          : <p className="hint">計画の内容を表示</p>}
      </li>)}</ul></div>}
      {removals.length > 0 && <div className="form-actions">
        {removals.map(item => <button key={item.id} type="button" className="action"
          disabled={busy} onClick={() => add(item, false)}>{itemLabel(item)}を{selectedDay}の計画から外す</button>)}
      </div>}
      {options.length > 0 && <details className="quick-help">
        <summary>条件付き・任意のメニュー</summary>
        <ul className="entries">{options.map(item => <li key={item.id}><strong>{itemLabel(item)}</strong><RoutineNote item={item} />
          <button type="button" className="action edit-menu" disabled={busy} aria-label={itemLabel(item) + 'を' + selectedDay + 'に追加'}
            onClick={() => add(item, true)}>{selectedDay}に追加</button>
        </li>)}</ul>
      </details>}
      {date !== today && planned.length > 0 && rows(planned)}
      {others.length > 0 && <details className="quick-help"><summary>その他のメニューを表示</summary>{rows(others)}</details>}
      {frequent.length > 0 && <details className="quick-help"><summary>よく使う予定外メニュー</summary>{rows(frequent)}</details>}
    </>
  }

  const content = <>
    <p className="hint">入力した数量は「一括保存」で記録します。個別の練習を追加する場合は詳細入力を使えます。</p>
    {!visible.length && !notesOnly.length && <p className="hint">対象メニューがありません。条件付きメニューやその他のメニューを確認できます。</p>}
    {groupByLocation ? locationGroups.map(({ id, title, Icon }) => {
      const planned = visible.filter(menu => {
        const item = scheduled.find(item => item.menuId === menu.id)
        return (item ? itemLocation(item) : menu.practiceLocation ?? 'shared') === id
      })
      const checks = notesOnly.filter(item => itemLocation(item) === id)
      const removals = added.filter(item => itemLocation(item) === id)
      const options = conditional.filter(item => itemLocation(item) === id)
      const others = remaining.filter(menu => (menu.practiceLocation ?? 'shared') === id)
      const frequent = favorites.filter(menu => (menu.practiceLocation ?? 'shared') === id)
      if (!planned.length && !checks.length && !removals.length && !options.length && !others.length && !frequent.length) return null
      const unsaved = [...planned, ...others, ...frequent].filter(menu => !!drafts[menu.id]).length
      return <details className="quick-location" data-location={id} key={id}>
        <summary><Icon size={19} aria-hidden="true" /><span>{title}</span>
          {unsaved > 0 && <small>未保存 {unsaved}件</small>}<ChevronDown size={16} className="quick-chevron" aria-hidden="true" /></summary>
        {sections(planned, checks, removals, options, others, frequent)}
      </details>
    }) : sections(visible, notesOnly, added, conditional, remaining, favorites)}
    <div className="form-actions">
      <button type="button" className="action filled" disabled={busy || !changed} onClick={() => void save()}>一括保存{changed ? '（' + changed + '件）' : ''}</button>
      {changed > 0 && <button type="button" className="action" disabled={busy} onClick={() => { setDrafts({}); onDraft?.(false); setError('') }}>入力を取り消す</button>}
    </div>
    <details className="quick-help"><summary>操作と記録の扱い</summary>
      <p className="hint">目標は日次目標です。詳細入力分を減らす場合は練習履歴で編集してください。</p>
    </details>
    {error && <p className="error" role="alert">{error}</p>}
  </>

  return <section className="club-panel quick-panel" id="home-quick-records" tabIndex={-1} aria-labelledby="home-quick-title">
    {groupByLocation ? <details className="quick-today">
      <summary id="home-quick-title"><span>今日のクイック記録</span>
        {changed > 0 && <small>未保存 {changed}件</small>}<ChevronDown size={18} className="quick-chevron" aria-hidden="true" /></summary>
      {content}
    </details> : <>
      <h2 id="home-quick-title">{date === today ? '今日のクイック記録' : date + ' のクイック記録'}</h2>
      {content}
    </>}
  </section>
}

