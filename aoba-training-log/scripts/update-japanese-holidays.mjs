import { readFileSync, writeFileSync } from 'node:fs'

const source = process.argv[2]
if (!source) throw new Error('Usage: node scripts/update-japanese-holidays.mjs <official CSV>')
const [header, ...rows] = new TextDecoder('shift_jis', { fatal: true })
  .decode(readFileSync(source)).trimEnd().split(/\r?\n/)
if (header !== '国民の祝日・休日月日,国民の祝日・休日名称') throw new Error('Unexpected CSV header')
const dates = Object.create(null)
let previous = ''
for (const row of rows) {
  const match = /^(\d{4})\/(\d{1,2})\/(\d{1,2}),([^,]+)$/.exec(row)
  if (!match) throw new Error('Unexpected CSV row: ' + row)
  const [, year, month, day, name] = match
  const key = [year, month.padStart(2, '0'), day.padStart(2, '0')].join('-')
  const date = new Date(key)
  if (!Number.isFinite(+date) || date.toISOString().slice(0, 10) !== key || key <= previous) {
    throw new Error('Invalid, duplicate, or unordered date: ' + key)
  }
  dates[key] = name
  previous = key
}
if (Object.keys(dates)[0] !== '1955-01-01' || previous < '2027-11-23') throw new Error('Incomplete date coverage')
writeFileSync(new URL('../src/japaneseHolidays.json', import.meta.url),
  JSON.stringify(dates, null, 2) + '\n')
