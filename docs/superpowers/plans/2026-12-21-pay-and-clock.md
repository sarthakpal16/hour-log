# Clock in/out, pay and CSV — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add clock in/out, hourly rate with earnings, a week-start setting and CSV export to Hour Log.

**Architecture:** Pure date and money logic in a new `pay.js` (no DOM, no storage), unit-tested
with `node --test`. A new `prefs.js` holds the device-local settings and running shift in
localStorage. `app.js` and `index.html` gain a Shift card, a Pay & settings card, earnings
in the stats and a CSV button. Entries and sync (`store.js`) are untouched.

**Tech Stack:** Plain ES modules, no build step, Node 22 test runner, Playwright for one smoke check.

**Spec:** `docs/superpowers/specs/2026-12-21-pay-and-clock-design.md`

## Global Constraints

- Entry shape stays `{ id, date: 'YYYY-MM-DD', hours, note, createdAt }`; `hours` in (0, 24], 2 decimals; `note` ≤ 140 chars.
- No changes to `store.js`, `config.js` or `supabase/schema.sql`.
- localStorage keys: `hourlog.prefs.v1` (`{ rate, currency, weekStart }`), `hourlog.clock.v1` (`{ start }` in ms).
- Defaults: rate `0` (no earnings shown), currency `'USD'`, weekStart `0` (Sunday).
- Long-shift threshold: 16 hours. Pieces under 1 minute are dropped.
- Inputs 16px font, 44px tap targets; works in light and dark.
- Bump the service worker cache to `hour-log-v4` and add the new files to `SHELL`.

## Review Focus

- Shift crossing midnight → two entries, one per date, hours summing to the shift length.
- Shift crossing a DST change → hours come from real elapsed ms, not wall-clock difference.
- Note text with commas, quotes or a leading `=` → CSV stays one row per entry and doesn't run as a formula.
- App reopened mid-shift (reload, phone restart) → timer resumes from the saved start.
- Start time edited to the future → refused, and the shift keeps its old start.

---

### Task 1: `pay.js` pure logic

**Files:**
- Create: `pay.js`
- Test: `tests/pay.test.mjs`

**Interfaces:**
- Produces:
  - `splitShift(startMs: number, endMs: number) -> Array<{ date: string, hours: number, note: string }>`: one piece per local calendar day, hours rounded to 2 decimals, pieces under 1 minute dropped, note `"<start> – <end>"` with times from `toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' })` for that piece's own bounds.
  - `weekStartKey(today: Date, weekStart: number) -> string`: date key of the most recent `weekStart` day on or before `today`.
  - `periodRange(name: 'this-week'|'last-week'|'this-month'|'last-month'|'all', today: Date, weekStart: number) -> { from: string, to: string }` (`all` → `'0000-01-01'`..`'9999-12-31'`).
  - `toCsv(entries, rate: number) -> string`: header `Date,Hours,Note` (+`,Earnings` when rate > 0), rows sorted by date then createdAt, CRLF line ends, fields quoted when they hold `,` `"` or newline, a leading `= + - @` prefixed with `'`, earnings to 2 decimals.
  - `money(amount: number, currency: string) -> string` via `Intl.NumberFormat` currency style.
  - `keyOf(d: Date) -> string` (moved here from app.js; app.js imports it).

- [ ] **Step 1: Write failing tests** for: same-day shift → one piece of 4.5h; 22:00–06:00 → two pieces 2h + 6h on consecutive dates; a 30-second shift → `[]`; shift ending exactly at midnight → one piece; weekStart Monday on a Sunday → previous Monday; `last-month` in January → December of the prior year; CSV with a note `a, "b"` and `=1+1` and rate 15 → expected exact string.
- [ ] **Step 2:** `node --test tests/*.test.mjs` → FAIL (module missing).
- [ ] **Step 3:** Implement `pay.js`. Split by walking local midnights with `new Date(y, m, d + 1)`; hours = elapsed ms / 3.6e6 so DST is honest.
- [ ] **Step 4:** `node --test tests/*.test.mjs` → all pass. Run once more with `TZ=America/New_York` across the 2026-11-01 DST change: a 00:00–06:00 shift gives 7h.
- [ ] **Step 5: Commit.**

### Task 2: Settings, earnings and week start

**Files:**
- Create: `prefs.js` (`loadPrefs() -> Prefs`, `savePrefs(p: Prefs)`, `loadClock() -> { start } | null`, `saveClock(c | null)`; try/catch around storage like `store.js`)
- Modify: `index.html` (a `<details class="card">` "Pay & settings": `#rate` number input, `#currency` select of USD EUR GBP INR CAD AUD NZD SGD JPY, `#week-start` select Sunday…Saturday), `app.js`, `styles.css`

**Interfaces:**
- Consumes: `weekStartKey`, `money`, `keyOf` from Task 1.

- [ ] **Step 1:** Settings save on `change`, then `render()`.
- [ ] **Step 2:** "This week" uses `weekStartKey(now, prefs.weekStart)`. Tiles gain a `.stat-money` line under the value when rate > 0; `#day-sub` becomes `"6.5h logged · $97.50"`.
- [ ] **Step 3:** Check in the browser: rate 20 plus 2h today → Today shows `$40.00`; rate 0 → no money lines.
- [ ] **Step 4: Commit.**

### Task 3: Shift card (clock in/out)

**Files:** Modify `index.html` (the `#shift` card above `.stats`), `app.js`, `styles.css`

**Interfaces:**
- Consumes: `splitShift` (Task 1), `loadClock`/`saveClock` (Task 2), `store.add`.

- [ ] **Step 1:** Idle: `#clock-in` primary button, full width. Running: `#timer` (`h:mm:ss`, updated every second while visible), `#shift-start` `<input type="time">` for today's start (edits that land in the future are refused with a toast), `#clock-out` and `#clock-cancel`.
- [ ] **Step 2:** Clock out: if over 16h, show `#long-shift` with a `datetime-local` `#shift-end`, plus "Save" and "Save anyway". Otherwise save `splitShift(start, now)` via `store.add`, one id each, clear the clock, toast `"Saved 4.5h"` with Undo that removes those ids.
- [ ] **Step 3:** Check in the browser with a clock seeded 3h ago: timer reads `3:00:0x`, clock out adds a 3h entry with a time-range note; reload mid-shift keeps the timer.
- [ ] **Step 4: Commit.**

### Task 4: CSV export, service worker, README

**Files:** Modify `index.html` (in Backup: `#csv-period` select + `#export-csv`), `app.js`, `sw.js`, `README.md`

- [ ] **Step 1:** Build a `File` from `toCsv(filtered, prefs.rate)` named `hour-log-<from>-to-<to>.csv` (`hour-log-all.csv` for all time). Use `navigator.share({ files })` when `navigator.canShare?.({ files })`; otherwise the same `<a download>` path as JSON. A share the user cancels (AbortError) is silent.
- [ ] **Step 2:** `sw.js`: cache `hour-log-v4`, add `pay.js` and `prefs.js` to `SHELL`.
- [ ] **Step 3:** README: describe the new features and that rate, settings and a running shift stay on the device.
- [ ] **Step 4:** Playwright smoke test at 390×844: no console errors, clock in → out works, CSV download contains the header.
- [ ] **Step 5: Commit.**
