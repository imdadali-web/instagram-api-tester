import test from 'node:test';
import assert from 'node:assert/strict';
import {
  formatLocalDateTime,
  getViewDateRange,
  groupScheduledPostsByLocalDay,
  localDateTimeToUtcIso,
  shiftCalendarAnchor,
  toLocalDateKey,
  utcIsoToLocalDateAndTime,
} from '../src/utils/calendarUtils.js';

test('localDateTimeToUtcIso and utcIsoToLocalDateAndTime round-trip accurately in local timezone', () => {
  const utcIso = localDateTimeToUtcIso('2099-07-15', '14:45');
  assert.ok(utcIso);
  assert.equal(utcIso.endsWith('Z'), true);

  const back = utcIsoToLocalDateAndTime(utcIso);
  assert.equal(back.date, '2099-07-15');
  assert.equal(back.time, '14:45');

  assert.equal(localDateTimeToUtcIso('2099-02-31', '10:00'), null);
  assert.equal(localDateTimeToUtcIso('', '10:00'), null);
});

test('getViewDateRange builds Month, Week (7 days), and Day (1 day) windows cleanly', () => {
  const anchor = new Date(2099, 6, 15, 12, 0, 0); // July 15, 2099

  const monthRange = getViewDateRange(anchor, 'month');
  assert.equal(monthRange.days.length >= 28 && monthRange.days.length % 7 === 0, true);
  assert.equal(monthRange.activeMonth, 6);

  const weekRange = getViewDateRange(anchor, 'week');
  assert.equal(weekRange.days.length, 7);

  const dayRange = getViewDateRange(anchor, 'day');
  assert.equal(dayRange.days.length, 1);
  assert.equal(toLocalDateKey(dayRange.days[0]), '2099-07-15');

  const nextWeek = shiftCalendarAnchor(anchor, 'week', 1);
  assert.equal(toLocalDateKey(nextWeek), '2099-07-22');
});

test('groupScheduledPostsByLocalDay groups UTC posts by local calendar date', () => {
  const utc1 = localDateTimeToUtcIso('2099-08-01', '09:00');
  const utc2 = localDateTimeToUtcIso('2099-08-01', '21:30');
  const utc3 = localDateTimeToUtcIso('2099-08-02', '08:00');

  const grouped = groupScheduledPostsByLocalDay([
    { id: '1', scheduledAt: utc1 },
    { id: '2', scheduledAt: utc2 },
    { id: '3', scheduledAt: utc3 },
  ]);

  assert.equal(grouped.get('2099-08-01').length, 2);
  assert.equal(grouped.get('2099-08-02').length, 1);
});

test('shiftCalendarAnchor navigates month and day boundaries cleanly and handles invalid ISO safely', () => {
  const dec = new Date(2099, 11, 15, 12, 0, 0); // Dec 15, 2099
  const jan = shiftCalendarAnchor(dec, 'month', 1);
  assert.equal(jan.getFullYear(), 2100);
  assert.equal(jan.getMonth(), 0);

  const jan31 = new Date(2099, 0, 31, 12, 0, 0); // Jan 31, 2099 must not skip Feb
  const feb = shiftCalendarAnchor(jan31, 'month', 1);
  assert.equal(feb.getFullYear(), 2099);
  assert.equal(feb.getMonth(), 1);

  const nextDay = shiftCalendarAnchor(new Date(2099, 11, 31, 12, 0, 0), 'day', 1);
  assert.equal(toLocalDateKey(nextDay), '2100-01-01');

  assert.deepEqual(utcIsoToLocalDateAndTime('not-a-date'), { date: '', time: '' });
  assert.equal(formatLocalDateTime(null), '—');
});
