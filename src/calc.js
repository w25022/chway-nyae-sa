// Time maths in seconds. Times are "HH:MM:SS" (legacy "HH:MM" accepted).
export const toSec = (t) => {
  if (typeof t !== 'string' || !t) return null
  const parts = t.split(':')
  if (parts.length < 2 || parts.length > 3) return null
  const [h, m, s = 0] = parts.map(Number)
  if (![h, m, s].every(Number.isFinite) || h < 0 || h > 23 || m < 0 || m > 59 || s < 0 || s > 59) return null
  return h * 3600 + m * 60 + s
}
export const fmtDur = (sec) => {
  sec = Number.isFinite(sec) ? Math.max(0, Math.round(sec)) : 0
  const h = Math.floor(sec / 3600), m = Math.floor((sec % 3600) / 60), s = sec % 60
  return `${h}h ${String(m).padStart(2, '0')}m ${String(s).padStart(2, '0')}s`
}
export const yen = (n) => '¥' + Math.round(Number.isFinite(n) ? n : 0).toLocaleString('ja-JP')
const clampBreak = (b, total) => Math.min(Math.max(0, (Number(b) || 0) * 60), total)

// Paid seconds + late-night (22:00–05:00) seconds for one shift.
// extraDays: end date is this many calendar days after the start date
// (clock-out after >24h); otherwise end <= start means overnight.
// Break eats non-late-night time first (approximation, disclosed in-app).
export function shiftCalc(start, end, breakMinutes = 0, extraDays = 0) {
  const s = toSec(start), e0 = toSec(end)
  if (s == null || e0 == null) return { paid: 0, late: 0 }
  let e = e0 + Math.max(0, Math.floor(extraDays) || 0) * 86400
  if (e <= s) e += 86400 // overnight (end == start = 24h)
  const total = e - s
  const breakSec = clampBreak(breakMinutes, total)
  const paid = total - breakSec
  // Exact overlap with late-night windows [22:00, 29:00) of each day.
  let lateRaw = 0
  for (let d = Math.floor(s / 86400) - 1; d * 86400 < e; d++) {
    const lo = Math.max(s, d * 86400 + 22 * 3600)
    const hi = Math.min(e, d * 86400 + 29 * 3600)
    if (hi > lo) lateRaw += hi - lo
  }
  const late = Math.max(0, lateRaw - Math.max(0, breakSec - (total - lateRaw)))
  return { paid, late }
}
const extraDaysOf = (sh) => {
  if (!sh.end_date || !sh.work_date) return 0
  const diff = Math.round((new Date(sh.end_date + 'T00:00:00') - new Date(sh.work_date + 'T00:00:00')) / 86400000)
  return Number.isFinite(diff) && diff > 0 ? diff : 0
}
export const calcShift = (sh) => shiftCalc(sh.start_time, sh.end_time, sh.break_minutes || 0, extraDaysOf(sh))

export function payFor(shifts, rate, bonus) {
  const r = Math.max(0, Number(rate) || 0), b = Math.max(0, Number(bonus) || 0)
  let paid = 0, late = 0
  for (const sh of shifts) {
    if (!sh.end_time) continue
    const c = calcShift(sh)
    paid += c.paid; late += c.late
  }
  return { paid, late, pay: (paid / 3600) * r + (late / 3600) * r * b }
}

// Paid seconds split by calendar date (overnight shifts count toward
// the day the hours were actually worked, for cap / 8h-per-day checks).
export function paidByDay(shifts) {
  const byDay = {}
  for (const sh of shifts) {
    if (!sh.end_time || !sh.work_date) continue
    const s = toSec(sh.start_time), e0 = toSec(sh.end_time)
    if (s == null || e0 == null) continue
    let e = e0 + extraDaysOf(sh) * 86400
    if (e <= s) e += 86400
    const total = e - s
    // Deduct break from the start of the shift for day attribution.
    let cursor = s + clampBreak(sh.break_minutes, total)
    while (cursor < e) {
      const dayEnd = (Math.floor(cursor / 86400) + 1) * 86400
      const seg = Math.min(e, dayEnd) - cursor
      const dt = new Date(sh.work_date + 'T00:00:00')
      dt.setDate(dt.getDate() + Math.floor(cursor / 86400))
      const key = localDateStr(dt)
      byDay[key] = (byDay[key] || 0) + seg
      cursor += seg
    }
  }
  return byDay
}
export const paidOnDate = (shifts, date) => paidByDay(shifts)[date] || 0

// Worst rolling consecutive-7-day paid total, and the current window ending
// today. opts.from ('YYYY-MM-DD'): only count worst-windows starting on/after
// it (so a historical breach doesn't trigger the planned-shifts warning).
export function rolling7(shifts, opts = {}) {
  const byDay = paidByDay(shifts)
  const days = Object.keys(byDay).sort()
  let worst = 0
  for (const d of days) {
    if (opts.from && d < opts.from) {
      // A window starting before `from` can still include days >= from;
      // the max such window is covered by starting at the first worked
      // day >= from-6, so only skip starts older than that.
      const limit = new Date(opts.from + 'T00:00:00'); limit.setDate(limit.getDate() - 6)
      if (d < localDateStr(limit)) continue
    }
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
export const localDateStr = (dt) => `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`
export const todayStr = () => localDateStr(new Date())
export const nowTime = () => new Date().toTimeString().slice(0, 8)
export const addDaysStr = (dateStr, n) => {
  const dt = new Date(dateStr + 'T00:00:00'); dt.setDate(dt.getDate() + n); return localDateStr(dt)
}

// Salary closing-date period for a given month 'YYYY-MM' and closing day (0 = month end).
export function periodRange(month, closingDay) {
  const y = +month.slice(0, 4), m = +month.slice(5, 7)
  if (!closingDay) {
    const last = new Date(y, m, 0).getDate()
    return { start: month + '-01', end: `${month}-${String(last).padStart(2, '0')}` }
  }
  const cd = Math.min(28, Math.max(1, Math.floor(closingDay)))
  const pm = new Date(y, m - 2, 1)
  const start = `${pm.getFullYear()}-${String(pm.getMonth() + 1).padStart(2, '0')}-${String(cd + 1).padStart(2, '0')}`
  return { start, end: `${month}-${String(cd).padStart(2, '0')}` }
}
