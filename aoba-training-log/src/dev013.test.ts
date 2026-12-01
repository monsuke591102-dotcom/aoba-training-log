import { expect, test } from 'vitest'
import { initialData } from './initialData'
import { saveRecord } from './training'
import { dailyStats, managementProgress, periodAchievement } from './progress'
import { monthlyPractice } from './trainingDays'
import type { RoutineItem, TrainingData, TrainingKind } from './model'

const date = '2026-11-30'
const now = new Date(2026, 10, 30, 12)
const base = { schedule: 'daily', weekdays: [], condition: '', note: '' } as const
const items: RoutineItem[] = [
  { ...base, weekdays: [], id: 'swing', name: '素振り', menuId: 'swing', target: { amount: 100, unit: '回' } },
  { ...base, weekdays: [], id: 'tee', name: 'ティーバッティング', menuId: 'tee', target: { amount: 50, unit: '球' } },
  { ...base, weekdays: [], id: 'stretch', name: '二軸バランス', menuId: 'stretch', target: { amount: 5, unit: '分' } },
  { ...base, weekdays: [], id: 'check', name: '体幹トレ＋ストレッチ', mode: 'check' },
  { ...base, weekdays: [], id: 'vision', name: 'ビジョントレーニング', menuId: 'notebook' },
]
function add(data: TrainingData, menuId: string, amount: string, kind: TrainingKind = '自主練') {
  return saveRecord(data, { date, menuId, kind, amount, note: '', rating: '', duration: '' }, undefined, now)
}
function fixture(): TrainingData {
  const seed: TrainingData = { ...initialData(),
    menus: initialData().menus.map(menu => menu.id === 'stretch' ? { ...menu, unit: '分' } : menu),
    plans: [{ date, kind: '自主練', menuIds: ['swing'] }],
    routineVersions: [{ id: 'plan', startsOn: date, items }],
    routineCompletions: [{ date, itemId: 'check' }],
  }
  return add(add(add(seed, 'swing', '100'), 'tee', '75'), 'stretch', '3')
}

test('達成率は72％。予定外・異なる活動種別・重複予定で変化しない', () => {
  const data = add(add(fixture(), 'throw', '10'), 'notebook', '100', 'チーム練習')
  expect(dailyStats(data, date, date).rate).toBe(72)
  expect(dailyStats(data, date, date).entries.map(entry => entry.score).sort()).toEqual([0, .6, 1, 1, 1])
  expect(periodAchievement(data, 'week', date).rate).toBe(72)
  expect(periodAchievement(data, 'month', date).rate).toBe(72)
  expect(dailyStats(data, '2026-12-01', date).rate).toBeNull()
  expect(managementProgress(data, now).points).toBe(10)
})

test('見送りと未記録は異なる。等重みでは完全達成メニューが増えると率が上がる', () => {
  const data = fixture()
  const skipped: TrainingData = { ...data, skippedMenus: [{ date, menuId: 'notebook', menuName: '野球ノート',
    reason: '予定変更', note: '', createdAt: now.toISOString(), updatedAt: now.toISOString() }] }
  expect(dailyStats(skipped, date, date).rate).toBe(90)
  const split = add({ ...data, routineVersions: [{ id: 'plan', startsOn: date,
    items: [...items, { ...items[0], id: 'split', menuId: 'throw', target: { amount: 10, unit: '球' } }] }] }, 'throw', '10')
  expect(dailyStats(split, date, date).rate).toBe(77)
})

test('計画由来の自主練は試合予定と共存し、完了チェックだけでも実績日になる', () => {
  const seed: TrainingData = { ...fixture(), plans: [{ date, kind: '試合', menuIds: [] }], records: [] }
  expect(monthlyPractice(seed, date, date)).toEqual({ planned: 1, actual: 1, extra: 0, completed: 1, due: 1, rate: 100 })
  expect(managementProgress(seed, now)).toMatchObject({ points: 10 })
  expect(managementProgress(seed, now).badges[0]).toMatchObject({ earned: true, earnedAt: undefined })
})

test('期間は日数より評価単位数で加重し、場所の割当だけでは達成率が変わらない', () => {
  const data = fixture()
  const second = '2026-12-01'
  const next: TrainingData = { ...data, routineVersions: [...data.routineVersions!, {
    id: 'next', startsOn: second, items: [items[0]],
  }] }
  // 11/30 は 5単位で3.6、12/1 は1単位で0。日率平均の36%とは異なる。
  expect(periodAchievement(next, 'week', second).rate).toBe(60)
  const indoor: TrainingData = { ...data, routineVersions: [{
    id: 'plan', startsOn: date, items: items.map((item, i) => ({ ...item, practiceLocation: i ? 'indoor' : 'outdoor' })),
  }] }
  expect(dailyStats(indoor, date, date).rate).toBe(72)
})

test('予定消化では同日の別種別だけを完了にせず、当日の未消化は分母から外す', () => {
  const data = add({ ...initialData(), plans: [{ date, kind: 'チーム練習', menuIds: [] }] }, 'swing', '10')
  expect(monthlyPractice(data, date, date)).toEqual({ planned: 1, actual: 1, extra: 0, completed: 0, due: 0, rate: null })
  expect(monthlyPractice(data, date, '2026-12-01').rate).toBe(0)
  expect(monthlyPractice(add(data, 'tee', '10', 'チーム練習'), date, date).rate).toBe(100)
})