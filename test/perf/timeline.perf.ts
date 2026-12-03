/*
 * Rendering benchmarks. Not part of `npm test`; run with `npm run perf`.
 *
 * Each measurement forces layout afterwards, so DOM and style costs are
 * included. Results are medians of several runs after warm-up, printed as
 * "PERF <scenario> | <operation> | <median ms>" lines.
 */
import { afterEach, describe, test } from 'vitest';
import '../../src/timeline-element';
import type { TimelineElement } from '../../src/timeline-element';
import { Resolution } from '../../src/model/Resolution';

interface Scenario {
  name: string;
  props: Partial<TimelineElement>;
  width?: number;
}

const SCENARIOS: Scenario[] = [
  { name: 'Day 60 days (fits)', props: { resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-05-30' }, width: 1600 },
  { name: 'Day 2 years', props: { resolution: Resolution.Day, startDateTime: '2020-01-01', endDateTime: '2021-12-31' } },
  { name: 'Day 10 years', props: { resolution: Resolution.Day, startDateTime: '2015-01-01', endDateTime: '2024-12-31' } },
  { name: 'Hour 7 days', props: { resolution: Resolution.Hour, startDateTime: '2020-03-26T00', endDateTime: '2020-04-01T23' } },
  { name: 'Hour 1 year', props: { resolution: Resolution.Hour, startDateTime: '2020-01-01T00', endDateTime: '2020-12-31T23' } },
  { name: 'Week 5 years', props: { resolution: Resolution.Week, startDateTime: '2020-01-01', endDateTime: '2024-12-31' } },
  { name: 'Month 30 years', props: { resolution: Resolution.Month, startDateTime: '2000-01-15', endDateTime: '2029-12-31' } },
  { name: 'Year 100 years', props: { resolution: Resolution.Year, startDateTime: '1950-01-01', endDateTime: '2049-12-31' } },
];

const WARMUP = 2;
const RUNS = 9;

function flushLayout() {
  void document.body.offsetHeight;
}

function median(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

function report(scenario: string, operation: string, times: number[]) {
  console.log(`PERF ${scenario} | ${operation} | ${median(times).toFixed(2)}`);
}

async function mount(scenario: Scenario): Promise<TimelineElement> {
  const container = document.createElement('div');
  container.style.width = `${scenario.width ?? 1000}px`;
  container.style.overflowX = 'auto';
  document.body.appendChild(container);
  const el = document.createElement('timeline-element');
  Object.assign(el, { timeZone: 'Europe/Helsinki', ...scenario.props });
  container.appendChild(el);
  await el.updateComplete;
  flushLayout();
  return el;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe.each(SCENARIOS)('$name', (scenario) => {
  test('initial render', async () => {
    const times: number[] = [];
    for (let i = 0; i < WARMUP + RUNS; i++) {
      document.body.innerHTML = '';
      const t0 = performance.now();
      await mount(scenario);
      const t = performance.now() - t0;
      if (i >= WARMUP) times.push(t);
    }
    report(scenario.name, 'initial render', times);
  });

  test('re-render after range change', async () => {
    const el = await mount(scenario);
    const times: number[] = [];
    const base = el.endDateTime;
    for (let i = 0; i < WARMUP + RUNS; i++) {
      // Alternate between two end dates so every run is a real change.
      el.endDateTime = i % 2 === 0 ? `${base.substring(0, 8)}2${base.substring(9)}` : base;
      const t0 = performance.now();
      await el.updateComplete;
      flushLayout();
      const t = performance.now() - t0;
      if (i >= WARMUP) times.push(t);
    }
    report(scenario.name, 're-render', times);
  });

  test('scroll refill', async () => {
    const el = await mount(scenario);
    if (!el.isTimelineOverflowingHorizontally()) {
      return;
    }
    const internal = el as unknown as { positionLeft: number; fillVisibleTimeline(): void };
    const maxLeft = el.getResolutionWidth() - 1000;
    const times: number[] = [];
    const steps = 40;
    for (let i = 0; i < WARMUP + steps; i++) {
      internal.positionLeft = Math.floor((maxLeft * (i % steps)) / steps) + 7;
      const t0 = performance.now();
      internal.fillVisibleTimeline();
      flushLayout();
      const t = performance.now() - t0;
      if (i >= WARMUP) times.push(t);
    }
    report(scenario.name, 'scroll refill', times);
  });

  test('updateWidths', async () => {
    const el = await mount(scenario);
    const times: number[] = [];
    for (let i = 0; i < WARMUP + RUNS; i++) {
      const t0 = performance.now();
      el.updateWidths();
      flushLayout();
      const t = performance.now() - t0;
      if (i >= WARMUP) times.push(t);
    }
    report(scenario.name, 'updateWidths', times);
  });
});
