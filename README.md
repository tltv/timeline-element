# timeline-element

`<timeline-element>` is a scalable, time zone aware timeline header web
component built with [Lit](https://lit.dev). It renders a date range as rows of
year, month and day blocks above a resolution row of hours, days, weeks, months
or years, and provides an API for converting between dates and horizontal
positions. That makes it a foundation for scheduling views such as Gantt charts
([tltv-gantt-element](https://github.com/tltv/gantt-element) is built on it).

## Features

- **Five resolutions:** `Hour`, `Day`, `Week`, `Month` and `Year`.
- **Time zone aware:** dates, weekdays, week numbers and the current-date highlight
  are calculated in the configured IANA time zone, independent of the browser's
  own zone. Daylight saving time switches (23 and 25 hour days, repeated or
  skipped hours) are handled correctly.
- **Scales to fit:** the timeline stretches to fill its container, and switches
  to minimum-width blocks with horizontal scrolling when the range doesn't fit.
  Only the visible blocks are rendered while scrolling.
- **Positioning API:** convert dates to pixel or percentage positions and widths,
  and pixel positions back to dates, for placing content on the timeline.
- **Current date highlight**, weekend highlighting, 12/24 hour clock and a
  configurable first day of the week.
- **Themeable** with CSS custom properties.
- **No runtime dependencies besides Lit** (2.8+ or 3); date and time zone
  handling uses the native `Intl` API.

## Installation

```sh
npm install tltv-timeline-element lit
```

[Lit](https://lit.dev) is a peer dependency: Lit 2.8+ and Lit 3 are supported, so
the timeline shares the Lit version of your application instead of bundling its
own copy.

## Usage

```js
import 'tltv-timeline-element'; // registers <timeline-element>
```

```html
<timeline-element
    resolution="Day"
    startdatetime="2020-04-01"
    enddatetime="2020-06-30"
    timezone="Europe/Helsinki"
    currentdatevisible>
</timeline-element>
```

The package is published as ES modules with TypeScript declarations. Individual
modules such as `tltv-timeline-element/dist/src/model/Resolution.js` can also be
imported directly.

### Attributes

| Attribute | Property | Description |
| --- | --- | --- |
| `resolution` | `resolution` | `Hour`, `Day` (default), `Week`, `Month` or `Year`. |
| `startdatetime` | `startDateTime` | Inclusive start, e.g. `2020-04-01`, or `2020-04-01T08` for `Hour`. |
| `enddatetime` | `endDateTime` | Inclusive end, same format as the start. |
| `timezone` | `timeZone` | IANA time zone. Default `Europe/London`. |
| `locale` | `locale` | Locale for time formatting. Default `en-US`. |
| `firstdayofweek` | `firstDayOfWeek` | First day of the week, `1` (Sunday, default) to `7` (Saturday). |
| `twelvehourclock` | `twelveHourClock` | Show hours in 12 hour format. |
| `currentdatevisible` | `currentDateVisible` | Highlight the current hour, day, week, month or year. |
| `scrollcontainerid` | `scrollContainerId` | Id of the element whose horizontal scrolling the timeline follows. Defaults to the parent element. |
| | `directlyInsideScrollContainer` | `true` (default) when the timeline is inside its scroll container. Set to `false` when it is outside, e.g. a header above the scrolling content (`scrollContainerId`): the timeline then moves itself to follow horizontal scrolling. |
| `yearrowvisible`, `monthrowvisible` | `yearRowVisible`, `monthRowVisible` | Show the year and month header rows (default). Hide with `yearrowvisible="false"` / `monthrowvisible="false"`. |
| | `monthNames` | Custom month names, January first. |
| `debug` | `debug` | Log diagnostic messages to the browser console. |

### API

The methods and read-only properties below, together with the attributes
above, are the public API. Other members of `TimelineElement` are internal.
The modules under `dist/src/model/` and `dist/src/util/` (e.g. `Resolution`,
`ILocaleDataProvider`, `elementUtil`, `zonedTime`) can also be used directly.

Positioning:

| Method | Returns |
| --- | --- |
| `getLeftPositionForDate(date)` | Left offset of a date in pixels. |
| `getLeftPositionForDateRange(date, rangeWidth, rangeStart, rangeEnd)` | Left offset in pixels within a nested date range of the given width. |
| `getLeftPositionPercentageForDate(date, contentWidth)` | Left offset as a percentage number, relative to a content area of the given width. |
| `getLeftPositionPercentageStringForDate(date, contentWidth)` | The same as a CSS percentage string, e.g. `"12.5%"`. |
| `getLeftPositionPercentageStringForDateRange(date, rangeWidth, rangeStart, rangeEnd)` | Left offset as a CSS percentage within a nested date range. |
| `getWidthPercentageStringForDateInterval(interval)` | Width of a time interval (ms) as a CSS percentage of the timeline. |
| `getWidthPercentageStringForDateIntervalForRange(interval, range)` | Width of an interval as a CSS percentage of another range (ms). |
| `getDateForLeftPosition(left)` | Date at a pixel offset, e.g. for click and drag handling. |
| `getDateForLeftPositionNoticeDST(left, noticeDST)` | The same, choosing whether DST changes in the range are taken into account (`getDateForLeftPosition` does so for Hour resolution). |
| `convertRelativeLeftPosition(left, contentWidth)` | Converts a left offset relative to a content area of the given width to timeline pixels. |

Layout and state:

| Member | Description |
| --- | --- |
| `updateWidths()` | Re-calculates widths and re-renders the visible blocks, e.g. after the parent element was resized. Synchronous. |
| `getResolutionWidth()` | Current width of the timeline in pixels. |
| `calculateTimelineWidth()` | Width of the rendered resolution blocks in pixels. |
| `getFirstResolutionElementWidth()` | Width of the first resolution block in pixels (may be a partial week or month). |
| `isTimelineOverflowingHorizontally()` | Whether the timeline is wider than its parent and scrolls. |
| `setScrollLeft(left)` | Sets the horizontal scroll position (normally followed automatically from the scroll container). |
| `refreshCurrentDate()` | Moves the current-date highlight without rebuilding the timeline. |
| `internalInclusiveStartDateTime`, `internalInclusiveEndDateTime` | First and last instant of the timeline (read only). |
| `resolutionDiv` | The resolution row element; its children are the rendered blocks (read only). |

## Development

```sh
npm install
npm start        # Vite dev server with the demo page (index.html)
npm run build    # compile to dist/src (ES modules + type declarations) and generate custom-elements.json
npm run watch    # recompile on change
npm run lint     # ESLint (TypeScript, Lit and web component rules)
npm run perf     # rendering benchmarks (Chromium; PERF_BROWSER=firefox or webkit for others)
```

`dist/` and `custom-elements.json` are build output and are not committed;
`npm pack` and `npm publish` build them automatically (`prepack`).

The [Custom Elements Manifest](https://custom-elements-manifest.open-wc.org/)
(`custom-elements.json`) describes the element's attributes, properties,
methods and CSS custom properties for IDEs and documentation tools.

## Continuous integration

The CI workflow (`.github/workflows/ci.yml`) runs lint, build and the tests on
every pull request.

## Testing

Tests run with [Vitest](https://vitest.dev) browser mode in real browsers (the
timeline measures layout, which jsdom can't do).

```sh
npm run test:install-browsers   # once: downloads Chromium, Firefox and WebKit
npm test                        # full matrix
npm run test:quick              # Chromium in one time zone
npm run test:watch              # watch mode
npm run test:visual             # visible browser, pauses 1s after each render
npm run test:typecheck          # type-check tests
```

Every test runs in Chromium under several *browser* time zones (UTC,
Europe/Helsinki, America/New_York, Australia/Sydney, Asia/Kolkata), and once in
Firefox and WebKit, because parts of the date logic depend on the browser's
time zone. See `vitest.config.mts`. Tests marked `test.fails` document known
bugs; they start failing (and must be flipped) once the bug is fixed.

## Resolutions

The `resolution` attribute accepts `Hour`, `Day`, `Week`, `Month` and `Year`.

- `Hour` uses `startdatetime`/`enddatetime` with hour accuracy (e.g. `2020-04-01T08`).
  Other resolutions use day accuracy (e.g. `2020-04-01`).
- `Month` and `Year` resolution blocks have variable widths based on the number
  of days in each month or year. The first and last block may be partial when
  the range doesn't start or end on a month (year) boundary.
- With `Month` resolution the month header row is not shown, and with `Year`
  resolution the year header row is not shown, as the resolution row already
  shows the same information.
- Minimum block widths can be set with the `--timeline-col-min-width` (day and
  hour), `--timeline-col-week-min-width` (one week),
  `--timeline-col-month-min-width` (a 30 day month) and
  `--timeline-col-year-min-width` (a 365 day year) CSS custom properties. The
  width includes the block's 1px border. Defaults: the width of the text "MM"
  for days and hours, 4px per day for weeks and months, and 1px per day for
  years. Minimum widths are measured when the resolution is set.

## Styling

The timeline styles live in the element's shadow DOM. Colors and sizes can be
customized with the following CSS custom properties (defaults in parentheses):

| Property | Description |
| --- | --- |
| `--timeline-row-background` (`#d0d0d0`) | Background of header rows (year, month, day). |
| `--timeline-row-even-background` (`#ddd`) | Background of every even month and day block in the header. |
| `--timeline-row-height` (`15px`) | Height of a header row. |
| `--timeline-row-font-size` (`10px`) | Font size of a header row. |
| `--timeline-col-background-color` (`#ddd`) | Background of resolution blocks. |
| `--timeline-col-even-background-color` (`#ccc`) | Background of even resolution blocks. |
| `--timeline-col-weekend` (`#ccc`) | Background of weekend resolution blocks. |
| `--timeline-col-font-size` (`10px`) | Font size of resolution blocks. |
| `--timeline-col-current` (`#ffe082`) | Background of the current-date highlight. |
| `--timeline-col-current-color` (`inherit`) | Text color of the current-date highlight. |
| `--timeline-border-color` (`#A9A9A9`) | Color of the borders between header row blocks and resolution blocks. |
| `--timeline-col-min-width` | Minimum width of a day or hour block. |
| `--timeline-col-week-min-width` | Minimum width of a week block. |
| `--timeline-col-month-min-width` | Minimum width of a 30 day month block. |
| `--timeline-col-year-min-width` | Minimum width of a 365 day year block. |

## Background

The component originates from the timeline widget of the Gantt add-on for
Vaadin Framework 8 (GWT), rewritten as a standalone web component.

## License

[MIT](LICENSE)