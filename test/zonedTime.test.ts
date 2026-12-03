import { describe, expect, test } from 'vitest';
import {
  addDaysInZone,
  epochDay,
  forEachHourInZone,
  fromEpochDay,
  skippedDates,
  formatInZone,
  getOffsetMs,
  getZonedFields,
  isoWeekOfYear,
  parseWallTime,
  wallClockMs,
  zonedWallTimeToInstant,
} from '../src/util/zonedTime';
import { intlWallTime } from './intl-oracle';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe('getZonedFields', () => {
  test.each([
    ['UTC', '2020-06-30T22:30:15.250Z', [2020, 6, 30, 22, 30, 15, 250], 2, 0],
    ['Europe/Helsinki', '2020-06-30T22:30:15.250Z', [2020, 7, 1, 1, 30, 15, 250], 3, 3 * HOUR],
    ['America/New_York', '2020-01-01T03:00:00Z', [2019, 12, 31, 22, 0, 0, 0], 2, -5 * HOUR],
    ['Asia/Kolkata', '2020-06-30T18:30:00Z', [2020, 7, 1, 0, 0, 0, 0], 3, 5.5 * HOUR],
    ['Asia/Kathmandu', '2020-06-30T18:15:00Z', [2020, 7, 1, 0, 0, 0, 0], 3, 5.75 * HOUR],
    ['Pacific/Chatham', '2020-07-01T00:00:00Z', [2020, 7, 1, 12, 45, 0, 0], 3, 12.75 * HOUR],
    ['Pacific/Kiritimati', '2020-06-30T10:00:00Z', [2020, 7, 1, 0, 0, 0, 0], 3, 14 * HOUR],
  ])('%s at %s', (timeZone, iso, [year, month, day, hour, minute, second, millisecond], dayOfWeek, offsetMs) => {
    expect(getZonedFields(new Date(iso), timeZone)).toEqual({ year, month, day, hour, minute, second, millisecond, dayOfWeek, offsetMs });
  });

  test('midnight is hour 0', () => {
    expect(getZonedFields(new Date('2020-06-30T00:00:00Z'), 'UTC').hour).toBe(0);
  });

  test('dayOfWeek is ISO (Monday=1 ... Sunday=7)', () => {
    // 2020-04-05 is a Sunday, 2020-04-06 a Monday.
    expect(getZonedFields(new Date('2020-04-05T12:00:00Z'), 'UTC').dayOfWeek).toBe(7);
    expect(getZonedFields(new Date('2020-04-06T12:00:00Z'), 'UTC').dayOfWeek).toBe(1);
    // Same instant is already Monday in Kiritimati.
    expect(getZonedFields(new Date('2020-04-05T12:00:00Z'), 'Pacific/Kiritimati').dayOfWeek).toBe(1);
  });

  test('agrees with Intl for every hour across both London DST switches', () => {
    for (const start of ['2020-03-28T00:00:00Z', '2020-10-24T00:00:00Z']) {
      for (let h = 0; h < 72; h++) {
        const instant = new Date(new Date(start).getTime() + h * HOUR);
        const f = getZonedFields(instant, 'Europe/London');
        const pad = (n: number) => String(n).padStart(2, '0');
        expect(`${f.year}-${pad(f.month)}-${pad(f.day)} ${pad(f.hour)}:${pad(f.minute)}:${pad(f.second)}`)
          .toBe(intlWallTime(instant, 'Europe/London'));
      }
    }
  });

  test('rejects invalid dates and zones', () => {
    expect(() => getZonedFields(new Date('nope'), 'UTC')).toThrow(RangeError);
    expect(() => getZonedFields(new Date(), 'Mars/Olympus_Mons')).toThrow(RangeError);
  });
});

describe('getOffsetMs / wallClockMs', () => {
  test('offset across the London switch', () => {
    expect(getOffsetMs(new Date('2020-03-29T00:59:59.999Z'), 'Europe/London')).toBe(0);
    expect(getOffsetMs(new Date('2020-03-29T01:00:00Z'), 'Europe/London')).toBe(HOUR);
  });

  test('wall-clock difference across a DST switch is 24h per day', () => {
    const a = zonedWallTimeToInstant({ year: 2020, month: 3, day: 28, hour: 12 }, 'Europe/London');
    const b = zonedWallTimeToInstant({ year: 2020, month: 3, day: 29, hour: 12 }, 'Europe/London');
    expect(b.getTime() - a.getTime()).toBe(23 * HOUR);
    expect(wallClockMs(b, 'Europe/London') - wallClockMs(a, 'Europe/London')).toBe(24 * HOUR);
  });
});

describe('zonedWallTimeToInstant', () => {
  test.each([
    ['UTC', { year: 2020, month: 4, day: 1 }, '2020-04-01T00:00:00.000Z'],
    ['Europe/London', { year: 2020, month: 4, day: 1 }, '2020-03-31T23:00:00.000Z'],
    ['Europe/London', { year: 2020, month: 1, day: 1, hour: 8, minute: 30 }, '2020-01-01T08:30:00.000Z'],
    ['America/New_York', { year: 2020, month: 7, day: 4, hour: 23, minute: 59, second: 59, millisecond: 999 }, '2020-07-05T03:59:59.999Z'],
    ['Asia/Kathmandu', { year: 2020, month: 4, day: 1 }, '2020-03-31T18:15:00.000Z'],
    ['Pacific/Kiritimati', { year: 2020, month: 4, day: 1 }, '2020-03-31T10:00:00.000Z'],
  ])('%s %o', (timeZone, wall, iso) => {
    expect(zonedWallTimeToInstant(wall, timeZone).toISOString()).toBe(iso);
  });

  test('normalizes overflowing fields like Date.UTC (hour 24, day 32)', () => {
    expect(zonedWallTimeToInstant({ year: 2020, month: 1, day: 31, hour: 24 }, 'UTC').toISOString()).toBe('2020-02-01T00:00:00.000Z');
    expect(zonedWallTimeToInstant({ year: 2020, month: 12, day: 32 }, 'UTC').toISOString()).toBe('2021-01-01T00:00:00.000Z');
  });

  describe('repeated wall time (London 2020-10-25 01:30 happens twice)', () => {
    const wall = { year: 2020, month: 10, day: 25, hour: 1, minute: 30 };
    test.each([
      ['compatible', '2020-10-25T00:30:00.000Z'],
      ['earlier', '2020-10-25T00:30:00.000Z'],
      ['later', '2020-10-25T01:30:00.000Z'],
      ['reject', '2020-10-25T00:30:00.000Z'],
    ] as const)('%s', (disambiguation, iso) => {
      expect(zonedWallTimeToInstant(wall, 'Europe/London', disambiguation).toISOString()).toBe(iso);
    });
  });

  describe('skipped wall time (London 2020-03-29 01:30 never happens)', () => {
    const wall = { year: 2020, month: 3, day: 29, hour: 1, minute: 30 };
    test.each([
      ['compatible', '2020-03-29T01:30:00.000Z'], // 02:30 BST, moved forward
      ['later', '2020-03-29T01:30:00.000Z'],
      ['earlier', '2020-03-29T00:30:00.000Z'], // 00:30 GMT, moved back
    ] as const)('%s', (disambiguation, iso) => {
      expect(zonedWallTimeToInstant(wall, 'Europe/London', disambiguation).toISOString()).toBe(iso);
    });

    test('reject throws', () => {
      expect(() => zonedWallTimeToInstant(wall, 'Europe/London', 'reject')).toThrow(RangeError);
    });
  });

  test('skipped midnight resolves to the first existing time of the day', () => {
    // America/Santiago 2022-09-11 00:00 -> 01:00 (-03:00)
    const start = zonedWallTimeToInstant({ year: 2022, month: 9, day: 11 }, 'America/Santiago');
    expect(intlWallTime(start, 'America/Santiago')).toBe('2022-09-11 01:00:00');
  });

  test('round trips with getZonedFields for every hour of 2020 in New York', () => {
    for (let t = Date.UTC(2020, 0, 1); t < Date.UTC(2021, 0, 1); t += HOUR) {
      const f = getZonedFields(new Date(t), 'America/New_York');
      // The repeated hour round-trips to its earlier occurrence; compare wall times instead of instants.
      const back = zonedWallTimeToInstant(f, 'America/New_York');
      expect(intlWallTime(back, 'America/New_York')).toBe(intlWallTime(new Date(t), 'America/New_York'));
    }
  });
});

describe('addDaysInZone', () => {
  const tz = 'Europe/London';
  const noon = (day: number, month = 3) => zonedWallTimeToInstant({ year: 2020, month, day, hour: 12 }, tz);

  test('keeps the wall-clock time across DST switches', () => {
    expect(intlWallTime(addDaysInZone(noon(28), 1, tz), tz)).toBe('2020-03-29 12:00:00');
    expect(addDaysInZone(noon(28), 1, tz).getTime() - noon(28).getTime()).toBe(23 * HOUR);
    expect(intlWallTime(addDaysInZone(noon(24, 10), 1, tz), tz)).toBe('2020-10-25 12:00:00');
    expect(addDaysInZone(noon(24, 10), 1, tz).getTime() - noon(24, 10).getTime()).toBe(25 * HOUR);
  });

  test('crosses month and year boundaries, negative days', () => {
    const d = zonedWallTimeToInstant({ year: 2020, month: 12, day: 31, hour: 12 }, tz);
    expect(intlWallTime(addDaysInZone(d, 1, tz), tz)).toBe('2021-01-01 12:00:00');
    expect(intlWallTime(addDaysInZone(d, -366, tz), tz)).toBe('2019-12-31 12:00:00');
  });

  test('day missing from the zone is skipped (Samoa, 2011-12-30)', () => {
    const d = zonedWallTimeToInstant({ year: 2011, month: 12, day: 29, hour: 12 }, 'Pacific/Apia');
    expect(intlWallTime(addDaysInZone(d, 1, 'Pacific/Apia'), 'Pacific/Apia')).toBe('2011-12-31 12:00:00');
  });
});

describe('epochDay / fromEpochDay', () => {
  test('round trip and known values', () => {
    expect(epochDay(1970, 1, 1)).toBe(0);
    expect(epochDay(2020, 3, 1) - epochDay(2020, 2, 28)).toBe(2); // leap year
    expect(fromEpochDay(epochDay(2024, 12, 31))).toEqual({ year: 2024, month: 12, day: 31 });
    for (let d = epochDay(1999, 12, 25); d < epochDay(2001, 1, 5); d++) {
      const { year, month, day } = fromEpochDay(d);
      expect(epochDay(year, month, day)).toBe(d);
    }
  });
});

describe('skippedDates', () => {
  test('finds the date Samoa skipped (2011-12-30 in Pacific/Apia)', () => {
    const skipped = skippedDates(epochDay(2011, 1, 1), epochDay(2012, 12, 31), 'Pacific/Apia');
    expect([...skipped].map((d) => fromEpochDay(d))).toEqual([{ year: 2011, month: 12, day: 30 }]);
  });

  test.each(['Europe/London', 'America/New_York', 'Australia/Sydney', 'Australia/Lord_Howe', 'UTC'])(
    'DST switches never skip a date (%s)', (timeZone) => {
      expect(skippedDates(epochDay(2015, 1, 1), epochDay(2025, 12, 31), timeZone).size).toBe(0);
    });

  test('matches a day-by-day check around the date line change', () => {
    const start = epochDay(2011, 11, 1);
    const end = epochDay(2012, 2, 1);
    const expected: number[] = [];
    for (let d = start; d <= end; d++) {
      const { year, month, day } = fromEpochDay(d);
      const noon = getZonedFields(zonedWallTimeToInstant({ year, month, day, hour: 12 }, 'Pacific/Apia'), 'Pacific/Apia');
      if (noon.day !== day) expected.push(d);
    }
    expect([...skippedDates(start, end, 'Pacific/Apia')]).toEqual(expected);
  });
});

describe('forEachHourInZone', () => {
  const collect = (start: Date, end: Date, timeZone: string) => {
    const hours: string[] = [];
    forEachHourInZone(start, end, timeZone, (instant, w) => {
      hours.push(`${instant.toISOString()} ${w.year}-${w.month}-${w.day} ${w.hour}`);
    });
    return hours;
  };
  const oracle = (start: Date, end: Date, timeZone: string) => {
    const hours: string[] = [];
    for (let t = start.getTime(); t <= end.getTime(); t += HOUR) {
      const f = getZonedFields(new Date(t), timeZone);
      hours.push(`${new Date(t).toISOString()} ${f.year}-${f.month}-${f.day} ${f.hour}`);
    }
    return hours;
  };

  test.each([
    ['Europe/London', '2020-03-27T00:00:00Z', '2020-04-02T00:00:00Z'],
    ['Europe/London', '2020-10-23T00:00:00Z', '2020-10-28T05:00:00Z'],
    ['America/New_York', '2020-01-01T05:00:00Z', '2021-01-01T04:00:00Z'], // a whole year
    ['Australia/Lord_Howe', '2020-04-03T00:00:00Z', '2020-04-07T00:00:00Z'], // 30 minute DST
    ['Asia/Kathmandu', '2020-06-01T00:00:00Z', '2020-06-03T00:00:00Z'],
    ['Pacific/Apia', '2011-12-28T00:00:00Z', '2012-01-02T00:00:00Z'], // date line change
  ])('%s %s .. %s matches per-hour lookups', (timeZone, from, to) => {
    const start = new Date(from);
    const end = new Date(to);
    expect(collect(start, end, timeZone)).toEqual(oracle(start, end, timeZone));
  });

  test('fall-back day has 25 hours with 01 twice', () => {
    const start = zonedWallTimeToInstant({ year: 2020, month: 10, day: 25 }, 'Europe/London');
    const end = new Date(zonedWallTimeToInstant({ year: 2020, month: 10, day: 26 }, 'Europe/London').getTime() - 1);
    const hours: number[] = [];
    forEachHourInZone(start, end, 'Europe/London', (_, w) => hours.push(w.hour));
    expect(hours).toHaveLength(25);
    expect(hours.slice(0, 4)).toEqual([0, 1, 1, 2]);
  });

  test('end before start calls nothing', () => {
    let calls = 0;
    forEachHourInZone(new Date('2020-01-02T00:00:00Z'), new Date('2020-01-01T00:00:00Z'), 'UTC', () => calls++);
    expect(calls).toBe(0);
  });
});

describe('isoWeekOfYear', () => {
  test.each([
    [2020, 4, 1, 14],
    [2020, 4, 5, 14], // Sunday ends ISO week 14
    [2020, 4, 6, 15], // Monday starts week 15
    [2021, 1, 3, 53], // early January in the previous year's week 53
    [2021, 1, 4, 1],
    [2019, 12, 30, 1], // late December in next year's week 1
    [2020, 12, 31, 53],
    [2026, 12, 31, 53],
    [2027, 1, 1, 53],
    [2024, 12, 30, 1],
  ])('%i-%i-%i is week %i', (year, month, day, week) => {
    expect(isoWeekOfYear(year, month, day)).toBe(week);
  });

  // The subset of Temporal.PlainDate used here (TypeScript has no Temporal types yet).
  interface PlainDate {
    year: number;
    month: number;
    day: number;
    weekOfYear: number;
    add(duration: { days: number }): PlainDate;
    toString(): string;
  }
  interface TemporalApi {
    PlainDate: { from(value: string): PlainDate; compare(a: PlainDate, b: PlainDate): number };
  }

  test('matches Temporal.PlainDate#weekOfYear for every day 1990-2040', (ctx) => {
    const Temporal = (globalThis as { Temporal?: TemporalApi }).Temporal;
    if (!Temporal) {
      ctx.skip(); // oracle not available in this browser
    }
    let date = Temporal.PlainDate.from('1990-01-01');
    const end = Temporal.PlainDate.from('2041-01-01');
    while (Temporal.PlainDate.compare(date, end) < 0) {
      if (isoWeekOfYear(date.year, date.month, date.day) !== date.weekOfYear) {
        expect.fail(`${date.toString()}: expected week ${date.weekOfYear}, got ${isoWeekOfYear(date.year, date.month, date.day)}`);
      }
      date = date.add({ days: 1 });
    }
  });
});

describe('parseWallTime', () => {
  test.each([
    ['2020-04-01', { year: 2020, month: 4, day: 1, hour: 0, minute: 0, second: 0, millisecond: 0 }],
    ['2020-04-01T08', { year: 2020, month: 4, day: 1, hour: 8, minute: 0, second: 0, millisecond: 0 }],
    ['2020-04-01T08:30', { year: 2020, month: 4, day: 1, hour: 8, minute: 30, second: 0, millisecond: 0 }],
    ['2020-04-01T08:30:15.25', { year: 2020, month: 4, day: 1, hour: 8, minute: 30, second: 15, millisecond: 250 }],
  ])('%s', (value, expected) => {
    expect(parseWallTime(value)).toEqual(expected);
  });

  test.each(['', '2020-4-1', '2020-04-01Z', '2020-04-01T08:30+02:00', 'April 1st'])('rejects %j', (value) => {
    expect(() => parseWallTime(value)).toThrow(RangeError);
  });
});

describe('formatInZone', () => {
  const instant = new Date('2020-07-04T21:05:09.007Z');

  test.each([
    ['America/New_York', 'yyyy-MM-dd HH:mm:ss.SSS', '2020-07-04 17:05:09.007'],
    ['America/New_York', 'yy y M d H m s', '20 2020 7 4 17 5 9'],
    ['America/New_York', 'hh:mm a / h a', '05:05 PM / 5 PM'],
    ['America/New_York', 'MMMM MMM EEEE EEE', 'July Jul Saturday Sat'],
    ['America/New_York', 'xxx xx x', '-04:00 -0400 -04'],
    ['Asia/Kathmandu', 'xxx xx x', '+05:45 +0545 +0545'],
    ['UTC', 'xxx', '+00:00'],
  ])('%s %j', (timeZone, pattern, expected) => {
    expect(formatInZone(instant, timeZone, pattern)).toBe(expected);
  });

  test('quoted text is copied as is, two quotes make one', () => {
    expect(formatInZone(instant, 'UTC', "'Week' 'starts' dd. 'o''clock'")).toBe("Week starts 04. o'clock");
  });

  test('midnight and noon in 12h format', () => {
    expect(formatInZone(new Date('2020-01-01T00:00:00Z'), 'UTC', 'h a')).toBe('12 AM');
    expect(formatInZone(new Date('2020-01-01T12:00:00Z'), 'UTC', 'h a')).toBe('12 PM');
  });

  test('unsupported tokens throw instead of printing wrong output', () => {
    expect(() => formatInZone(instant, 'UTC', 'Q')).toThrow(/Unsupported date format token "Q"/);
  });
});
