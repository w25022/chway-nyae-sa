// Time maths in seconds. Times are "HH:MM:SS" (legacy "HH:MM" accepted).
export const toSec = (t) => {
  if (!t) return null
  const [h, m, s = 0] = t.split(':').map(Number)
  return h * 3600 + m * 60 + s
}
export const fmtDur = (sec) => {
  sec = Math.max(0, Math.round(sec))
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60
  return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`
}
export const yen = (n) => '¥' + Math.round(n).toLocaleString('ja-JP')

// Paid seconds + late-night (22:00–05:00) seconds for one shift.
// Break is deducted from the end of the paid window for late-night purposes
// (approximation matching the Muse version).
export function shiftCalc(start, end, breakMinutes = 0) {
  let s = toSec(start), e = toSec(end)
  if (s == null || e == null) return { paid: 0, late: 0 }
  if (e <= s) e += 86400 // overnight
  const total = e - s
  const paid = Math.max(0, total - breakMinutes * 60)
  let lateRaw = 0
  for (let t = s; t < e; t += 60) {
    const tod = t % 86400
    if (tod >= 22 * 3600 || tod < 5 * 3600) lateRaw += Math.min(60, e - t)
  }
  // Break eats non-late-night time first (breaks are normally taken mid-shift).
  const breakSec = breakMinutes * 60
  const late = Math.max(0, lateRaw - Math.max(0, breakSec - (total - lateRaw)))
  return { paid, late }
}
export function payFor(shifts, rate, bonus) {
  let paid = 0, late = 0
  for (const sh of shifts) {
    if (!sh.end_time) continue
    const c = shiftCalc(sh.start_time, sh.end_time, sh.break_minutes || 0)
    paid += c.paid; late += c.late
  }
  return { paid, late, pay: (paid / 3600) * rate + (late / 3600) * rate * bonus }
}
// Worst rolling consecutive-7-day paid total, and the current window ending today.
export function rolling7(shifts) {
  const byDay = {}
  for (const sh of shifts) {
    if (!sh.end_time) continue
    byDay[sh.work_date] = (byDay[sh.work_date] || 0) + shiftCalc(sh.start_time, sh.end_time, sh.break_minutes || 0).paid
  }
  const days = Object.keys(byDay).sort()
  let worst = 0
  for (const d of days) {
    let sum = 0
    for (let i = 0; i < 7; i++) {
      const dt = new Date(d + 'T00:00:00'); dt.setDate(dt.getDate() + i)
      sum += byDay[localDateStr(dt)] || 0
    }
    worst = Math.max(worst, sum)
  }
  const today = new Date(); let cur = 0
  for (let i = 0; i < 7; i++) {
    const dt = new Date(today); dt.setDate(dt.getDate() - i)
    cur += byDay[localDateStr(dt)] || 0
  }
  return { worst, current: cur }
}
const localDateStr = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
export const todayStr = () => new Date().toLocaleDateString('en-CA')
export const nowTime = () => new Date().toTimeString().slice(0, 8)

// Salary closing-date period for a given month 'YYYY-MM' and closing day (0 = month end).
export function periodRange(month, closingDay) {
  if (!closingDay) return { start: month + '-01', end: month + '-31' }
  const y = +month.slice(0, 4), m = +month.slice(5, 7)
  const pm = new Date(y, m - 2, 1)
  const start = `${pm.getFullYear()}-${String(pm.getMonth() + 1).padStart(2, '0')}-${String(closingDay + 1).padStart(2, '0')}`
  return { start, end: `${month}-${String(closingDay).padStart(2, '0')}` }
}
