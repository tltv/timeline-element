/*
 * A timeline outside its scroll container: a header above a scrolling
 * content area, found by scrollContainerId (like tltv-gantt-element). With
 * directlyInsideScrollContainer = false the timeline moves itself to follow
 * the container's horizontal scrolling.
 */
import { describe, expect, test, vi } from 'vitest';
import type { TimelineElement } from '../src/timeline-element';
import { Resolution, addTestLabel, resolutionBlocks, slowMo } from './fixture';

const props = { resolution: Resolution.Day, startDateTime: '2020-04-01', endDateTime: '2020-12-31', timeZone: 'UTC' };

interface Layout {
  timeline: TimelineElement;
  scroller: HTMLElement;
}

/**
 * A 300px wide header area with the timeline, and below it a sibling scroll
 * container (#scroller) whose content is as wide as the timeline.
 */
async function outsideLayout(directlyInsideScrollContainer?: boolean): Promise<Layout> {
  addTestLabel();
  const host = document.createElement('div');
  host.style.cssText = 'width: 300px; overflow: hidden; position: relative;';
  host.innerHTML = '<div id="scroller" style="width: 300px; height: 40px; overflow-x: auto;"><div class="content" style="height: 20px"></div></div>';
  const timeline = document.createElement('timeline-element') as TimelineElement;
  Object.assign(timeline, props, { scrollContainerId: 'scroller' });
  if (directlyInsideScrollContainer !== undefined) {
    timeline.directlyInsideScrollContainer = directlyInsideScrollContainer;
  }
  host.prepend(timeline);
  document.body.appendChild(host);
  await timeline.updateComplete;
  const scroller = host.querySelector<HTMLElement>('#scroller')!;
  (scroller.firstElementChild as HTMLElement).style.width = `${timeline.getResolutionWidth()}px`;
  expect(timeline.isTimelineOverflowingHorizontally()).toBe(true);
  await slowMo();
  return { timeline, scroller };
}

/** Left edge of the rendered day block with the given caption, in viewport px. */
function blockLeft(timeline: TimelineElement, caption: string): number | undefined {
  return resolutionBlocks(timeline)
    .find((b) => b.textContent === caption)
    ?.getBoundingClientRect().left;
}

describe('timeline outside its scroll container', () => {
  test('follows horizontal scrolling with style.left', async () => {
    const { timeline, scroller } = await outsideLayout(false);
    scroller.scrollLeft = 200;
    // The scroll handler runs in requestAnimationFrame; frames are slow in the test iframe.
    await vi.waitFor(() => expect(timeline.style.left).toBe('-200px'), { timeout: 5000 });
    expect(timeline.getBoundingClientRect().left).toBeCloseTo(scroller.getBoundingClientRect().left - 200, 0);
  });

  test('day blocks line up with the scrolled content', async () => {
    const { timeline, scroller } = await outsideLayout(false);
    scroller.scrollLeft = 200;
    const day12 = new Date('2020-04-12T00:00:00Z');
    const expected = scroller.getBoundingClientRect().left + timeline.getLeftPositionForDate(day12) - 200;
    await vi.waitFor(() => expect(blockLeft(timeline, '12')).toBeCloseTo(expected, 0), { timeout: 5000 });
  });

  test('scrolling back resets the position', async () => {
    const { timeline, scroller } = await outsideLayout(false);
    scroller.scrollLeft = 200;
    await vi.waitFor(() => expect(timeline.style.left).toBe('-200px'), { timeout: 5000 });
    scroller.scrollLeft = 0;
    await vi.waitFor(() => expect(timeline.style.left).toBe('0px'), { timeout: 5000 });
  });

  test('is not moved by default (directlyInsideScrollContainer = true)', async () => {
    const { timeline, scroller } = await outsideLayout();
    expect(timeline.directlyInsideScrollContainer).toBe(true);
    scroller.scrollLeft = 200;
    await vi.waitFor(() => expect(resolutionBlocks(timeline)[0].textContent).not.toBe('1'), { timeout: 5000 });
    expect(timeline.style.left).toBe('');
  });

  test('changing directlyInsideScrollContainer applies or removes the shift at once', async () => {
    const { timeline, scroller } = await outsideLayout(false);
    scroller.scrollLeft = 200;
    await vi.waitFor(() => expect(timeline.style.left).toBe('-200px'), { timeout: 5000 });
    timeline.directlyInsideScrollContainer = true;
    await timeline.updateComplete;
    expect(timeline.style.left).toBe('');
    timeline.directlyInsideScrollContainer = false;
    await timeline.updateComplete;
    expect(timeline.style.left).toBe('-200px');
  });
});

describe('timeline inside its scroll container', () => {
  test('is not moved when the scroll container is its parent', async () => {
    addTestLabel();
    const scroller = document.createElement('div');
    scroller.style.cssText = 'width: 300px; overflow-x: auto;';
    const timeline = document.createElement('timeline-element') as TimelineElement;
    Object.assign(timeline, props);
    timeline.directlyInsideScrollContainer = false; // ignored: no scrollContainerId, the parent scrolls
    scroller.appendChild(timeline);
    document.body.appendChild(scroller);
    await timeline.updateComplete;
    scroller.scrollLeft = 200;
    await vi.waitFor(() => expect(resolutionBlocks(timeline)[0].textContent).not.toBe('1'), { timeout: 5000 });
    expect(timeline.style.left).toBe('');
    await slowMo();
  });
});
