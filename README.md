# အလုပ်ချိန် App (PWA)

Offline-first work-hours PWA. No accounts: each person's data stays in
localStorage on their own phone. Install via browser Share → Add to Home
Screen; works offline after first load (service worker).

Features: clock in/out with seconds, manual shifts, shift patterns,
planned shifts + 休み希望 calendar, rolling 7-day 28h cap, monthly totals
+ pay estimate (¥1,150/h, +25% late-night 22:00–05:00), settings.

Deploy: static Vite build (`npm run build` → `dist/`), host on Vercel.
