import { describe, expect, test, vi } from 'vitest';
import type { TimelineElement } from '../src/timeline-element';
import { Resolution, addTestLabel, captions, internals, resolutionBlocks, rowBlocks, slowMo } from './fixture';

async function fromHtml(markup: string, width = 1000): Promise<TimelineElement> {
  addTestLabel();
  const container = document.createElement('div');
  container.style.width = `${width}px`;
  container.innerHTML = markup;
  document.body.appendChild(container);
  const el = container.querySelector('timeline-element'); // typed via HTMLElementTagNameMap
  await el.updateComplete;
  await slowMo();
  return el;
}

describe('registration', () => {
  test('defines the custom element', () => {
    expect(customElements.get('timeline-element')).toBeDefined();
  });
});

describe('attributes', () => {
  test('resolution attribute is parsed from the enum name and reflected', async () => {
    const el = await fromHtml('<timeline-element resolution="Week" startdatetime="2020-04-01" enddatetime="2020-04-30" timezone="UTC"></timeline-element>');
    expect(el.resolution).toBe(Resolution.Week);
    el.resolution = Resolution.Month;
    await el.updateComplete;
    expect(el.getAttribute('resolution')).toBe('Month');
  });

  test('date attributes are truncated to hour accuracy', async () => {
    const el = await fromHtml('<timeline-element resolution="Hour" startdatetime="2020-04-01T08:30:00" enddatetime="2020-04-01T10:59:59" timezone="UTC"></timeline-element>');
    expect(el.startDateTime).toBe('2020-04-01T08');
    expect(el.endDateTime).toBe('2020-04-01T10');
    expect(captions(resolutionBlocks(el))).toEqual(['08', '09', '10']);
  });

  test('day-accuracy date attributes are kept as is', async () => {
    const el = await fromHtml('<timeline-element resolution="Day" startdatetime="2020-04-01" enddatetime="2020-04-03" timezone="UTC"></timeline-element>');
    expect(el.startDateTime).toBe('2020-04-01');
    expect(captions(resolutionBlocks(el))).toEqual(['1', '2', '3']);
  });

  test('defaults', async () => {
    const el = await fromHtml('<timeline-element startdatetime="2020-04-01" enddatetime="2020-04-03"></timeline-element>');
    expect(el.resolution).toBe(Resolution.Day);
    expect(el.timeZone).toBe('Europe/London');
    expect(el.locale).toBe('en-US');
    expect(el.firstDayOfWeek).toBe(1);
    expect(el.twelveHourClock).toBe(false);
    expect(el.currentDateVisible).toBe(false);
  });

  test('boolean attributes', async () => {
    const el = await fromHtml('<timeline-element resolution="Hour" startdatetime="2020-04-01T11" enddatetime="2020-04-01T12" timezone="UTC" twelvehourclock currentdatevisible></timeline-element>');
    expect(el.twelveHourClock).toBe(true);
    expect(el.currentDateVisible).toBe(true);
  });

  test('firstdayofweek attribute is a number', async () => {
    // Monday-start weeks: Apr 1-5 | 6-12 | 13-19 | 20-26 | 27-30
    const el = await fromHtml('<timeline-element resolution="Week" startdatetime="2020-04-01" enddatetime="2020-04-30" timezone="UTC" firstdayofweek="2"></timeline-element>');
    expect(el.firstDayOfWeek).toBe(2);
    expect(internals(el).firstResBlockCount).toBe(5);
    expect(internals(el).lastResBlockCount).toBe(4);
    expect(el.getAttribute('firstdayofweek')).toBe('2');
  });
});

describe('debug logging', () => {
  const markup = '<timeline-element resolution="Day" startdatetime="2020-04-01" enddatetime="2020-04-10" timezone="UTC"></timeline-element>';

  test('is off by default', async () => {
    const log = vi.spyOn(console, 'log');
    try {
      const el = await fromHtml(markup);
      el.getDateForLeftPosition(10);
      expect(el.debug).toBe(false);
      expect(log).not.toHaveBeenCalled();
    } finally {
      log.mockRestore();
    }
  });

  test('debug attribute turns diagnostic logging on', async () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    try {
      const el = await fromHtml(markup.replace('<timeline-element', '<timeline-element debug'));
      expect(el.debug).toBe(true);
      expect(log).toHaveBeenCalledWith(expect.stringContaining('TimelineElement'));
    } finally {
      log.mockRestore();
    }
  });
});

describe('header row visibility', () => {
  const markup = '<timeline-element resolution="Day" startdatetime="2020-04-01" enddatetime="2020-05-31" timezone="UTC"></timeline-element>';

  test('yearRowVisible=false hides the year row', async () => {
    const el = await fromHtml(markup);
    el.yearRowVisible = false;
    await el.updateComplete;
    expect(rowBlocks(el, 'year')).toHaveLength(0);
    expect(rowBlocks(el, 'month')).toHaveLength(2);
  });

  test('monthRowVisible=false hides the month row', async () => {
    const el = await fromHtml(markup);
    el.monthRowVisible = false;
    await el.updateComplete;
    expect(rowBlocks(el, 'month')).toHaveLength(0);
    expect(rowBlocks(el, 'year')).toHaveLength(1);
  });

  test.each([
    ['yearrowvisible="false"', 0, 2],
    ['monthrowvisible="false"', 1, 0],
    ['yearrowvisible="false" monthrowvisible="false"', 0, 0],
    ['yearrowvisible="true" monthrowvisible="true"', 1, 2],
    ['yearrowvisible monthrowvisible', 1, 2], // present without a value: visible
  ])('attributes %s', async (attributes, years, months) => {
    const el = await fromHtml(markup.replace('<timeline-element', `<timeline-element ${attributes}`));
    expect(rowBlocks(el, 'year')).toHaveLength(years);
    expect(rowBlocks(el, 'month')).toHaveLength(months);
  });

  test('removing the attribute shows the row again', async () => {
    const el = await fromHtml(markup.replace('<timeline-element', '<timeline-element monthrowvisible="false"'));
    expect(el.monthRowVisible).toBe(false);
    el.removeAttribute('monthrowvisible');
    await el.updateComplete;
    expect(el.monthRowVisible).toBe(true);
    expect(rowBlocks(el, 'month')).toHaveLength(2);
  });

  test('custom monthNames are used for captions', async () => {
    const el = await fromHtml(markup);
    el.monthNames = ['tammi', 'helmi', 'maalis', 'huhti', 'touko', 'kesä', 'heinä', 'elo', 'syys', 'loka', 'marras', 'joulu'];
    await el.updateComplete;
    expect(captions(rowBlocks(el, 'month'))).toEqual(['huhti', 'touko']);
  });
});
