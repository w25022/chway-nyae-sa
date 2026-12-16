# Work Hours App — Architecture (Week 1 audit, 2026-12-17)

Target users: international students in Japan with part-time jobs.
Live: https://w25022.github.io/work-hours-app/ · Repo: github.com/w25022/work-hours-app

## Stack
React 19 + Vite, plain JavaScript, GitHub Pages (Actions deploy on push to main),
PWA (manifest + service worker, offline after first load), localStorage only —
no backend, no accounts. Data never leaves the user's phone.

## Files
- `src/App.jsx` — entire UI + state (to be split in Week 2)
- `src/calc.js` — pure time/pay maths in seconds (unit-tested, `src/calc.test.js`)
- `src/main.jsx` — entry + service worker registration
- `public/sw.js` — offline cache (bump CACHE version on every deploy)
- `.github/workflows/deploy.yml` — build + GitHub Pages deploy

## Data model (localStorage keys prefixed `wh_`)
- `shifts`: [{id, work_date 'YYYY-MM-DD', start_time 'HH:MM:SS', end_time|null, break_minutes, job_id}]
- `jobs`: [{id, name, rate}] (default job id 'default')
- `plans`: [{id, plan_date, kind 'shift'|'day_off', start_time, end_time, break_minutes, job_id}]
- `patterns`: [{id, name, start_time, end_time, break_minutes}]
- `settings`: {hourly_rate, late_night_bonus, weekly_cap_hours, show_cap}

## Calculation rules
- Paid = end − start − break (overnight wraps past midnight; seconds precision)
- Late-night window 22:00–05:00, premium default +25%; break is assumed taken
  outside late-night hours first (approximation, documented in calc.js)
- Pay = paid_hours × job rate + late_hours × job rate × bonus
- 28h cap: rolling consecutive 7 days, summed across all jobs, toggleable

## Bugs / risks found in Week 1 audit
1. FIXED: rolling7 used `toISOString()` (UTC) for local dates — in JST the
   7-day window could shift by one day. Now formats local dates. (Same bug
   class as the month-navigation fix on 2026-12-17.)
2. shiftCalc with end == start counts as a 24h shift (overnight wrap).
3. No shift editing; forgotten open shift has no reminder.
4. No data export/backup — clearing browser site data loses everything.
5. App.jsx is one large file; no TypeScript yet.
6. Service worker cache version must be bumped manually each deploy or
   home-screen installs may show a stale version.

## Roadmap
W1 audit+tests (this) · W2 components then TypeScript · W3 backup/restore
(+IndexedDB evaluation) · W4 shift editing + 締め日 · W5 student work-hour
compliance (incl. long-holiday 40h mode) · W6 UI/UX + Burmese/Japanese/English
· W7 PWA/offline QA · W8 production + portfolio docs.
Local-first + optional cloud sync (Supabase) later; never mandatory accounts.

## QA pass (2026-12-17, after ChatGPT review)
- Student work rules verified: term time = 28h per any rolling 7 days
  (Immigration Act Enforcement Regulations Art. 19(5)(1); "any start day"
  interpretation). Long school holidays = **8h per day** under immigration
  rules; 40h/week is the Labor Standards Act limit (calendar week), NOT an
  immigration limit. App holiday mode now checks the daily 8h rule and labels
  it as such; the 40h figure is shown only as the weekly reference.
- JSON import: validates shape, asks confirmation, downloads a safety backup
  of current data before replacing anything.
- CSV export: cells starting with = + - @ are escaped (formula injection).
- Tests: 36 Vitest tests (TZ=Asia/Tokyo) covering overnight shifts, breaks,
  late-night premium, all 締め日 options, rolling-7 across month boundaries.
- Known limitations: end==start counts as 24h; break timing is an
  approximation; no cloud sync; clearing site data without a backup loses data.
