# Hour Log

Track part-time hours. Clock in and out of shifts, see what they pay, send a timesheet, and see the
year on a GitHub-style calendar. A plain HTML/JS web app with no build step: add it to your iPhone's
Home Screen and it behaves like an app. Sync runs through Supabase.

## Features

- **Clock in / clock out** with a live timer. The top of the app turns red while you're on the clock.
  You can fix the start time if you forgot to clock in. An overnight shift is saved as one entry per day,
  and a shift over 16 hours asks when you really stopped.
- **Hourly rate** (in Pay and settings): earnings show for today, the week, the month, each entry and the year.
  One rate applies to every entry, past ones included.
- **Week start** day, so "This week" matches your pay week.
- **Timesheet export** as CSV for this week, last week, this month, last month or all time.
  On iPhone it opens the share sheet, so you can send it by Mail or Messages, or save it to Files.
- Hours can still be added by hand for any day on the calendar.

Entries sync. The rate, settings and a running shift stay on the device they were set on.

## Run locally

```bash
python3 -m http.server 4317
```

Then open http://localhost:4317. Run the tests with `npm test` (Node 22+, no install needed).

## Releasing a change

GitHub Pages lets browsers reuse files for 10 minutes, which can pair a new `index.html` with an old
`app.js`. So every script and stylesheet link carries `?v=N`. When you change any of them, raise `N`
everywhere it appears (`index.html`, the imports in `app.js` and `store.js`, `SHELL` in `sw.js`) and
bump `CACHE` in `sw.js`.

## Files

| File | What it does |
|---|---|
| `index.html`, `styles.css` | Page and styling |
| `app.js` | Clock, calendar, stats, logging, settings, export, sign-in UI |
| `pay.js` | Shift splitting, week start, CSV and money helpers (tested) |
| `prefs.js` | Rate, currency, week start and the running shift, on this device |
| `fonts/` | Big Shoulders Display and Instrument Sans (SIL Open Font License) |
| `store.js` | Local storage, offline outbox, Supabase sync |
| `config.js` | Your Supabase URL and anon key (empty = local-only) |
| `sw.js`, `manifest.webmanifest`, `icons/` | Offline support and Home Screen install |
| `supabase/schema.sql` | Database table and row-level security |

## Supabase setup (one time)

1. Create a project at [supabase.com](https://supabase.com).
2. **SQL Editor → New query**: paste `supabase/schema.sql`, then click **Run**.
3. **Authentication → Emails → Templates**: in both **Magic Link** and **Confirm signup**, add
   `<p>Your code: {{ .Token }}</p>`. The app signs in with a typed code rather than a link,
   because on iPhone a link would open in Safari instead of the Home Screen app.
4. **Project Settings → API**: copy the Project URL and the anon/publishable key into `config.js`.
5. Sign in once in the app, then go to **Authentication → Sign In / Providers** and turn off
   **Allow new users to sign up**, so nobody else can make an account on your project.

Free Supabase projects pause after about a week with no activity. If that happens, the app keeps working
and queues your changes. Restore the project from the dashboard and they'll upload.

## Install on iPhone

Open the GitHub Pages URL in Safari, then choose **Share → Add to Home Screen**.
