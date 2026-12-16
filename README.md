# ချွေးနည်းစာ (Chway Nyae Sa) （အလုပ်ချိန် App)

For international students in Japan working part-time jobs.
Live: https://w25022.github.io/chway-nyae-sa/

Clock in/out, manual shifts, shift patterns, calendar planning + 休み希望，
monthly totals & pay estimate (late-night premium), multiple jobs with own
rate and salary closing date （締め日）, optional rolling 7-day 28h student cap
(with long-holiday 40h mode), JSON backup/restore, CSV export,
Burmese / Japanese / English UI. Offline PWA — data stays on your phone,
no account needed.

## Development
`npm install` · `npm run dev` · `npm test` (Vitest) · `npm run build`
Pushes to `main` auto-deploy to GitHub Pages. See docs/ARCHITECTURE.md.

## Limitations
- Calculator tool only — not a legal compliance guarantee. Term time:
  28h per rolling 7 days; long school holidays: 8h/day (immigration),
  40h/week is the Labor Standards Act limit.
- Break timing is approximated (break assumed outside late-night hours first).
- Data lives in browser storage: export a JSON backup regularly.
