import { expect, test } from 'vitest'
import { decodeBackup, encodeBackup } from './backup'
import { initialData } from './initialData'
import type { LocalDate, TrainingData, TrainingKind } from './model'
import { managementProgress, practicePointsStart } from './progress'
import { saveGoals, saveRecord, saveSkillGoal } from './training'
import { weeklyPractice } from './trainingDays'

const oldDay = '2026-12-01'
const monday = practicePointsStart
const weekend = '2026-12-13'
const mondayAfter = new Date(2026, 11, 14, 12)
const record = (data: TrainingData, date: LocalDate, kind: TrainingKind) =>
  saveRecord(data, { date, kind, menuId: 'swing', amount: '10', duration: '', note: '', rating: '' }, undefined, mondayAfter)

test('固定境界まで旧30pt・レベル・バッジを維持し、新ルールは週終了後だけ加算する', () => {
  const initial = saveGoals(initialData(), '1', '', new Date(2026, 11, 1, 12))
  const old = record(initial, oldDay, '試合')
  const oldProgress = managementProgress(old, new Date(2026, 11, 6, 12))
  expect(oldProgress).toMatchObject({ points: 40, level: 1 })
  expect(oldProgress.badges.find(b => b.id === 'goal')).toMatchObject({ earned: true })
  const planned: TrainingData = { ...old, plans: [{ date: monday, kind: '自主練', menuIds: ['swing'] },
    { date: weekend, kind: 'チーム練習', menuIds: [] }] }
  const partial = record(record(planned, monday, '自主練'), weekend, '自主練')
  expect(managementProgress(partial, mondayAfter).points).toBe(60)
  const corrected = { ...partial, records: partial.records.map(row => row.date === weekend ? { ...row, kind: 'チーム練習' as const } : row) }
  expect(managementProgress(corrected, new Date(2026, 11, 13, 12)).points).toBe(60)
  expect(managementProgress(corrected, mondayAfter).points).toBe(90)
  expect(managementProgress(corrected, mondayAfter).badges.find(b => b.id === 'goal'))
    .toEqual(oldProgress.badges.find(b => b.id === 'goal'))
  const restored = decodeBackup(encodeBackup(corrected, mondayAfter)).data
  expect(managementProgress(restored, mondayAfter)).toEqual(managementProgress(corrected, mondayAfter))
  expect(managementProgress(structuredClone(restored), mondayAfter)).toEqual(managementProgress(restored, mondayAfter))
})

test('技術目標を保存しても週目標履歴は同じ参照と値を保つ', () => {
  const data = saveGoals(initialData(), '3', '', new Date(2026, 11, 1))
  const next = saveSkillGoal(data, '姿勢を確認する', mondayAfter)
  expect(next.goals.filter(row => row.kind === 'weekly')).toEqual(data.goals)
  expect(next.goals[0]).toBe(data.goals[0])
})

test('月またぎの週、種類の照合、完了チェック、予定外、未来日を分類する', () => {
  const day = '2026-12-01'
  const data: TrainingData = { ...initialData(), plans: [
    { date: '2026-11-30', kind: '自主練', menuIds: [] }, { date: day, kind: 'チーム練習', menuIds: [] },
    { date: '2026-12-02', kind: '自主練', menuIds: [] }, { date: '2026-12-03', kind: '試合', menuIds: [] },
  ], routineCompletions: [{ date: '2026-11-30', itemId: 'check' }] }
  expect(weeklyPractice(record(data, day, '自主練'), day, day)).toEqual({ planned: 3, actual: 2, extra: 0, completed: 1, due: 1, rate: 100 })
  expect(weeklyPractice(data, day, '2026-12-02')).toEqual({ planned: 3, actual: 1, extra: 0, completed: 1, due: 2, rate: 50 })
})
