import { useState } from 'react'
import { Check, ChevronDown } from 'lucide-react'
import { MenuCategoryLabel } from './BaseballArt'
import { PracticeLocationField } from './PracticeLocationField'
import { units } from './initialData'
import { categoryIdForMenu, defaultCategorySettings, groupedMenus, legacyCategory, planGroupKey, type CategorySettings } from './menuCategories'
import type { Menu, RoutineItem } from './model'
import { changeRoutineMode, selectRoutineMenu, weekdays, type RoutineDraftItem } from './routines'

const menuLabel = (menu: Menu) => `${menu.name}（${menu.unit}）${menu.enabled ? '' : ' · 非表示'}`

export function RoutineFields({ item, menus, change, settings = defaultCategorySettings(), editUnit = false, planGroups, assignCategory, addPlanGroup }: {
  item: RoutineDraftItem; menus: Menu[]; change: (item: RoutineDraftItem) => void; settings?: CategorySettings; editUnit?: boolean; planGroups?: string[]; assignCategory?: (menu: Menu, categoryId: string) => void; addPlanGroup?: (name: string) => string | undefined
}) {
  const [newGroup, setNewGroup] = useState('')
  const menu = menus.find(menu => menu.id === item.menuId)
  const unit = item.recordUnit ?? menu?.unit
  const mode = item.mode ?? (menu ? 'quantity' : 'display')
  const needsMenu = (item.menuId !== undefined && (!menu || (unit !== menu.unit && item.unitChangeFrom === undefined))) ||
    (mode === 'quantity' && Boolean(item.pausedLink))
  const selected = needsMenu ? undefined : menu
  const groups = groupedMenus(settings, menus)
  return <fieldset className="fields">
    <label>種目名
      <span className="routine-name-field">
        <span aria-hidden="true">{item.name || ' '}</span>
        <textarea rows={1} value={item.name}
          onChange={event => change({ ...item, name: event.target.value.replace(/\n/g, ' ') })} />
      </span>
    </label>
    <fieldset className="routine-menu-selector">
      <legend>記録メニュー</legend>
      <p className="entry-note" role="status">選択中：{needsMenu ? '選び直してください' : selected ? menuLabel(selected) : 'なし'}</p>
      <button type="button" className="action" disabled={needsMenu} aria-pressed={!needsMenu && !selected}
        onClick={() => { if (selected) change(changeRoutineMode(item, undefined, menus)) }}>計画の表示のみ</button>
      {groups.map(group => <details className="menu-group" key={group.id} data-menu-category={group.name}>
        <summary onClick={({ currentTarget: summary }) => {
          const focused = summary.ownerDocument.activeElement
          if (summary.closest('details')?.open && summary.parentElement?.contains(focused) && !summary.contains(focused)) summary.focus()
        }}><MenuCategoryLabel category={group.id ? legacyCategory(group.id) ?? 'custom' : '未分類'} name={group.name} /><span>{group.menus.length}種目{group.menus.some(menu => menu.id === selected?.id) && ' · 選択中'}</span>
          <ChevronDown size={18} aria-hidden="true" /></summary>
        {group.menus.length ? <ul className="routine-menu-options">
          {group.menus.map(menu => <li key={menu.id}>
            <button type="button" className="action" aria-pressed={selected?.id === menu.id}
              onClick={() => { if (selected?.id !== menu.id) change(selectRoutineMenu(item, menu)) }}>
              {selected?.id === menu.id && <Check size={16} aria-hidden="true" />}
              <span>{menuLabel(menu)}</span>
            </button>
          </li>)}
        </ul> : <p className="hint">該当するメニューはありません。</p>}
      </details>)}
    </fieldset>
    {(item.menuId !== undefined || needsMenu) && <p className="hint">種目名は計画内の表示名です。記録先を変えるときはメニューを選び直せます。</p>}
    <label>記録方法<select value={mode} onChange={event => {
      const value = event.target.value
      change(changeRoutineMode(item, value === 'display' ? undefined : value as RoutineItem['mode'], menus))
    }}><option value="display">計画の表示のみ</option><option value="quantity">数量</option><option value="check">完了チェック</option></select></label>
    {mode === 'quantity' && <label>記録単位<select disabled={needsMenu || (!editUnit && item.menuId !== undefined)} value={unit ?? ''} onChange={event => {
      const value = (event.target.value || undefined) as Menu['unit'] | undefined
      if (menu && !value) return
      change({ ...item, mode: 'quantity', recordUnit: value, target: undefined,
        unitChangeFrom: menu && value !== menu.unit ? menu.unit : undefined })
    }}><option value="" disabled={!!menu}>単位を選ぶ</option>{units.map(value => <option key={value}>{value}</option>)}</select></label>}
    {item.unitChangeFrom && <p className="hint">単位変更は明日以降に適用します。新しい単位の記録先を保存時に設定します。</p>}
    {planGroups ? <div className="fields">
      <label>所属分類<select value={planGroupKey(item.group ?? '')} onChange={event => {
        change({ ...item, group: planGroups.find(group => planGroupKey(group) === event.target.value) })
      }}>
        <option value="">自動（既存の分類または未分類）</option>
        {planGroups.map(group => <option key={planGroupKey(group)} value={planGroupKey(group)}>{group}</option>)}
      </select></label>
      {addPlanGroup && <details className="excel-preview-group plan-group-create">
        <summary>新しい所属分類を追加</summary>
        <div className="fields">
          <label>新しい分類名<input value={newGroup} onChange={event => setNewGroup(event.target.value)} /></label>
          <button type="button" className="action" disabled={!planGroupKey(newGroup)} onClick={() => {
            const group = addPlanGroup(newGroup)
            if (group) { setNewGroup(''); change({ ...item, group }) }
          }}>追加して移動</button>
        </div>
      </details>}
    </div> : <label>所属グループ<input value={item.group ?? ''} onChange={event => change({ ...item, group: event.target.value })} /></label>}
    {selected && assignCategory && <label>記録メニュー分類（端末に即時保存）
      <select value={categoryIdForMenu(settings, selected)} onChange={event => assignCategory(selected, event.target.value)}>
        {settings.categories.map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select>
    </label>}
    <PracticeLocationField value={item.practiceLocation} inherited={selected?.practiceLocation}
      onChange={practiceLocation => change({ ...item, practiceLocation })} />
    <label>実施区分<select value={item.schedule} onChange={event => change({ ...item, schedule: event.target.value as RoutineItem['schedule'] })}>
      <option value="weekdays">曜日別</option><option value="daily">毎日</option><option value="conditional">条件付き・任意</option>
    </select></label>
    {item.schedule === 'weekdays' && <fieldset className="routine-weekdays"><legend>実施曜日</legend>
      {[1, 2, 3, 4, 5, 6, 0].map(day => <label className="checkbox" key={day}>
        <input type="checkbox" checked={item.weekdays.includes(day)} onChange={event => change({ ...item,
          weekdays: event.target.checked ? [...item.weekdays, day] : item.weekdays.filter(value => value !== day),
        })} />{weekdays[day]}
      </label>)}
    </fieldset>}
    {mode === 'quantity' && unit && <label>目標数量（{unit}・任意）<input type="number" value={item.target?.amount ?? ''} onChange={event => {
      const value = event.target.value
      change({ ...item, target: value ? { amount: Number(value), unit } : undefined })
    }} /></label>}
    <label>実施条件<input value={item.condition} onChange={event => change({ ...item, condition: event.target.value })} /></label>
    {item.note && <p className="hint">{item.note}</p>}
  </fieldset>
}

export function NewPlanMenu({ add }: { add: (menu: Omit<Menu, 'id'>) => void }) {
  const [name, setName] = useState('')
  const [unit, setUnit] = useState<Menu['unit']>('回')
  return <div className="fields">
    <label>新しい記録メニュー名<input value={name} onChange={event => setName(event.target.value)} /></label>
    <label>単位<select value={unit} onChange={event => setUnit(event.target.value as Menu['unit'])}>{units.map(value => <option key={value}>{value}</option>)}</select></label>
    <button type="button" className="action" disabled={!name.trim()} onClick={() => { add({ name: name.trim(), unit, category: 'その他', enabled: true }); setName('') }}>記録メニューを候補に追加</button>
  </div>
}

