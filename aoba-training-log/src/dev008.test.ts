import 'fake-indexeddb/auto'
import { expect, test } from 'vitest'
import { createAccountStorage } from './accountStorage'
import { initialData } from './initialData'
import { monthlyPractice } from './trainingDays'
import { quickBaseline, saveQuickBatch, saveQuickRecord } from './quickRecord'
import type { Plan } from './model'

test('月間の予定・実績を日別集計し、未実施の当日と未来を分母から除外する', () => {
  const date = '2026-11-20'
  const plans: Plan[] = [
    { date: '2026-10-31', kind: '自主練', menuIds: [] },
    { date: '2026-11-18', kind: '自主練', menuIds: [] },
    { date: '2026-11-18', kind: 'チーム練習', menuIds: [] },
    { date: '2026-11-19', kind: 'チーム練習', menuIds: [] },
    { date, kind: '自主練', menuIds: [] },
    { date: '2026-11-21', kind: '自主練', menuIds: [] },
    { date: '2026-11-17', kind: '試合', menuIds: [] },
    { date: '2026-11-16', kind: '休養日' },
  ]
  let state = { ...initialData(), plans }
  for (const d of ['2026-11-16', '2026-11-17', '2026-11-18'] as const) {
    state = { ...state, ...saveQuickRecord(state, d, 'swing', '回', '自主練', { delta: 10 }), plans }
  }
  expect(monthlyPractice(state, date, date)).toEqual({ planned: 4, actual: 3, extra: 2, completed: 1, due: 2, rate: 50 })
  const today = saveQuickRecord(state, date, 'swing', '回', '自主練', { delta: 1 })
  expect(monthlyPractice(today, date, date)).toEqual({ planned: 4, actual: 4, extra: 2, completed: 2, due: 3, rate: 67 })
  expect(monthlyPractice({ ...today, plans: [] }, date, date)).toEqual({ planned: 0, actual: 4, extra: 4, completed: 0, due: 0, rate: null })
})

test('一括保存が失敗した場合は全件を保持し、古い下書きの再送を拒否する', () => {
  const date = '2026-11-20'
  const data = initialData()
  const menus = data.menus.filter(menu => menu.enabled).slice(0, 2)
  expect(menus).toHaveLength(2)
  const drafts = menus.map(menu => ({
    menuId: menu.id, unit: menu.unit, baseline: quickBaseline(data, date, menu), value: '21',
  }))
  const apply = (rows: typeof drafts) => saveQuickBatch(data, date, '自主練', rows)
  expect(() => apply([drafts[0], { ...drafts[1], value: '-2' }])).toThrow()
  expect(data.records).toEqual([])
  const saved = apply(drafts)
  expect(saved.records.map(record => record.amount)).toEqual([21, 21])
  expect(() => saveQuickBatch(saved, date, '自主練', drafts)).toThrow('記録またはメニューが変わりました')
})

test('保存失敗は永続データと同期世代を変更せず、別所有者へ反映しない', async () => {
  const date = '2026-11-20'
  const space = crypto.randomUUID()
  const a = createAccountStorage('A', space)
  const b = createAccountStorage('B', space)
  const initialA = await a.read()
  const initialB = await b.read()
  const [first, second] = initialA.data.menus.filter(menu => menu.enabled)
  const drafts = [first, second].map(menu => ({
    menuId: menu.id, unit: menu.unit, baseline: quickBaseline(initialA.data, date, menu), value: '12',
  }))
  await expect(a.save(data => saveQuickBatch(data, date, '自主練', [drafts[0], { ...drafts[1], value: '' }]))).rejects.toThrow()
  expect(await a.read()).toEqual(initialA)
  await a.save(data => saveQuickBatch(data, date, '自主練', drafts))
  expect((await a.read()).data.records).toHaveLength(2)
  expect(await b.read()).toEqual(initialB)
})
