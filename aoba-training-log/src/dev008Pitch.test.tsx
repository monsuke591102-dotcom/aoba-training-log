import { expect, test } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { StrikeZone } from './BattingDiagrams'
import { initialData } from './initialData'
import { calculateMatchBattingStats } from './battingStats'
import { decodeBackup, encodeBackup, restoreChange } from './backup'
import { countPitches, fitsCountTerminal } from './pitchProgress'
import { emptyMatchDetails, initialPitchTypes, isMatchDetails, pitcherPitchType, requireCloudCompatibleMatchData, type Pitch } from './matchDetails'
import type { MatchEntry } from './model'

function pitch(result: Pitch['result'], order: number, pitcherId?: string): Pitch {
  return { id: 'p' + order, order, type: initialPitchTypes[2], result, pitcherId,
    location: { zone: 'point', x: .5, y: .5 } }
}

test('連続投球のB/Sと終端候補、部分記録・ファウル・例外', () => {
  const series = (results: Pitch['result'][]) => results.map((value, i) => pitch(value, i + 1))
  expect(countPitches(series(['ball','ball','ball','ball']), true)?.terminal?.result).toBe('walk')
  expect(countPitches(series(['calledStrike','swingingStrike','foul']), true)).toMatchObject({ strikes: 2, terminal: undefined })
  expect(countPitches(series(['calledStrike','swingingStrike','foulBunt']), true)?.terminal?.result).toBe('strikeoutBunt')
  expect(countPitches(series(['calledStrike','foul','swingingStrike','ball']), true)?.invalid).toBe(true)
  expect(countPitches(series(['calledStrike','foul','calledStrike']), true)?.terminal?.result).toBe('strikeoutLooking')
  expect(countPitches(series(['calledStrike','foul','calledStrike']), false)).toBeUndefined()
  expect(countPitches([pitch('ball', 2)], true)).toBeUndefined()
  expect(fitsCountTerminal('strikeoutSwinging', 'droppedThirdStrike')).toBe(true)
  expect(fitsCountTerminal('strikeoutBunt', 'droppedThirdStrike')).toBe(false)
})

test('左右反転は指定した既定球種だけに適用し、各投球の参照先で描画する', () => {
  expect(initialPitchTypes.map(type => pitcherPitchType(type, 'left').symbol)).toEqual(['●', '◢', '▶', '▼', '◀'])
  expect(initialPitchTypes.map(type => pitcherPitchType(type, 'unknown').symbol)).toEqual(['●', '◣', '◀', '▼', '▶'])
  const custom = { id:'custom-slider', name:'自作球種', symbol:'◀' }
  expect(pitcherPitchType(custom, 'left')).toBe(custom)
  const html = renderToStaticMarkup(<StrikeZone pitchers={[{id:'a',hand:'right'},{id:'b',hand:'left'}]}
    pitches={[pitch('ball', 1, 'a'),pitch('foul', 2, 'b')]} />)
  expect(html).toMatch(/data-symbol="◀" data-tone="ball".*data-symbol="▶" data-tone="strike"/)
  expect(pitch('ball', 1, 'a').location).toEqual({ zone:'point', x:.5, y:.5 })
})

test('終球リンクで四球を青、バント三振を赤、振り逃げと曖昧な打球を赤にしない', () => {
  const end = (result: Pitch['result'], plateResult: React.ComponentProps<typeof StrikeZone>['plateResult'], terminal = true) =>
    renderToStaticMarkup(<StrikeZone pitches={[pitch(result, 1)]} plateResult={plateResult} terminalPitchId={terminal ? 'p1' : undefined}/>)
  expect(end('ball', 'walk')).toContain('data-tone="hit"')
  expect(end('ball', 'walk', false)).toContain('data-tone="ball"')
  expect(end('foulBunt', 'strikeoutBunt')).toContain('data-tone="out"')
  expect(end('swingingStrike', 'droppedThirdStrike')).not.toContain('data-tone="out"')
  expect(end('inPlayNonHit', 'sacrificeFly')).toContain('data-tone="neutral"')
})

test('打撃分類、v6の往復・破壊的置換拒否・参照検証・同期送信拒否', () => {
  const details = { ...emptyMatchDetails(), version:5 as const, pitchers:[{id:'a',hand:'left' as const}], currentPitcherId:'a',
    plateAppearances:[{ id:'plate',order:1,status:'complete' as const,result:'strikeoutBunt' as const,
      pitches:[pitch('foulBunt',1,'a')],terminalPitchId:'p1' }] }
  const row: MatchEntry = { id:'game',date:'2026-11-29',createdAt:'2026-11-29T00:00:00.000Z',
    updatedAt:'2026-11-29T00:00:00.000Z',good:'',improve:'',details }
  const data = { ...initialData(),matches:[row] }
  expect(calculateMatchBattingStats(row)).toMatchObject({ ab:1, so:1, buntStrikeouts:1, swingingStrikeouts:0, lookingStrikeouts:0 })
  expect(isMatchDetails({ ...details, version:4 })).toBe(false)
  expect(isMatchDetails({ ...details, pitchers:[] })).toBe(false)
  expect(isMatchDetails({ ...details, plateAppearances:[{...details.plateAppearances[0],terminalPitchId:'missing'}] })).toBe(false)
  expect(decodeBackup(encodeBackup(data))).toMatchObject({backupVersion:6,data})
  expect(() => requireCloudCompatibleMatchData(data)).toThrow()
  const edited = decodeBackup(encodeBackup({ ...data, matches:[{...row,details:{...details,pitchers:[{id:'a',hand:'right'}]}}] }))
  expect(() => restoreChange(edited,data,true)(data)).toThrow('投手・終球')
  expect(restoreChange(edited,data,true,true)(data)).toEqual(edited.data)
  expect(restoreChange(decodeBackup(encodeBackup(initialData())), data, true)(data).matches).toEqual([row])
})
