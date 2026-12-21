import { store, events, account, sync } from './store.js?v=6';
import { keyOf, splitShift, weekStartKey, periodRange, toCsv, money, timeOf, onlyNew } from './pay.js?v=6';
import { loadPrefs, savePrefs, loadClock, saveClock } from './prefs.js?v=6';

const WEEKS = 53;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const LONG_SHIFT_MS = 16 * 3.6e6;

const $ = (id) => document.getElementById(id);
const pad = (n) => String(n).padStart(2, '0');
const parseKey = (k) => {
  const [y, m, d] = k.split('-').map(Number);
  return new Date(y, m - 1, d);
};
const addDays = (d, n) => new Date(d.getFullYear(), d.getMonth(), d.getDate() + n);
const startOfToday = () => {
  const d = new Date();
  return new Date(d.getFullYear(), d.getMonth(), d.getDate());
};
const round2 = (n) => Math.round(n * 100) / 100;
const fmt = (h) => `${round2(h)}h`;
const level = (h) => (h <= 0 ? 0 : h < 1 ? 1 : h < 2 ? 2 : h < 4 ? 3 : 4);
// randomUUID only exists in secure contexts (https/localhost).
const newId = () =>
  crypto.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text != null) node.textContent = text;
  return node;
};
// Local value for <input type="datetime-local">.
const localDateTime = (ms) => {
  const d = new Date(ms);
  return `${keyOf(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

let entries = [];
let todayKey = keyOf(startOfToday());
let selected = todayKey;
let prefs = loadPrefs();
let clock = loadClock();
const pay = (h) => (prefs.rate > 0 ? money(h * prefs.rate, prefs.currency) : '');

function totalsByDay() {
  const totals = new Map();
  for (const e of entries) totals.set(e.date, (totals.get(e.date) || 0) + e.hours);
  return totals;
}

// Date keys are YYYY-MM-DD, so string comparison is date comparison.
function sumBetween(from, to) {
  return entries.reduce((sum, e) => (e.date >= from && e.date <= to ? sum + e.hours : sum), 0);
}

// A streak survives until the end of today, so start from yesterday if today is empty.
function currentStreak(totals) {
  let d = startOfToday();
  if (!totals.get(keyOf(d))) d = addDays(d, -1);
  let n = 0;
  while (totals.get(keyOf(d)) > 0) {
    n++;
    d = addDays(d, -1);
  }
  return n;
}

function render() {
  const totals = totalsByDay();
  renderStats(totals);
  renderClock();
  renderHeatmap(totals);
  renderDay(totals);
}

function renderStats(totals) {
  const now = startOfToday();
  const week = sumBetween(weekStartKey(now, prefs.weekStart), todayKey);
  const month = sumBetween(keyOf(new Date(now.getFullYear(), now.getMonth(), 1)), todayKey);
  $('today-date').textContent = now.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
  $('stat-week').textContent = fmt(week);
  $('stat-month').textContent = fmt(month);
  $('pay-week').textContent = pay(week);
  $('pay-month').textContent = pay(month);
  $('stat-streak').textContent = String(currentStreak(totals));
}

// ---- Clock in / out ----

// Digits get fixed-width slots so the running timer doesn't jiggle.
function setFace(text) {
  $('clock-face').innerHTML = [...text]
    .map((c) => (/\d/.test(c) ? `<span class="d">${c}</span>` : c === ':' ? '<span class="c">:</span>' : `<span class="u">${c}</span>`))
    .join('');
  $('clock-face').toggleAttribute('data-long', text.length > 7);
}

// "3h 30m", "45m", "6h".
function hm(hours) {
  const mins = Math.round(hours * 60);
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h && m ? `${h}h ${m}m` : h ? `${h}h` : `${m}m`;
}

let ticker = null;
function tick() {
  if (!clock) return;
  const ms = Math.max(0, Date.now() - clock.start);
  const s = Math.floor(ms / 1000);
  setFace(`${Math.floor(s / 3600)}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)}`);
  const earned = pay(ms / 3.6e6);
  $('clock-sub').textContent = `Since ${timeOf(clock.start)}${earned ? `, ${earned} so far` : ''}`;
}

function renderClock() {
  const running = Boolean(clock);
  $('band').dataset.state = running ? 'running' : 'idle';
  $('idle-actions').hidden = running;
  $('run-actions').hidden = !running || !$('long-shift').hidden;
  if (!running) $('long-shift').hidden = true;
  clearInterval(ticker);
  ticker = null;
  if (running) {
    $('clock-label').textContent = 'On the clock';
    const d = new Date(clock.start);
    if (document.activeElement !== $('shift-start')) $('shift-start').value = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
    tick();
    ticker = setInterval(tick, 1000);
  } else {
    const today = totalsByDay().get(todayKey) || 0;
    $('clock-label').textContent = 'Today';
    setFace(today ? hm(today) : '0h');
    $('clock-sub').textContent = today && prefs.rate > 0 ? `${pay(today)} earned` : today ? 'logged so far' : 'Nothing logged yet';
  }
  // Tint the browser chrome to match the band.
  $('theme-color').content = getComputedStyle(document.documentElement).getPropertyValue(running ? '--red' : '--blue').trim();
}

function setClock(next) {
  clock = next;
  saveClock(next);
  renderClock();
}

$('clock-in').addEventListener('click', () => {
  setClock({ start: Date.now() });
  toast('Clocked in');
});

$('shift-start').addEventListener('change', (ev) => {
  const [h, m] = ev.target.value.split(':').map(Number);
  if (!clock || Number.isNaN(h)) return;
  const d = new Date(clock.start);
  const next = new Date(d.getFullYear(), d.getMonth(), d.getDate(), h, m).getTime();
  if (next > Date.now()) {
    toast('Start time can’t be in the future');
    renderClock();
    return;
  }
  setClock({ start: next });
});

$('clock-out').addEventListener('click', () => {
  if (!clock) return;
  const end = Date.now();
  if (end - clock.start <= LONG_SHIFT_MS) return finishShift(end);
  // Probably forgot to clock out: ask when the shift really ended.
  $('long-text').textContent = `You’ve been clocked in for ${hm((end - clock.start) / 3.6e6)}. When did you stop?`;
  $('shift-end').min = localDateTime(clock.start);
  $('shift-end').max = localDateTime(end);
  $('shift-end').value = localDateTime(Math.min(end, clock.start + 8 * 3.6e6));
  $('save-anyway').textContent = `Save ${hm((end - clock.start) / 3.6e6)} anyway`;
  $('long-shift').hidden = false;
  $('run-actions').hidden = true;
});

$('save-end').addEventListener('click', () => {
  if (!clock) return;
  // The picker only has minutes; carry the start's seconds over so 8:00 after the start is exactly 8h.
  const picked = new Date($('shift-end').value).getTime();
  const end = Math.min(picked + (clock.start % 60_000), Date.now());
  if (!(picked > clock.start - 60_000) || !(end > clock.start) || picked > Date.now()) {
    return toast('Pick a time after the shift started and not in the future');
  }
  finishShift(end);
});
$('save-anyway').addEventListener('click', () => finishShift(Date.now()));

$('clock-cancel').addEventListener('click', () => {
  if (!clock) return;
  const was = clock;
  setClock(null);
  toast('Shift discarded', { label: 'Undo', run: () => setClock(was) });
});

async function finishShift(end) {
  if (!clock) return; // a double tap already saved it
  const was = clock;
  const pieces = splitShift(was.start, end);
  $('long-shift').hidden = true;
  setClock(null);
  if (!pieces.length) return toast('Shift was under a minute, so nothing was saved');
  const now = Date.now();
  const added = pieces.map((p, i) => ({ id: newId(), ...p, createdAt: now + i }));
  for (const e of added) entries = await store.add(e);
  render();
  const total = added.reduce((s, e) => s + e.hours, 0);
  toast(`Saved ${hm(total)}${prefs.rate > 0 ? `, ${pay(total)}` : ''}`, {
    label: 'Undo',
    run: async () => {
      for (const e of added) entries = await store.remove(e.id);
      setClock(was);
      render();
    },
  });
}

// ---- Calendar and day ----

function renderHeatmap(totals) {
  const now = startOfToday();
  const end = addDays(now, 6 - now.getDay()); // Saturday of this week
  const start = addDays(end, -(WEEKS * 7 - 1)); // a Sunday, 53 weeks back

  // Label a column with the month its Saturday falls in, when that month changes.
  // Skip the first column's label if the next change is too close to fit.
  const weekMonth = Array.from({ length: WEEKS }, (_, w) => addDays(start, w * 7 + 6).getMonth());
  let months = '';
  for (let w = 0; w < WEEKS; w++) {
    const show = w === 0
      ? weekMonth[1] === weekMonth[0] && weekMonth[2] === weekMonth[0]
      : weekMonth[w] !== weekMonth[w - 1];
    if (show) months += `<span style="grid-column:${w + 1}">${MONTHS[weekMonth[w]]}</span>`;
  }

  let cells = '';
  let total = 0;
  for (let i = 0; i < WEEKS * 7; i++) {
    const d = addDays(start, i);
    if (d > now) {
      cells += '<span class="cell future" aria-hidden="true"></span>';
      continue;
    }
    const k = keyOf(d);
    const h = totals.get(k) || 0;
    total += h;
    const label = `${d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}: ${fmt(h)}`;
    cells += `<button type="button" class="cell l${level(h)}${k === selected ? ' sel' : ''}" data-date="${k}" aria-label="${label}" title="${label}"></button>`;
  }

  $('heatmap').innerHTML = `
    <div class="hm-months" style="--weeks:${WEEKS}">${months}</div>
    <div class="hm-body">
      <div class="hm-days" aria-hidden="true"><span></span><span>Mon</span><span></span><span>Wed</span><span></span><span>Fri</span><span></span></div>
      <div class="hm-grid">${cells}</div>
    </div>`;
  $('year-total').textContent = `${fmt(total)}${prefs.rate > 0 ? `, ${pay(total)}` : ''}`;
}

function renderDay(totals) {
  const d = parseKey(selected);
  const isToday = selected === todayKey;
  const sameYear = d.getFullYear() === startOfToday().getFullYear();
  const dayTotal = totals.get(selected) || 0;
  $('day-title').textContent = isToday
    ? 'Today'
    : d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric', ...(sameYear ? {} : { year: 'numeric' }) });
  $('day-sub').textContent = `${fmt(dayTotal)} logged${prefs.rate > 0 ? `, ${pay(dayTotal)}` : ''}`;
  $('go-today').hidden = isToday;

  const list = $('entries');
  list.replaceChildren();
  const dayEntries = entries.filter((e) => e.date === selected).sort((a, b) => a.createdAt - b.createdAt);
  if (!dayEntries.length) {
    list.append(el('li', 'empty', isToday ? 'No shifts yet today. Clock in above, or add hours below.' : 'Nothing logged this day.'));
    return;
  }
  for (const e of dayEntries) {
    const del = el('button', 'del', '×');
    del.type = 'button';
    del.dataset.id = e.id;
    del.setAttribute('aria-label', `Delete ${fmt(e.hours)} entry`);
    const li = el('li');
    li.append(el('span', 'entry-hours', fmt(e.hours)), el('span', 'entry-note', e.note || ''), el('span', 'entry-pay', pay(e.hours)), del);
    list.append(li);
  }
}

function scrollHeatmapToEnd() {
  const s = $('heatmap-scroll');
  s.scrollLeft = s.scrollWidth;
}

async function addHours(hours) {
  if (!(hours > 0)) return toast('Enter a number of hours');
  const dayTotal = totalsByDay().get(selected) || 0;
  if (dayTotal + hours > 24) return toast('That would be more than 24h in one day');
  const entry = { id: newId(), date: selected, hours: round2(hours), note: $('note').value.trim(), createdAt: Date.now() };
  entries = await store.add(entry);
  $('hours').value = '';
  $('note').value = '';
  render();
  toast(`Added ${fmt(entry.hours)}`);
}

async function removeEntry(id) {
  const removed = entries.find((e) => e.id === id);
  if (!removed) return;
  entries = await store.remove(id);
  render();
  toast(`Removed ${fmt(removed.hours)}`, {
    label: 'Undo',
    run: async () => {
      entries = await store.add(removed);
      render();
    },
  });
}

let toastTimer;
function toast(message, action) {
  const t = $('toast');
  t.replaceChildren(el('span', '', message));
  if (action) {
    const b = el('button', 'toast-action', action.label);
    b.type = 'button';
    b.addEventListener('click', () => { hideToast(); action.run(); }, { once: true });
    t.append(b);
  }
  t.hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(hideToast, action ? 5000 : 2000);
}
function hideToast() {
  $('toast').hidden = true;
}

// ---- Settings ----

function renderPrefs() {
  if (document.activeElement !== $('rate')) $('rate').value = prefs.rate || '';
  $('currency').value = prefs.currency;
  $('week-start').value = String(prefs.weekStart);
  $('rate-pill').textContent = prefs.rate > 0 ? `${money(prefs.rate, prefs.currency)}/h` : '';
  $('rate-pill').classList.toggle('on', prefs.rate > 0);
}

function updatePrefs() {
  const rate = Number($('rate').value);
  prefs = {
    rate: rate > 0 ? round2(rate) : 0,
    currency: $('currency').value,
    weekStart: Number($('week-start').value),
  };
  savePrefs(prefs);
  renderPrefs();
  render();
}
$('rate').addEventListener('input', updatePrefs);
$('currency').addEventListener('change', updatePrefs);
$('week-start').addEventListener('change', updatePrefs);

// ---- Export / import ----

// On iPhone the share sheet can send the file to Mail, Messages or Files; elsewhere, download it.
async function shareOrDownload(file) {
  if (navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: file.name });
      return;
    } catch (err) {
      if (err.name === 'AbortError') return;
    }
  }
  const url = URL.createObjectURL(file);
  const a = el('a');
  a.href = url;
  a.download = file.name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportCsv() {
  const period = $('csv-period').value;
  const { from, to } = periodRange(period, startOfToday(), prefs.weekStart);
  const rows = entries.filter((e) => e.date >= from && e.date <= to);
  if (!rows.length) return toast('No hours in that period');
  const name = period === 'all' ? 'hour-log-all.csv' : `hour-log-${from}-to-${to}.csv`;
  shareOrDownload(new File([toCsv(rows, prefs.rate)], name, { type: 'text/csv' }));
}

function exportJson() {
  const data = { app: 'hour-log', version: 1, exportedAt: new Date().toISOString(), entries };
  shareOrDownload(new File([JSON.stringify(data, null, 2)], `hour-log-${todayKey}.json`, { type: 'application/json' }));
}

const isValidEntry = (e) =>
  e && typeof e.id === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(e.date) &&
  typeof e.hours === 'number' && e.hours > 0 && e.hours <= 24;

async function importJson(file) {
  try {
    const data = JSON.parse(await file.text());
    const list = (Array.isArray(data) ? data : data.entries || [])
      .filter(isValidEntry)
      .map((e) => ({ id: e.id, date: e.date, hours: e.hours, note: String(e.note || ''), createdAt: Number(e.createdAt) || 0 }));
    const fresh = onlyNew(entries, list);
    const skipped = list.length - fresh.length;
    if (fresh.length) entries = await store.merge(fresh);
    render();
    const n = (k) => `${k} ${k === 1 ? 'entry' : 'entries'}`;
    toast(fresh.length
      ? `Imported ${n(fresh.length)}${skipped ? `, skipped ${skipped} already logged` : ''}`
      : `Nothing new: all ${n(skipped)} are already logged`);
  } catch {
    toast("Couldn't read that file");
  }
}

$('heatmap').addEventListener('click', (ev) => {
  const cell = ev.target.closest('[data-date]');
  if (!cell) return;
  selected = cell.dataset.date;
  render();
});
$('go-today').addEventListener('click', () => {
  selected = todayKey;
  render();
  scrollHeatmapToEnd();
});
document.querySelector('.quick').addEventListener('click', (ev) => {
  const b = ev.target.closest('[data-add]');
  if (b) addHours(Number(b.dataset.add));
});
$('add-form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  addHours(Number($('hours').value));
});
$('entries').addEventListener('click', (ev) => {
  const b = ev.target.closest('.del');
  if (b) removeEntry(b.dataset.id);
});
$('export-csv').addEventListener('click', exportCsv);
$('export').addEventListener('click', exportJson);
$('import').addEventListener('change', (ev) => {
  const file = ev.target.files[0];
  ev.target.value = '';
  if (file) importJson(file);
});

// ---- Sync account ----

const STATUS_TEXT = {
  local: 'Not set up',
  'signed-out': 'Off',
  syncing: 'Syncing…',
  synced: 'Synced',
  pending: 'Changes waiting',
  offline: 'Offline',
  error: 'Sync error',
};

function renderAccount() {
  const status = account.status();
  const user = account.user();
  $('sync-status').textContent = STATUS_TEXT[status];
  $('sync-status').dataset.state = status;
  $('not-configured').hidden = account.configured;
  $('signed-out').hidden = !account.configured || !!user;
  $('signed-in').hidden = !user;
  if (user) {
    $('who').textContent = user.email;
    const pending = account.pending();
    $('sync-detail').textContent = pending
      ? `${pending} ${pending === 1 ? 'change' : 'changes'} waiting to upload.`
      : 'Everything on this device is backed up.';
  }
}

// Disable a form's button while its request runs, so a slow network can't double-submit.
async function withBusy(button, task) {
  button.disabled = true;
  try {
    return await task();
  } finally {
    button.disabled = false;
  }
}

let pendingEmail = '';
$('email-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const email = $('email').value.trim();
  const error = await withBusy(ev.submitter, () => account.sendLink(email));
  if (error) return toast(error);
  pendingEmail = email;
  $('link-step').hidden = false;
  toast('Check your email for the sign-in link');
});
$('link-form').addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const error = await withBusy(ev.submitter, () => account.verify(pendingEmail, $('link').value));
  if (error) return toast(error);
  $('link').value = '';
  $('link-step').hidden = true;
  renderAccount();
  toast('Signed in');
});
$('sync-now').addEventListener('click', (ev) => withBusy(ev.currentTarget, sync));
$('sign-out').addEventListener('click', async (ev) => {
  const error = await withBusy(ev.currentTarget, () => account.signOut());
  toast(error || 'Signed out');
});

events.addEventListener('entries', (ev) => {
  entries = ev.detail;
  render();
});
events.addEventListener('status', renderAccount);

// The app can sit open in the background past midnight; roll "today" forward on return.
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState !== 'visible') return;
  const k = keyOf(startOfToday());
  if (k === todayKey) return;
  if (selected === todayKey) selected = k;
  todayKey = k;
  render();
  scrollHeatmapToEnd();
});

entries = await store.list();
renderPrefs();
render();
scrollHeatmapToEnd();
renderAccount();
account.init().then((error) => error && toast(error));

if ('serviceWorker' in navigator && window.isSecureContext) {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
