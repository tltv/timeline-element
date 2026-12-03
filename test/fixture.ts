import { afterEach, expect, inject } from 'vitest';
import '../src/timeline-element';
import type { TimelineElement } from '../src/timeline-element';
import { Resolution } from '../src/model/Resolution';

export { Resolution };

export interface FixtureOptions {
  /** Width of the scroll container the timeline is placed in. */
  width?: number;
  /** Extra inline CSS for the container, e.g. custom properties inherited by the timeline. */
  containerStyle?: string;
}

/**
 * Creates a <timeline-element> inside a fixed-width, horizontally scrollable
 * container, applies the given properties before connecting it (the element
 * requires start/end dates on first update) and waits for the first render.
 */
export async function fixture(
  props: Partial<TimelineElement>,
  { width = 1000, containerStyle = '' }: FixtureOptions = {},
): Promise<TimelineElement> {
  addTestLabel();
  const container = document.createElement('div');
  container.style.cssText = containerStyle;
  container.style.width = `${width}px`;
  container.style.overflowX = 'auto';
  document.body.appendChild(container);

  const el = document.createElement('timeline-element') as TimelineElement;
  Object.assign(el, props);
  container.appendChild(el);
  await el.updateComplete;
  await slowMo();
  return el;
}

/** In `--mode visual`, shows the running test's name above the timeline. */
export function addTestLabel(): void {
  if (inject('slowMo') <= 0) {
    return;
  }
  const label = document.createElement('div');
  label.textContent = expect.getState().currentTestName ?? '';
  label.style.cssText = 'font: 13px system-ui, sans-serif; margin: 12px 0 4px; color: #333;';
  document.body.appendChild(label);
}

/** In `--mode visual`, pauses so the current state can be seen. No-op otherwise. */
export async function slowMo(): Promise<void> {
  const ms = inject('slowMo');
  if (ms > 0) {
    await new Promise((resolve) => setTimeout(resolve, ms));
  }
}

afterEach(async () => {
  await slowMo(); // keep the final state visible before it is removed
  document.body.innerHTML = '';
});

/**
 * Read access to private state for characterization tests. These fields are
 * an implementation detail; tests using them pin today's block model so the
 * planned refactoring can be done safely.
 */
export function internals(el: TimelineElement) {
  return el as unknown as {
    blocksInRange: number;
    resolutionBlockCount: number;
    firstResBlockCount: number;
    lastResBlockCount: number;
    resBlockDayCounts: number[];
    minResolutionWidth: number;
    firstDayOfRange: number;
    firstHourOfRange: number;
  };
}

export function resolutionBlocks(el: TimelineElement): HTMLElement[] {
  return Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>('#resolutionDiv > .col:not(.spacer)'));
}

export function captions(elements: HTMLElement[]): string[] {
  return elements.map((e) => e.textContent ?? '');
}

export function rowBlocks(el: TimelineElement, row: 'year' | 'month' | 'day'): HTMLElement[] {
  return Array.from(el.shadowRoot!.querySelectorAll<HTMLElement>(`.row.${row}:not(.spacer)`));
}
