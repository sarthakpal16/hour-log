# Clock in/out, pay and CSV for Hour Log

## Why

Hour Log is used to track part-time work hours. It logs hours per day but can't time a
shift as it happens, doesn't show what the hours are worth, and can't produce a file a
manager would accept.

## Goals

- **Clock in / clock out** with a live timer.
- **Hourly rate** with earnings shown next to hours.
- **CSV export** for timesheets and backups.
- **Week start** setting, so "This week" matches the pay week.

## Non-goals

- Multiple jobs or rates, overtime rules.
- Database changes: Supabase stays as it is (this session can't reach it, and the user
  would have to run SQL by hand).

## Anti-goals

- Losing or corrupting existing entries, or breaking sync.
- A shift left running by mistake silently becoming a 30-hour entry.

## Approaches

1. **Extend Hour Log, no schema change (picked).** Clocking out writes ordinary entries
   (`hours` plus the times in `note`). Rate, currency, week start and the running shift
   live in localStorage on the device.
2. **Extend Hour Log with real start/end columns.** Cleaner data, but needs a Supabase
   migration the user runs by hand, and changes to the sync code.
3. **A new, separate app.** Two apps to maintain, and either no sync or a second database.

The user picked 1.

## Design

- **Shift card** at the top. Idle: a big "Clock in" button. Running: a live `h:mm:ss` timer,
  an editable start time (for forgetting to clock in), "Clock out" and "Cancel".
- **Clock out** saves one entry per calendar day the shift covers (an overnight shift
  becomes two entries), each with the note `9:05 PM – 2:10 AM`. Pieces under a minute
  are dropped. A whole shift under a minute isn't saved.
- **A shift over 16 hours** asks for the real end time before saving, with "Save anyway".
- **Settings card**: hourly rate, currency (USD by default), week start day (Sunday by default,
  matching today's behaviour).
- **Earnings** show under Today, This week and This month, and in the selected day's
  summary, only when a rate is set. One rate applies to all entries, including past ones.
- **CSV export** in Backup, with a period choice (this week, last week, this month,
  last month, all time). Columns: Date, Hours, Note, plus Earnings when a rate is set.
  Uses the iPhone share sheet where available, otherwise downloads.

## Builder's calls

- Pure logic (splitting shifts by day, week start, CSV) goes in `pay.js`, tested with
  `node --test`.
- The running shift, rate and settings don't sync between devices.
- The heatmap keeps Sunday-first rows, as on GitHub. Week start only affects the
  "This week" figure and the CSV periods.
