import { describe, expect, test } from 'vitest';
import { DefaultLocaleDataProvider } from '../src/model/DefaultLocaleDataProvider';

const HOUR = 3_600_000;
const provider = (timeZone: string, twelveHourClock = false) =>
  new DefaultLocaleDataProvider('en-US', timeZone, 1, twelveHourClock);

describe('DefaultLocaleDataProvider basics', () => {
  test('exposes constructor values and default names', () => {
    const p = new DefaultLocaleDataProvider('fi-FI', 'Europe/Helsinki', 2, true);
    expect(p.getLocale()).toBe('fi-FI');
    expect(p.getTimeZone()).toBe('Europe/Helsinki');
    expect(p.getFirstDayOfWeek()).toBe(2);
    expect(p.isTwelveHourClock()).toBe(true);
    expect(p.getMonthNames()).toHaveLength(12);
    expect(p.getMonthNames()[0]).toBe('January');
    expect(p.getWeekdayNames()).toHaveLength(7);
  });

  test('formatDate formats in the provider time zone, not the browser zone', () => {
    const instant = new Date('2020-06-30T22:30:00Z');
    expect(provider('UTC').formatDate(instant, 'yyyy-MM-dd HH:mm')).toBe('2020-06-30 22:30');
    expect(provider('Europe/Helsinki').formatDate(instant, 'yyyy-MM-dd HH:mm')).toBe('2020-07-01 01:30');
    expect(provider('Asia/Kolkata').formatDate(instant, 'yyyy-MM-dd HH:mm')).toBe('2020-07-01 04:00');
  });

  test('formatTime returns the hour in the provider time zone', () => {
    const instant = new Date('2020-06-30T13:00:00Z');
    expect(provider('UTC').formatTime(instant, 'HH')).toBe('13');
    expect(provider('UTC').formatTime(instant, 'h')).toMatch(/^1\sPM$/);
    expect(provider('America/New_York').formatTime(instant, 'HH')).toBe('09');
  });

  test('formatTime renders midnight as 00 in 24 hour mode', () => {
    expect(provider('UTC').formatTime(new Date('2020-06-30T00:00:00Z'), 'HH')).toBe('00');
  });
});

describe('getTimezoneOffset', () => {
  test.each([
    ['UTC', '2020-01-15T12:00:00Z', 0],
    ['Europe/London', '2020-01-15T12:00:00Z', 0],
    ['Europe/London', '2020-07-15T12:00:00Z', 1 * HOUR],
    ['Europe/Helsinki', '2020-01-15T12:00:00Z', 2 * HOUR],
    ['Europe/Helsinki', '2020-07-15T12:00:00Z', 3 * HOUR],
    ['America/New_York', '2020-01-15T12:00:00Z', -5 * HOUR],
    ['America/New_York', '2020-07-15T12:00:00Z', -4 * HOUR],
    ['Australia/Sydney', '2020-01-15T12:00:00Z', 11 * HOUR],
    ['Australia/Sydney', '2020-07-15T12:00:00Z', 10 * HOUR],
    ['Asia/Kolkata', '2020-07-15T12:00:00Z', 5.5 * HOUR],
  ])('%s at %s is %d ms', (timeZone, iso, expected) => {
    expect(provider(timeZone).getTimezoneOffset(new Date(iso))).toBe(expected);
  });
});


describe('daylight saving time detection', () => {
  test.each([
    // [timeZone, instant, DST adjustment]
    ['Europe/London', '2020-01-15T12:00:00Z', 0],
    ['Europe/London', '2020-07-15T12:00:00Z', HOUR],
    ['America/New_York', '2020-01-15T12:00:00Z', 0],
    ['America/New_York', '2020-07-15T12:00:00Z', HOUR],
    // southern hemisphere: DST around January
    ['Australia/Sydney', '2020-01-15T12:00:00Z', HOUR],
    ['Australia/Sydney', '2020-07-15T12:00:00Z', 0],
    // Lord Howe Island has a 30 minute DST
    ['Australia/Lord_Howe', '2020-01-15T12:00:00Z', 0.5 * HOUR],
    ['Australia/Lord_Howe', '2020-07-15T12:00:00Z', 0],
  ])('%s at %s: adjustment %d ms', (timeZone, iso, adjustment) => {
    const p = provider(timeZone);
    expect(p.getDaylightAdjustment(new Date(iso))).toBe(adjustment);
    expect(p.isDaylightTime(new Date(iso))).toBe(adjustment > 0);
  });

  test.each(['UTC', 'Asia/Kolkata', 'Asia/Kathmandu'])('%s never has DST', (timeZone) => {
    const p = provider(timeZone);
    for (const iso of ['2020-01-15T12:00:00Z', '2020-07-15T12:00:00Z']) {
      expect(p.isDaylightTime(new Date(iso))).toBe(false);
      expect(p.getDaylightAdjustment(new Date(iso))).toBe(0);
    }
  });

  test('switches exactly at the London transition instants', () => {
    const p = provider('Europe/London');
    // Spring forward 2020-03-29 01:00 UTC; fall back 2020-10-25 01:00 UTC.
    expect(p.isDaylightTime(new Date('2020-03-29T00:59:59.999Z'))).toBe(false);
    expect(p.isDaylightTime(new Date('2020-03-29T01:00:00Z'))).toBe(true);
    expect(p.isDaylightTime(new Date('2020-10-25T00:59:59.999Z'))).toBe(true);
    expect(p.isDaylightTime(new Date('2020-10-25T01:00:00Z'))).toBe(false);
  });

  test('uses the year in the provider time zone, not the browser zone', () => {
    // 2020-12-31T23:30Z is already 2021 in Sydney; standard offset must come from 2021 (+10h).
    const p = provider('Australia/Sydney');
    expect(p.getDaylightAdjustment(new Date('2020-12-31T23:30:00Z'))).toBe(HOUR);
  });

  test('standard offset per year', () => {
    expect(provider('Europe/Helsinki').getStandardOffset(2020)).toBe(2 * HOUR);
    expect(provider('America/New_York').getStandardOffset(2020)).toBe(-5 * HOUR);
    expect(provider('Australia/Sydney').getStandardOffset(2020)).toBe(10 * HOUR);
  });
});

describe('formatDate patterns used by the timeline', () => {
  const p = provider('Europe/London');
  const instant = new Date('2020-10-25T01:30:00Z'); // 01:30 GMT, the second 01 hour

  test.each([
    ['yyyy', '2020'],
    ['yyyy-MM', '2020-10'],
    ['yyyy-MM-dd', '2020-10-25'],
    ['M', '10'],
    ['d', '25'],
    ['yyyy-MM-dd HH xxx', '2020-10-25 01 +00:00'],
    ['dd. HH:mm', '25. 01:30'],
  ])('%s -> %s', (pattern, expected) => {
    expect(p.formatDate(instant, pattern)).toBe(expected);
  });

  test('repeated hour is told apart by the offset', () => {
    expect(p.formatDate(new Date('2020-10-25T00:30:00Z'), 'yyyy-MM-dd HH xxx')).toBe('2020-10-25 01 +01:00');
  });
});
