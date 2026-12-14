import { describe, expect, test } from 'vitest';
import type { TimelineElement } from '../src/timeline-element';
import {
  Resolution,
  captions,
  fixture,
  internals,
  resolutionBlocks,
  rowBlocks,
} from './fixture';

const weekendCaptions = (el: TimelineElement) =>
  resolutionBlocks(el).filter((b) => b.classList.contains('weekend')).map((b) => b.textContent);

describe('Day resolution', () => {
  const props = { resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-04-30', timeZone: 'Europe/London' };

  test('one resolution block per day', async () => {
    const el = await fixture(props);
    expect(internals(el).blocksInRange).toBe(30);
    expect(internals(el).resolutionBlockCount).toBe(30);
    const blocks = resolutionBlocks(el);
    expect(blocks).toHaveLength(30);
    expect(captions(blocks)).toEqual(Array.from({ length: 30 }, (_, i) => String(i + 1)));
  });

  test('year and month header rows', async () => {
    const el = await fixture({ ...props, endDateTime: '2020-05-10' });
    expect(captions(rowBlocks(el, 'year'))).toEqual(['2020']);
    expect(captions(rowBlocks(el, 'month'))).toEqual(['April', 'May']);
    expect(rowBlocks(el, 'day')).toHaveLength(0);
  });

  test('spans DST switch without losing or duplicating a day', async () => {
    const el = await fixture({ ...props, startDateTime: '2020-03-27', endDateTime: '2020-03-31' });
    expect(captions(resolutionBlocks(el))).toEqual(['27', '28', '29', '30', '31']);
    const el2 = await fixture({ ...props, startDateTime: '2020-10-23', endDateTime: '2020-10-27' });
    expect(captions(resolutionBlocks(el2))).toEqual(['23', '24', '25', '26', '27']);
  });

  test('spans a year boundary', async () => {
    const el = await fixture({ ...props, startDateTime: '2020-12-30', endDateTime: '2021-01-02' });
    expect(captions(resolutionBlocks(el))).toEqual(['30', '31', '1', '2']);
    expect(captions(rowBlocks(el, 'year'))).toEqual(['2020', '2021']);
    expect(captions(rowBlocks(el, 'month'))).toEqual(['December', 'January']);
  });

  // 2020-04-04 and 2020-04-05 are Saturday and Sunday.
  test('weekend blocks are marked', async () => {
    const el = await fixture(props);
    expect(weekendCaptions(el)).toEqual(['4', '5', '11', '12', '18', '19', '25', '26']);
  });

  // Weekdays must come from the timeline zone, whatever the browser zone is.
  // Kiritimati (+14) and Pago Pago (-11) are ahead of / behind every browser zone in the matrix.
  test.each(['Pacific/Kiritimati', 'Pacific/Pago_Pago', 'Asia/Kolkata', 'America/New_York', 'UTC'])(
    'weekend blocks follow the timeline time zone %s', async (timeZone) => {
      const el = await fixture({ ...props, timeZone });
      expect(weekendCaptions(el)).toEqual(['4', '5', '11', '12', '18', '19', '25', '26']);
    });

  test('weekend stays correct across a DST switch', async () => {
    // Sat/Sun around the London switch: Mar 28/29 and Oct 24/25 2020.
    const spring = await fixture({ ...props, startDateTime: '2020-03-25', endDateTime: '2020-04-01' });
    expect(weekendCaptions(spring)).toEqual(['28', '29']);
    const autumn = await fixture({ ...props, startDateTime: '2020-10-21', endDateTime: '2020-10-28' });
    expect(weekendCaptions(autumn)).toEqual(['24', '25']);
  });

  test('zone where DST starts at midnight (the day has no 00:00)', async () => {
    // America/Santiago skipped 2022-09-11 00:00-00:59.
    const el = await fixture({ ...props, timeZone: 'America/Santiago', startDateTime: '2022-09-09', endDateTime: '2022-09-13' });
    expect(captions(resolutionBlocks(el))).toEqual(['9', '10', '11', '12', '13']);
    const starting = await fixture({ ...props, timeZone: 'America/Santiago', startDateTime: '2022-09-11', endDateTime: '2022-09-12' });
    expect(captions(resolutionBlocks(starting))).toEqual(['11', '12']);
  });

  test('a calendar day skipped by the zone is skipped in the timeline', async () => {
    // Samoa moved across the date line: 2011-12-30 did not exist in Pacific/Apia.
    const el = await fixture({ ...props, timeZone: 'Pacific/Apia', startDateTime: '2011-12-28', endDateTime: '2012-01-01' });
    expect(captions(resolutionBlocks(el))).toEqual(['28', '29', '31', '1']);
  });
});

describe('Week resolution', () => {
  // Wed 2020-04-01 .. Thu 2020-04-30, weeks start on Sunday (firstDayOfWeek=1):
  // Apr 1-4 | 5-11 | 12-18 | 19-25 | 26-30
  const props = { resolution: Resolution.Week, startDateTime: '2020-04-01', endDateTime: '2020-04-30', timeZone: 'Europe/London' };

  test('partial first and last weeks', async () => {
    const el = await fixture(props);
    const i = internals(el);
    expect(i.blocksInRange).toBe(30);
    expect(i.resolutionBlockCount).toBe(5);
    expect(i.firstResBlockCount).toBe(4);
    expect(i.lastResBlockCount).toBe(5);
    const blocks = resolutionBlocks(el);
    expect(blocks).toHaveLength(5);
    expect(blocks[0].classList.contains('f-col')).toBe(true);
    expect(blocks[4].classList.contains('l-col')).toBe(true);
  });

  test('captions are ISO week numbers of the Monday in each block', async () => {
    const el = await fixture(props);
    // Sunday-start weeks: block Apr 5-11 starts on a Sunday of ISO week 14,
    // but six of its days (Mon Apr 6 onward) are ISO week 15.
    expect(captions(resolutionBlocks(el))).toEqual(['14', '15', '16', '17', '18']);
  });

  test('Sunday-start and Monday-start weeks get the same numbers', async () => {
    const sunday = await fixture(props);
    const monday = await fixture({ ...props, firstDayOfWeek: 2 });
    expect(captions(resolutionBlocks(monday))).toEqual(['14', '15', '16', '17', '18']);
    expect(captions(resolutionBlocks(sunday))).toEqual(captions(resolutionBlocks(monday)));
  });

  test('Sunday-start week Dec 13-19 2026 is ISO week 51', async () => {
    const el = await fixture({ ...props, startDateTime: '2026-12-13', endDateTime: '2026-12-19' });
    expect(captions(resolutionBlocks(el))).toEqual(['51']);
  });

  test.each(['Pacific/Kiritimati', 'Pacific/Pago_Pago'])('week boundaries and numbers follow the timeline time zone %s', async (timeZone) => {
    const el = await fixture({ ...props, timeZone });
    expect(internals(el).firstResBlockCount).toBe(4);
    expect(internals(el).lastResBlockCount).toBe(5);
    expect(captions(resolutionBlocks(el))).toEqual(['14', '15', '16', '17', '18']);
  });

  test('even weeks alternate', async () => {
    const el = await fixture(props);
    expect(resolutionBlocks(el).map((b) => b.classList.contains('even'))).toEqual([false, true, false, true, false]);
  });

  test('firstDayOfWeek=2 (Monday) moves the week boundaries', async () => {
    // Monday-start: Apr 1-5 | 6-12 | 13-19 | 20-26 | 27-30
    const el = await fixture({ ...props, firstDayOfWeek: 2 });
    expect(internals(el).firstResBlockCount).toBe(5);
    expect(internals(el).lastResBlockCount).toBe(4);
  });

  test.each([
    ['Sunday', 1],
    ['Monday', 2],
  ])('even weeks stay on the same weeks while scrolling (%s start)', async (_name, firstDayOfWeek) => {
    // Wed 2020-04-01 .. 2020-12-31 overflows the 300px container. Block index
    // from the start of the range is derived from each block's first visible day.
    const el = await fixture({ ...props, endDateTime: '2020-12-31', firstDayOfWeek }, { width: 300 });
    expect(el.isTimelineOverflowingHorizontally()).toBe(true);
    const rangeStart = Date.UTC(2020, 3, 1);
    // Days in the first (short) block: Sunday start Apr 1-4, Monday start Apr 1-5.
    const firstBlockDays = firstDayOfWeek === 1 ? 4 : 5;
    const blockIndexOf = (day: number) => (day < firstBlockDays ? 0 : 1 + Math.floor((day - firstBlockDays) / 7));
    const width = el.getResolutionWidth();
    for (let left = 0; left < width - 300; left += 37) {
      el.setScrollLeft(left);
      await new Promise((resolve) => setTimeout(resolve, 30));
      const blocks = resolutionBlocks(el).filter((b) => b.textContent);
      expect(blocks.length).toBeGreaterThan(0);
      // The first rendered block's first day is found from its position.
      const firstDay = Math.round((el.getDateForLeftPosition(blocks[0].getBoundingClientRect().left - el.resolutionDiv.getBoundingClientRect().left + 1).getTime() - rangeStart) / 86400000 - 0.5);
      const firstIndex = blockIndexOf(Math.max(0, firstDay));
      const actual = blocks.map((b) => b.classList.contains('even'));
      const expected = blocks.map((_b, i) => (firstIndex + i) % 2 === 1);
      expect(actual, `scrollLeft ${left}`).toEqual(expected);
    }
  });

  test.each([
    ['Sunday', 1],
    ['Monday', 2],
  ])('week blocks cover the visible area while scrolling (%s start)', async (_name, firstDayOfWeek) => {
    // Wed 2020-04-01 .. Thu 2020-12-31: short first and last weeks.
    const el = await fixture({ ...props, endDateTime: '2020-12-31', firstDayOfWeek }, { width: 300 });
    expect(el.isTimelineOverflowingHorizontally()).toBe(true);
    const width = el.getResolutionWidth();
    const lefts = [...Array.from({ length: Math.ceil((width - 300) / 37) }, (_, i) => i * 37), width - 300];
    for (const left of lefts) {
      el.setScrollLeft(left);
      await new Promise((resolve) => setTimeout(resolve, 30));
      const origin = el.resolutionDiv.getBoundingClientRect().left;
      const blocks = resolutionBlocks(el).filter((b) => b.textContent);
      const right = blocks[blocks.length - 1].getBoundingClientRect().right - origin;
      expect(right, `scrollLeft ${left}`).toBeGreaterThanOrEqual(left + 300);
    }
    // Scrolled to the end: the short last week ends exactly at the timeline's end.
    const blocks = resolutionBlocks(el).filter((b) => b.textContent);
    const last = blocks[blocks.length - 1];
    expect(last.classList.contains('l-col')).toBe(true);
    expect(last.getBoundingClientRect().right - el.resolutionDiv.getBoundingClientRect().left).toBeCloseTo(width, 0);
  });
});

describe('Hour resolution', () => {
  const props = { resolution: Resolution.Hour, timeZone: 'Europe/London' };

  test('one block per hour with a day row', async () => {
    const el = await fixture({ ...props, startDateTime: '2020-04-01T00', endDateTime: '2020-04-02T23' });
    expect(internals(el).blocksInRange).toBe(48);
    expect(internals(el).firstHourOfRange).toBe(0);
    const blocks = resolutionBlocks(el);
    expect(blocks).toHaveLength(48);
    expect(captions(blocks).slice(0, 3)).toEqual(['00', '01', '02']);
    expect(captions(blocks).slice(22, 26)).toEqual(['22', '23', '00', '01']);
    expect(captions(rowBlocks(el, 'day'))).toEqual(['1', '2']);
  });

  test('start and end hours are inclusive', async () => {
    const el = await fixture({ ...props, startDateTime: '2020-04-01T08', endDateTime: '2020-04-01T17' });
    expect(internals(el).firstHourOfRange).toBe(8);
    expect(captions(resolutionBlocks(el))).toEqual(['08', '09', '10', '11', '12', '13', '14', '15', '16', '17']);
  });

  test('spring-forward day has 23 hours (01:00 is skipped)', async () => {
    const el = await fixture({ ...props, startDateTime: '2020-03-29T00', endDateTime: '2020-03-29T23' });
    expect(internals(el).blocksInRange).toBe(23);
    expect(captions(resolutionBlocks(el)).slice(0, 3)).toEqual(['00', '02', '03']);
  });

  test('fall-back day has 25 hours (01:00 repeats)', async () => {
    const el = await fixture({ ...props, startDateTime: '2020-10-25T00', endDateTime: '2020-10-25T23' });
    expect(internals(el).blocksInRange).toBe(25);
    expect(captions(resolutionBlocks(el)).slice(0, 4)).toEqual(['00', '01', '01', '02']);
  });

  test('end hour repeated by DST end includes both occurrences', async () => {
    const el = await fixture({ ...props, startDateTime: '2020-10-25T00', endDateTime: '2020-10-25T01' });
    expect(captions(resolutionBlocks(el))).toEqual(['00', '01', '01']);
  });

  test('start hour repeated by DST end starts at its first occurrence', async () => {
    const el = await fixture({ ...props, startDateTime: '2020-10-25T01', endDateTime: '2020-10-25T02' });
    expect(captions(resolutionBlocks(el))).toEqual(['01', '01', '02']);
  });

  test('start or end hour skipped by DST start', async () => {
    // 2020-03-29 01:00-01:59 does not exist in London.
    const fromGap = await fixture({ ...props, startDateTime: '2020-03-29T01', endDateTime: '2020-03-29T03' });
    expect(captions(resolutionBlocks(fromGap))).toEqual(['02', '03']);
    const toGap = await fixture({ ...props, startDateTime: '2020-03-28T23', endDateTime: '2020-03-29T01' });
    expect(captions(resolutionBlocks(toGap))).toEqual(['23', '00']);
  });

  test('hours follow the timeline time zone, not the browser zone', async () => {
    const el = await fixture({ ...props, timeZone: 'Asia/Kathmandu', startDateTime: '2020-04-01T00', endDateTime: '2020-04-01T02' });
    expect(internals(el).firstHourOfRange).toBe(0);
    expect(captions(resolutionBlocks(el))).toEqual(['00', '01', '02']);
    expect(el.internalInclusiveStartDateTime.toISOString()).toBe('2020-03-31T18:15:00.000Z'); // +05:45
  });

  test('changing the start hour recalculates the first hour', async () => {
    const el = await fixture({ ...props, startDateTime: '2020-04-01T08', endDateTime: '2020-04-01T12' });
    el.startDateTime = '2020-04-01T10';
    await el.updateComplete;
    expect(internals(el).firstHourOfRange).toBe(10);
    expect(captions(resolutionBlocks(el))).toEqual(['10', '11', '12']);
  });

  test('twelveHourClock', async () => {
    const el = await fixture({ ...props, twelveHourClock: true, startDateTime: '2020-04-01T11', endDateTime: '2020-04-01T13' });
    expect(captions(resolutionBlocks(el)).map((c) => c.replace(/\s/g, ' '))).toEqual(['11 AM', '12 PM', '1 PM']);
  });
});

describe('Month resolution', () => {
  const props = { resolution: Resolution.Month, startDateTime: '2020-04-15', endDateTime: '2022-11-10', timeZone: 'Europe/London' };

  test('one block per (partial) month', async () => {
    const el = await fixture(props);
    const i = internals(el);
    expect(i.resolutionBlockCount).toBe(9 + 12 + 11); // Apr-Dec 2020, 2021, Jan-Nov 2022
    expect(i.resBlockDayCounts[0]).toBe(16); // Apr 15-30
    expect(i.resBlockDayCounts[1]).toBe(31); // May
    expect(i.resBlockDayCounts[10]).toBe(28); // Feb 2021
    expect(i.resBlockDayCounts.at(-1)).toBe(10); // Nov 1-10
    expect(i.resBlockDayCounts.reduce((a, b) => a + b)).toBe(i.blocksInRange);
    const c = captions(resolutionBlocks(el));
    expect(c).toHaveLength(32);
    expect(c.slice(0, 3)).toEqual(['April', 'May', 'June']);
    expect(c.at(-1)).toBe('November');
  });

  test('month row is hidden, year row is shown', async () => {
    const el = await fixture(props);
    expect(rowBlocks(el, 'month')).toHaveLength(0);
    expect(captions(rowBlocks(el, 'year'))).toEqual(['2020', '2021', '2022']);
  });

  test('block widths are proportional to day counts', async () => {
    // ~940 days * 4px minimum overflows the 1000px container, so widths are in px.
    const el = await fixture(props);
    const i = internals(el);
    const blocks = resolutionBlocks(el);
    expect(blocks[0].style.width).toBe(`${16 * i.minResolutionWidth}px`);
    expect(blocks[1].style.width).toBe(`${31 * i.minResolutionWidth}px`);
  });

  test('even months alternate', async () => {
    const el = await fixture(props);
    expect(resolutionBlocks(el).slice(0, 4).map((b) => b.classList.contains('even'))).toEqual([false, true, false, true]);
  });
});

describe('Year resolution', () => {
  const props = { resolution: Resolution.Year, startDateTime: '2018-06-01', endDateTime: '2026-03-31', timeZone: 'Europe/London' };

  test('one block per (partial) year, leap years have 366 days', async () => {
    const el = await fixture(props);
    const i = internals(el);
    expect(captions(resolutionBlocks(el))).toEqual(['2018', '2019', '2020', '2021', '2022', '2023', '2024', '2025', '2026']);
    expect(i.resBlockDayCounts).toEqual([214, 365, 366, 365, 365, 365, 366, 365, 90]);
  });

  test('year and month rows are hidden', async () => {
    const el = await fixture(props);
    expect(rowBlocks(el, 'year')).toHaveLength(0);
    expect(rowBlocks(el, 'month')).toHaveLength(0);
  });
});

describe('re-render on property change', () => {
  test('changing resolution rebuilds the blocks', async () => {
    const el = await fixture({ resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-06-30', timeZone: 'UTC' });
    expect(resolutionBlocks(el).length).toBeGreaterThan(3);
    el.resolution = Resolution.Month;
    await el.updateComplete;
    expect(captions(resolutionBlocks(el))).toEqual(['April', 'May', 'June']);
  });

  test('changing the range rebuilds the blocks', async () => {
    const el = await fixture({ resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-04-05', timeZone: 'UTC' });
    el.endDateTime = '2020-04-03';
    await el.updateComplete;
    expect(captions(resolutionBlocks(el))).toEqual(['1', '2', '3']);
  });
});
