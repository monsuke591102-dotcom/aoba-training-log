import { useEffect, useRef, useState, type ReactNode } from 'react'
import { CalendarRange, ChevronDown } from 'lucide-react'
import { downloadBackup, encodeLocalBackup } from './DataManagement'
import { localDate } from './dates'
import { ExcelImport } from './ExcelImport'
import { assignMenuCategory, browserCategorySettings, categoryIdForMenu, planGroupChoices, planGroupKey, readCategorySettings, writeCategorySettings, type CategorySettings } from './menuCategories'
import { CategoryManagement } from './CategoryManagement'
import type { LocalDate, Menu, RoutineItem, TrainingData } from './model'
import { errorMessage, type Commit } from './recordFeedback'
import { NewPlanMenu, RoutineFields } from './RoutineFields'
import { findRoutineMenu, isMenuDeleted, isMenuHidden, nextMonth, routineForDate, saveRoutine, weekdays, type RoutineDraftItem } from './routines'
import { ScreenTitle } from './ScreenTitle'
import { InputError, saveMenu } from './training'

const scheduleLabel = (item: RoutineItem) => item.schedule === 'daily' ? '毎日'
  : item.schedule === 'conditional' ? '条件付き・任意' : item.weekdays.map(day => weekdays[day]).join('・')

function PlanGroups({ items, menus, settings, extra = [], renderItem, add, reveal }: {
  items: readonly RoutineItem[]; menus: Menu[]; settings: CategorySettings; extra?: string[]
  renderItem: (item: RoutineItem, index: number) => ReactNode; add?: (group?: string) => void; reveal?: { key: string }
}) {
  const root = useRef<HTMLDivElement>(null)
  const groups = new Map<string, { name: string; group?: string; indices: number[] }>()
  for (const group of extra) groups.set(planGroupKey(group), { name: group, group, indices: [] })
  items.forEach((item, index) => {
    const group = item.group?.trim()
    const menu = findRoutineMenu(menus, item)
    const category = menu && settings.categories.find(row => row.id === categoryIdForMenu(settings, menu))
    const key = planGroupKey(group ?? category?.name ?? '未分類')
    const row = groups.get(key) ?? { name: group ?? category?.name ?? '未分類', group, indices: [] }
    if (group) row.group ??= group
    row.indices.push(index)
    groups.set(key, row)
  })
  useEffect(() => {
    if (!reveal) return
    const match = [...(root.current?.querySelectorAll<HTMLDetailsElement>('details.plan-group') ?? [])]
      .find(group => group.dataset.planGroup === reveal.key)
    if (match) {
      match.open = true
      match.querySelector('summary')?.focus({ preventScroll: true })
      match.scrollIntoView({ block: 'nearest' })
    }
  }, [reveal])

  function toggle(open: boolean) {
    root.current?.querySelectorAll<HTMLDetailsElement>('details.plan-group').forEach(group => { group.open = open })
  }
  return <div ref={root} className="plan-groups">
    {groups.size > 0 && <div className="form-actions">
      <button type="button" className="action" onClick={() => toggle(true)}>すべて開く</button>
      <button type="button" className="action" onClick={() => toggle(false)}>すべて閉じる</button>
    </div>}
    {[...groups].map(([key, row]) => <details className="menu-group plan-group" key={key} data-plan-group={key}>
      <summary><strong>{row.name}</strong><span>{row.indices.length}種目</span><ChevronDown size={16} aria-hidden="true" /></summary>
      <div className="plan-group-body">
        {row.indices.map(index => renderItem(items[index], index))}
        {add && <button type="button" className="action" onClick={() => add(row.group ?? (key === '未分類' ? undefined : row.name))}>＋種目を追加</button>}
      </div>
    </details>)}
  </div>
}

export default function PlanManagement({ data, commit, back, read }: {
  data: TrainingData; commit: Commit; back: () => void; read: () => Promise<TrainingData>
}) {
  const now = new Date()
  const today = localDate(now)
  const versions = data.routineVersions ?? []
  const current = routineForDate(data, today)
  const [draft, setDraft] = useState<{ startsOn: string; items: RoutineDraftItem[]; sourceKey?: string }>()
  const [pendingMenus, setPendingMenus] = useState<Menu[]>([])
  const [categorySettings, setCategorySettings] = useState(browserCategorySettings)
  const [addedGroups, setAddedGroups] = useState<string[]>([])
  const [revealedGroup, setRevealedGroup] = useState<{ key: string }>()
  const [deleteGroup, setDeleteGroup] = useState('')
  const [destination, setDestination] = useState('')
  const [groupName, setGroupName] = useState('')
  const [importing, setImporting] = useState(false)
  const [busy, setBusy] = useState(false)
  const [feedback, setFeedback] = useState('')
  const [error, setError] = useState('')
  const saving = useRef(false)
  const editorHeading = useRef<HTMLHeadingElement>(null)
  const editor = useRef<HTMLElement>(null)
  const footer = useRef<HTMLDivElement>(null)
  const confirmingImport = Boolean(draft?.sourceKey)
  const menus = [...data.menus, ...pendingMenus]

  const editing = Boolean(draft)
  useEffect(() => {
    if (!editing) return
    const leave = (event: Event) => {
      if (saving.current || !window.confirm('未保存の計画を破棄しますか？')) event.preventDefault()
    }
    const unload = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = '' }
    window.addEventListener('aoba-check-plan-draft', leave)
    window.addEventListener('beforeunload', unload)
    return () => {
      window.removeEventListener('aoba-check-plan-draft', leave)
      window.removeEventListener('beforeunload', unload)
    }
  }, [editing])

  useEffect(() => {
    const section = editor.current
    const bar = footer.current
    if (!editing || confirmingImport || !section || !bar) return
    const viewport = window.visualViewport
    const measure = () => {
      section.style.setProperty('--plan-footer-height', Math.ceil(bar.getBoundingClientRect().height) + 'px')
      const shift = viewport?.scale === 1 ? Math.max(0, window.innerHeight - viewport.height - viewport.offsetTop) : 0
      section.style.setProperty('--plan-keyboard', shift + 'px')
    }
    const resize = new ResizeObserver(measure)
    resize.observe(bar)
    viewport?.addEventListener('resize', measure)
    viewport?.addEventListener('scroll', measure)
    measure()
    return () => {
      resize.disconnect()
      viewport?.removeEventListener('resize', measure)
      viewport?.removeEventListener('scroll', measure)
    }
  }, [editing, confirmingImport])

  function mayReplace() {
    return !saving.current && (!draft || window.confirm('未保存の計画を破棄しますか？'))
  }

  function cancelDraft() {
    if (!mayReplace()) return
    setDraft(undefined)
    setError('')
    setPendingMenus([])
  }

  function start(startsOn: string, items: RoutineDraftItem[], sourceKey?: string) {
    if (!mayReplace()) return
    setPendingMenus([])
    setImporting(false)
    setFeedback('')
    setError('')
    setAddedGroups([])
    setDeleteGroup('')
    setDestination('')
    setRevealedGroup(undefined)
    setGroupName('')
    setDraft({ startsOn, items: structuredClone(items.filter(item => !isMenuDeleted(data, startsOn as LocalDate, item.menuId))), sourceKey })
    requestAnimationFrame(() => {
      editorHeading.current?.focus({ preventScroll: true })
      editorHeading.current?.scrollIntoView({ block: 'start' })
    })
  }

  function changeCategories(edit: (latest: CategorySettings) => CategorySettings) {
    try {
      const next = edit(readCategorySettings(window.localStorage))
      writeCategorySettings(window.localStorage, next)
      setCategorySettings(next)
      setError('')
      return true
    } catch (error) {
      setError(errorMessage(error))
      return false
    }
  }

  const groupChoices = planGroupChoices(categorySettings, [
    ...addedGroups, ...(draft?.items.flatMap(item => item.group ? [item.group] : []) ?? []),
  ])

  const explicitGroups = [...new Map([...addedGroups, ...(draft?.items.flatMap(item => item.group ? [item.group] : []) ?? [])]
    .map(name => [planGroupKey(name), name])).entries()]
  const affected = draft?.items.filter(item => item.group && planGroupKey(item.group) === deleteGroup).length ?? 0

  function removePlanGroup() {
    if (!deleteGroup || (affected > 0 && !destination)) return
    const replacement = groupChoices.find(name => 'group:' + planGroupKey(name) === destination)
    if (!window.confirm('計画内グループを変更版から除きます。種目と過去の計画は残します。続けますか？')) return
    setDraft(current => current && ({ ...current, items: current.items.map(item =>
      item.group && planGroupKey(item.group) === deleteGroup ? { ...item, group: replacement } : item) }))
    setAddedGroups(current => current.filter(name => planGroupKey(name) !== deleteGroup))
    setDeleteGroup('')
    setDestination('')
  }

  function addPlanGroup(raw: string) {
    const key = planGroupKey(raw)
    if (!key) return undefined
    const existing = groupChoices.find(group => planGroupKey(group) === key)
    if (existing) return existing
    const name = raw.trim()
    setAddedGroups(current => current.some(group => planGroupKey(group) === key) ? current : [...current, name])
    return name
  }

  function updateItem(next: RoutineDraftItem, old: RoutineDraftItem) {
    setDraft(current => current && ({ ...current, items: current.items.map(item => item.id === old.id ? next : item) }))
    if (next.group !== old.group) {
      const menu = findRoutineMenu(menus, next)
      const label = next.group || (menu && categorySettings.categories.find(row => row.id === categoryIdForMenu(categorySettings, menu))?.name) || '未分類'
      setRevealedGroup({ key: planGroupKey(label) })
    }
  }

  function addItem(group?: string) {
    setDraft(current => current && ({ ...current, items: [...current.items, {
      id: crypto.randomUUID(), name: '', group, schedule: 'weekdays', weekdays: [], note: '', condition: '',
    }] }))
  }

  function viewItems(items: readonly RoutineItem[]) {
    return <PlanGroups items={items} menus={menus} settings={categorySettings} renderItem={item =>
      <details className="excel-preview-group" key={item.id}><summary>{item.name} · {scheduleLabel(item)}
        {item.target && ' · ' + item.target.amount + item.target.unit}</summary>
        <div className="routine-item">
          {isMenuHidden(menus, item.menuId) && <p className="hint">非表示</p>}
          {isMenuDeleted(data, today, item.menuId) && <p className="hint">削除済み</p>}
          {item.practiceLocation && <p className="hint">練習場所：{{outdoor:'屋外', indoor:'屋内', shared:'共通'}[item.practiceLocation]}</p>}
          {item.condition && <p className="hint">{item.condition}</p>}{item.note && <p className="entry-note">{item.note}</p>}
        </div>
      </details>} />
  }

  async function backup() {
    setError('')
    try {
      downloadBackup(encodeLocalBackup(await read()), 'aoba-training-log-backup-' + today + '.json')
      setFeedback('ダウンロードを開始しました。ブラウザーの保存先を確認してください。')
    } catch {
      setFeedback('バックアップを書き出せませんでした。設定の「バックアップ・復元」も利用できます。')
    }
  }

  async function save() {
    if (!draft || saving.current) return
    saving.current = true
    setBusy(true)
    setError('')
    try {
      const id = crypto.randomUUID()
      await commit(latest => {
        let candidate = latest
        for (const menu of pendingMenus.filter(menu => draft.items.some(item => item.menuId === menu.id))) {
          if (candidate.menus.some(item => item.name.normalize('NFKC').trim() === menu.name.normalize('NFKC').trim())) {
            throw new InputError('同名の練習メニューがあります。既存メニューを選んでください。')
          }
          candidate = saveMenu(candidate, menu, '', new Date(), undefined, true)
        }
        return saveRoutine(candidate, { id, startsOn: draft.startsOn as LocalDate, items: draft.items, sourceKey: draft.sourceKey })
      })
      setDraft(undefined)
      setPendingMenus([])
      setFeedback('練習計画を保存しました。')
    } catch (error) {
      setError(errorMessage(error))
    } finally {
      saving.current = false
      setBusy(false)
    }
  }

  return <>
    <ScreenTitle title="練習計画の管理" icon={CalendarRange} />
    {!confirmingImport && <section className="card">
      <button type="button" className="action back-button" onClick={back} disabled={busy}>設定へ戻る</button>
      <h2>現在の練習計画</h2>
      {current ? <>
        <p className="hint">適用開始 {current.startsOn}</p>
        {viewItems(current.items.filter(item => !isMenuDeleted(data, today, item.menuId)))}
      </> : <p className="hint">今日適用される計画はまだありません。</p>}
      <div className="form-actions">
        <button className="action filled" disabled={busy} onClick={() => start(today, current?.items ?? [])}>{current ? '変更版を作る' : '計画を作る'}</button>
        <button className="action" disabled={busy || !current} onClick={() => current && start(nextMonth(now), current.items)}>翌月版を作る</button>
        {!versions.some(item => item.sourceKey) && <button className="action" disabled={busy} onClick={() => {
          if (!mayReplace()) return
          setDraft(undefined); setError(''); setFeedback(''); setImporting(true)
        }}>Excel初期取り込み</button>}
      </div>
      {feedback && <p role="status" className="hint">{feedback}</p>}
    </section>}
    {importing && <ExcelImport menus={menus} close={() => setImporting(false)} backup={backup}
      useItems={(items, sourceKey) => start(today, items, sourceKey)} />}
    {draft && <section ref={editor} className={'card' + (confirmingImport ? '' : ' plan-editor-with-footer')}>
      {confirmingImport
        ? <h2 ref={editorHeading} tabIndex={-1}>Excel取り込みの最終確認</h2>
        : <h2 ref={editorHeading} tabIndex={-1}>計画を編集</h2>}
      <fieldset className="fields editor" disabled={busy}>
        {confirmingImport && <strong>取り込み予定：{draft.items.length}種目</strong>}
        <label>適用開始日<input type="date" min={today} value={draft.startsOn} onChange={event => setDraft({ ...draft, startsOn: event.target.value })} /></label>
        {confirmingImport && <>
          <p className="hint">指定日から使う計画を登録します。過去の計画、練習記録、目標履歴は保持されます。</p>
          <div className="form-actions">
            <button type="button" className="action filled" onClick={save} disabled={!draft.items.length || !draft.startsOn || draft.startsOn < today}>初期計画を確定</button>
            <button type="button" className="action" onClick={cancelDraft}>キャンセル</button>
          </div>
          {error && <p role="alert" className="error">{error}</p>}
          <p className="hint">確定前にJSONバックアップを保存してください。</p>
          <button type="button" className="action" onClick={backup}>JSONバックアップを保存</button>
          {feedback && <p role="status" className="hint">{feedback}</p>}
          <h3>取り込み内容</h3>
          <p className="hint">種目名をタップすると編集できます。</p>
        </>}
        <details className="excel-preview-group plan-group-create"><summary>計画内グループを追加</summary><div className="fields editor">
          <label>新しい計画内グループ<input value={groupName} onChange={event => setGroupName(event.target.value)} /></label>
          <button type="button" className="action" disabled={!groupName.trim()} onClick={() => {
            const name = addPlanGroup(groupName)
            if (name) setRevealedGroup({ key: planGroupKey(name) })
            setGroupName('')
          }}>グループを追加</button>
        </div></details>
        {explicitGroups.length > 0 && <details className="excel-preview-group plan-group-create">
          <summary>計画内グループを削除</summary>
          <div className="fields">
            <label>削除する計画内グループ<select value={deleteGroup} onChange={event => {setDeleteGroup(event.target.value); setDestination('')}}>
              <option value="">選択してください</option>{explicitGroups.map(([key, name]) => <option key={key} value={key}>{name}</option>)}
            </select></label>
            {deleteGroup && <p className="hint">所属種目 {affected}件。記録メニュー分類は保持します。</p>}
            {affected > 0 && <label>種目の移動先<select value={destination} onChange={event => setDestination(event.target.value)}>
              <option value="">選択してください</option><option value="auto">自動（既存の分類または未分類）</option>
              {groupChoices.filter(name => planGroupKey(name) !== deleteGroup).map(name => <option key={name} value={'group:' + planGroupKey(name)}>{name}</option>)}
            </select></label>}
            <button type="button" className="action danger" disabled={!deleteGroup || (affected > 0 && !destination)} onClick={removePlanGroup}>計画内グループを削除</button>
          </div>
        </details>}
        <CategoryManagement settings={categorySettings} change={changeCategories} />
        <p className="hint">計画内グループは計画保存時に反映します。記録メニュー分類は変更時に端末へ保存します。</p>
        <PlanGroups items={draft.items} menus={menus} settings={categorySettings} extra={addedGroups} add={addItem} reveal={revealedGroup}
          renderItem={(_, index) => {
          const item = draft.items[index]
          const fields = <>
            <RoutineFields item={item} menus={menus} settings={categorySettings} editUnit={!confirmingImport}
              assignCategory={(menu, id) => changeCategories(latest => assignMenuCategory(latest, menu, id))}
              planGroups={groupChoices} addPlanGroup={addPlanGroup}
              change={next => updateItem(next, item)} />
            <button type="button" className="action edit-menu" onClick={() => setDraft({ ...draft, items: draft.items.filter(old => old.id !== item.id) })}>この種目を除外</button>
          </>
          return <details key={item.id} className="excel-preview-group import-draft-item">
            <summary>
              <strong>{item.name || '新しい種目'}</strong>
              <span className="excel-preview-meta">{[item.group, scheduleLabel(item), item.condition,
                findRoutineMenu(menus, item)?.enabled === false && '非表示',
                item.target && item.target.amount + item.target.unit].filter(Boolean).join(' · ')}</span>
            </summary>
            <div className="routine-item">{fields}</div>
          </details>
        }} />
        <button type="button" className="action" onClick={() => addItem()}>種目を追加</button>
        {confirmingImport && <details><summary>新しい記録メニューを候補に追加</summary>
          <NewPlanMenu add={menu => setPendingMenus([...pendingMenus, { ...menu, id: crypto.randomUUID() }])} /></details>}
      </fieldset>
      {!confirmingImport && <div ref={footer} className="batting-save-bar plan-save-bar" aria-label="計画の保存操作">
        <p className="hint plan-save-status" role="status">{busy ? '保存中…' : '未保存の計画'}</p>
        {error && <p role="alert" className="error">{error}</p>}
        <div className="batting-save-actions">
          <button type="button" className="action filled" onClick={save} disabled={busy}>計画を保存</button>
          <button type="button" className="action" onClick={cancelDraft} disabled={busy}>キャンセル</button>
        </div>
      </div>}
    </section>}
    <section className="card">
      <h2>計画の履歴・適用予定</h2>
      <ul className="entries">{[...versions].reverse().map(version => <li key={version.id}>
        <details><summary>{version.startsOn} · {version.items.length}種目{version === current ? ' · 適用中' : version.startsOn > today ? ' · 適用予定' : ''}</summary>
          {viewItems(version.items)}
          <button type="button" className="action edit-menu" disabled={busy} onClick={() => start(version.startsOn > today ? version.startsOn : today, version.items)}>この計画をコピーして編集</button>
        </details>
      </li>)}</ul>
      {!versions.length && <p className="hint">保存済みの計画はありません。</p>}
    </section>
  </>
}


