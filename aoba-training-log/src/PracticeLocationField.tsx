import { practiceLocations, type PracticeLocation } from './model'

const labels: Record<PracticeLocation, string> = { outdoor: '屋外', indoor: '屋内', shared: '共通' }

export function PracticeLocationField({ value, onChange, inherited }: {
  value?: PracticeLocation
  onChange: (value?: PracticeLocation) => void
  inherited?: PracticeLocation
}) {
  return <label>練習場所
    <select value={value ?? ''} onChange={event =>
      onChange(practiceLocations.find(location => location === event.target.value))}>
      <option value="">{inherited ? '記録メニューに従う（' + labels[inherited] + '）' : '未分類'}</option>
      {practiceLocations.map(location => <option key={location} value={location}>{labels[location]}</option>)}
    </select>
  </label>
}
