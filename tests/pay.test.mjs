// Run: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { splitShift, weekStartKey, periodRange, toCsv, money, keyOf, onlyNew } from '../pay.js';

const at = (y, m, d, h = 0, min = 0, s = 0) => new Date(y, m - 1, d, h, min, s).getTime();
const t = (ms) => new Date(ms).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });

test('same-day shift is one piece with a time-range note', () => {
  const start = at(2026, 12, 21, 9, 0);
  const end = at(2026, 12, 21, 13, 30);
  assert.deepEqual(splitShift(start, end), [
    { date: '2026-12-21', hours: 4.5, note: `${t(start)} – ${t(end)}` },
  ]);
});

test('overnight shift splits at midnight into one piece per day', () => {
  const start = at(2026, 12, 21, 22, 0);
  const mid = at(2026, 12, 22, 0, 0);
  const end = at(2026, 12, 22, 6, 0);
  assert.deepEqual(splitShift(start, end), [
    { date: '2026-12-21', hours: 2, note: `${t(start)} – ${t(mid)}` },
    { date: '2026-12-22', hours: 6, note: `${t(mid)} – ${t(end)}` },
  ]);
});

test('a shift under a minute saves nothing', () => {
  const start = at(2026, 12, 21, 9, 0, 0);
  assert.deepEqual(splitShift(start, start + 30_000), []);
});

test('a shift ending exactly at midnight is one piece', () => {
  const pieces = splitShift(at(2026, 12, 21, 20, 0), at(2026, 12, 22, 0, 0));
  assert.equal(pieces.length, 1);
  assert.equal(pieces[0].date, '2026-12-21');
  assert.equal(pieces[0].hours, 4);
});

test('a few seconds past midnight are dropped, not saved as a 0h entry', () => {
  const pieces = splitShift(at(2026, 12, 21, 20, 0), at(2026, 12, 22, 0, 0, 20));
  assert.deepEqual(pieces.map((p) => p.date), ['2026-12-21']);
});

test('hours come from elapsed time, so a DST change counts the real hours', { skip: process.env.TZ !== 'America/New_York' }, () => {
  // US clocks fall back at 2:00 AM on 2026-11-01: midnight to 6 AM is 7 real hours.
  const [piece] = splitShift(at(2026, 11, 1, 0, 0), at(2026, 11, 1, 6, 0));
  assert.equal(piece.hours, 7);
});

test('weekStartKey finds the most recent start day', () => {
  const sunday = new Date(2026, 11, 20);
  assert.equal(weekStartKey(sunday, 0), '2026-12-20');
  assert.equal(weekStartKey(sunday, 1), '2026-12-14');
  assert.equal(weekStartKey(new Date(2026, 11, 21), 1), '2026-12-21');
  assert.equal(weekStartKey(new Date(2026, 11, 21), 6), '2026-12-19');
});

test('periodRange covers weeks and months, across a year boundary', () => {
  const today = new Date(2026, 11, 23); // Wednesday
  assert.deepEqual(periodRange('this-week', today, 1), { from: '2026-12-21', to: '2026-12-27' });
  assert.deepEqual(periodRange('last-week', today, 1), { from: '2026-12-14', to: '2026-12-20' });
  assert.deepEqual(periodRange('this-month', today, 0), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(periodRange('last-month', new Date(2027, 0, 5), 0), { from: '2026-12-01', to: '2026-12-31' });
  assert.deepEqual(periodRange('last-month', new Date(2026, 2, 10), 0), { from: '2026-02-01', to: '2026-02-28' });
  assert.deepEqual(periodRange('all', today, 0), { from: '0000-01-01', to: '9999-12-31' });
});

test('toCsv sorts, quotes, defuses formulas and adds earnings', () => {
  const entries = [
    { id: 'b', date: '2026-12-02', hours: 2, note: '=1+1', createdAt: 2 },
    { id: 'a', date: '2026-12-01', hours: 4.5, note: 'a, "b"', createdAt: 1 },
  ];
  assert.equal(
    toCsv(entries, 15),
    'Date,Hours,Note,Earnings\r\n2026-12-01,4.5,"a, ""b""",67.50\r\n2026-12-02,2,\'=1+1,30.00\r\n',
  );
  assert.equal(toCsv(entries, 0), 'Date,Hours,Note\r\n2026-12-01,4.5,"a, ""b"""\r\n2026-12-02,2,\'=1+1\r\n');
});

test('toCsv keeps a note with a newline in one field', () => {
  const csv = toCsv([{ id: 'a', date: '2026-12-01', hours: 1, note: 'one\ntwo', createdAt: 1 }], 0);
  assert.equal(csv, 'Date,Hours,Note\r\n2026-12-01,1,"one\ntwo"\r\n');
});

test('money formats with the currency', () => {
  assert.match(money(97.5, 'USD'), /97\.50/);
  assert.match(money(97.5, 'USD'), /\$/);
});

test('keyOf uses the local date', () => {
  assert.equal(keyOf(new Date(2026, 0, 5, 23, 59)), '2026-01-05');
});

test('onlyNew skips entries already logged by id or by same date and hours', () => {
  const existing = [
    { id: 'a', date: '2026-12-13', hours: 9, note: '', createdAt: 1 },
    { id: 'b', date: '2026-12-17', hours: 4, note: '', createdAt: 2 },
  ];
  const incoming = [
    { id: 'sheet-2026-12-13', date: '2026-12-13', hours: 9, note: '5-2', createdAt: 3 }, // same day and hours
    { id: 'b', date: '2026-12-01', hours: 1, note: '', createdAt: 4 }, // same id
    { id: 'sheet-2026-12-17', date: '2026-12-17', hours: 10, note: '2-12', createdAt: 5 }, // different hours
  ];
  assert.deepEqual(onlyNew(existing, incoming).map((e) => e.id), ['sheet-2026-12-17']);
});
