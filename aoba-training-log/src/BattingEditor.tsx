import { useEffect, useId, useRef, useState } from 'react'
import { BallField, PitchColorLegend, pitchToneResolver, StrikeZone } from './BattingDiagrams'
import { contactPitchResult, displayPitchType, initialPitchTypes, pitchResultError, pitcherPitchType, positions, type MatchDetails, type OpposingPitcher, type Pitch, type PitchLocation, type PitchTypeSnapshot, type PlateAppearance } from './matchDetails'
import { updateMatchDetails, type MatchTarget } from './matches'
import { errorMessage, type Commit } from './recordFeedback'
import { InputError } from './training'
import { ambiguousOutcome, countPitches, fitsCountTerminal, outReasons, reachedReasons } from './pitchProgress'
import { useMatchSaveBar } from './useMatchSaveBar'

export const resultLabels: Record<NonNullable<PlateAppearance['result']>, string> = {
  single: '単打', double: '二塁打', triple: '三塁打', homeRun: '本塁打',
  groundOut: 'ゴロアウト', flyOut: 'フライアウト', lineOut: 'ライナーアウト', popOut: 'ポップフライアウト',
  doublePlay: '併殺', triplePlay: '三重殺', strikeoutSwinging: '空振り三振', strikeoutLooking: '見逃し三振', strikeoutBunt: 'バントファウル三振',
  walk: '四球', hitByPitch: '死球', reachedOnError: '失策出塁', fieldersChoice: '野手選択',
  sacrificeBunt: '犠打成功', sacrificeFly: '犠飛', interference: '妨害による出塁',
  droppedThirdStrike: '振り逃げ', otherOut: 'その他のアウト',
}
export const droppedThirdStrikeLabels = { swinging: '空振り', looking: '見逃し' } as const
const enablesStrikeoutClassification = __STRIKEOUT_CLASSIFICATION__
export const ballLabels = { grounder: 'ゴロ', liner: 'ライナー', fly: 'フライ', popup: 'ポップフライ', bunt: 'バント' } as const
const buntLabels = { attempted: '試行', succeeded: '成功', failed: '失敗' } as const
const pitchLabels: Record<Pitch['result'], string> = {
  calledStrike: '見逃し', swingingStrike: '空振り', foul: 'ファウル', foulBunt: 'バントファウル',
  ball: 'ボール', hit: '打球（安打）', inPlayNonHit: '打球（安打以外）', inPlay: '打球（旧記録）', hitByPitch: '死球', terminalUnknown: '打席終了（投球内容不明）',
}
export const positionLabels: Record<typeof positions[number], string> = {
  P: '投手', C: '捕手', '1B': '一塁手', '2B': '二塁手', '3B': '三塁手',
  SS: '遊撃手', LF: '左翼手', CF: '中堅手', RF: '右翼手',
}
export const reflections = [['feel', '手応え・良かったこと'], ['reflection', '反省点'], ['improvement', '改善点・次に意識すること']] as const
const missingResult = '確定するには打席結果を選んでください。'
type PitchDraft = { id?: string; type?: PitchTypeSnapshot; location?: PitchLocation; result?: Pitch['result'] }

function nextOrder(rows: { order: number }[]) {
  return rows.reduce((max, row) => Math.max(max, row.order), 0) + 1
}

function CountSelect({ label, symbol, max, value, onChange }: {
  label: string; symbol: 'B' | 'S' | 'O'; max: number; value: string; onChange: (value: string) => void
}) {
  return <label><span className={'count-dot count-' + symbol}>{symbol}</span> {label}
    <select value={value} onChange={event => onChange(event.target.value)}>
      <option value="">未入力</option>
      {Array.from({ length: max + 1 }, (_, n) => <option key={n} value={n}>{n}</option>)}
    </select>
  </label>
}

const pitchNameKey = (name: string) => name.normalize('NFKC').trim().toLowerCase()

export function pitchCatalog(appearances: readonly PlateAppearance[], previous?: PlateAppearance) {
  const types = new Map<string, PitchTypeSnapshot>(initialPitchTypes.map(type => [pitchNameKey(type.name), type]))
  for (const plate of [...(previous ? [previous] : []), ...appearances]) {
    for (const pitch of plate.pitches ?? []) {
      const type = displayPitchType(pitch.type)
      const key = pitchNameKey(type.name)
      if (!types.has(key)) types.set(key, type)
    }
  }
  return [...types.values()]
}

export function BattingEditor({ target, appearances, ownerAppearances, commit, onClose, details }: {
  details?: MatchDetails; target: MatchTarget; appearances: PlateAppearance[]; ownerAppearances?: PlateAppearance[]; commit: Commit; onClose: () => void
}) {
  const [editing, setEditing] = useState<PlateAppearance | null | undefined>()
  const [deleting, setDeleting] = useState<string>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const pending = useRef(false)

  async function remove(appearance: PlateAppearance) {
    if (pending.current || (!enablesStrikeoutClassification && appearance.droppedThirdStrikeKind)) return
    pending.current = true
    setBusy(true)
    setError('')
    try {
      await commit(data => updateMatchDetails(data, target, details => {
        if ([...details.baserunning, ...details.fielding].some(play => play.plateAppearanceId === appearance.id)) {
          throw new InputError('走塁・守備記録に紐づく打席は削除できません。')
        }
        return { ...details, plateAppearances: details.plateAppearances.filter(row => row.id !== appearance.id) }
      }))
      setDeleting(undefined)
    } catch (error) { setError(errorMessage(error)) }
    finally { pending.current = false; setBusy(false) }
  }

  if (editing !== undefined) {
    return <PlateEditor previous={editing ?? undefined} order={editing?.order ?? nextOrder(appearances)}
      details={details} target={target} ownerAppearances={ownerAppearances} commit={commit} onClose={() => setEditing(undefined)} />
  }
  return <section className="card batting-editor">
    <button type="button" className="action" disabled={busy} onClick={onClose}>練習履歴へ戻る</button>
    <h2>打席一覧</h2>
    {!appearances.length && <p className="hint">打席はまだありません。</p>}
    <ul className="entries">
      {[...appearances].sort((a, b) => a.order - b.order).map(row => <li key={row.id}>
        <p className="entry-title">第{row.order}打席 <span>{row.status === 'draft' ? '下書き' : '確定'}</span></p>
        <p className="hint">{row.result ? resultLabels[row.result] : '結果未入力'}
          {row.result === 'droppedThirdStrike' && '（' + (row.droppedThirdStrikeKind ? droppedThirdStrikeLabels[row.droppedThirdStrikeKind] : '詳細不明') + '）'}
          {' · 記録投球数 '}{row.pitches?.length ?? 0}球</p>
        {deleting === row.id ? <div className="confirmation" role="group" aria-label={`第${row.order}打席の削除確認`}>
          <p>この打席と投球・振り返りを削除しますか？</p>
          <div className="form-actions">
            <button type="button" className="action danger" disabled={busy} onClick={() => void remove(row)}>打席を削除する</button>
            <button type="button" className="action" disabled={busy} onClick={() => { setDeleting(undefined); setError('') }}>キャンセル</button>
          </div>
        </div> : <div className="form-actions">
          <button type="button" className="action" disabled={busy} onClick={() => setEditing(row)}>第{row.order}打席を編集</button>
          <button type="button" className="action" disabled={busy || (!enablesStrikeoutClassification && !!row.droppedThirdStrikeKind)}
            onClick={() => { setDeleting(row.id); setError('') }}>第{row.order}打席を削除</button>
        </div>}
      </li>)}
    </ul>
    <button type="button" className="action filled" disabled={busy} onClick={() => setEditing(null)}>打席を追加</button>
    {error && <p role="alert" className="error">{error}</p>}
  </section>
}

export function PlateEditor({ previous, order, target, ownerAppearances = [], commit, onClose, details }: {
  details?: MatchDetails; previous?: PlateAppearance; order: number; target: MatchTarget; ownerAppearances?: PlateAppearance[]; commit: Commit; onClose: () => void
}) {
  const [plate, setPlate] = useState<PlateAppearance>(() => previous ?? { id: crypto.randomUUID(), order, status: 'draft' })
  const [initialPitchers] = useState(details?.pitchers ?? [])
  const [initialActivePitcherId] = useState(details?.currentPitcherId)
  const [pitchers, setPitchers] = useState<OpposingPitcher[]>(details?.pitchers ?? [])
  const [activePitcherId, setActivePitcherId] = useState(details?.currentPitcherId)
  const [pitcherId, setPitcherId] = useState(previous ? previous.pitches?.at(-1)?.pitcherId : details?.currentPitcherId ?? details?.pitchers?.at(-1)?.id)
  const [fullSequence, setFullSequence] = useState(!previous || previous.pitchSequenceComplete === true)
  const pitchAccepted = useRef<PlateAppearance | undefined>(undefined)
  const [correctablePitchId, setCorrectablePitchId] = useState<string>()
  const sequenceBefore = useRef<{ plate: PlateAppearance; manualTerminal?: Pitch } | undefined>(undefined)
  const [manualTerminal, setManualTerminal] = useState<Pitch>()
  const [endGroup, setEndGroup] = useState<'out' | 'reached'>('out')
  const [pitch, setPitch] = useState<PitchDraft>({})
  const [catalog, setCatalog] = useState(() => pitchCatalog(ownerAppearances, previous))
  const [contactPending, setContactPending] = useState(false)
  const [extraPitch, setExtraPitch] = useState('')
  const [rbiInput, setRbiInput] = useState(plate.rbi?.toString() ?? '')
  const [balls, setBalls] = useState(plate.beforeFinalPitch?.balls.toString() ?? '')
  const [strikes, setStrikes] = useState(plate.beforeFinalPitch?.strikes.toString() ?? '')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const pending = useRef(false)
  const { editor, saveBar } = useMatchSaveBar()
  const tabId = useId()
  const pitches = [...(plate.pitches ?? [])].sort((a, b) => a.order - b.order)
  const editedPitch = pitches.find(row => row.id === pitch.id)
  const correctablePitch = pitches.find(row => row.id === correctablePitchId)
  const editedType = editedPitch && displayPitchType(editedPitch.type)
  const pitchTypes = catalog.map(type => editedType && pitchNameKey(type.name) === pitchNameKey(editedType.name) ? editedType : type)
  const handOf = (id?: string) => pitchers.find(item => item.id === id)?.hand
  const displayedHand = handOf(editedPitch ? editedPitch.pitcherId : pitcherId)
  const count = countPitches(pitches, fullSequence)
  const toneFor = pitchToneResolver({ pitches, plateResult: plate.result,
    confirmed: plate.status === 'complete' || !!manualTerminal && pitches.at(-1) === manualTerminal && plate.terminalPitchId === manualTerminal.id,
    pitchCount: plate.pitchCount, terminalPitchId: plate.terminalPitchId, batterOutcome: plate.batterOutcome })
  const dirty = plate !== previous && (previous !== undefined || pitches.length > 0 || !!plate.result ||
    plate.outs !== undefined || !!plate.fieldPoint || plate.batterSide !== undefined || !!plate.battedBall ||
    !!plate.bunt || reflections.some(([key]) => !!plate[key])) || pitchers !== details?.pitchers && pitchers.length > 0 ||
    activePitcherId !== details?.currentPitcherId || rbiInput !== (previous?.rbi?.toString() ?? '') ||
    balls !== (previous?.beforeFinalPitch?.balls.toString() ?? '') || strikes !== (previous?.beforeFinalPitch?.strikes.toString() ?? '') ||
    fullSequence !== (!previous || previous.pitchSequenceComplete === true) || !!(pitch.type || pitch.location || pitch.id)
  useEffect(() => {
    if (!dirty) return
    function warn(event: BeforeUnloadEvent) { event.preventDefault(); event.returnValue = '' }
    function leave(event: Event) {
      if (!window.confirm('未保存の打席を破棄しますか？')) event.preventDefault()
    }
    window.addEventListener('aoba-check-plate-draft', leave)
    window.addEventListener('beforeunload', warn)
    return () => {
      window.removeEventListener('beforeunload', warn)
      window.removeEventListener('aoba-check-plate-draft', leave)
    }
  }, [dirty])

  function selectPitcher(next: string | undefined) {
    setPitcherId(next)
    if (!previous || previous.status === 'draft' && activePitcherId === pitcherId && plate.order === Math.max(0, ...(details?.plateAppearances ?? []).map(row => row.order))) {
      setActivePitcherId(next)
    }
  }

  const previewPitch = pitch.location && pitch.type ? {
    id: pitch.id ?? tabId + '-pending', order: editedPitch?.order ?? nextOrder(pitches), location: pitch.location, type: pitch.type, result: pitch.result, pitcherId: editedPitch ? editedPitch.pitcherId : pitcherId,
  } : undefined
  function selectPitchType(type: PitchTypeSnapshot) {
    setCorrectablePitchId(undefined)
    setPitch(current => ({ ...current, type: current.type && displayPitchType(current.type).id === type.id &&
      pitchNameKey(displayPitchType(current.type).name) === pitchNameKey(type.name) ? current.type : type }))
  }
  const pitchPending = Boolean(pitch.id || pitch.type || pitch.location || pitch.result)
  const resultPitch = pitchPending ? pitch : correctablePitch
  const canChoosePitchResult = !!(resultPitch?.location && resultPitch.type &&
    (resultPitch.id || !plate.terminalPitchId))
  const update = (patch: Partial<PlateAppearance>) => setPlate(current => ({ ...current, ...patch }))

  function savePitch(result?: Pitch['result'], selectedResult?: PlateAppearance['result']) {
    const { id, location, type } = resultPitch ?? {}
    if (!location || !result || !type || pitchAccepted.current === plate) return
    const earlier = pitches.find(row => row.id === id)
    const row: Pitch = { id: earlier?.id ?? crypto.randomUUID(), order: earlier?.order ?? nextOrder(pitches), location, result, type,
      pitcherId: earlier ? earlier.pitcherId : pitcherId }
    const next = earlier ? pitches.map(item => item.id === earlier.id ? row : item) : [...pitches, row]
    const timeline = countPitches(next, fullSequence)
    const sequenceError = pitchResultError({ pitches: next })
    if (timeline?.invalid || sequenceError || selectedResult && row !== next.at(-1)) {
      setError(sequenceError ?? '打席が終わる投球は最後の球にしてください。')
      return
    }
    const countResult = selectedResult === 'walk' || selectedResult === 'strikeoutSwinging' ||
      selectedResult === 'strikeoutLooking' || selectedResult === 'strikeoutBunt'
    if (selectedResult && timeline && (timeline.terminal
      ? !fitsCountTerminal(timeline.terminal.result, selectedResult) : countResult)) {
      setError('投球カウントと打席結果が一致しません。投球履歴を確認してください。')
      return
    }
    if (earlier?.id !== correctablePitchId || !sequenceBefore.current) {
      sequenceBefore.current = { plate, manualTerminal }
    }
    if (!previous && !earlier && pitcherId) setActivePitcherId(pitcherId)
    pitchAccepted.current = plate
    setCorrectablePitchId(row.id)
    if (!selectedResult && earlier?.result === result) {
      if (manualTerminal === earlier) setManualTerminal(row)
      update({ pitches: next })
      setPitch({})
      setContactPending(false)
      setError('')
      return
    }
    const formerlyCounted = count?.terminal?.id === plate.terminalPitchId && count?.terminal !== undefined
    const kept = plate.terminalPitchId && plate.terminalPitchId !== row.id && (!formerlyCounted || timeline?.terminal)
      ? plate.terminalPitchId : undefined
    const retainedResult = !plate.terminalPitchId || kept ? plate.result : undefined
    const chosen = selectedResult ?? (timeline?.terminal && retainedResult && fitsCountTerminal(timeline.terminal.result, retainedResult)
      ? retainedResult : timeline?.terminal?.result) ?? retainedResult
    const terminalPitchId = selectedResult ? row.id : timeline?.terminal?.id ?? kept
    if (selectedResult) setManualTerminal(row)
    else if (manualTerminal === earlier) setManualTerminal(undefined)
    update({ pitches: next, result: chosen, terminalPitchId,
      batterOutcome: selectedResult && ambiguousOutcome(selectedResult) ? endGroup : chosen === plate.result ? plate.batterOutcome : undefined,
      errorPosition: chosen === 'reachedOnError' ? plate.errorPosition : undefined,
      droppedThirdStrikeKind: chosen === 'droppedThirdStrike' ? plate.droppedThirdStrikeKind : undefined })
    setPitch({})
    setContactPending(false)
    setError('')
  }

  function changePlateResult(result: PlateAppearance['result']) {
    const contact = contactPitchResult(result)
    const terminalResults: Partial<Record<NonNullable<PlateAppearance['result']>, Pitch['result']>> = {
      walk: 'ball', hitByPitch: 'hitByPitch', strikeoutLooking: 'calledStrike',
      strikeoutSwinging: 'swingingStrike', strikeoutBunt: 'foulBunt',
      droppedThirdStrike: 'terminalUnknown', interference: 'terminalUnknown', otherOut: 'terminalUnknown',
    }
    if (contactPending && result) {
      const droppedPitch = result === 'droppedThirdStrike' && (pitch.result === 'calledStrike' || pitch.result === 'swingingStrike')
        ? pitch.result : undefined
      savePitch(droppedPitch ?? contact ?? terminalResults[result] ?? 'terminalUnknown', result)
      return
    }
    const terminal = pitches.at(-1)
    const hasContact = terminal?.result === 'hit' || terminal?.result === 'inPlayNonHit'
    if (hasContact && result && !contact) {
      setError('最後の投球は打球です。先に投球履歴で最後の投球を訂正または削除してください。')
      return
    }
    if (count?.terminal && !fitsCountTerminal(count.terminal.result, result)) {
      setError('このカウントでは、その打席結果を確定できません。投球履歴を訂正してください。')
      return
    }
    update({ result, errorPosition: result === 'reachedOnError' ? plate.errorPosition : undefined,
      batterOutcome: result === plate.result ? plate.batterOutcome : undefined,
      droppedThirdStrikeKind: result === 'droppedThirdStrike' ? plate.droppedThirdStrikeKind : undefined,
      terminalPitchId: result && (result === plate.result || count?.terminal || hasContact) ? plate.terminalPitchId : undefined,
      ...(hasContact && contact && { pitches: pitches.map(row => row === terminal ? { ...row, result: contact } : row) }) })
    setError('')
  }

  function replacePitchHistory(rows: Pitch[]) {
    const timeline = countPitches(rows, fullSequence)
    const oldTerminal = plate.terminalPitchId
    const formerlyCounted = count?.terminal?.id === oldTerminal && count?.terminal !== undefined
    const kept = oldTerminal && rows.at(-1)?.id === oldTerminal && (!formerlyCounted || timeline?.terminal)
    const chosen = timeline?.terminal && !timeline.invalid && fitsCountTerminal(timeline.terminal.result, plate.result)
      ? plate.result : timeline?.terminal?.result ?? (kept || !oldTerminal ? plate.result : undefined)
    sequenceBefore.current = { plate, manualTerminal }
    update({ pitches: rows, result: chosen, terminalPitchId: timeline?.terminal?.id ?? (kept ? oldTerminal : undefined),
      batterOutcome: chosen === plate.result ? plate.batterOutcome : undefined,
      errorPosition: chosen === 'reachedOnError' ? plate.errorPosition : undefined,
      droppedThirdStrikeKind: chosen === 'droppedThirdStrike' ? plate.droppedThirdStrikeKind : undefined })
    setPitch({})
    setContactPending(false)
    setCorrectablePitchId(undefined)
    setError('')
  }

  async function save(status: PlateAppearance['status']) {
    if (pending.current) return
    setError('')
    if (pitchPending) { setError('入力中の投球は、結果と必要な詳細を選ぶか、投球の選択を取り消してください。'); return }
    if ((balls === '') !== (strikes === '')) { setError('最終投球前カウントはBとSを両方指定してください。'); return }
    if (status === 'complete' && !plate.result) { setError(missingResult); return }
    if (count?.invalid || count?.terminal && !fitsCountTerminal(count.terminal.result, plate.result)) {
      setError('投球履歴と打席結果が一致しません。投球履歴を確認してください。')
      return
    }
    const resultError = pitchResultError(plate)
    if (resultError) { setError(resultError); return }
    const rbiText = rbiInput.trim()
    const rbi = rbiText === '' ? undefined : Number(rbiText)
    if (rbi !== undefined && (!/^\d+$/.test(rbiText) || !Number.isSafeInteger(rbi))) {
      setError('打点は0以上の正確に記録できる整数で入力してください。')
      return
    }
    pending.current = true
    setBusy(true)
    const next = { ...plate, status, rbi, pitchSequenceComplete: fullSequence && pitches.length ? true as const : undefined,
      beforeFinalPitch: balls === '' ? undefined : { balls: Number(balls), strikes: Number(strikes) } }
    try {
      await commit(data => updateMatchDetails(data, target, details => {
        const rows = details.plateAppearances
        const stored = rows.find(row => row.id === next.id)
        if (previous && (!stored || JSON.stringify(previous) !== JSON.stringify(stored))) {
          throw new InputError('この打席は別の操作で変更されました。内容を確認してから編集し直してください。')
        }
        if (JSON.stringify(details.pitchers ?? []) !== JSON.stringify(initialPitchers) ||
          details.currentPitcherId !== initialActivePitcherId) throw new InputError('投手設定が別の操作で変更されました。')
        return { ...details, pitchers: pitchers.length ? pitchers : undefined, currentPitcherId: activePitcherId, plateAppearances: previous
          ? rows.map(row => row.id === next.id ? next : row)
          : [...rows, { ...next, order: nextOrder(rows) }] }
      }))
      onClose()
    } catch (error) { setError(errorMessage(error)) }
    finally { pending.current = false; setBusy(false) }
  }

  if (!enablesStrikeoutClassification && (previous?.droppedThirdStrikeKind || details?.version === 5)) return <section className="card">
    <p>新形式の情報を保護するため、この互換版ではこの打席を読み取り専用で扱います。</p>
    <button type="button" className="action" onClick={onClose}>戻る</button>
  </section>

  return <section className="card batting-editor batting-editor-with-save" ref={editor}>
    <h2>第{plate.order}打席</h2>
    <fieldset className="batting-form" disabled={busy}>
      <p role="status">第{editedPitch?.order ?? nextOrder(pitches)}球 · B {count?.balls ?? '不明'} · S {count?.strikes ?? '不明'} · O {plate.outs ?? '不明'}</p>
      <fieldset className="pitcher-controls">
        <label className="pitcher-selection">
          <span>相手投手</span>
          {pitchers.length > 0 ? <span className="pitcher-select-wrap">
            <select className="action pitcher-select" value={pitcherId ?? ''} disabled={pitchPending}
              onChange={event => selectPitcher(event.target.value || undefined)}>
              <option value="">未設定</option>{pitchers.map((item, index) => <option value={item.id} key={item.id}>投手{index + 1}</option>)}
            </select>
          </span> : <span>未設定</span>}
        </label>
        <div className="pitcher-hands" role="group" aria-label="投手の利き腕">
          {([['right', '右投手'], ['left', '左投手'], ['unknown', '不明']] as const).map(([hand, label]) =>
            <button key={hand} type="button" className="action" aria-pressed={!!pitcherId && handOf(pitcherId) === hand}
              disabled={pitchPending || (!pitcherId && pitchers.length > 0)} onClick={() => {
                if (pitcherId) setPitchers(rows => rows.map(item => item.id === pitcherId ? { ...item, hand } : item))
                else {
                  const id = crypto.randomUUID()
                  setPitchers([{ id, hand }])
                  selectPitcher(id)
                }
              }}>{label}</button>)}
        </div>
        {pitchers.length > 0 && <button type="button" className="action" disabled={pitchPending} onClick={() => {
          const id = crypto.randomUUID()
          setPitchers(rows => [...rows, { id, hand: 'unknown' }])
          selectPitcher(id)
        }}>投手交代・新規投手</button>}
        {pitchPending ? <p className="hint">投球を確定または取り消すと、投手を変更できます。</p>
          : pitcherId && <p className="hint">利き腕は選択中の投手に反映します。</p>}
      </fieldset>
      <div className="batting-panel">
          <fieldset className="pitch-type-grid"><legend>球種</legend>
            {pitchTypes.map(type => <button key={pitchNameKey(type.name)} type="button" className="action" title={type.name}
              aria-pressed={!!pitch.type && pitchNameKey(displayPitchType(pitch.type).name) === pitchNameKey(type.name)}
              onClick={() => selectPitchType(type)}>
              <span className="pitch-type-symbol" aria-hidden="true">{pitcherPitchType(type, displayedHand).symbol}</span>{' '}
              <span className="pitch-type-name">{type.name}</span>
            </button>)}
          </fieldset>
          <details className="batting-extra">
            <summary>別の球種を入力</summary>
            <label>球種名<input value={extraPitch} onChange={event => setExtraPitch(event.target.value)} /></label>
            <button type="button" className="action" disabled={!extraPitch.trim()} onClick={() => {
              const name = extraPitch.trim()
              const existing = pitchTypes.find(item => pitchNameKey(item.name) === pitchNameKey(name))
              const type = existing ?? (/^ストレート[（(][速遅][）)]$/.test(name)
                ? initialPitchTypes[0] : { id: crypto.randomUUID(), name })
              if (!catalog.some(item => item.id === type.id)) setCatalog(current => [...current, type])
              selectPitchType(type)
              setExtraPitch('')
            }}>この球種を選択</button>
          </details>
          <StrikeZone editor location={pitch.location} pitches={pitches} pending={previewPitch} pitchers={pitchers}
            toneFor={toneFor} pendingTone={contactPending ? endGroup === 'out' ? 'out' : 'hit' : editedPitch ? toneFor(editedPitch) : 'neutral'}
            onSelect={pitch.type ? location => setPitch(current => ({ ...current, location })) : undefined} />
          <fieldset className="pitch-result-grid"><legend>投球結果</legend>
            {(['ball', 'swingingStrike', 'calledStrike', 'foul', 'foulBunt'] as const).map(value =>
              <button key={value} type="button" className={'action' + (value === 'ball' ? ' pitch-ball' : '')} data-tone={value === 'ball' ? 'ball' : 'strike'} aria-pressed={!contactPending && resultPitch?.result === value}
                disabled={!canChoosePitchResult} onClick={() => {
                  setContactPending(false)
                  savePitch(value)
                }}>{pitchLabels[value]}</button>)}
            {(['out', 'reached'] as const).map(group => <button key={group} type="button" className="action" data-tone={group === 'out' ? 'out' : 'hit'}
              aria-pressed={contactPending && endGroup === group}
              disabled={!canChoosePitchResult}
              onClick={() => {
                if (!pitchPending && correctablePitch) setPitch(correctablePitch)
                setEndGroup(group)
                setContactPending(true)
                setError('')
              }}>{group === 'out' ? 'アウト' : '出塁'}</button>)}
          </fieldset>
          {correctablePitch && !pitchPending && <p className="hint">
            第{correctablePitch.order}球の結果を選び直せます。次の球は球種から選択してください。
          </p>}
          {contactPending && <fieldset className="pitch-result-grid"><legend>打席結果の詳細</legend>
            {(endGroup === 'out' ? [...outReasons, 'fieldersChoice'] as const : [...reachedReasons, 'sacrificeBunt', 'sacrificeFly'] as const).map(result => <button key={result} type="button"
              className="action" onClick={() => changePlateResult(result)}>{resultLabels[result]}</button>)}
            <button type="button" className="action" onClick={() => setContactPending(false)}>理由の選択を取り消す</button>
          </fieldset>}
          <div className="form-actions">
            <button type="button" className="action" disabled={!pitches.length}
              onClick={() => {
                if (sequenceBefore.current) {
                  setPlate(sequenceBefore.current.plate)
                  setManualTerminal(sequenceBefore.current.manualTerminal)
                  sequenceBefore.current = undefined
                  setPitch({})
                  setContactPending(false)
                  setCorrectablePitchId(undefined)
                  setError('')
                } else replacePitchHistory(pitches.slice(0, -1))
              }}>直前の投球を取り消し</button>
            <button type="button" className="action danger" disabled={!pitches.length} onClick={() => {
              if (window.confirm('この打席の投球履歴をすべて削除しますか？')) replacePitchHistory([])
            }}>全てリセット</button>
            {editedPitch && <button type="button" className="action filled" disabled={!pitch.location || !pitch.type || contactPending}
              onClick={() => savePitch(pitch.result)}>投球を更新</button>}
            {pitchPending && <button type="button" className="action" onClick={() => { setPitch({}); setContactPending(false); setCorrectablePitchId(undefined); setError('') }}>投球の選択を取り消す</button>}
          </div>
          <PitchColorLegend />
          {pitches.length > 0 && <ol className="entries pitch-history" aria-label="記録した投球">
            {pitches.map(row => {
              const type = pitcherPitchType(row.type, handOf(row.pitcherId))
              return <li key={row.id}>
                <p>{row.order}球目 · <span className="pitch-history-symbol" data-tone={toneFor(row)} aria-hidden="true">{type.symbol ?? "●"}</span> {type.name} · {pitchLabels[row.result]}</p>
                <div className="form-actions">
                  <button type="button" className="action" aria-label={row.order + "球目を編集"} onClick={() => { setCorrectablePitchId(undefined); setPitch(row); setContactPending(false); setError('') }}>編集</button>
                  <button type="button" className="action" aria-label={row.order + "球目を削除"} onClick={() => {
                    replacePitchHistory(pitches.filter(item => item.id !== row.id).map((item, index) => ({ ...item, order: index + 1 })))
                    if (pitch.id === row.id) { setPitch({}); setContactPending(false) }
                    setError('')
                  }}>削除</button>
                </div>
              </li>
            })}
          </ol>}
          <p className="hint">記録投球数 {pitches.length}球。端末への保存は「下書き保存」または「打席を確定」で行います。</p>
          {plate.pitchCount !== undefined && <p className="hint">旧記録の手入力球数 {plate.pitchCount}球</p>}
          <fieldset className="batting-counts"><legend>最終投球前カウント（任意）</legend>
            <CountSelect label="ストライク" symbol="S" max={2} value={strikes} onChange={setStrikes} />
            <CountSelect label="ボール" symbol="B" max={3} value={balls} onChange={setBalls} />
          </fieldset>
          <CountSelect label="アウト数（打席時・任意）" symbol="O" max={2} value={plate.outs?.toString() ?? ''}
            onChange={value => update({ outs: value === '' ? undefined : Number(value) })} />
          <label className="checkbox"><input type="checkbox" checked={!fullSequence} onChange={event => {
            const whole = !event.target.checked
            const derived = countPitches(pitches, whole)
            setFullSequence(whole)
            if (derived?.terminal && !derived.invalid) {
              update({ result: fitsCountTerminal(derived.terminal.result, plate.result) ? plate.result : derived.terminal.result,
                terminalPitchId: derived.terminal.id, batterOutcome: undefined })
            }
          }} />
            途中または一部の投球だけを記録</label>
        <div className="batting-result-fields">
          <label>打席結果<select id={tabId + '-result'} value={plate.result ?? ''} disabled={contactPending}
            onChange={event => changePlateResult((event.target.value || undefined) as PlateAppearance['result'])}>
            <option value="">未入力</option>{Object.entries(resultLabels).map(([value, label]) => <option key={value} value={value}
              disabled={contactPending && !contactPitchResult(value as PlateAppearance['result'])}>{label}</option>)}
          </select></label>
          {plate.result === 'droppedThirdStrike' && enablesStrikeoutClassification && <label>振り逃げの内訳
            <select value={plate.droppedThirdStrikeKind ?? ''} onChange={event => {
              const kind = event.target.value
              update({ droppedThirdStrikeKind: kind === 'swinging' || kind === 'looking' ? kind : undefined })
            }}>
              <option value="">詳細不明</option>
              {Object.entries(droppedThirdStrikeLabels).map(([kind, label]) => <option key={kind} value={kind}>{label}による振り逃げ</option>)}
            </select>
          </label>}
          {ambiguousOutcome(plate.result) && <label>打者本人の結果
            <select value={plate.batterOutcome ?? ''} onChange={event => update({ batterOutcome:
              event.target.value === 'out' ? 'out' : event.target.value === 'reached' ? 'reached' : undefined })}>
              <option value="">不明</option><option value="out">アウト</option><option value="reached">出塁</option>
            </select>
          </label>}
          <BallField point={plate.fieldPoint} onSelect={fieldPoint => update({ fieldPoint })} />
          <label>打球の種類<select value={plate.battedBall ?? ''} onChange={event => update({ battedBall: (event.target.value || undefined) as PlateAppearance['battedBall'] })}>
            <option value="">未入力</option>{Object.entries(ballLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <label>打点（RBI・任意）
            <input inputMode="numeric" value={rbiInput} onChange={event => setRbiInput(event.target.value)}
              aria-describedby={tabId + '-rbi-hint'} />
          </label>
          <p className="hint" id={tabId + '-rbi-hint'}>公式記録の打点を入力します。打点なしと確認できた場合は「0」、未確認の場合は空欄にします。</p>
          {plate.result === 'reachedOnError' && <label>失策した守備位置（任意）
            <select value={plate.errorPosition ?? ''} onChange={event => update({ errorPosition: (event.target.value || undefined) as PlateAppearance['errorPosition'] })}>
              <option value="">未入力</option>{positions.map(position => <option key={position} value={position}>{positionLabels[position]}</option>)}
            </select>
          </label>}
          <label>バントの試行・成否<select value={plate.bunt ?? ''} onChange={event => update({ bunt: (event.target.value || undefined) as PlateAppearance['bunt'] })}>
            <option value="">未入力</option>{Object.entries(buntLabels).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select></label>
          <p className="hint">バント安打は「単打」と「バント」、試行の結果は「バントの試行・成否」に記録します。</p>
        </div>
      </div>
      <fieldset className="fields"><legend>打席の振り返り（任意）</legend>
        {reflections.map(([key, label]) => <label key={key}>{label}<textarea rows={2} value={plate[key] ?? ''}
          onChange={event => update({ [key]: event.target.value })} /></label>)}
      </fieldset>
      <div><button type="button" className="action" onClick={() => { if (!dirty || window.confirm('未保存の変更を破棄しますか？')) onClose() }}>キャンセル</button></div>
      <div className="batting-save-bar" ref={saveBar} role="group" aria-label="打席の保存">
        {error && <p role="alert" className="error">{error}</p>}
        <div className="batting-save-actions">
          <button type="button" className="action" onClick={() => void save('draft')}>下書き保存</button>
          <button type="button" className="action filled" onClick={() => void save('complete')}>打席を確定</button>
        </div>
      </div>
    </fieldset>
  </section>
}
