import type { KeyboardEvent, MouseEvent, PropsWithChildren } from 'react'
import { pitcherPitchType, isHitPlateResult, type OpposingPitcher, type PitcherHand, type Pitch, type PitchLocation, type PlateAppearance } from './matchDetails'

type FieldPoint = NonNullable<PlateAppearance['fieldPoint']>
const clamp = (value: number, min = 0, max = 1) => Math.max(min, Math.min(max, value))
export const normalizeFieldPoint = (x: number, y: number, width: number, height: number): FieldPoint => ({
  x: clamp(x / width), y: clamp(y / height),
})

const rows = ['高め', '中央', '低め'] as const
const columns = ['左', '中央', '右'] as const
const outside = {
  highLeft: ['左上', .1, .1], high: ['上', .5, .1], highRight: ['右上', .9, .1],
  left: ['左', .1, .5], right: ['右', .9, .5],
  lowLeft: ['左下', .1, .9], low: ['下', .5, .9], lowRight: ['右下', .9, .9],
} as const
const zoneMin = .2
const zoneMax = .8

export function pitchPoint(location: PitchLocation): FieldPoint {
  if (location.zone === 'point') return { x: location.x, y: location.y }
  if (location.zone === 'outside') {
    const [, x, y] = outside[location.side]
    return { x, y }
  }
  return { x: (3 + location.column * 2) / 10, y: (3 + location.row * 2) / 10 }
}

export function pitchLocationLabel(location: PitchLocation) {
  if (location.zone === 'outside') return 'ゾーン外・' + outside[location.side][0]
  if (location.zone === 'inside') return rows[location.row] + '・' + columns[location.column]
  const { x, y } = location
  const inside = x >= zoneMin && x <= zoneMax && y >= zoneMin && y <= zoneMax
  return `${inside ? 'ゾーン内' : 'ゾーン外'} · 左から ${Math.round(x * 100)}%、上から ${Math.round(y * 100)}%`
}

export type DiagramPitch = Pick<Pitch, 'id' | 'order' | 'type' | 'location' | 'pitcherId'> & { result?: Pitch['result'] }
export type MarkerTone = 'strike' | 'ball' | 'out' | 'hit' | 'neutral'
const explicitBattedOuts = new Set<PlateAppearance['result']>([
  'groundOut', 'flyOut', 'lineOut', 'popOut', 'doublePlay', 'triplePlay', 'otherOut',
])
const isBattedPitch = ({ result }: DiagramPitch) => result === 'inPlay' || result === 'inPlayNonHit' || result === 'hit'

function terminalBattedTone(pitch: DiagramPitch | undefined, result: PlateAppearance['result']): MarkerTone | undefined {
  if (!pitch) return
  if (isHitPlateResult(result) && pitch.result !== 'inPlayNonHit') return 'hit'
  if (explicitBattedOuts.has(result) && pitch.result !== 'hit') return 'out'
}

function markerTone(pitch: DiagramPitch, battedTone?: MarkerTone): MarkerTone {
  if (battedTone) return battedTone
  if (pitch.result === 'ball') return 'ball'
  if (pitch.result === 'calledStrike' || pitch.result === 'swingingStrike' ||
    pitch.result === 'foul' || pitch.result === 'foulBunt') return 'strike'
  return 'neutral'
}

// Keep the badge on the recorded point when it fits. The fixed slots are
// alternatives for collisions; leaders identify the actual saved positions.
const markerColumns = 6
const markerRows = 8
const badgeInset = .06 // Half of the 11.52% badge width, rounded up.
const badgeSpacing = .12

function keepBadgeInside({ x, y }: FieldPoint): FieldPoint {
  return { x: clamp(x, badgeInset, 1 - badgeInset), y: clamp(y, badgeInset, 1 - badgeInset) }
}

function pitchMarkers(pitches: DiagramPitch[]) {
  const slots = Array.from({ length: markerColumns * markerRows }, (_, index) => ({
    x: (index % markerColumns + .5) / markerColumns,
    y: (Math.floor(index / markerColumns) + .5) / markerRows,
  }))
  const placed: FieldPoint[] = []
  const fits = (point: FieldPoint) => placed.every(other =>
    Math.abs(point.x - other.x) >= badgeSpacing || Math.abs(point.y - other.y) >= badgeSpacing)
  const ordered = [...pitches].sort((a, b) => a.order - b.order)
  const markers = ordered.map(pitch => {
    const anchor = pitchPoint(pitch.location)
    const preferred = keepBadgeInside(anchor)
    const label = fits(preferred) ? preferred : undefined
    if (label) placed.push(label)
    return { pitch, anchor, label, movedForOverlap: false }
  })

  for (const marker of markers) {
    if (marker.label) continue
    let distance = Infinity
    for (const slot of slots) {
      const next = (slot.x - marker.anchor.x) ** 2 + (slot.y - marker.anchor.y) ** 2
      if (next < distance && fits(slot)) {
        marker.label = slot
        distance = next
      }
    }
    if (marker.label) {
      placed.push(marker.label)
      marker.movedForOverlap = true
    }
  }
  return markers
}

// These are the silhouettes of the same symbols shown on the pitch type buttons.
const triangles: Record<string, { points: string; center: [number, number] } | undefined> = {
  '◣': { points: '0,0 100,100 0,100', center: [36, 55] },
  '◢': { points: '0,100 100,0 100,100', center: [64, 55] },
  '◀': { points: '0,50 100,0 100,100', center: [67, 50] },
  '▶': { points: '0,0 100,50 0,100', center: [33, 50] },
  '▼': { points: '0,0 100,0 50,100', center: [50, 45] },
}

function PitchBadge({ pitch, tone, hand }: { pitch: DiagramPitch; tone: MarkerTone; hand?: PitcherHand }) {
  const { name, symbol } = pitcherPitchType(pitch.type, hand)
  const triangle = symbol && Object.hasOwn(triangles, symbol) ? triangles[symbol] : undefined
  const [x, y] = triangle?.center ?? [50, 50]
  const digits = String(pitch.order).length
  const fontSize = Math.min(64, (triangle ? 98 : 122) / digits)
  const numberWidth = triangle && digits > 1 ? 48 : undefined
  return <svg className="zone-marker-badge" viewBox="0 0 100 100" data-symbol={symbol} data-tone={tone} role="img"
    aria-label={`${pitch.order}球目 · ${name}`}>
    {triangle ? <polygon className="zone-marker-symbol" points={triangle.points} />
      : symbol === '●' ? <circle className="zone-marker-symbol" cx="50" cy="50" r="50" />
        : symbol && <text className="zone-marker-symbol" x="50" y="50" fontSize="100"
          textAnchor="middle" dominantBaseline="central">{symbol}</text>}
    <text className="zone-marker-number" data-number-only={!symbol || undefined} x={x} y={y} fontSize={fontSize}
      textLength={numberWidth} lengthAdjust={numberWidth ? "spacingAndGlyphs" : undefined} textAnchor="middle" dominantBaseline="central">{pitch.order}</text>
  </svg>
}

export function pitchToneResolver({ pitches, plateResult, confirmed = true, pitchCount, terminalPitchId, batterOutcome }: {
  pitches: DiagramPitch[]
  plateResult?: PlateAppearance['result']
  confirmed?: boolean
  pitchCount?: number
  terminalPitchId?: string
  batterOutcome?: PlateAppearance['batterOutcome']
}) {
  // The log can be partial. Only a single recorded batted ball at the end
  // of the sequence can be associated with the plate result.
  const batted = pitches.filter(isBattedPitch)
  const lastPitch = pitches.reduce<DiagramPitch | undefined>((last, pitch) => !last || pitch.order > last.order ? pitch : last, undefined)
  const terminalPitch = batted.length === 1 && lastPitch === batted[0] ? lastPitch : undefined
  const unique = lastPitch && (pitchCount === undefined || pitchCount === lastPitch.order) &&
    new Set(pitches.map(pitch => pitch.order)).size === pitches.length
  const verified = confirmed && unique && lastPitch?.id === terminalPitchId ? lastPitch : undefined
  const strikeout = confirmed && unique && (
    plateResult === 'strikeoutLooking' && lastPitch?.result === 'calledStrike' ||
    plateResult === 'strikeoutSwinging' && lastPitch?.result === 'swingingStrike' ||
    verified && plateResult === 'strikeoutBunt' && verified.result === 'foulBunt')
  const explicit = verified && (
    plateResult === 'walk' && verified.result === 'ball' ||
    plateResult === 'hitByPitch' && verified.result === 'hitByPitch' ||
    plateResult === 'droppedThirdStrike' && (verified.result === 'calledStrike' || verified.result === 'swingingStrike' || verified.result === 'terminalUnknown') ||
    verified.result === 'inPlayNonHit' && (plateResult === 'reachedOnError' || batterOutcome === 'reached') || plateResult === 'interference' && verified.result === 'terminalUnknown')
  const terminalTone = confirmed && unique && plateResult !== undefined ? terminalBattedTone(terminalPitch, plateResult) : undefined
  return (pitch: DiagramPitch) => markerTone(pitch, pitch === lastPitch && strikeout ||
    pitch === verified && batterOutcome === 'out' && pitch.result === 'inPlayNonHit' ? 'out'
    : explicit && pitch === verified ? 'hit' : pitch === terminalPitch ? terminalTone : undefined)
}

export function PitchColorLegend() {
  return <p className="hint">黄：ストライク・ファウル · 緑：ボール · 赤：アウト · 青：出塁 · 灰：その他・判定不可</p>
}

export function StrikeZone({ location, pitches, pitchers, pending, pendingTone = 'neutral', onSelect, toneFor: resolveTone,
  editor = false, ...plate }: Parameters<typeof pitchToneResolver>[0] & {
  location?: PitchLocation
  pitchers?: readonly OpposingPitcher[]
  pending?: DiagramPitch
  pendingTone?: MarkerTone
  onSelect?: (location: PitchLocation) => void
  toneFor?: (pitch: DiagramPitch) => MarkerTone
  editor?: boolean
}) {
  const selected = location && pitchPoint(location)
  const selectionBadge = selected && pending ? keepBadgeInside(selected) : selected
  const markers = pitchMarkers(pitches.filter(pitch => pitch.id !== pending?.id))
  const overflow = markers.filter(marker => !marker.label)
  const toneFor = resolveTone ?? pitchToneResolver({ pitches, ...plate })
  const handFor = (pitch: DiagramPitch) => pitchers?.find(p => p.id === pitch.pitcherId)?.hand

  function select(point: FieldPoint) {
    onSelect?.({ zone: 'point', ...point })
  }

  function tap(event: MouseEvent<HTMLButtonElement>) {
    if (event.detail === 0) {
      if (!selected) select({ x: .5, y: .5 })
      return
    }
    const box = event.currentTarget.querySelector('.strike-guides')?.getBoundingClientRect()
    if (box?.width && box.height) {
      select(normalizeFieldPoint(event.clientX - box.left, event.clientY - box.top, box.width, box.height))
    }
  }

  function move(event: KeyboardEvent<HTMLButtonElement>) {
    const step = event.shiftKey ? .01 : .05
    const offsets: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step],
    }
    if (!Object.hasOwn(offsets, event.key)) return
    event.preventDefault()
    const [dx, dy] = offsets[event.key]
    const { x, y } = selected ?? { x: .5, y: .5 }
    select({ x: clamp(x + dx), y: clamp(y + dy) })
  }

  const diagram = <>
      <svg className="strike-guides" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        <path className="strike-outer-guides" d="M20 0v100 M80 0v100 M0 20h100 M0 80h100 M40 0v20 M60 0v20 M40 80v20 M60 80v20 M0 40h20 M0 60h20 M80 40h20 M80 60h20" />
        <rect x={zoneMin * 100} y={zoneMin * 100} width={(zoneMax - zoneMin) * 100} height={(zoneMax - zoneMin) * 100} />
        <path d="M40 20v60 M60 20v60 M20 40h60 M20 60h60" />
      </svg>
      <svg className="zone-anchors" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
        {markers.map(({ pitch, anchor, label, movedForOverlap }) => label && movedForOverlap && <g key={pitch.id}>
          <line x1={anchor.x * 100} y1={anchor.y * 100} x2={label.x * 100} y2={label.y * 100} />
          <circle data-pitch-order={pitch.order} cx={anchor.x * 100} cy={anchor.y * 100} r="1" />
        </g>)}
        {selected && selectionBadge && (selected.x !== selectionBadge.x || selected.y !== selectionBadge.y) && <g>
          <line x1={selected.x * 100} y1={selected.y * 100} x2={selectionBadge.x * 100} y2={selectionBadge.y * 100} />
          <circle cx={selected.x * 100} cy={selected.y * 100} r="1" />
        </g>}
      </svg>
      {markers.map(({ pitch, label }) => label && <span key={pitch.id} className="zone-marker"
        aria-hidden="true" data-pitch-order={pitch.order} style={{ left: label.x * 100 + '%', top: label.y * 100 + '%' }}>
        <PitchBadge pitch={pitch} tone={toneFor(pitch)} hand={handFor(pitch)} />
      </span>)}
      {selectionBadge && <span className="zone-selection" aria-hidden="true"
        style={{ left: selectionBadge.x * 100 + '%', top: selectionBadge.y * 100 + '%' }}>{pending && <PitchBadge pitch={pending} tone={pendingTone} hand={handFor(pending)} />}</span>}
  </>
  return <figure className={editor ? "batting-diagram pitch-input-diagram" : "batting-diagram"}>
    <figcaption>投球コース · 捕手視点</figcaption>
    {onSelect
      ? <button type="button" className="strike-grid" aria-label="ストライクゾーンとゾーン外で投球位置を指定"
          aria-describedby="strike-grid-help" onClick={tap} onKeyDown={move}>{diagram}</button>
      : <div className="strike-grid">{diagram}</div>}
    <svg className="strike-home-plate" viewBox="0 0 100 25" aria-hidden="true"><path d="M1 1H99V14L50 24L1 14Z" fill="none" stroke="currentColor" /></svg>
    {overflow.length > 0 && <div className="zone-marker-overflow" aria-label="図に収まらない投球">
      {overflow.map(({ pitch }) => <PitchBadge key={pitch.id} pitch={pitch} tone={toneFor(pitch)} hand={handFor(pitch)} />)}
    </div>}
    {!editor && <PitchColorLegend />}
    {onSelect && <p className="sr-only" id="strike-grid-help">枠の内外をタップできます。キーボードでは矢印で移動、Shift＋矢印で微調整できます。</p>}
  </figure>
}

export function BallFieldDrawing({ children }: PropsWithChildren) {
  return <svg viewBox="0 0 300 260" aria-hidden="true">
    <path d="M150 237 20 105Q51 22 150 17q99 5 130 88Z" fill="#285f48" stroke="#9ad1a5" strokeWidth="3" />
    <path d="M150 237 55 138 150 47l95 91Z" fill="#337653" />
    <path d="M150 238 91 179l59-59 59 59Z" fill="#b18757" stroke="#e4c187" strokeWidth="4" />
    <path d="m150 217-39-38 39-39 39 39Z" fill="#397853" />
    <path d="M150 237 20 105m130 132 130-132" stroke="#ecf1dd" strokeWidth="2" />
    <path d="m150 122 6 6-6 6-6-6Zm53 53 6 6-6 6-6-6Zm-106 0 6 6-6 6-6-6Z" fill="#f2f4ec" />
    <circle cx="150" cy="182" r="10" fill="#b18757" /><path d="M145 234h10v5l-5 4-5-4Z" fill="#fff" />
    {children}
  </svg>
}

export function BallField({ point, onSelect, emptyLabel = '打球位置は未入力' }: {
  point?: FieldPoint; onSelect?: (point?: FieldPoint) => void; emptyLabel?: string
}) {
  function tap(event: MouseEvent<HTMLButtonElement>) {
    if (event.detail === 0) {
      if (!point) onSelect?.({ x: .5, y: .5 })
      return
    }
    const box = event.currentTarget.getBoundingClientRect()
    if (box.width && box.height) onSelect?.(normalizeFieldPoint(event.clientX - box.left, event.clientY - box.top, box.width, box.height))
  }
  function move(event: KeyboardEvent<HTMLButtonElement>) {
    const arrows = ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown']
    if (!arrows.includes(event.key)) return
    event.preventDefault()
    const step = event.shiftKey ? .01 : .05
    const { x, y } = point ?? { x: .5, y: .5 }
    onSelect?.({
      x: clamp(x + (event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0)),
      y: clamp(y + (event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0)),
    })
  }
  const diagram = (
      <BallFieldDrawing>
        {point && <g>
          <line x1="150" y1="237" x2={point.x * 300} y2={point.y * 260} stroke="#ffdc83" strokeWidth="2.5" strokeDasharray="5 4" />
          <circle cx={point.x * 300} cy={point.y * 260} r="7" fill="#ffdc83" stroke="#15243d" strokeWidth="2.5" />
        </g>}
      </BallFieldDrawing>
  )
  return <figure className="batting-diagram">
    <figcaption>打球位置 · 上から見た球場</figcaption>
    {onSelect
      ? <button type="button" className="ball-field" aria-label="球場図で打球位置を指定" aria-describedby="ball-field-help"
          onClick={tap} onKeyDown={move}>{diagram}</button>
      : <div className="ball-field">{diagram}</div>}
    {onSelect && <p className="hint" id="ball-field-help">図をタップ。キーボードでは矢印で移動、Shift＋矢印で微調整できます。位置は目安です。</p>}
    <p className="hint" role="status">{point ? `${onSelect ? '選択位置' : '記録位置'}：左から ${Math.round(point.x * 100)}%、上から ${Math.round(point.y * 100)}%` : emptyLabel}</p>
    {point && onSelect && <button type="button" className="action" onClick={() => onSelect()}>打球位置を解除</button>}
  </figure>
}
