import { describe, expect, test, vi } from 'vitest';
import { Resolution, fixture, internals, resolutionBlocks } from './fixture';

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;

describe('timeline that fits its container (percentage widths)', () => {
  const props = { resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-04-30', timeZone: 'UTC' };

  test('scales up to the container width', async () => {
    const el = await fixture(props, { width: 1000 });
    expect(el.isTimelineOverflowingHorizontally()).toBe(false);
    expect(el.getResolutionWidth()).toBeCloseTo(1000, 0);
    // all blocks are created
    expect(resolutionBlocks(el)).toHaveLength(30);
  });

  test('min-width is blocks * minimum block width', async () => {
    const el = await fixture(props);
    const i = internals(el);
    expect(i.minResolutionWidth).toBeGreaterThan(0);
    expect(el.style.minWidth).toBe(`${30 * i.minResolutionWidth}px`);
  });

  test('left position maps start to 0 and end to full width', async () => {
    const el = await fixture(props);
    const width = el.getResolutionWidth();
    expect(el.getLeftPositionForDate(el.internalInclusiveStartDateTime)).toBe(0);
    expect(el.getLeftPositionForDate(el.internalInclusiveEndDateTime)).toBeCloseTo(width, 3);
    expect(el.getLeftPositionForDate(new Date('2020-04-16T00:00:00Z'))).toBeCloseTo(width / 2, 0);
  });

  test('getDateForLeftPosition is the inverse of getLeftPositionForDate', async () => {
    const el = await fixture(props);
    for (const iso of ['2020-04-01T00:00:00Z', '2020-04-10T06:00:00Z', '2020-04-29T18:30:00Z']) {
      const date = new Date(iso);
      const back = el.getDateForLeftPosition(el.getLeftPositionForDate(date));
      expect(Math.abs(back.getTime() - date.getTime())).toBeLessThan(MINUTE);
    }
  });

  test('round trip across a DST switch stays within one hour', async () => {
    const el = await fixture({ ...props, startDateTime: '2020-03-20', endDateTime: '2020-04-10', timeZone: 'Europe/London' });
    const date = new Date('2020-04-05T12:00:00Z');
    const back = el.getDateForLeftPosition(el.getLeftPositionForDate(date));
    expect(Math.abs(back.getTime() - date.getTime())).toBeLessThanOrEqual(HOUR);
  });

  test('percentage string for an interval', async () => {
    const el = await fixture(props);
    const range = el.internalInclusiveEndDateTime.getTime() + 1 - el.internalInclusiveStartDateTime.getTime();
    expect(el.getWidthPercentageStringForDateInterval(range / 4)).toBe('25%');
  });

  test('getLeftPositionForDateRange returns 0 for an empty range', async () => {
    const el = await fixture(props);
    const d = new Date('2020-04-01T00:00:00Z');
    expect(el.getLeftPositionForDateRange(d, 500, d, d)).toBe(0);
  });
});

describe('timeline that overflows its container (virtualized blocks)', () => {
  const props = { resolution: Resolution.Day, startDateTime: '2020-01-01', endDateTime: '2020-12-31', timeZone: 'UTC' };

  test('creates only the blocks that fit the viewport', async () => {
    const el = await fixture(props, { width: 300 });
    const i = internals(el);
    expect(el.isTimelineOverflowingHorizontally()).toBe(true);
    expect(i.blocksInRange).toBe(366);
    expect(el.getResolutionWidth()).toBe(366 * i.minResolutionWidth);
    expect(resolutionBlocks(el)).toHaveLength(Math.floor(300 / i.minResolutionWidth) + 2);
    expect(resolutionBlocks(el)[0].textContent).toBe('1');
  });

  test('setScrollLeft() refills the visible blocks from the new position', async () => {
    const el = await fixture(props, { width: 300 });
    const i = internals(el);
    // Start of the 101st day (2020-04-10).
    el.setScrollLeft(100 * i.minResolutionWidth);
    await vi.waitFor(() => {
      expect(resolutionBlocks(el)[0].textContent).toBe('10');
    });
    expect(el.style.getPropertyValue('--timeline-col-left')).toBe(`${100 * i.minResolutionWidth}px`);
  });

  test('setScrollLeft() in the middle of a block aligns to the block start', async () => {
    const el = await fixture(props, { width: 300 });
    const i = internals(el);
    el.setScrollLeft(100 * i.minResolutionWidth + Math.floor(i.minResolutionWidth / 2));
    await vi.waitFor(() => {
      expect(resolutionBlocks(el)[0].textContent).toBe('10');
    });
    expect(el.style.getPropertyValue('--timeline-col-left')).toBe(`${100 * i.minResolutionWidth}px`);
  });

  test('rapid setScrollLeft() calls are throttled into one refill at the latest position', async () => {
    const el = await fixture(props, { width: 300 });
    const i = internals(el);
    const fill = vi.spyOn(el as unknown as { fillVisibleTimeline(): void }, 'fillVisibleTimeline');
    for (let day = 1; day <= 100; day++) {
      el.setScrollLeft(day * i.minResolutionWidth);
    }
    await vi.waitFor(() => {
      expect(resolutionBlocks(el)[0].textContent).toBe('10'); // day 101 = 2020-04-10
    });
    expect(fill).toHaveBeenCalledTimes(1);
    fill.mockRestore();
  });

  test('scrolling the parent container is wired to setScrollLeft()', async () => {
    const el = await fixture(props, { width: 300 });
    const i = internals(el);
    el.parentElement!.scrollLeft = 100 * i.minResolutionWidth;
    // The handler runs in requestAnimationFrame; frames are slow in the test iframe.
    await vi.waitFor(() => {
      expect(resolutionBlocks(el)[0].textContent).toBe('10');
    }, { timeout: 5000 });
  });
});
