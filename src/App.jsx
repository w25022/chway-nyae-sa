import { useEffect, useMemo, useState } from 'react'
import { fmtDur, yen, payFor, rolling7, shiftCalc, todayStr, nowTime, toSec, periodRange } from './calc'
import './App.css'

const local = {
  get(k, d) { try { return JSON.parse(localStorage.getItem('wh_' + k)) ?? d } catch { return d } },
  set(k, v) { localStorage.setItem('wh_' + k, JSON.stringify(v)) },
}
const uid = () => Math.random().toString(36).slice(2) + Date.now().toString(36)
const y0 = (m) => +m.slice(0, 4)
const m0 = (m) => +m.slice(5, 7)
const localKey = (t) => t === 'shift_patterns' ? 'patterns' : t === 'plan_entries' ? 'plans' : t === 'jobs' ? 'jobs' : 'shifts'

const T = {
  my: { title:'အလုပ်ချိန် App', start:'အလုပ်စပြီ', end:'အလုပ်ပြီးပြီ', manual:'Shift ကိုယ်တိုင်ထည့်ရန်', add:'ထည့်မယ်', jobs:'အလုပ်များ', patterns:'Shift ပုံစံများ', settings:'ဆက်တင်', backup:'Backup' },
  ja: { title:'勤務時間アプリ', start:'出勤', end:'退勤', manual:'シフトを手入力', add:'追加', jobs:'勤務先', patterns:'シフトパターン', settings:'設定', backup:'バックアップ' },
  en: { title:'Work Hours App', start:'Clock In', end:'Clock Out', manual:'Add Shift Manually', add:'Add', jobs:'Jobs', patterns:'Shift Patterns', settings:'Settings', backup:'Backup' },
}
export default function App() {
  const [lang, setLang] = useState(() => local.get('lang', 'my'))
  const t = T[lang] || T.my
  const setLanguage = (l) => { setLang(l); local.set('lang', l) }
  const [shifts, setShifts] = useState(() => local.get('shifts', []))
  const [patterns, setPatterns] = useState(() => local.get('patterns', []))
  const [plans, setPlans] = useState(() => local.get('plans', []))
  const [jobs, setJobs] = useState(() => local.get('jobs', [{ id: 'default', name: 'အလုပ် 1', rate: 1150 }]))
  const [jobForm, setJobForm] = useState({ name: '', rate: 1150, closing_day: 0 })
  const [clockJob, setClockJob] = useState('default')
  const [editId, setEditId] = useState(null)
  const [settings, setSettings] = useState(() => local.get('settings', { hourly_rate: 1150, late_night_bonus: 0.25, weekly_cap_hours: 28, show_cap: true }))
  const [month, setMonth] = useState(todayStr().slice(0, 7))
  const [now, setNow] = useState(new Date())
  const [form, setForm] = useState({ work_date: todayStr(), start_time: '17:00:00', end_time: '22:00:00', break_minutes: 0, job_id: 'default' })
  const [pat, setPat] = useState({ name: '', start_time: '17:00:00', end_time: '22:00:00', break_minutes: 0 })
  const [planDay, setPlanDay] = useState(null)
  const [planForm, setPlanForm] = useState({ kind: 'shift', start_time: '17:00:00', end_time: '22:00:00', break_minutes: 0, job_id: 'default' })

  useEffect(() => { const t = setInterval(() => setNow(new Date()), 1000); return () => clearInterval(t) }, [])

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
    a.download = 'work-hours-backup.json'; a.click(); URL.revokeObjectURL(a.href); local.set('last_backup', Date.now())
  }
  function importJSON(e) {
    const f = e.target.files[0]; if (!f) return
    f.text().then((t) => { try { const d = JSON.parse(t)
      if (!d || typeof d !== 'object' || (d.shifts && !Array.isArray(d.shifts)) || (d.jobs && !Array.isArray(d.jobs))) throw new Error('invalid')
      if (!confirm('လက်ရှိ data ကို backup file နဲ့ အစားထိုးမယ်။ ဆက်လုပ်မလား?')) return
      exportJSON() // safety backup of current data first
      if (d.shifts) { setShifts(d.shifts); local.set('shifts', d.shifts) }
      if (d.jobs) { setJobs(d.jobs); local.set('jobs', d.jobs) }
      if (d.plans) { setPlans(d.plans); local.set('plans', d.plans) }
      if (d.patterns) { setPatterns(d.patterns); local.set('patterns', d.patterns) }
      if (d.settings) saveSettings(d.settings)
      alert('Backup ပြန်ထည့်ပြီးပြီ ✅')
    } catch { alert('File ဖတ်လို့မရဘူး') } })
  }
  const csvCell = (v) => { const s = String(v); return /^[=+\-@\t\r]/.test(s) ? "'" + s : s.includes(',') ? '"' + s.replaceAll('"','""') + '"' : s }
  function exportCSV() {
    const rows = [['date','job','start','end','break_min','paid_hours','late_hours','pay_yen']]
    for (const sh of [...monthShifts].sort((a,b)=>a.work_date.localeCompare(b.work_date))) {
      if (!sh.end_time) continue
      const c = shiftCalc(sh.start_time, sh.end_time, sh.break_minutes || 0)
      const rate = jobRate(sh.job_id)
      rows.push([sh.work_date, jobName(sh.job_id), sh.start_time, sh.end_time, sh.break_minutes||0, (c.paid/3600).toFixed(2), (c.late/3600).toFixed(2), Math.round((c.paid/3600)*rate + (c.late/3600)*rate*settings.late_night_bonus)])
    }
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob(['\ufeff' + rows.map(r=>r.map(csvCell).join(',')).join('\n')], { type: 'text/csv' }))
    a.download = `work-hours-${month}.csv`; a.click(); URL.revokeObjectURL(a.href)
  }

  const open = shifts.find((s) => !s.end_time)
  async function clockIn() { await addRow('shifts', { work_date: todayStr(), start_time: nowTime(), end_time: null, break_minutes: 0, job_id: clockJob }, setShifts) }
  async function clockOut() {
    if (!open) return
    const end = nowTime()
    setShifts((l) => { const n = l.map((s) => s.id === open.id ? { ...s, end_time: end } : s); local.set('shifts', n); return n })
  }

  const capHours = settings.holiday_mode ? 40 : settings.weekly_cap_hours
  const capSec = capHours * 3600
  const roll = useMemo(() => rolling7(shifts), [shifts])
  const monthShifts = shifts.filter((s) => s.work_date.startsWith(month))
  const jobRate = (id) => jobs.find((j) => j.id === id)?.rate ?? settings.hourly_rate
  const jobName = (id) => jobs.find((j) => j.id === id)?.name ?? 'အလုပ် 1'
  const payByJob = (list) => jobs.map((j) => ({ job: j, ...payFor(list.filter((x) => (x.job_id || 'default') === j.id), j.rate, settings.late_night_bonus) }))
  const monthByJob = payByJob(monthShifts)
  const monthPay = { paid: monthByJob.reduce((a, x) => a + x.paid, 0), late: monthByJob.reduce((a, x) => a + x.late, 0), pay: monthByJob.reduce((a, x) => a + x.pay, 0) }
  const periodByJob = jobs.filter((j) => j.closing_day).map((j) => {
    const { start, end } = periodRange(month, j.closing_day)
    const list = shifts.filter((x) => (x.job_id || 'default') === j.id && x.work_date >= start && x.work_date <= end)
    return { job: j, start, end, ...payFor(list, j.rate, settings.late_night_bonus) }
  })
  const monthPlans = plans.filter((p) => p.plan_date.startsWith(month))
  const planRows = plans.filter((p) => p.kind === 'shift').map((p) => ({ work_date: p.plan_date, start_time: p.start_time, end_time: p.end_time, break_minutes: p.break_minutes, job_id: p.job_id || 'default' }))
  const projectedByJob = payByJob([...monthShifts, ...planRows.filter((p) => p.work_date.startsWith(month))])
  const projected = { paid: projectedByJob.reduce((a, x) => a + x.paid, 0), pay: projectedByJob.reduce((a, x) => a + x.pay, 0) }
  const projectedRoll = rolling7([...shifts, ...planRows])

  const [y, m] = month.split('-').map(Number)
  const firstDow = new Date(y, m - 1, 1).getDay()
  const daysInMonth = new Date(y, m, 0).getDate()
  const moveMonth = (d) => { const dt = new Date(y, m - 1 + d, 1); setMonth(`${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}`) }


  return (
    <div className="wrap">
      <h1>{t.title}</h1>
      <div className="row">{[['my','မြန်မာ'],['ja','日本語'],['en','English']].map(([l,n]) => <button key={l} onClick={() => setLanguage(l)} style={lang===l?{background:'#2563eb',color:'#fff'}:{}}>{n}</button>)}</div>
      <p className="note">Data က ဒီဖုန်းထဲမှာပဲ သိမ်းထားတယ် — offline လည်း သုံးလို့ရတယ်</p>

      <section className="card hero">
        {settings.show_cap !== false && <>
        <div>ဆက်တိုက် 7 ရက်: <b>{fmtDur(roll.current)}</b> / {capHours}h{settings.holiday_mode ? ' (ပိတ်ရက်: တရက် 8h စည်းမျဉ်း)' : ''}</div>
        <div className={roll.current > capSec ? 'bad' : 'good'}>
          {roll.current > capSec ? `⚠ cap ကျော်နေပြီ ${fmtDur(roll.current - capSec)}` : `နောက်ထပ် လုပ်လို့ရသေးတာ ${fmtDur(capSec - roll.current)}`}
        </div>
        {settings.holiday_mode && (() => { const todayPaid = shifts.filter((x) => x.work_date === todayStr() && x.end_time).reduce((acc, x) => acc + shiftCalc(x.start_time, x.end_time, x.break_minutes || 0).paid, 0); return todayPaid > 8 * 3600 ? <div className="bad">⚠ ဒီနေ့ {fmtDur(todayPaid)} — ပိတ်ရက် တရက် 8 နာရီ ကျော်နေပြီ</div> : <div className="good">ဒီနေ့ {fmtDur(todayPaid)} / 8h</div> })()}
        {projectedRoll.worst > capSec && <div className="bad">⚠ ကြိုထည့်ထားတဲ့ shift တွေအတိုင်းဆို 7 ရက် cap ကျော်မယ် ({fmtDur(projectedRoll.worst)})</div>}
        </>}
        <div className="clock">{now.toTimeString().slice(0, 8)}</div>
        {open && (toSec(nowTime()) - toSec(open.start_time) + 86400) % 86400 > 12 * 3600 && <div className="bad">⚠ အလုပ်ပြီး နှိပ်ဖို့ မေ့နေလား? {open.start_time} ကတည်းက ဖွင့်ထားတာ 12 နာရီကျော်ပြီ</div>}
        {!open && jobs.length > 1 && <div className="row">{jobs.map((j) => <button key={j.id} onClick={() => setClockJob(j.id)} style={clockJob === j.id ? { background: '#2563eb', color: '#fff' } : {}}>{j.name}</button>)}</div>}
        {open
          ? <button className="big" onClick={clockOut}>{t.end} ({open.start_time})</button>
          : <button className="big" onClick={clockIn}>{t.start}</button>}
      </section>

      <section className="card">
        <h2>{t.manual}</h2>
        <div className="row">
          {jobs.length > 1 && <select value={form.job_id} onChange={(e) => setForm({ ...form, job_id: e.target.value })}>{jobs.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select>}
          <input type="date" value={form.work_date} onChange={(e) => setForm({ ...form, work_date: e.target.value })} />
          <input type="time" step="1" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} />
          <input type="time" step="1" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} />
          <label>နားချိန်(မိနစ်)<input type="number" value={form.break_minutes} onChange={(e) => setForm({ ...form, break_minutes: +e.target.value })} /></label>
          {editId
            ? <><button onClick={() => { setShifts((l) => { const n = l.map((x) => x.id === editId ? { ...x, ...form } : x); local.set('shifts', n); return n }); setEditId(null) }}>ပြင်ပြီးသိမ်းမယ်</button>
              <button onClick={() => setEditId(null)}>မပြင်တော့ဘူး</button></>
            : <button onClick={() => { if (form.start_time === form.end_time && !confirm('စချိန်နဲ့ ပြီးချိန် တူနေတယ် — 24 နာရီ shift အဖြစ် တွက်မယ်။ သေချာလား?')) return; addRow('shifts', form, setShifts) }}>ထည့်မယ်</button>}
        </div>
        <p>ကြာချိန်: {fmtDur(shiftCalc(form.start_time, form.end_time, form.break_minutes).paid)}</p>
        <ul>
          {[...monthShifts].sort((a, b) => a.work_date.localeCompare(b.work_date)).map((s) => (
            <li key={s.id}>{jobs.length > 1 ? jobName(s.job_id) + ' · ' : ''}{s.work_date} {s.start_time}–{s.end_time || '…'} ({s.end_time ? fmtDur(shiftCalc(s.start_time, s.end_time, s.break_minutes).paid) : 'လုပ်နေဆဲ'})
              <button onClick={() => { setEditId(s.id); setForm({ work_date: s.work_date, start_time: s.start_time, end_time: s.end_time || '22:00:00', break_minutes: s.break_minutes || 0, job_id: s.job_id || 'default' }); window.scrollTo({ top: 0, behavior: 'smooth' }) }}>ပြင်</button>
              <button onClick={() => delRow('shifts', s.id, setShifts)}>ဖျက်</button></li>
          ))}
        </ul>
      </section>

      <section className="card">
        <div className="row"><button onClick={() => moveMonth(-1)}>◀</button><h2>{month}</h2><button onClick={() => moveMonth(1)}>▶</button></div>
        <p>စုစုပေါင်း {fmtDur(monthPay.paid)} · အလုပ်ရက် {new Set(monthShifts.map((s) => s.work_date)).size} ရက် · ညချိန် {fmtDur(monthPay.late)} · ခန့်မှန်းလစာ <b>{yen(monthPay.pay)}</b></p>
        {jobs.length > 1 && monthByJob.map((x) => <p key={x.job.id}>• {x.job.name}: {fmtDur(x.paid)} · {yen(x.pay)}</p>)}
        {periodByJob.map((x) => <p key={x.job.id}>• {x.job.name} 締め期間 ({x.start} ～ {x.end}): {fmtDur(x.paid)} · {yen(x.pay)}</p>)}
        <p>ကြိုထည့်ထားတာပါ ပေါင်းရင်: {fmtDur(projected.paid)} · {yen(projected.pay)} · 休み希望 {monthPlans.filter((p) => p.kind === 'day_off').length} ရက်</p>
        <div className="cal">
          {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => <div key={d} className="dow">{d}</div>)}
          {Array.from({ length: firstDow }).map((_, i) => <div key={'x' + i} />)}
          {Array.from({ length: daysInMonth }, (_, i) => i + 1).map((d) => {
            const ds = `${month}-${String(d).padStart(2, '0')}`
            const plan = plans.find((p) => p.plan_date === ds)
            const worked = shifts.some((s) => s.work_date === ds)
            return (
              <button key={d} className={'day' + (ds === todayStr() ? ' today' : '')} onClick={() => setPlanDay(ds)}>
                {d}{worked && ' ●'}{plan && <small>{plan.kind === 'day_off' ? '休み' : `${plan.start_time?.slice(0, 5)}–${plan.end_time?.slice(0, 5)}`}</small>}
              </button>
            )
          })}
        </div>
        {planDay && (
          <div>
            <h3>{planDay} ကြိုထည့်ရန်</h3>
            <div className="row">
              <button onClick={() => setPlanForm({ ...planForm, kind: 'shift' })} style={planForm.kind === 'shift' ? { background: '#2563eb', color: '#fff' } : {}}>Shift ကြိုထည့်မယ်</button>
              <button onClick={() => setPlanForm({ ...planForm, kind: 'day_off' })} style={planForm.kind === 'day_off' ? { background: '#db2777', color: '#fff' } : {}}>休み希望 (နားချင်တဲ့ရက်)</button>
              {planForm.kind === 'shift' && <>
                {jobs.length > 1 && <select value={planForm.job_id} onChange={(e) => setPlanForm({ ...planForm, job_id: e.target.value })}>{jobs.map((j) => <option key={j.id} value={j.id}>{j.name}</option>)}</select>}
                <input type="time" step="1" value={planForm.start_time} onChange={(e) => setPlanForm({ ...planForm, start_time: e.target.value })} />
                <input type="time" step="1" value={planForm.end_time} onChange={(e) => setPlanForm({ ...planForm, end_time: e.target.value })} />
                <label>နားချိန်<input type="number" value={planForm.break_minutes} onChange={(e) => setPlanForm({ ...planForm, break_minutes: +e.target.value })} /></label>
                {patterns.map((p) => <button key={p.id} onClick={() => setPlanForm({ ...planForm, start_time: p.start_time, end_time: p.end_time, break_minutes: p.break_minutes })}>{p.name}</button>)}
              </>}
              <button onClick={async () => { await addRow('plan_entries', { plan_date: planDay, ...planForm }, setPlans); setPlanDay(null) }}>သိမ်းမယ်</button>
            </div>
          </div>
        )}
        <ul>
          {monthPlans.map((p) => (
            <li key={p.id}>{p.plan_date} {p.kind === 'day_off' ? '休み希望' : `${jobs.length > 1 ? jobName(p.job_id) + ' ' : ''}${p.start_time}–${p.end_time}`}
              {p.kind === 'shift' && <button onClick={async () => { await addRow('shifts', { work_date: p.plan_date, start_time: p.start_time, end_time: p.end_time, break_minutes: p.break_minutes, job_id: p.job_id || 'default' }, setShifts); delRow('plan_entries', p.id, setPlans) }}>လုပ်ပြီးပြီ — မှတ်မယ်</button>}
              <button onClick={() => delRow('plan_entries', p.id, setPlans)}>ဖျက်</button></li>
          ))}
        </ul>
      </section>

      <section className="card">
        <h2>{t.patterns}</h2>
        <div className="row">
          <input placeholder="နာမည် (ဥပမာ ညဆိုင်း)" value={pat.name} onChange={(e) => setPat({ ...pat, name: e.target.value })} />
          <input type="time" step="1" value={pat.start_time} onChange={(e) => setPat({ ...pat, start_time: e.target.value })} />
          <input type="time" step="1" value={pat.end_time} onChange={(e) => setPat({ ...pat, end_time: e.target.value })} />
          <label>နားချိန်<input type="number" value={pat.break_minutes} onChange={(e) => setPat({ ...pat, break_minutes: +e.target.value })} /></label>
          <button onClick={() => pat.name && addRow('shift_patterns', pat, setPatterns)}>သိမ်းမယ်</button>
        </div>
        <ul>{patterns.map((p) => <li key={p.id}>{p.name} {p.start_time}–{p.end_time} <button onClick={() => delRow('shift_patterns', p.id, setPatterns)}>ဖျက်</button></li>)}</ul>
      </section>

      <section className="card">
        <h2>{t.jobs}</h2>
        <p className="note">အချိန်ပိုင်းအလုပ် 2 ခု 3 ခု လုပ်တဲ့သူတွေအတွက် — အလုပ်တစ်ခုချင်းစီ နာမည်နဲ့ တစ်နာရီလုပ်ခ ထည့်ထားလို့ရတယ်။ 7 ရက် cap က အလုပ်အားလုံးပေါင်း တွက်ပေးတယ်။</p>
        <div className="row">
          <input placeholder="အလုပ်နာမည် (ဥပမာ JCC)" value={jobForm.name} onChange={(e) => setJobForm({ ...jobForm, name: e.target.value })} />
          <label>တစ်နာရီ ¥<input type="number" value={jobForm.rate} onChange={(e) => setJobForm({ ...jobForm, rate: +e.target.value })} /></label>
          <label>締め日<select value={jobForm.closing_day} onChange={(e) => setJobForm({ ...jobForm, closing_day: +e.target.value })}>
            <option value={0}>လကုန်</option><option value={15}>15 ရက်</option><option value={20}>20 ရက်</option><option value={25}>25 ရက်</option>
          </select></label>
          <button onClick={() => { if (jobForm.name.trim()) { addRow('jobs', { name: jobForm.name.trim(), rate: jobForm.rate, closing_day: jobForm.closing_day }, setJobs); setJobForm({ name: '', rate: 1150, closing_day: 0 }) } }}>အလုပ်ထည့်မယ်</button>
        </div>
        <ul>{jobs.map((j) => <li key={j.id}>{j.name} — ¥{j.rate}/နာရီ · 締め日 {j.closing_day ? j.closing_day + ' ရက်' : 'လကုန်'} {jobs.length > 1 && <button onClick={() => delRow('jobs', j.id, setJobs)}>ဖျက်</button>}</li>)}</ul>
      </section>

      <section className="card">
        <h2>{t.backup}</h2>
        {shifts.length > 0 && (!local.get('last_backup', 0) || Date.now() - local.get('last_backup', 0) > 30 * 86400000) && <p className="bad">⚠ Backup မထုတ်တာ ကြာပြီ — အခု ထုတ်သိမ်းထားပါ</p>}
        <p className="note">ဖုန်းပြောင်းရင် / browser data ရှင်းလိုက်ရင် data ပျောက်နိုင်တယ် — တလတခါ backup ထုတ်သိမ်းထားပါ</p>
        <p className="note">ဒီ app က အလုပ်ချိန်တွက်ပေးတဲ့ tool ပဲ၊ ဥပဒေနဲ့ ကိုက်ညီကြောင်း အာမမခံဘူး — နောက်ဆုံးစစ်ဆေးမှုက ကိုယ်တိုင်လုပ်ပါ။ နားချိန်က ညချိန်ပြင်ပက အရင်နှုတ်တယ်လို့ ခန့်မှန်းတွက်ထားတယ်။</p>
        <div className="row">
          <button onClick={exportJSON}>Backup ထုတ်မယ် (JSON)</button>
          <label>Backup ပြန်ထည့်မယ်<input type="file" accept=".json" onChange={importJSON} /></label>
          <button onClick={exportCSV}>ဒီလ CSV ထုတ်မယ်</button>
        </div>
      </section>

      <section className="card">
        <h2>{t.settings}</h2>
        <label>တစ်နာရီလုပ်ခ ¥<input type="number" value={settings.hourly_rate} onChange={(e) => saveSettings({ ...settings, hourly_rate: +e.target.value })} /></label>
        <label>ညချိန် အပို %<input type="number" value={settings.late_night_bonus * 100} onChange={(e) => saveSettings({ ...settings, late_night_bonus: +e.target.value / 100 })} /></label>
        <label><input type="checkbox" checked={!!settings.holiday_mode} onChange={(e) => saveSettings({ ...settings, holiday_mode: e.target.checked })} /> ကျောင်းပိတ်ရက်ရှည် mode (တရက် 8 နာရီ)</label>
        <label><input type="checkbox" checked={settings.show_cap !== false} onChange={(e) => saveSettings({ ...settings, show_cap: e.target.checked })} /> 28 နာရီ cap တွက်ပြမယ်</label>
        {settings.show_cap !== false && <label>7 ရက် cap (နာရီ)<input type="number" value={settings.weekly_cap_hours} onChange={(e) => saveSettings({ ...settings, weekly_cap_hours: +e.target.value })} /></label>}
      </section>
    </div>
  )
}
