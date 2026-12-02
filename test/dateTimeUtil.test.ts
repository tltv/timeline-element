import { describe, expect, test } from 'vitest';
import {
  DateTimeConstants,
  adjustToMiddleOfDay,
  atEndOfDay,
  atEndOfHour,
  atStartOfDay,
  atStartOfHour,
  toNormalDate,
} from '../src/util/dateTimeUtil';
import { intlWallTime } from './intl-oracle';

const HOUR = DateTimeConstants.HOUR_INTERVAL;

describe('DateTimeConstants', () => {
  test('intervals', () => {
    expect(DateTimeConstants.HOUR_INTERVAL).toBe(3_600_000);
    expect(DateTimeConstants.DAY_INTERVAL).toBe(86_400_000);
    expect(DateTimeConstants.DAYS_IN_WEEK).toBe(7);
  });
});

describe('start/end of day and hour (browser local time)', () => {
  const date = new Date(2020, 3, 15, 13, 45, 30, 500);

  test('atStartOfDay', () => {
    const d = atStartOfDay(date);
    expect([d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()])
      .toEqual([2020, 3, 15, 0, 0, 0, 0]);
  });

  test('atEndOfDay', () => {
    const d = atEndOfDay(date);
    expect([d.getDate(), d.getHours(), d.getMinutes(), d.getSeconds(), d.getMilliseconds()]).toEqual([15, 23, 59, 59, 999]);
  });

  test('atStartOfHour / atEndOfHour', () => {
    const s = atStartOfHour(date);
    const e = atEndOfHour(date);
    expect([s.getHours(), s.getMinutes(), s.getSeconds(), s.getMilliseconds()]).toEqual([13, 0, 0, 0]);
    expect([e.getHours(), e.getMinutes(), e.getSeconds(), e.getMilliseconds()]).toEqual([13, 59, 59, 999]);
  });

  test('do not mutate the argument', () => {
    const copy = new Date(date);
    atStartOfDay(date);
    atEndOfDay(date);
    atStartOfHour(date);
    atEndOfHour(date);
    expect(date).toEqual(copy);
  });
});

describe('toNormalDate', () => {
  test('adds the DST adjustment, giving wall-clock-linear time', () => {
    const d = new Date('2020-07-01T12:00:00Z');
    expect(toNormalDate(d, HOUR).toISOString()).toBe('2020-07-01T13:00:00.000Z');
    expect(toNormalDate(d, 0)).toEqual(d);
  });

  test('a DST switch day is 24 normal hours long', () => {
    // London 2020-03-29: noon GMT on the 28th to noon BST on the 29th is 23 real hours.
    const before = toNormalDate(new Date('2020-03-28T12:00:00Z'), 0);
    const after = toNormalDate(new Date('2020-03-29T11:00:00Z'), HOUR);
    expect(after.getTime() - before.getTime()).toBe(24 * HOUR);
  });
});

describe('adjustToMiddleOfDay', () => {
  test.each([
    ['Europe/London', '2020-04-01T00:00:00+01:00'],
    ['Europe/London', '2020-01-15T23:00:00Z'],
    ['America/New_York', '2020-06-10T03:00:00-04:00'],
    ['Asia/Kolkata', '2020-06-10T00:00:00+05:30'],
    ['Asia/Kathmandu', '2020-06-10T23:59:00+05:45'],
    ['Australia/Sydney', '2020-12-31T22:00:00+11:00'],
  ])('%s %s moves to 12:00 on the same day', (timeZone, iso) => {
    const date = new Date(iso);
    const result = adjustToMiddleOfDay(date, timeZone);
    expect(intlWallTime(result, timeZone)).toBe(`${intlWallTime(date, timeZone).substring(0, 10)} 12:00:00`);
  });

  test.each([
    ['Europe/London', '2020-03-29T00:00:00Z'], // spring forward day
    ['Europe/London', '2020-10-25T00:00:00+01:00'], // fall back day
    ['America/Santiago', '2022-09-11T01:00:00-03:00'], // day without 00:00
  ])('is exactly 12:00 on a DST switch day (%s %s)', (timeZone, iso) => {
    const date = new Date(iso);
    expect(intlWallTime(adjustToMiddleOfDay(date, timeZone), timeZone)).toBe(`${intlWallTime(date, timeZone).substring(0, 10)} 12:00:00`);
  });
});
