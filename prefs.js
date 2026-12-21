// Settings and the running shift. These stay on this device: they are not synced.

const PREFS_KEY = 'hourlog.prefs.v1';
const CLOCK_KEY = 'hourlog.clock.v1';
const DEFAULTS = { rate: 0, currency: 'USD', weekStart: 0 };

function read(key) {
  try {
    return JSON.parse(localStorage.getItem(key));
  } catch {
    return null;
  }
}

function write(key, value) {
  try {
    if (value == null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage blocked; the app keeps working for this visit.
  }
}

export function loadPrefs() {
  const p = { ...DEFAULTS, ...(read(PREFS_KEY) || {}) };
  return {
    rate: Number(p.rate) > 0 ? Number(p.rate) : 0,
    currency: /^[A-Z]{3}$/.test(p.currency) ? p.currency : DEFAULTS.currency,
    weekStart: Number.isInteger(p.weekStart) && p.weekStart >= 0 && p.weekStart <= 6 ? p.weekStart : 0,
  };
}

export const savePrefs = (prefs) => write(PREFS_KEY, prefs);

export function loadClock() {
  const c = read(CLOCK_KEY);
  return c && Number.isFinite(c.start) ? { start: c.start } : null;
}

export const saveClock = (clock) => write(CLOCK_KEY, clock);
