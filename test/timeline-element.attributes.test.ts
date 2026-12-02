import { describe, expect, test } from 'vitest';
import type { TimelineElement } from '../src/timeline-element';
import { Resolution, addTestLabel, captions, resolutionBlocks, rowBlocks, slowMo } from './fixture';

async function fromHtml(markup: string, width = 1000): Promise<TimelineElement> {
  addTestLabel();
  const container = document.createElement('div');
  container.style.width = `${width}px`;
  container.innerHTML = markup;
  document.body.appendChild(container);
  const el = container.querySelector('timeline-element') as TimelineElement;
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

  test('custom monthNames are used for captions', async () => {
    const el = await fromHtml(markup);
    el.monthNames = ['tammi', 'helmi', 'maalis', 'huhti', 'touko', 'kesä', 'heinä', 'elo', 'syys', 'loka', 'marras', 'joulu'];
    await el.updateComplete;
    expect(captions(rowBlocks(el, 'month'))).toEqual(['huhti', 'touko']);
  });
});
