import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import type { TimelineElement } from '../src/timeline-element';
import { Resolution, fixture, resolutionBlocks, rowBlocks } from './fixture';

const currentIndexes = (blocks: HTMLElement[]) =>
  blocks.flatMap((b, i) => (b.classList.contains('current') ? [i] : []));

// Fake only Date: Lit schedules updates with microtasks, which must stay real.
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

describe('currentDateVisible', () => {
  const day = { resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-04-30', timeZone: 'UTC' };

  test('is off by default', async () => {
    vi.setSystemTime(new Date('2020-04-10T12:00:00Z'));
    const el = await fixture(day);
    expect(currentIndexes(resolutionBlocks(el))).toEqual([]);
  });

  test('Day: highlights today', async () => {
    vi.setSystemTime(new Date('2020-04-10T12:00:00Z'));
    const el = await fixture({ ...day, currentDateVisible: true });
    expect(currentIndexes(resolutionBlocks(el))).toEqual([9]);
  });

  test('Day: "today" is evaluated in the timeline time zone', async () => {
    // 2020-04-10 23:30 UTC is already 2020-04-11 in Helsinki.
    vi.setSystemTime(new Date('2020-04-10T23:30:00Z'));
    const el = await fixture({ ...day, timeZone: 'Europe/Helsinki', currentDateVisible: true });
    expect(currentIndexes(resolutionBlocks(el))).toEqual([10]);
  });

  test('Day: nothing is highlighted when today is outside the range', async () => {
    vi.setSystemTime(new Date('2021-01-01T12:00:00Z'));
    const el = await fixture({ ...day, currentDateVisible: true });
    expect(currentIndexes(resolutionBlocks(el))).toEqual([]);
  });

  test('Week: highlights the week containing today', async () => {
    // Weeks (Sunday start): Apr 1-4 | 5-11 | 12-18 | ...
    // Sunday Apr 12 starts a week, so an off-by-one weekday would pick the wrong block.
    vi.setSystemTime(new Date('2020-04-12T12:00:00Z'));
    const el = await fixture({ ...day, resolution: Resolution.Week, currentDateVisible: true });
    expect(currentIndexes(resolutionBlocks(el))).toEqual([2]);
  });

  test('Month: highlights the current month', async () => {
    vi.setSystemTime(new Date('2021-03-03T12:00:00Z'));
    const el = await fixture({
      resolution: Resolution.Month, startDateTime: '2020-04-15', endDateTime: '2022-11-10', timeZone: 'UTC', currentDateVisible: true,
    });
    expect(currentIndexes(resolutionBlocks(el))).toEqual([11]);
  });

  test('Year: highlights the current year', async () => {
    vi.setSystemTime(new Date('2021-03-03T12:00:00Z'));
    const el = await fixture({
      resolution: Resolution.Year, startDateTime: '2018-06-01', endDateTime: '2026-03-31', timeZone: 'UTC', currentDateVisible: true,
    });
    expect(currentIndexes(resolutionBlocks(el))).toEqual([3]);
  });

  describe('Hour', () => {
    const fallBack = {
      resolution: Resolution.Hour, startDateTime: '2020-10-25T00', endDateTime: '2020-10-25T05', timeZone: 'Europe/London', currentDateVisible: true,
    };

    test('highlights the current hour and the current day in the day row', async () => {
      vi.setSystemTime(new Date('2020-10-25T03:15:00Z')); // 03:15 GMT -> blocks 00,01(BST),01(GMT),02,03 => index 4
      const el = await fixture(fallBack);
      expect(currentIndexes(resolutionBlocks(el))).toEqual([4]);
      expect(currentIndexes(rowBlocks(el, 'day'))).toEqual([0]);
    });

    test('tells apart the repeated hour when DST ends', async () => {
      vi.setSystemTime(new Date('2020-10-25T00:30:00Z')); // 01:30 BST, first 01
      const first = await fixture(fallBack);
      expect(currentIndexes(resolutionBlocks(first))).toEqual([1]);

      vi.setSystemTime(new Date('2020-10-25T01:30:00Z')); // 01:30 GMT, second 01
      const second = await fixture(fallBack);
      expect(currentIndexes(resolutionBlocks(second))).toEqual([2]);
    });
  });

  test('refreshCurrentDate() moves the highlight without a rebuild', async () => {
    vi.setSystemTime(new Date('2020-04-10T12:00:00Z'));
    const el: TimelineElement = await fixture({ ...day, currentDateVisible: true });
    const before = resolutionBlocks(el);
    vi.setSystemTime(new Date('2020-04-11T12:00:00Z'));
    el.refreshCurrentDate();
    const after = resolutionBlocks(el);
    expect(after).toEqual(before); // same element instances
    expect(currentIndexes(after)).toEqual([10]);
  });

  test('toggling currentDateVisible off clears the highlight', async () => {
    vi.setSystemTime(new Date('2020-04-10T12:00:00Z'));
    const el = await fixture({ ...day, currentDateVisible: true });
    el.currentDateVisible = false;
    await el.updateComplete;
    expect(currentIndexes(resolutionBlocks(el))).toEqual([]);
  });
});

describe('current-date text color', () => {
  const day = { resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-04-30', timeZone: 'UTC', currentDateVisible: true };
  const hour = {
    resolution: Resolution.Hour, startDateTime: '2020-04-10T00', endDateTime: '2020-04-10T05', timeZone: 'UTC', currentDateVisible: true,
  };

  test('inherits the text color by default', async () => {
    vi.setSystemTime(new Date('2020-04-10T12:00:00Z'));
    const el = await fixture(day, { containerStyle: 'color: rgb(4, 5, 6)' });
    expect(getComputedStyle(resolutionBlocks(el)[9]).color).toBe('rgb(4, 5, 6)');
  });

  test('--timeline-col-current-color sets the text color of the highlighted resolution block', async () => {
    vi.setSystemTime(new Date('2020-04-10T12:00:00Z'));
    const el = await fixture(day, { containerStyle: 'color: rgb(4, 5, 6); --timeline-col-current-color: rgb(1, 2, 3)' });
    expect(getComputedStyle(resolutionBlocks(el)[9]).color).toBe('rgb(1, 2, 3)');
    expect(getComputedStyle(resolutionBlocks(el)[8]).color).toBe('rgb(4, 5, 6)');
  });

  test('--timeline-col-current-color sets the text color of the highlighted day in the day row', async () => {
    vi.setSystemTime(new Date('2020-04-10T03:15:00Z'));
    const el = await fixture(hour, { containerStyle: 'color: rgb(4, 5, 6); --timeline-col-current-color: rgb(1, 2, 3)' });
    expect(currentIndexes(rowBlocks(el, 'day'))).toEqual([0]);
    expect(getComputedStyle(rowBlocks(el, 'day')[0]).color).toBe('rgb(1, 2, 3)');
  });
});
