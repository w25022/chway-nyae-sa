import { useEffect, useMemo, useState } from 'react'
import { fmtDur, yen, payFor, rolling7, shiftCalc, calcShift, paidOnDate, todayStr, nowTime, periodRange } from './calc'
import './App.css'

const local = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('wh_' + k)) ?? d } catch { return d } },
  set(k, v) { try { localStorage.setItem('wh_' + k, JSON.stringify(v)) } catch { /* storage full/blocked: keep app running */ } },
}
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36)
const localKey = (t) => t === 'shift_patterns' ? 'patterns' : t === 'plan_entries' ? 'plans' : t === 'jobs' ? 'jobs' : 'shifts'
const isDate = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v)
const isTime = (v) => typeof v === 'string' && /^\d{2}:\d{2}(:\d{2})?$/.test(v)
const num = (v, d = 0) => Number.isFinite(+v) ? +v : d
const cleanShifts = (a) => Array.isArray(a) ? a.filter((x) => x && isDate(x.work_date) && isTime(x.start_time) && (x.end_time == null || isTime(x.end_time))).map((x) => ({ ...x, id: x.id || uid(), break_minutes: Math.max(0, num(x.break_minutes)) })) : []
const cleanJobs = (a) => Array.isArray(a) ? a.filter((x) => x && typeof x.name === 'string' && x.name.trim()).map((x) => ({ ...x, id: x.id || uid(), rate: Math.max(0, num(x.rate, 1150)), closing_day: [0, 15, 20, 25].includes(+x.closing_day) ? +x.closing_day : 0 })) : []
const cleanPlans = (a) => Array.isArray(a) ? a.filter((x) => x && isDate(x.plan_date) && (x.kind === 'day_off' || (isTime(x.start_time) && isTime(x.end_time)))).map((x) => ({ ...x, id: x.id || uid(), break_minutes: Math.max(0, num(x.break_minutes)) })) : []
const cleanPatterns = (a) => Array.isArray(a) ? a.filter((x) => x && typeof x.name === 'string' && isTime(x.start_time) && isTime(x.end_time)).map((x) => ({ ...x, id: x.id || uid(), break_minutes: Math.max(0, num(x.break_minutes)) })) : []
const DEFAULT_SETTINGS = { hourly_rate: 1150, late_night_bonus: 0.25, weekly_cap_hours: 28, show_cap: true, holiday_mode: false }
const cleanSettings = (o) => ({ ...DEFAULT_SETTINGS, ...(o && typeof o === 'object' ? o : {}),
  hourly_rate: Math.max(0, num(o?.hourly_rate, 1150)), late_night_bonus: Math.max(0, num(o?.late_night_bonus, 0.25)),
  weekly_cap_hours: Math.min(168, Math.max(1, num(o?.weekly_cap_hours, 28))) })

const T = {
  my: {
    title: 'ချွေးနည်းစာ', note: 'Data က ဒီဖုန်းထဲမှာပဲ သိမ်းထားတယ် — offline လည်း သုံးလို့ရတယ်',
    roll7: 'ဆက်တိုက် 7 ရက်', capOver: '⚠ cap ကျော်နေပြီ', capLeft: 'နောက်ထပ် လုပ်လို့ရသေးတာ',
    planCapOver: '⚠ ကြိုထည့်ထားတဲ့ shift တွေအတိုင်းဆို 7 ရက် cap ကျော်မယ်',
    holidayNote: '(ပိတ်ရက်: တရက် 8h စည်းမျဉ်း)', today: 'ဒီနေ့', holidayOver: '⚠ ပိတ်ရက် တရက် 8 နာရီ ကျော်နေပြီ',
    forgot: '⚠ အလုပ်ပြီး နှိပ်ဖို့ မေ့နေလား? 12 နာရီကျော်ပြီ',
    start: 'အလုပ်စပြီ', end: 'အလုပ်ပြီးပြီ', manual: 'Shift ကိုယ်တိုင်ထည့်ရန်',
    breakMin: 'နားချိန်(မိနစ်)', break: 'နားချိန်', add: 'ထည့်မယ်', saveEdit: 'ပြင်ပြီးသိမ်းမယ်',
    cancel: 'မပြင်တော့ဘူး', duration: 'ကြာချိန်', working: 'လုပ်နေဆဲ', edit: 'ပြင်', del: 'ဖျက်', delJobConfirm: 'ဒီအလုပ်ကို ဖျက်မှာ သေချာလား? မှတ်ထားတဲ့ အချိန်တွေတော့ ကျန်နေမယ်။', delConfirm: 'ဖျက်မှာ သေချာလား?', light: 'အလင်း', dark: 'အမှောင်', invalid: 'ရက်စွဲ/အချိန် မှန်အောင် ထည့်ပါ',
    total: 'စုစုပေါင်း', workDays: 'အလုပ်ရက်', days: 'ရက်', late: 'ညချိန်', estPay: 'ခန့်မှန်းလစာ',
    withPlans: 'ကြိုထည့်ထားတာပါ ပေါင်းရင်', planAdd: 'ကြိုထည့်ရန်', planShift: 'Shift ကြိုထည့်မယ်',
    dayOff: 'နားချင်တဲ့ရက်', dayOffShort: 'နား', defaultJob: 'အလုပ် 1', save: 'သိမ်းမယ်', doneRecord: 'လုပ်ပြီးပြီ — မှတ်မယ်',
    noShiftsDay: 'ဒီရက်မှာ shift မရှိဘူး', noPlansDay: 'ဒီရက်မှာ ကြိုထည့်ထားတာ မရှိဘူး',
    patterns: 'Shift ပုံစံများ', patName: 'နာမည် (ဥပမာ ညဆိုင်း)',
    jobs: 'အလုပ်များ', jobsNote: 'အချိန်ပိုင်းအလုပ် 2 ခု 3 ခု လုပ်တဲ့သူတွေအတွက် — အလုပ်တစ်ခုချင်းစီ နာမည်နဲ့ တစ်နာရီလုပ်ခ ထည့်ထားလို့ရတယ်။ 7 ရက် cap က အလုပ်အားလုံးပေါင်း တွက်ပေးတယ်။',
    jobName: 'အလုပ်နာမည်', perHour: 'တစ်နာရီ ¥', addJob: 'အလုပ်ထည့်မယ်',
    closing: 'လစာပိတ်ရက်', monthEnd: 'လကုန်', daySuffix: ' ရက်', period: 'လစာကာလ',
    backup: 'Backup', backupWarn: '⚠ Backup မထုတ်တာ ကြာပြီ — အခု ထုတ်သိမ်းထားပါ',
    backupNote: 'ဖုန်းပြောင်းရင် / browser data ရှင်းလိုက်ရင် data ပျောက်နိုင်တယ် — တလတခါ backup ထုတ်သိမ်းထားပါ',
    disclaimer: 'ဒီ app က အလုပ်ချိန်တွက်ပေးတဲ့ tool ပဲ၊ ဥပဒေနဲ့ ကိုက်ညီကြောင်း အာမမခံဘူး — နောက်ဆုံးစစ်ဆေးမှုက ကိုယ်တိုင်လုပ်ပါ။ နားချိန်က ညချိန်ပြင်ပက အရင်နှုတ်တယ်လို့ ခန့်မှန်းတွက်ထားတယ်။',
    exportJson: 'Backup ထုတ်မယ် (JSON)', importJson: 'Backup ပြန်ထည့်မယ်', exportCsv: 'ဒီလ CSV ထုတ်မယ်',
    settings: 'ဆက်တင်', hourly: 'တစ်နာရီလုပ်ခ ¥', lateBonus: 'ညချိန် အပို %',
    holidayMode: 'ကျောင်းပိတ်ရက်ရှည် mode (တရက် 8 နာရီ)', showCap: '28 နာရီ cap တွက်ပြမယ်', capHours: '7 ရက် cap (နာရီ)',
    confirm24: 'စချိန်နဲ့ ပြီးချိန် တူနေတယ် — 24 နာရီ shift အဖြစ် တွက်မယ်။ သေချာလား?',
    confirmImport: 'လက်ရှိ data ကို backup file နဲ့ အစားထိုးမယ်။ ဆက်လုပ်မလား?',
    imported: 'Backup ပြန်ထည့်ပြီးပြီ ✅', importFail: 'File ဖတ်လို့မရဘူး',
    dow: ['နွေ', 'လာ', 'ဂါ', 'ဟူး', 'ကြာ', 'သော', 'နေ'],
  },
  ja: {
    title: 'ချွေးနည်းစာ', note: 'データはこの端末にのみ保存されます — オフラインでも使えます',
    roll7: '直近7日間', capOver: '⚠ 上限を超えています', capLeft: 'あと働ける時間',
    planCapOver: '⚠ 予定シフト通りに働くと7日間の上限を超えます',
    holidayNote: '(長期休業: 1日8時間)', today: '今日', holidayOver: '⚠ 長期休業の1日8時間を超えています',
    forgot: '⚠ 退勤を押し忘れていませんか? 12時間を超えています',
    start: '出勤', end: '退勤', manual: 'シフトを手入力',
    breakMin: '休憩(分)', break: '休憩', add: '追加', saveEdit: '修正を保存',
    cancel: 'キャンセル', duration: '勤務時間', working: '勤務中', edit: '修正', del: '削除', delJobConfirm: 'この勤務先を削除しますか？記録済みの時間は残ります。', delConfirm: '削除しますか？', light: 'ライト', dark: 'ダーク', invalid: '日付と時間を正しく入力してください',
    total: '合計', workDays: '勤務日数', days: '日', late: '深夜', estPay: '給与見込み',
    withPlans: '予定を含めると', planAdd: '予定を追加', planShift: 'シフト予定',
    dayOff: '休み希望', dayOffShort: '休み', defaultJob: '勤務先1', save: '保存', doneRecord: '勤務済みとして記録',
    noShiftsDay: 'この日のシフトはありません', noPlansDay: 'この日の予定はありません',
    patterns: 'シフトパターン', patName: '名前 (例: 夜勤)',
    jobs: '勤務先', jobsNote: '複数のバイトをしている人向け — 勤務先ごとに名前と時給を設定できます。7日間の上限は全勤務先の合計で計算します。',
    jobName: '勤務先名', perHour: '時給 ¥', addJob: '勤務先を追加',
    closing: '締め日', monthEnd: '月末', daySuffix: '日', period: '締め期間',
    backup: 'バックアップ', backupWarn: '⚠ バックアップが古いです — 今すぐ保存してください',
    backupNote: '機種変更やブラウザデータ削除でデータが消える可能性があります — 月1回バックアップしてください',
    disclaimer: 'このアプリは勤務時間の計算ツールであり、法令遵守を保証するものではありません。休憩は深夜時間外から先に差し引く近似計算です。',
    exportJson: 'バックアップ保存 (JSON)', importJson: 'バックアップ復元', exportCsv: '今月のCSV保存',
    settings: '設定', hourly: '時給 ¥', lateBonus: '深夜割増 %',
    holidayMode: '長期休業モード (1日8時間)', showCap: '28時間上限を表示', capHours: '7日間上限 (時間)',
    confirm24: '開始と終了が同じです — 24時間シフトとして計算します。よろしいですか?',
    confirmImport: '現在のデータをバックアップで置き換えます。続けますか?',
    imported: '復元しました ✅', importFail: 'ファイルを読めません',
    dow: ['日', '月', '火', '水', '木', '金', '土'],
  },
  en: {
    title: 'ချွေးနည်းစာ', note: 'Data stays on this phone only — works offline',
    roll7: 'Rolling 7 days', capOver: '⚠ Over the cap by', capLeft: 'Still allowed',
    planCapOver: '⚠ Planned shifts would exceed the 7-day cap',
    holidayNote: '(holiday: 8h/day rule)', today: 'Today', holidayOver: '⚠ Over the 8h/day holiday limit',
    forgot: '⚠ Forgot to clock out? Over 12 hours open',
    start: 'Clock In', end: 'Clock Out', manual: 'Add Shift Manually',
    breakMin: 'Break (min)', break: 'Break', add: 'Add', saveEdit: 'Save Edit',
    cancel: 'Cancel', duration: 'Duration', working: 'working', edit: 'Edit', del: 'Delete', delJobConfirm: 'Delete this job? Recorded shifts will stay.', delConfirm: 'Delete this?', light: 'Light', dark: 'Dark', invalid: 'Enter a valid date and time',
    total: 'Total', workDays: 'Work days', days: 'days', late: 'Late-night', estPay: 'Est. pay',
    withPlans: 'Including planned', planAdd: 'Add plan', planShift: 'Plan shift',
    dayOff: 'Day off request', dayOffShort: 'Off', defaultJob: 'Job 1', save: 'Save', doneRecord: 'Done — record it',
    noShiftsDay: 'No shifts on this day', noPlansDay: 'No plans on this day',
    patterns: 'Shift Patterns', patName: 'Name (e.g. Night shift)',
    jobs: 'Jobs', jobsNote: 'For people with 2–3 part-time jobs — set a name and hourly rate per job. The 7-day cap sums all jobs.',
    jobName: 'Job name', perHour: 'Per hour ¥', addJob: 'Add Job',
    closing: 'Closing day', monthEnd: 'Month end', daySuffix: '', period: 'Period',
    backup: 'Backup', backupWarn: '⚠ Backup is old — export one now',
    backupNote: 'Changing phones or clearing browser data can erase everything — export a backup monthly',
    disclaimer: 'Calculator tool only — not a legal compliance guarantee. Breaks are approximated as taken outside late-night hours first.',
    exportJson: 'Export Backup (JSON)', importJson: 'Import Backup', exportCsv: 'Export Month CSV',
    settings: 'Settings', hourly: 'Hourly rate ¥', lateBonus: 'Late-night bonus %',
    holidayMode: 'Long-holiday mode (8h/day)', showCap: 'Show 28h cap', capHours: '7-day cap (hours)',
    confirm24: 'Start and end are the same — counts as a 24h shift. Sure?',
    confirmImport: 'Replace current data with this backup file?',
    imported: 'Backup imported ✅', importFail: 'Could not read file',
    dow: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  },
}

export default function App() {
  const [lang, setLang] = useState(() => local.get('lang', 'my'))
  const [theme, setTheme] = useState(() => local.get('theme', 'dark'))
  useEffect(() => { document.documentElement.dataset.theme = theme; document.documentElement.lang = lang === 'my' ? 'my' : lang; local.set('theme', theme) }, [theme, lang])
  const t = T[lang] || T.my
  const setLanguage = (l) => { setLang(l); local.set('lang', l) }
  const [shifts, setShifts] = useState(() => cleanShifts(local.get('shifts', [])))
  const [patterns, setPatterns] = useState(() => cleanPatterns(local.get('patterns', [])))
  const [plans, setPlans] = useState(() => cleanPlans(local.get('plans', [])))
  const [jobs, setJobs] = useState(() => { const j = cleanJobs(local.get('jobs', null)); return local.get('jobs', null) === null ? [{ id: 'default', name: 'Job 1', rate: 1150, closing_day: 0 }] : j })
  const [jobForm, setJobForm] = useState({ name: '', rate: 1150, closing_day: 0 })
  const [clockJob, setClockJob] = useState('default')
  const [editId, setEditId] = useState(null)
  const [editJobId, setEditJobId] = useState(null)
  const [settings, setSettings] = useState(() => cleanSettings(local.get('settings', null)))
  const [month, setMonth] = useState(todayStr().slice(0, 7))
  const [now, setNow] = useState(new Date())
  const [form, setForm] = useState({ work_date: todayStr(), start_time: '17:00:00', end_time: '22:00:00', break_minutes: 0, job_id: 'default' })
  const [pat, setPat] = useState({ name: '', start_time: '17:00:00', end_time: '22:00:00', break_minutes: 0 })
  const [planDay, setPlanDay] = useState(null)
  const [selectedDay, setSelectedDay] = useState(todayStr())
  const [planForm, setPlanForm] = useState({ kind: 'shift', start_time: '17:00:00', end_time: '22:00:00', break_minutes: 0, job_id: 'default' })

  useEffect(() => { const id = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(id) }, [])

  async function addRow(table, row, setList) {
    const r = { ...row, id: uid() }
    setList((l) => { const n = [...l, r]; local.set(localKey(table), n); return n })
    return r
  }
  async function delRow(table, id, setList) {
    setList((l) => { const n = l.filter((x) => x.id !== id); local.set(localKey(table), n); return n })
  }
  function saveSettings(s) { setSettings(s); local.set('settings', s) }
  function exportJSON() {
    const data = { shifts, jobs, plans, patterns, settings, exported_at: new Date().toISOString() }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
    a.download = 'chway-nyae-sa-backup.json'; a.click(); URL.revokeObjectURL(a.href); local.set('last_backup', Date.now())
  }
  function importJSON(e) {
    const f = e.target.files[0]; if (!f) return
    f.text().then((txt) => {
      try {
        const d = JSON.parse(txt)
        if (!d || typeof d !== 'object' || Array.isArray(d)) throw new Error('invalid')
        for (const k of ['shifts', 'jobs', 'plans', 'patterns']) if (d[k] !== undefined && !Array.isArray(d[k])) throw new Error('invalid')
        if (!('shifts' in d) && !('jobs' in d) && !('plans' in d)) throw new Error('invalid')
        if (!confirm(t.confirmImport)) return
        exportJSON()
        if (d.shifts) { const v = cleanShifts(d.shifts); setShifts(v); local.set('shifts', v) }
        if (d.jobs) { const v = cleanJobs(d.jobs); setJobs(v); local.set('jobs', v) }
        if (d.plans) { const v = cleanPlans(d.plans); setPlans(v); local.set('plans', v) }
        if (d.patterns) { const v = cleanPatterns(d.patterns); setPatterns(v); local.set('patterns', v) }
        if (d.settings) saveSettings(cleanSettings(d.settings))
        alert(t.imported)
      } catch { alert(t.importFail) }
    }).catch(() => alert(t.importFail))
    e.target.value = ''
  }
  const jobRate = (id) => jobs.find((j) => j.id === id)?.rate ?? settings.hourly_rate
  const displayJobName = (name) => name === 'Job 1' ? t.defaultJob : name
  const jobName = (id) => displayJobName(jobs.find((j) => j.id === id)?.name ?? 'Job 1')
  const csvCell = (v) => { let s = String(v); if (/^[=+\-@\t\r]/.test(s)) s = "'" + s; return /[",\n\r]/.test(s) ? '"' + s.replaceAll('"', '""') + '"' : s }
  function exportCSV() {
    const rows = [['date', 'job', 'start', 'end', 'break_min', 'paid_hours', 'late_hours', 'pay_yen']]
    for (const sh of [...monthShifts].sort((a, b) => a.work_date.localeCompare(b.work_date))) {
      if (!sh.end_time) continue
      const c = calcShift(sh)
      const rate = jobRate(sh.job_id)
      rows.push([sh.work_date, jobName(sh.job_id), sh.start_time, sh.end_time, sh.break_minutes || 0, (c.paid / 3600).toFixed(2), (c.late / 3600).toFixed(2), Math.round((c.paid / 3600) * rate + (c.late / 3600) * rate * settings.late_night_bonus)])
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map((r) => r.map(csvCell).join(',')).join('\n')], { type: 'text/csv' }))
    a.download = `chway-nyae-sa-${month}.csv`; a.click(); URL.revokeObjectURL(a.href)
  }

  const open = shifts.find((s) => !s.end_time)
  const openElapsed = open ? Math.max(0, (now.getTime() - (open.started_at ? new Date(open.started_at).getTime() : new Date(open.work_date + 'T' + open.start_time).getTime())) / 1000) : 0
  async function clockIn() { if (open) return; setSelectedDay(todayStr()); await addRow('shifts', { work_date: todayStr(), start_time: nowTime(), end_time: null, break_minutes: 0, job_id: validJobId(clockJob), started_at: new Date().toISOString() }, setShifts) }
  async function clockOut() {
    if (!open) return
    const end = nowTime(), endDate = todayStr()
    setShifts((l) => { const n = l.map((s) => s.id === open.id ? { ...s, end_time: end, end_date: endDate } : s); local.set('shifts', n); return n })
  }
  const validJobId = (id) => jobs.some((j) => j.id === id) ? id : (jobs[0]?.id || 'default')

  const capHours = settings.holiday_mode ? 40 : settings.weekly_cap_hours
  const capSec = capHours * 3600
  const openAsShift = open ? [{ ...open, end_time: nowTime(), end_date: todayStr() }] : []
  const roll = useMemo(() => rolling7([...shifts.filter((s) => s.end_time), ...openAsShift]), [shifts, now]) // eslint-disable-line
  const monthShifts = shifts.filter((s) => s.work_date.startsWith(month))
  const payByJob = (list) => {
    const rows = jobs.map((j) => ({ job: j, ...payFor(list.filter((x) => (x.job_id || 'default') === j.id), j.rate, settings.late_night_bonus) }))
    const orphan = list.filter((x) => !jobs.some((j) => j.id === (x.job_id || 'default')))
    if (orphan.length) rows.push({ job: { id: 'orphan', name: t.defaultJob }, ...payFor(orphan, settings.hourly_rate, settings.late_night_bonus) })
    return rows
  }
  const monthByJob = payByJob(monthShifts)
  const monthPay = { paid: monthByJob.reduce((a, x) => a + x.paid, 0), late: monthByJob.reduce((a, x) => a + x.late, 0), pay: monthByJob.reduce((a, x) => a + x.pay, 0) }
  const periodByJob = jobs.filter((j) => j.closing_day).map((j) => {
    const { start, end } = periodRange(month, j.closing_day)
    const list = shifts.filter((x) => (x.job_id || 'default') === j.id && x.work_date >= start && x.work_date <= end)
    return { job: j, start, end, ...payFor(list, j.rate, settings.late_night_bonus) }
  })
  const monthPlans = plans.filter((p) => p.plan_date.startsWith(month))
  const dayShifts = shifts.filter((s) => s.work_date === selectedDay)
  const dayPlans = plans.filter((p) => p.plan_date === selectedDay)
  const planRows = plans.filter((p) => p.kind === 'shift' && p.plan_date >= todayStr()).map((p) => ({ work_date: p.plan_date, start_time: p.start_time, end_time: p.end_time, break_minutes: p.break_minutes, job_id: p.job_id || 'default' }))
  const projectedByJob = payByJob([...monthShifts, ...planRows.filter((p) => p.work_date.startsWith(month))])
  const projected = { paid: projectedByJob.reduce((a, x) => a + x.paid, 0), pay: projectedByJob.reduce((a, x) => a + x.pay, 0) }
  const projectedRoll = rolling7([...shifts.filter((s) => s.end_time), ...openAsShift, ...planRows], { from: todayStr() })
  const todayPaid = paidOnDate([...shifts.filter((s) => s.end_time), ...openAsShift], todayStr())

  const [y, m] = month.split('-').map(Number)
  const firstDow = new Date(y, m - 1, 1).getDay()
  const daysInMonth = new Date(y, m, 0).getDate()
  const moveMonth = (d) => { const dt = new Date(y, m - 1 + d, 1); const nm = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`; setMonth(nm); setSelectedDay(todayStr().startsWith(nm) ? todayStr() : nm + '-01'); setPlanDay(null) }
  const jobSelect = (value, onChange) => jobs.length > 1 && (
    <select value={value} onChange={onChange}>{jobs.map((j) => <option key={j.id} value={j.id}>{displayJobName(j.name)}</option>)}</select>
  )

  return (
    <div className="wrap">
      <h1>{t.title}</h1>
      <div className="row">{[['my', 'မြန်မာ'], ['ja', '日本語'], ['en', 'English']].map(([l, n]) => (
        <button key={l} onClick={() => setLanguage(l)} style={lang === l ? { background: '#2563eb', color: '#fff' } : {}}>{n}</button>
      ))}</div>
      <div className="row">
        <button onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? '☀️ ' + t.light : '🌙 ' + t.dark}</button>
      </div>
      <p className="note">{t.note}</p>

      <section className="card hero">
        {settings.show_cap !== false && <>
          <div>{t.roll7}: <b>{fmtDur(roll.current)}</b> / {capHours}h{settings.holiday_mode ? ' ' + t.holidayNote : ''}</div>
          <div className={roll.current > capSec ? 'bad' : 'good'}>
            {roll.current > capSec ? `${t.capOver} ${fmtDur(roll.current - capSec)}` : `${t.capLeft} ${fmtDur(capSec - roll.current)}`}
          </div>
          {settings.holiday_mode && (todayPaid > 8 * 3600
            ? <div className="bad">{t.today} {fmtDur(todayPaid)} — {t.holidayOver}</div>
            : <div className="good">{t.today} {fmtDur(todayPaid)} / 8h</div>)}
          {projectedRoll.worst > capSec && <div className="bad">{t.planCapOver} ({fmtDur(projectedRoll.worst)})</div>}
        </>}
        <div className="clock">{now.toTimeString().slice(0, 8)}</div>
        {open && openElapsed > 12 * 3600 && <div className="bad">{t.forgot} ({fmtDur(openElapsed)})</div>}
        {!open && jobs.length > 1 && <div className="row" style={{ justifyContent: 'center' }}>{jobs.map((j) => (
          <button key={j.id} onClick={() => setClockJob(j.id)} style={clockJob === j.id ? { background: '#2563eb', color: '#fff' } : {}}>{displayJobName(j.name)}</button>
        ))}</div>}
        {open
          ? <button className="big" onClick={clockOut}>{t.end} ({open.start_time})</button>
          : <button className="big" onClick={clockIn}>{t.start}</button>}
      </section>

      <section className="card">
        <h2>{t.manual}</h2>
        <div className="row">
          {jobSelect(validJobId(form.job_id), (e) => setForm({ ...form, job_id: e.target.value }))}
          <input type="date" value={form.work_date} onChange={(e) => setForm({ ...form, work_date: e.target.value })} />
          <input type="time" step="1" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} />
          <input type="time" step="1" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} />
          <label>{t.breakMin}<input type="number" min="0" value={form.break_minutes} onChange={(e) => setForm({ ...form, break_minutes: +e.target.value })} /></label>
          {editId
            ? <><button onClick={() => { if (!isDate(form.work_date) || !isTime(form.start_time) || !isTime(form.end_time)) return alert(t.invalid); if (form.start_time === form.end_time && !confirm(t.confirm24)) return; const v = { ...form, break_minutes: Math.max(0, num(form.break_minutes)), job_id: validJobId(form.job_id), end_date: undefined }; setShifts((l) => { const n = l.map((x) => x.id === editId ? { ...x, ...v } : x); local.set('shifts', n); return n }); setEditId(null); setSelectedDay(form.work_date); setMonth(form.work_date.slice(0, 7)) }}>{t.saveEdit}</button>
              <button onClick={() => setEditId(null)}>{t.cancel}</button></>
            : <button onClick={() => { if (!isDate(form.work_date) || !isTime(form.start_time) || !isTime(form.end_time)) return alert(t.invalid); if (form.start_time === form.end_time && !confirm(t.confirm24)) return; addRow('shifts', { ...form, break_minutes: Math.max(0, num(form.break_minutes)), job_id: validJobId(form.job_id) }, setShifts); setSelectedDay(form.work_date); setMonth(form.work_date.slice(0, 7)) }}>{t.add}</button>}
        </div>
        <p>{t.duration}: {fmtDur(shiftCalc(form.start_time, form.end_time, form.break_minutes).paid)}</p>
        <p className="note">{selectedDay}</p>
        {dayShifts.length === 0 ? <p className="note">{t.noShiftsDay}</p> : <ul>
          {[...dayShifts].sort((a, b) => a.start_time.localeCompare(b.start_time)).map((s) => (
            <li key={s.id}><span>{jobs.length > 1 ? jobName(s.job_id) + ' · ' : ''}{s.work_date} {s.start_time}–{s.end_time || '…'} ({s.end_time ? fmtDur(calcShift(s).paid) : t.working})</span>
              <button onClick={() => { setEditId(s.id); setForm({ work_date: s.work_date, start_time: s.start_time, end_time: s.end_time || '22:00:00', break_minutes: s.break_minutes || 0, job_id: s.job_id || 'default' }); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>{t.edit}</button>
              <button onClick={() => confirm(t.delConfirm) && delRow('shifts', s.id, setShifts)}>{t.del}</button></li>
          ))}
        </ul>}
      </section>

      <section className="card">
        <div className="row"><button onClick={() => moveMonth(-1)}>◀</button><h2 style={{ margin: 0 }}>{month}</h2><button onClick={() => moveMonth(1)}>▶</button></div>
        <p>{t.total} {fmtDur(monthPay.paid)} · {t.workDays} {new Set(monthShifts.map((s) => s.work_date)).size} {t.days} · {t.late} {fmtDur(monthPay.late)} · {t.estPay} <b>{yen(monthPay.pay)}</b></p>
        {monthByJob.length > 1 && monthByJob.map((x) => <p key={x.job.id}>• {displayJobName(x.job.name)}: {fmtDur(x.paid)} · {yen(x.pay)}</p>)}
        {periodByJob.map((x) => <p key={x.job.id}>• {displayJobName(x.job.name)} {t.period} ({x.start} ～ {x.end}): {fmtDur(x.paid)} · {yen(x.pay)}</p>)}
        <p>{t.withPlans}: {fmtDur(projected.paid)} · {yen(projected.pay)} · {t.dayOff} {monthPlans.filter((p) => p.kind === 'day_off').length} {t.days}</p>
        <div className="cal">
          {t.dow.map((d) => <div key={d} className="dow">{d}</div>)}
          {Array.from({ length: firstDow }).map((_, i) => <div key={'x' + i} />)}
          {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
            const ds = `${month}-${String(d).padStart(2, '0')}`
            const plan = plans.find((p) => p.plan_date === ds)
            const worked = shifts.some((s) => s.work_date === ds)
            return (
              <button key={d} className={'day' + (ds === todayStr() ? ' today' : '') + (ds === selectedDay ? ' selected' : '')} onClick={() => { setSelectedDay(ds); setPlanDay(ds); if (!editId) setForm((f) => ({ ...f, work_date: ds })) }}>
                {d}{worked && ' ●'}{plan && <small>{plan.kind === 'day_off' ? t.dayOffShort : `${plan.start_time?.slice(0, 5)}–${plan.end_time?.slice(0, 5)}`}</small>}
              </button>
            )
          })}
        </div>
        {planDay && (
          <div>
            <h3>{planDay} {t.planAdd}</h3>
            <div className="row">
              <button onClick={() => setPlanForm({ ...planForm, kind: 'shift' })} style={planForm.kind === 'shift' ? { background: '#2563eb', color: '#fff' } : {}}>{t.planShift}</button>
              <button onClick={() => setPlanForm({ ...planForm, kind: 'day_off' })} style={planForm.kind === 'day_off' ? { background: '#db2777', color: '#fff' } : {}}>{t.dayOff}</button>
              {planForm.kind === 'shift' && <>
                {jobSelect(validJobId(planForm.job_id), (e) => setPlanForm({ ...planForm, job_id: e.target.value }))}
                <input type="time" step="1" value={planForm.start_time} onChange={(e) => setPlanForm({ ...planForm, start_time: e.target.value })} />
                <input type="time" step="1" value={planForm.end_time} onChange={(e) => setPlanForm({ ...planForm, end_time: e.target.value })} />
                <label>{t.break}<input type="number" min="0" value={planForm.break_minutes} onChange={(e) => setPlanForm({ ...planForm, break_minutes: +e.target.value })} /></label>
                {patterns.map((p) => <button key={p.id} onClick={() => setPlanForm({ ...planForm, start_time: p.start_time, end_time: p.end_time, break_minutes: p.break_minutes })}>{p.name}</button>)}
              </>}
              <button onClick={async () => { if (planForm.kind === 'shift' && (!isTime(planForm.start_time) || !isTime(planForm.end_time))) return alert(t.invalid); if (planForm.kind === 'shift' && planForm.start_time === planForm.end_time && !confirm(t.confirm24)) return; const rest = plans.filter((x) => x.plan_date !== planDay); const row = { plan_date: planDay, ...planForm, break_minutes: Math.max(0, num(planForm.break_minutes)), job_id: validJobId(planForm.job_id), id: uid() }; const n = [...rest, row]; setPlans(n); local.set('plans', n); setPlanDay(null) }}>{t.save}</button>
            </div>
          </div>
        )}
        {dayPlans.length === 0 ? <p className="note">{t.noPlansDay}</p> : <ul>
          {dayPlans.map((p) => (
            <li key={p.id}><span>{p.plan_date} {p.kind === 'day_off' ? t.dayOff : `${jobs.length > 1 ? jobName(p.job_id) + ' ' : ''}${p.start_time}–${p.end_time}`}</span>
              {p.kind === 'shift' && <button onClick={async () => { await addRow('shifts', { work_date: p.plan_date, start_time: p.start_time, end_time: p.end_time, break_minutes: p.break_minutes, job_id: p.job_id || 'default' }, setShifts); delRow('plan_entries', p.id, setPlans) }}>{t.doneRecord}</button>}
              <button onClick={() => confirm(t.delConfirm) && delRow('plan_entries', p.id, setPlans)}>{t.del}</button></li>
          ))}
        </ul>}
      </section>

      <section className="card">
        <h2>{t.patterns}</h2>
        <div className="row">
          <input placeholder={t.patName} value={pat.name} onChange={(e) => setPat({ ...pat, name: e.target.value })} />
          <input type="time" step="1" value={pat.start_time} onChange={(e) => setPat({ ...pat, start_time: e.target.value })} />
          <input type="time" step="1" value={pat.end_time} onChange={(e) => setPat({ ...pat, end_time: e.target.value })} />
          <label>{t.break}<input type="number" min="0" value={pat.break_minutes} onChange={(e) => setPat({ ...pat, break_minutes: +e.target.value })} /></label>
          <button onClick={() => { if (!pat.name.trim() || !isTime(pat.start_time) || !isTime(pat.end_time)) return alert(t.invalid); addRow('shift_patterns', { ...pat, name: pat.name.trim(), break_minutes: Math.max(0, num(pat.break_minutes)) }, setPatterns); setPat({ ...pat, name: '' }) }}>{t.save}</button>
        </div>
        <ul>{patterns.map((p) => <li key={p.id}><span>{p.name} {p.start_time}–{p.end_time}</span> <button onClick={() => confirm(t.delConfirm) && delRow('shift_patterns', p.id, setPatterns)}>{t.del}</button></li>)}</ul>
      </section>

      <section className="card">
        <h2>{t.jobs}</h2>
        <p className="note">{t.jobsNote}</p>
        <div className="row">
          <input placeholder={t.jobName} value={jobForm.name} onChange={(e) => setJobForm({ ...jobForm, name: e.target.value })} />
          <label>{t.perHour}<input type="number" min="0" value={jobForm.rate} onChange={(e) => setJobForm({ ...jobForm, rate: +e.target.value })} /></label>
          <label>{t.closing}<select value={jobForm.closing_day} onChange={(e) => setJobForm({ ...jobForm, closing_day: +e.target.value })}>
            <option value={0}>{t.monthEnd}</option><option value={15}>15{t.daySuffix}</option><option value={20}>20{t.daySuffix}</option><option value={25}>25{t.daySuffix}</option>
          </select></label>
          <button onClick={() => { if (!jobForm.name.trim()) return; const v = { name: jobForm.name.trim(), rate: Math.max(0, num(jobForm.rate)), closing_day: jobForm.closing_day }; if (editJobId) { setJobs((l) => { const n = l.map((x) => x.id === editJobId ? { ...x, ...v } : x); local.set('jobs', n); return n }); setEditJobId(null) } else addRow('jobs', v, setJobs); setJobForm({ name: '', rate: 1150, closing_day: 0 }) }}>{editJobId ? t.saveEdit : t.addJob}</button>
          {editJobId && <button onClick={() => { setEditJobId(null); setJobForm({ name: '', rate: 1150, closing_day: 0 }) }}>{t.cancel}</button>}
        </div>
        <ul>{jobs.map((j) => <li key={j.id}><span>{displayJobName(j.name)} — ¥{j.rate}/h · {t.closing} {j.closing_day ? j.closing_day + t.daySuffix : t.monthEnd}</span> <button onClick={() => { setEditJobId(j.id); setJobForm({ name: j.name, rate: j.rate, closing_day: j.closing_day || 0 }) }}>{t.edit}</button> <button onClick={() => { if (confirm(t.delJobConfirm)) delRow('jobs', j.id, setJobs) }}>{t.del}</button></li>)}</ul>
      </section>

      <section className="card">
        <h2>{t.backup}</h2>
        {shifts.length > 0 && (!local.get('last_backup', 0) || now.getTime() - local.get('last_backup', 0) > 30 * 86400000) && <p className="bad">{t.backupWarn}</p>}
        <p className="note">{t.backupNote}</p>
        <p className="note">{t.disclaimer}</p>
        <div className="row">
          <button onClick={exportJSON}>{t.exportJson}</button>
          <label className="filebtn">{t.importJson}<input type="file" accept=".json" onChange={importJSON} hidden /></label>
          <button onClick={exportCSV}>{t.exportCsv}</button>
        </div>
      </section>

      <section className="card">
        <h2>{t.settings}</h2>
        <label>{t.hourly}<input type="number" min="0" value={settings.hourly_rate} onChange={(e) => { const v = Math.max(0, num(e.target.value)); saveSettings({ ...settings, hourly_rate: v }); setJobs((l) => { const n = l.map((j) => j.id === 'default' ? { ...j, rate: v } : j); local.set('jobs', n); return n }) }} /></label>
        <label>{t.lateBonus}<input type="number" value={settings.late_night_bonus * 100} onChange={(e) => saveSettings({ ...settings, late_night_bonus: Math.max(0, num(e.target.value)) / 100 })} /></label>
        <label><input type="checkbox" checked={!!settings.holiday_mode} onChange={(e) => saveSettings({ ...settings, holiday_mode: e.target.checked })} /> {t.holidayMode}</label>
        <label><input type="checkbox" checked={settings.show_cap !== false} onChange={(e) => saveSettings({ ...settings, show_cap: e.target.checked })} /> {t.showCap}</label>
        {settings.show_cap !== false && <label>{t.capHours}<input type="number" value={settings.weekly_cap_hours} onChange={(e) => saveSettings({ ...settings, weekly_cap_hours: Math.min(168, Math.max(1, num(e.target.value, 28))) })} /></label>}
      </section>
    </div>
  )
}
