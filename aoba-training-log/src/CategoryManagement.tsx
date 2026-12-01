import { useState, type FormEvent } from 'react'
import { deleteCustomCategory, moveCategory, saveCategory, type CategorySettings, type MenuCategory } from './menuCategories'

type ChangeCategories = (edit: (latest: CategorySettings) => CategorySettings) => boolean

function CategoryRow({ category, index, total, change, settings }: {
  category: MenuCategory; index: number; total: number; change: ChangeCategories; settings: CategorySettings
}) {
  const [draft, setDraft] = useState<string>()
  const { id, name } = category
  const [deleting, setDeleting] = useState(false)
  const [destination, setDestination] = useState('')
  const custom = id.startsWith('custom-')
  const count = settings.assignments.filter(row => row.categoryId === id).length
  function rename(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (draft !== undefined && change(latest => saveCategory(latest, draft, id))) setDraft(undefined)
  }
  return <li>
    <strong>{name}</strong> <small>{custom ? '追加分類' : '標準分類'}</small>
    <div className="form-actions">
      <button type="button" className="action" aria-label={name + 'の名称を変更'}
        onClick={() => setDraft(name)}>名称変更</button>
      <button type="button" className="action" aria-label={name + 'を上へ移動'}
        aria-disabled={index === 0} onClick={() => change(latest => moveCategory(latest, id, -1))}>上へ</button>
      <button type="button" className="action" aria-label={name + 'を下へ移動'}
        aria-disabled={index === total - 1} onClick={() => change(latest => moveCategory(latest, id, 1))}>下へ</button>
    </div>
    {custom && <button type="button" className="action" onClick={() => setDeleting(true)}>分類を削除</button>}
    {deleting && <div className="fields">
      <p>「{name}」を削除します。所属メニュー {count}件の記録は保持します。</p>
      {count > 0 && <label>移動先<select value={destination} onChange={event => setDestination(event.target.value)}>
        <option value="">選択してください</option>
        {settings.categories.filter(row => row.id !== id).map(row => <option key={row.id} value={row.id}>{row.name}</option>)}
      </select></label>}
      <button type="button" className="action danger" disabled={count > 0 && !destination}
        onClick={() => change(latest => deleteCustomCategory(latest, id, destination))}>確認して分類を削除</button>
      <button type="button" className="action" onClick={() => setDeleting(false)}>キャンセル</button>
    </div>}
    {draft !== undefined && <form className="fields editor" onSubmit={rename}>
      <label>新しい分類名<input autoFocus required value={draft} onChange={event => setDraft(event.target.value)} /></label>
      <div className="form-actions">
        <button type="submit" className="action filled">分類名を保存</button>
        <button type="button" className="action" onClick={() => setDraft(undefined)}>キャンセル</button>
      </div>
    </form>}
  </li>
}

export function CategoryManagement({ settings, change }: { settings: CategorySettings; change: ChangeCategories }) {
  const [name, setName] = useState('')
  return <details className="category-management">
    <summary>分類を管理</summary>
    <p className="hint">分類名・順番・メニューの所属はこのブラウザーに保存されます。他の端末とは同期されません。</p>
    <ol className="entries">
      {settings.categories.map((category, index) => <CategoryRow key={category.id} category={category}
        index={index} total={settings.categories.length} change={change} settings={settings} />)}
    </ol>
    <form className="fields editor" onSubmit={event => {
      event.preventDefault()
      if (change(latest => saveCategory(latest, name))) setName('')
    }}>
      <label>追加する分類名<input required value={name} onChange={event => setName(event.target.value)} /></label>
      <button type="submit" className="action filled">分類を追加</button>
    </form>
  </details>
}
