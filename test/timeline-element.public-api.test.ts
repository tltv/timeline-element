/*
 * Positioning API used by gantt-element:
 * - date ranges:   getLeftPositionPercentageStringForDate(start, contentWidth) + getWidthPercentageStringForDateInterval*(...)
 * - nested ranges: getLeftPositionPercentageStringForDateRange(...) inside a parent range
 * - clicks and drag/resize: getDateForLeftPosition(px)
 * - background grid: getFirstResolutionElementWidth(), calculateTimelineWidth(), isTimelineOverflowingHorizontally()
 *
 * The key property: a date's position must line up with the rendered resolution blocks.
 */
import { describe, expect, test } from 'vitest';
import type { TimelineElement } from '../src/timeline-element';
import { zonedWallTimeToInstant } from '../src/util/zonedTime';
import { Resolution, captions, fixture, internals, resolutionBlocks } from './fixture';
import { intlWallTime } from './intl-oracle';

const HOUR = 3_600_000;
const DAY = 24 * HOUR;

/** Parses a CSS percentage string like "12.5%". */
function pct(value: string): number {
  expect(value).toMatch(/^-?[\d.e+-]+%$/);
  return parseFloat(value);
}

/** Left edges of the rendered resolution blocks in px, relative to the first block. */
function blockEdges(el: TimelineElement): number[] {
  const blocks = resolutionBlocks(el);
  const left0 = blocks[0].getBoundingClientRect().left;
  return blocks.map((b) => b.getBoundingClientRect().left - left0);
}

const at = (timeZone: string, year: number, month: number, day: number, hour = 0) =>
  zonedWallTimeToInstant({ year, month, day, hour }, timeZone);

const zonedDay = (date: Date, timeZone: string) => intlWallTime(date, timeZone).substring(0, 10);

describe('range and widths', () => {
  const props = { resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-04-30', timeZone: 'Europe/Helsinki' };

  test('internalInclusiveStart/EndDateTime cover whole days in the timeline zone', async () => {
    const el = await fixture(props);
    expect(el.internalInclusiveStartDateTime.toISOString()).toBe('2020-03-31T21:00:00.000Z'); // 00:00 +03:00
    expect(el.internalInclusiveEndDateTime.toISOString()).toBe('2020-04-30T20:59:59.999Z'); // 23:59:59.999 +03:00
  });

  test('fitting timeline: calculateTimelineWidth() equals getResolutionWidth() and the container width', async () => {
    const el = await fixture(props, { width: 1000 });
    expect(el.isTimelineOverflowingHorizontally()).toBe(false);
    expect(el.calculateTimelineWidth()).toBeCloseTo(1000, 0);
    expect(el.getResolutionWidth()).toBeCloseTo(el.calculateTimelineWidth(), 6);
  });

  test('overflowing timeline: resolution width is blocks * minimum block width', async () => {
    const el = await fixture({ ...props, endDateTime: '2020-12-31' }, { width: 300 });
    expect(el.isTimelineOverflowingHorizontally()).toBe(true);
    expect(el.getResolutionWidth()).toBe(internals(el).blocksInRange * internals(el).minResolutionWidth);
  });

  test('updateWidths() after a container resize switches between fitting and overflowing', async () => {
    const el = await fixture(props, { width: 1000 });
    const container = el.parentElement!;
    const minWidth = internals(el).blocksInRange * internals(el).minResolutionWidth;

    container.style.width = `${Math.floor(minWidth / 2)}px`;
    el.updateWidths();
    expect(el.isTimelineOverflowingHorizontally()).toBe(true);
    expect(el.getResolutionWidth()).toBe(minWidth);

    container.style.width = '1000px';
    el.updateWidths();
    expect(el.isTimelineOverflowingHorizontally()).toBe(false);
    expect(el.getResolutionWidth()).toBeCloseTo(1000, 0);
  });

  test('getFirstResolutionElementWidth() for Day resolution', async () => {
    const fitting = await fixture(props, { width: 900 });
    expect(fitting.getFirstResolutionElementWidth()).toBeCloseTo(900 / 30, 1);
    const overflowing = await fixture({ ...props, endDateTime: '2020-12-31' }, { width: 300 });
    expect(overflowing.getFirstResolutionElementWidth()).toBe(internals(overflowing).minResolutionWidth);
  });

  test('getFirstResolutionElementWidth() for a short first week', async () => {
    // Wed Apr 1 - Sat Apr 4 is a 4 day first week (Sunday start).
    const weekProps = { ...props, resolution: Resolution.Week, timeZone: 'UTC' };
    const fitting = await fixture(weekProps, { width: 900 });
    expect(fitting.getFirstResolutionElementWidth()).toBeCloseTo(900 * 4 / 30, 0);
    const overflowing = await fixture({ ...weekProps, endDateTime: '2021-12-31' }, { width: 300 });
    expect(overflowing.getFirstResolutionElementWidth()).toBe(4 * internals(overflowing).minResolutionWidth);
  });

  test('getFirstResolutionElementWidth() for a partial first month', async () => {
    const monthProps = { resolution: Resolution.Month, startDateTime: '2020-04-15', endDateTime: '2022-11-10', timeZone: 'UTC' };
    const el = await fixture(monthProps, { width: 1000 }); // ~940 days * 4px: overflowing
    expect(el.isTimelineOverflowingHorizontally()).toBe(true);
    expect(el.getFirstResolutionElementWidth()).toBe(16 * internals(el).minResolutionWidth); // Apr 15-30
  });
});

describe('getLeftPositionForDate / getLeftPositionForDateRange', () => {
  test('linear in real time between the inclusive start and the exclusive end', async () => {
    const el = await fixture({ resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-04-30', timeZone: 'UTC' });
    const width = el.getResolutionWidth();
    const range = 30 * DAY;
    expect(el.getLeftPositionForDate(new Date('2020-05-01T00:00:00Z'))).toBeCloseTo(width, 9);
    for (const iso of ['2020-04-01T00:00:00Z', '2020-04-08T06:00:00Z', '2020-04-30T23:59:59.999Z']) {
      const t = new Date(iso).getTime() - el.internalInclusiveStartDateTime.getTime();
      expect(el.getLeftPositionForDate(new Date(iso))).toBeCloseTo((t / range) * width, 6);
    }
  });

  test('dates outside the range extrapolate (negative or beyond the width)', async () => {
    const el = await fixture({ resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-04-30', timeZone: 'UTC' });
    expect(el.getLeftPositionForDate(new Date('2020-03-31T00:00:00Z'))).toBeLessThan(0);
    expect(el.getLeftPositionForDate(new Date('2020-05-02T00:00:00Z'))).toBeGreaterThan(el.getResolutionWidth());
  });

  test('getLeftPositionForDateRange is a pure proportion', async () => {
    const el = await fixture({ resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-04-30', timeZone: 'UTC' });
    const start = new Date('2020-01-01T00:00:00Z');
    const end = new Date('2020-01-11T00:00:00Z');
    expect(el.getLeftPositionForDateRange(new Date('2020-01-03T12:00:00Z'), 400, start, end)).toBeCloseTo(100, 9);
    expect(el.getLeftPositionForDateRange(start, 400, start, end)).toBe(0);
    expect(el.getLeftPositionForDateRange(end, 400, start, end)).toBe(400);
    expect(el.getLeftPositionForDateRange(start, 400, end, start)).toBe(0); // empty/negative range
  });
});

describe('percentage strings for positioning date ranges', () => {
  const props = { resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-04-30', timeZone: 'UTC' };

  test('left percentage is the fraction of the range when contentWidth equals the timeline width', async () => {
    const el = await fixture(props);
    const contentWidth = el.getResolutionWidth();
    expect(pct(el.getLeftPositionPercentageStringForDate(el.internalInclusiveStartDateTime, contentWidth))).toBe(0);
    expect(pct(el.getLeftPositionPercentageStringForDate(new Date('2020-04-16T00:00:00Z'), contentWidth))).toBeCloseTo(50, 6);
    expect(pct(el.getLeftPositionPercentageStringForDate(el.internalInclusiveEndDateTime, contentWidth))).toBeCloseTo(100, 6);
    expect(el.getLeftPositionPercentageForDate(new Date('2020-04-16T00:00:00Z'), contentWidth)).toBeCloseTo(50, 6);
  });

  test('left percentage scales with the content width', async () => {
    const el = await fixture(props);
    const width = el.getResolutionWidth();
    const date = new Date('2020-04-16T00:00:00Z');
    expect(pct(el.getLeftPositionPercentageStringForDate(date, width * 2))).toBeCloseTo(25, 6);
    expect(el.convertRelativeLeftPosition(100, width * 2)).toBeCloseTo(50, 6);
    expect(el.convertRelativeLeftPosition(100, 0)).toBe(0);
  });

  test('range left + width lands exactly on the range end', async () => {
    const el = await fixture(props);
    const contentWidth = el.getResolutionWidth();
    const start = new Date('2020-04-03T08:00:00Z');
    const end = new Date('2020-04-11T20:30:00Z');
    const left = pct(el.getLeftPositionPercentageStringForDate(start, contentWidth));
    const width = pct(el.getWidthPercentageStringForDateInterval(end.getTime() - start.getTime()));
    expect(left + width).toBeCloseTo(pct(el.getLeftPositionPercentageStringForDate(end, contentWidth)), 6);
  });

  test('a date range covering the whole timeline is 0% + 100%', async () => {
    const el = await fixture(props);
    const range = el.internalInclusiveEndDateTime.getTime() + 1 - el.internalInclusiveStartDateTime.getTime();
    expect(range).toBe(30 * DAY);
    expect(el.getWidthPercentageStringForDateInterval(range)).toBe('100%');
    expect(pct(el.getWidthPercentageStringForDateInterval(range / 4))).toBe(25);
  });

  test('range percentages in an overflowing timeline (content width = timeline width)', async () => {
    const el = await fixture({ ...props, startDateTime: '2020-01-01', endDateTime: '2020-12-31' }, { width: 300 });
    const contentWidth = el.getResolutionWidth();
    const start = new Date('2020-07-01T00:00:00Z');
    const end = new Date('2020-07-31T00:00:00Z');
    const left = pct(el.getLeftPositionPercentageStringForDate(start, contentWidth));
    // 2020-07-01 is day 182 of the 366 day range
    expect((left / 100) * contentWidth).toBeCloseTo(182 * internals(el).minResolutionWidth, 0);
    const width = pct(el.getWidthPercentageStringForDateInterval(end.getTime() - start.getTime()));
    expect((width / 100) * contentWidth).toBeCloseTo(30 * internals(el).minResolutionWidth, 0);
  });

  test('getWidthPercentageStringForDateIntervalForRange is interval / range', async () => {
    const el = await fixture(props);
    expect(el.getWidthPercentageStringForDateIntervalForRange(DAY, 4 * DAY)).toBe('25%');
    expect(el.getWidthPercentageStringForDateIntervalForRange(4 * DAY, 4 * DAY)).toBe('100%');
  });

  test('nested range left within its parent range', async () => {
    const el = await fixture(props);
    const parentStart = new Date('2020-04-10T00:00:00Z');
    const parentEnd = new Date('2020-04-20T00:00:00Z');
    expect(el.getLeftPositionPercentageStringForDateRange(new Date('2020-04-12T12:00:00Z'), 250, parentStart, parentEnd)).toBe('25%');
    expect(el.getLeftPositionPercentageStringForDateRange(parentStart, 250, parentStart, parentEnd)).toBe('0%');
  });

  // Zero widths/ranges (parent element or timeline not rendered yet, zero-length parent range)
  // must give valid CSS, not "NaN%"/"Infinity%".
  test('nested range left with a zero-width parent is 0%', async () => {
    const el = await fixture(props);
    const parentStart = new Date('2020-04-10T00:00:00Z');
    const parentEnd = new Date('2020-04-20T00:00:00Z');
    expect(el.getLeftPositionPercentageStringForDateRange(new Date('2020-04-12T00:00:00Z'), 0, parentStart, parentEnd)).toBe('0%');
    expect(el.getLeftPositionPercentageStringForDateRange(parentStart, 0, parentStart, parentStart)).toBe('0%');
  });

  test('nested range width inside a zero-length parent range is 0%', async () => {
    const el = await fixture(props);
    expect(el.getWidthPercentageStringForDateIntervalForRange(0, 0)).toBe('0%');
    expect(el.getWidthPercentageStringForDateIntervalForRange(DAY, 0)).toBe('0%');
  });

  test('range left in a timeline that has no width is 0%', async () => {
    const el = await fixture(props);
    el.style.display = 'none';
    const date = new Date('2020-04-16T00:00:00Z');
    expect(el.getLeftPositionPercentageStringForDate(date, 500)).toBe('0%');
    expect(el.getLeftPositionPercentageForDate(date, 500)).toBe(0);
  });
});

describe('dates line up with the rendered resolution blocks', () => {
  test('Day: start of each day is at its block edge', async () => {
    const el = await fixture({ resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-04-30', timeZone: 'America/New_York' });
    const edges = blockEdges(el);
    edges.forEach((edge, i) => {
      expect(el.getLeftPositionForDate(at('America/New_York', 2020, 4, 1 + i))).toBeCloseTo(edge, 0);
    });
  });

  test('Day across a DST switch: positions are real time, off by at most one hour from block edges', async () => {
    // Day blocks are equal width, but 2020-03-29 is 23 hours long in London.
    const el = await fixture({ resolution: Resolution.Day, startDateTime: '2020-03-20', endDateTime: '2020-04-10', timeZone: 'Europe/London' });
    const edges = blockEdges(el);
    const oneHourPx = el.getResolutionWidth() / (22 * 24);
    edges.forEach((edge, i) => {
      const left = el.getLeftPositionForDate(at('Europe/London', 2020, 3, 20 + i));
      expect(Math.abs(left - edge)).toBeLessThanOrEqual(oneHourPx + 0.5);
    });
  });

  test('Hour across the fall-back night: every hour (incl. the repeated one) is at its block edge', async () => {
    const tz = 'Europe/London';
    const el = await fixture({ resolution: Resolution.Hour, startDateTime: '2020-10-25T00', endDateTime: '2020-10-25T05', timeZone: tz });
    const edges = blockEdges(el);
    expect(edges).toHaveLength(7); // 00, 01 BST, 01 GMT, 02, 03, 04, 05
    edges.forEach((edge, i) => {
      expect(el.getLeftPositionForDate(new Date(el.internalInclusiveStartDateTime.getTime() + i * HOUR))).toBeCloseTo(edge, 0);
    });
  });

  test('Week: first day of each week is at its block edge (short first and last week)', async () => {
    const el = await fixture({ resolution: Resolution.Week, startDateTime: '2020-04-01', endDateTime: '2020-04-30', timeZone: 'UTC' });
    const weekStarts = [1, 5, 12, 19, 26];
    expect(blockEdges(el)).toHaveLength(weekStarts.length);
    blockEdges(el).forEach((edge, i) => {
      expect(el.getLeftPositionForDate(at('UTC', 2020, 4, weekStarts[i]))).toBeCloseTo(edge, 0);
    });
  });

  test.each([
    ['fitting', 2000],
    ['overflowing', 600],
  ])('Month (%s): first day of each month is at its block edge', async (_mode, width) => {
    const el = await fixture({ resolution: Resolution.Month, startDateTime: '2021-01-01', endDateTime: '2021-12-31', timeZone: 'UTC' }, { width });
    expect(el.isTimelineOverflowingHorizontally()).toBe(width < 365 * internals(el).minResolutionWidth);
    blockEdges(el).forEach((edge, i) => {
      expect(el.getLeftPositionForDate(at('UTC', 2021, 1 + i, 1))).toBeCloseTo(edge, 0);
    });
  });

  test('Year: first day of each year is at its block edge (partial first year, leap year)', async () => {
    const el = await fixture({ resolution: Resolution.Year, startDateTime: '2019-07-01', endDateTime: '2024-12-31', timeZone: 'UTC' }, { width: 1000 });
    const edges = blockEdges(el);
    expect(captions(resolutionBlocks(el))).toEqual(['2019', '2020', '2021', '2022', '2023', '2024']);
    expect(el.getLeftPositionForDate(at('UTC', 2019, 7, 1))).toBeCloseTo(edges[0], 0);
    for (let i = 1; i < edges.length; i++) {
      expect(el.getLeftPositionForDate(at('UTC', 2019 + i, 1, 1))).toBeCloseTo(edges[i], 0);
    }
  });
});

describe('getDateForLeftPosition (clicks, drag and resize)', () => {
  test('returns null when the timeline has no width', async () => {
    const el = await fixture({ resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-04-30', timeZone: 'UTC' });
    el.style.display = 'none';
    expect(el.getDateForLeftPosition(10)).toBeNull();
  });

  test.each(['UTC', 'Europe/London', 'Australia/Sydney', 'Asia/Kathmandu'])(
    'Day (%s): the centre of every block maps to that block\'s day', async (timeZone) => {
      // Range includes the London (Mar 29) and Sydney (Apr 5) DST switches.
      const el = await fixture({ resolution: Resolution.Day, startDateTime: '2020-03-20', endDateTime: '2020-04-10', timeZone });
      const blocks = resolutionBlocks(el);
      const edges = blockEdges(el);
      blocks.forEach((block, i) => {
        const centre = edges[i] + block.getBoundingClientRect().width / 2;
        const date = el.getDateForLeftPosition(centre);
        expect(Number(zonedDay(date, timeZone).substring(8))).toBe(Number(block.textContent));
      });
    });

  test('Day: inverse of getLeftPositionForDate without DST', async () => {
    const el = await fixture({ resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-04-30', timeZone: 'Asia/Kolkata' });
    for (const iso of ['2020-04-01T00:00:00+05:30', '2020-04-10T06:45:00+05:30', '2020-04-30T23:00:00+05:30']) {
      const date = new Date(iso);
      expect(Math.abs(el.getDateForLeftPosition(el.getLeftPositionForDate(date)).getTime() - date.getTime())).toBeLessThan(1000);
    }
  });

  test('Hour across DST: exact inverse of getLeftPositionForDate', async () => {
    // Hour resolution measures real hours (noticeDST), so a 25 hour day maps back exactly.
    const el = await fixture({ resolution: Resolution.Hour, startDateTime: '2020-10-24T20', endDateTime: '2020-10-25T06', timeZone: 'Europe/London' });
    for (const iso of ['2020-10-24T20:00:00Z', '2020-10-25T00:30:00Z', '2020-10-25T01:30:00Z', '2020-10-25T05:15:00Z']) {
      const date = new Date(iso);
      expect(Math.abs(el.getDateForLeftPosition(el.getLeftPositionForDate(date)).getTime() - date.getTime())).toBeLessThan(1000);
    }
  });

  test('Hour across DST: the centre of every block maps to that block\'s hour', async () => {
    const tz = 'Europe/London';
    const el = await fixture({ resolution: Resolution.Hour, startDateTime: '2020-03-29T00', endDateTime: '2020-03-29T05', timeZone: tz });
    const blocks = resolutionBlocks(el);
    const edges = blockEdges(el);
    expect(captions(blocks)).toEqual(['00', '02', '03', '04', '05']);
    blocks.forEach((block, i) => {
      const date = el.getDateForLeftPosition(edges[i] + block.getBoundingClientRect().width / 2);
      expect(intlWallTime(date, tz).substring(11, 13)).toBe(block.textContent);
    });
  });

  test('drag: left/right edges of a date range map back to its start/end', async () => {
    // gantt-element computes new dates from the pixel edges after a move/resize.
    const el = await fixture({ resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-04-30', timeZone: 'UTC' });
    const start = new Date('2020-04-05T00:00:00Z');
    const end = new Date('2020-04-08T00:00:00Z');
    const leftPx = el.getLeftPositionForDate(start);
    const rightPx = el.getLeftPositionForDate(end);
    expect(el.getDateForLeftPosition(leftPx).getTime()).toBe(start.getTime());
    expect(el.getDateForLeftPosition(rightPx).getTime()).toBe(end.getTime());
    // Moving N day blocks to the right moves the dates by exactly N days (not 1 ms less).
    const dayPx = el.getResolutionWidth() / 30;
    for (let n = 1; n <= 20; n++) {
      expect(el.getDateForLeftPosition(leftPx + n * dayPx).getTime() - start.getTime()).toBe(n * DAY);
    }
  });

  test('the edge of every block maps exactly to the start of its day/hour', async () => {
    const day = await fixture({ resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-04-30', timeZone: 'Europe/Helsinki' });
    const dayPx = day.getResolutionWidth() / 30;
    for (let i = 0; i <= 30; i++) {
      expect(day.getDateForLeftPosition(i * dayPx).getTime()).toBe(day.internalInclusiveStartDateTime.getTime() + i * DAY);
    }
    const hour = await fixture({ resolution: Resolution.Hour, startDateTime: '2020-10-24T20', endDateTime: '2020-10-25T06', timeZone: 'Europe/London' });
    const hourPx = hour.getResolutionWidth() / 12; // 20..06 incl. the repeated 01 hour
    for (let i = 0; i <= 12; i++) {
      expect(hour.getDateForLeftPosition(i * hourPx).getTime()).toBe(hour.internalInclusiveStartDateTime.getTime() + i * HOUR);
    }
  });

  test('overflowing timeline: px positions map to dates', async () => {
    const el = await fixture({ resolution: Resolution.Day, startDateTime: '2020-01-01', endDateTime: '2020-12-31', timeZone: 'UTC' }, { width: 300 });
    const dayPx = internals(el).minResolutionWidth;
    expect(zonedDay(el.getDateForLeftPosition(100 * dayPx + dayPx / 2), 'UTC')).toBe('2020-04-10');
  });
});
