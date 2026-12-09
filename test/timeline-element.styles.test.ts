import { describe, expect, test } from 'vitest';
import { Resolution, fixture, internals, resolutionBlocks, rowBlocks } from './fixture';

const range = { startDateTime: '2020-01-01', endDateTime: '2020-12-31', timeZone: 'UTC' };

function userSelect(element: Element): string {
  const style = getComputedStyle(element) as CSSStyleDeclaration & { webkitUserSelect?: string };
  return style.userSelect || style.webkitUserSelect;
}

describe('text selection', () => {
  test('header rows and resolution blocks are not selectable', async () => {
    const el = await fixture({ ...range, resolution: Resolution.Day, endDateTime: '2020-01-31' });
    expect(userSelect(resolutionBlocks(el)[0])).toBe('none');
    expect(userSelect(rowBlocks(el, 'month')[0])).toBe('none');
    expect(userSelect(rowBlocks(el, 'year')[0])).toBe('none');
  });
});

describe('minimum block widths', () => {
  // The measured block includes its 1px right border (box-sizing: border-box),
  // so the usable width is the custom property value minus 1px.

  test.each([
    [Resolution.Week, 4],
    [Resolution.Month, 4],
    [Resolution.Year, 1],
  ])('defaults per day for resolution %i', async (resolution, perDay) => {
    const el = await fixture({ ...range, resolution });
    expect(internals(el).minResolutionWidth).toBe(perDay);
  });

  test('default day block is as wide as the text "MM"', async () => {
    const el = await fixture({ ...range, resolution: Resolution.Day });
    expect(internals(el).minResolutionWidth).toBeGreaterThan(8);
    expect(internals(el).minResolutionWidth).toBeLessThan(40);
  });

  test.each([
    ['--timeline-col-min-width: 40px', Resolution.Day, 40, 1],
    ['--timeline-col-min-width: 40px', Resolution.Hour, 40, 1],
    ['--timeline-col-week-min-width: 70px', Resolution.Week, 70, 7],
    ['--timeline-col-month-min-width: 150px', Resolution.Month, 150, 30],
    ['--timeline-col-year-min-width: 730px', Resolution.Year, 730, 365],
  ])('%s sets the minimum width for resolution %i', async (containerStyle, resolution, blockWidth, days) => {
    const props = resolution === Resolution.Hour
      ? { ...range, resolution, startDateTime: '2020-01-01T00', endDateTime: '2020-01-02T23' }
      : { ...range, resolution };
    const el = await fixture(props, { containerStyle });
    expect(internals(el).minResolutionWidth * days).toBeCloseTo(blockWidth - 1, 1);
  });

  test('a property for another resolution has no effect', async () => {
    const el = await fixture({ ...range, resolution: Resolution.Week }, { containerStyle: '--timeline-col-min-width: 40px' });
    expect(internals(el).minResolutionWidth).toBe(4);
  });

  test('a minimum smaller than the default per-day width keeps the default', async () => {
    const el = await fixture({ ...range, resolution: Resolution.Week }, { containerStyle: '--timeline-col-week-min-width: 14px' });
    expect(internals(el).minResolutionWidth).toBe(4);
  });

  test('wider minimum widths make the timeline overflow and scroll', async () => {
    const el = await fixture({ ...range, resolution: Resolution.Month }, { containerStyle: '--timeline-col-month-min-width: 301px' });
    // 300px per 30 days -> 10px per day * 366 days
    expect(el.isTimelineOverflowingHorizontally()).toBe(true);
    expect(el.getResolutionWidth()).toBeCloseTo(3660, 0);
  });
});

describe('border color', () => {
  test('defaults to #A9A9A9', async () => {
    const el = await fixture({ ...range, resolution: Resolution.Day, endDateTime: '2020-01-31' });
    expect(getComputedStyle(resolutionBlocks(el)[0]).borderRightColor).toBe('rgb(169, 169, 169)');
    expect(getComputedStyle(rowBlocks(el, 'month')[0]).borderRightColor).toBe('rgb(169, 169, 169)');
  });

  test('--timeline-border-color sets the color of header row and resolution block borders', async () => {
    const el = await fixture({ ...range, resolution: Resolution.Day, endDateTime: '2020-01-31' },
      { containerStyle: '--timeline-border-color: rgb(1, 2, 3)' });
    expect(getComputedStyle(resolutionBlocks(el)[0]).borderRightColor).toBe('rgb(1, 2, 3)');
    expect(getComputedStyle(rowBlocks(el, 'month')[0]).borderRightColor).toBe('rgb(1, 2, 3)');
    expect(getComputedStyle(rowBlocks(el, 'year')[0]).borderRightColor).toBe('rgb(1, 2, 3)');
  });
});
