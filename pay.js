// Pure date and money helpers: no DOM, no storage. Tested in tests/pay.test.mjs.

const pad = (n) => String(n).padStart(2, '0');
export const keyOf = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const round2 = (n) => Math.round(n * 100) / 100;
const MIN_PIECE_MS = 60_000;

export const timeOf = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

// One piece per local calendar day the shift covers. Hours come from elapsed
// milliseconds, so a shift across a daylight-saving change counts real time.
export function splitShift(startMs, endMs) {
  const pieces = [];
  let from = startMs;
  while (from < endMs) {
    const d = new Date(from);
    const midnight = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
    const to = Math.min(midnight, endMs);
    if (to - from >= MIN_PIECE_MS) {
      pieces.push({ date: keyOf(d), hours: round2((to - from) / 3.6e6), note: `${timeOf(from)} – ${timeOf(to)}` });
    }
    from = to;
  }
  return pieces;
}

// weekStart: 0 = Sunday … 6 = Saturday.
export function weekStartKey(today, weekStart) {
  return keyOf(addDays(today, -((today.getDay() - weekStart + 7) % 7)));
}

export function periodRange(name, today, weekStart) {
  const y = today.getFullYear();
  const m = today.getMonth();
  const weekFrom = addDays(today, -((today.getDay() - weekStart + 7) % 7));
  switch (name) {
    case 'this-week': return { from: keyOf(weekFrom), to: keyOf(addDays(weekFrom, 6)) };
    case 'last-week': return { from: keyOf(addDays(weekFrom, -7)), to: keyOf(addDays(weekFrom, -1)) };
    case 'this-month': return { from: keyOf(new Date(y, m, 1)), to: keyOf(new Date(y, m + 1, 0)) };
    case 'last-month': return { from: keyOf(new Date(y, m - 1, 1)), to: keyOf(new Date(y, m, 0)) };
    default: return { from: '0000-01-01', to: '9999-12-31' };
  }
}

// Quote fields that need it, and stop spreadsheets from running a note as a formula.
function csvField(value) {
  let s = String(value);
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv(entries, rate) {
  const paid = rate > 0;
  const rows = [paid ? ['Date', 'Hours', 'Note', 'Earnings'] : ['Date', 'Hours', 'Note']];
  const sorted = [...entries].sort((a, b) => a.date.localeCompare(b.date) || a.createdAt - b.createdAt);
  for (const e of sorted) {
    const row = [e.date, round2(e.hours), e.note || ''];
    if (paid) row.push(round2(e.hours * rate).toFixed(2));
    rows.push(row);
  }
  return rows.map((r) => r.map(csvField).join(',')).join('\r\n') + '\r\n';
}

export function money(amount, currency) {
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(amount);
  } catch {
    return `${round2(amount).toFixed(2)} ${currency}`;
  }
}

// Entries from an import that aren't already logged: a known id, or the same day with the same hours.
export function onlyNew(existing, incoming) {
  const ids = new Set(existing.map((e) => e.id));
  const dayHours = new Set(existing.map((e) => `${e.date}|${round2(e.hours)}`));
  return incoming.filter((e) => !ids.has(e.id) && !dayHours.has(`${e.date}|${round2(e.hours)}`));
}
