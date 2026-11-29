import type { Pitch, PlateAppearance } from './matchDetails'

type Result = NonNullable<PlateAppearance['result']>
export const outReasons = ['groundOut', 'flyOut', 'lineOut', 'popOut', 'strikeoutSwinging', 'strikeoutLooking',
  'strikeoutBunt', 'sacrificeBunt', 'sacrificeFly', 'doublePlay', 'triplePlay', 'otherOut'] as const
export const reachedReasons = ['single', 'double', 'triple', 'homeRun', 'walk', 'hitByPitch', 'reachedOnError',
  'fieldersChoice', 'droppedThirdStrike', 'interference'] as const
export const ambiguousOutcome = (result: PlateAppearance['result']) =>
  result === 'sacrificeBunt' || result === 'sacrificeFly' || result === 'fieldersChoice'

export function countPitches(pitches: readonly Pitch[], known: boolean) {
  let balls = 0
  let strikes = 0
  let terminal: { id: string; result: Result } | undefined
  if (!known || pitches.some((pitch, index) => pitch.order !== index + 1)) return undefined
  for (const pitch of pitches) {
    if (terminal) return { balls, strikes, terminal, invalid: true }
    let result: Result | undefined
    switch (pitch.result) {
      case 'ball': if (balls === 3) result = 'walk'; else balls++; break
      case 'calledStrike': if (strikes === 2) result = 'strikeoutLooking'; else strikes++; break
      case 'swingingStrike': if (strikes === 2) result = 'strikeoutSwinging'; else strikes++; break
      case 'foulBunt': if (strikes === 2) result = 'strikeoutBunt'; else strikes++; break
      case 'foul': strikes = Math.min(2, strikes + 1); break
    }
    if (result) terminal = { id: pitch.id, result }
  }
  return { balls, strikes, terminal, invalid: false }
}

export function fitsCountTerminal(candidate: Result, chosen: PlateAppearance['result']) {
  return chosen === candidate || (candidate === 'strikeoutSwinging' || candidate === 'strikeoutLooking') && chosen === 'droppedThirdStrike'
}
