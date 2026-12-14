# Changelog

All notable changes to `tltv-timeline-element` are documented here. The format
is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and the
project follows [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.1.5] - 2026-12-14

### Fixed

- Week numbers in week resolution were one week too low when weeks start on Sunday.

## [1.1.4] - 2026-12-10

### Added

- `--timeline-col-current-color` CSS custom property.

### Fixed

- Week resolution: the `even` style no longer moves to other weeks while scrolling horizontally.
- Week resolution: the last week is no longer cut short, leaving empty space after it, when scrolling horizontally.

## [1.1.3] - 2026-12-09

### Added

- `--timeline-border-color` CSS custom property.

## [1.1.2] - 2026-12-04

### Added

- `directlyInsideScrollContainer` property.

### Fixed

- A timeline outside its scroll container (e.g. in tltv-gantt-element) did not
  follow horizontal scrolling.

## [1.1.1] - 2026-12-04

### Fixed

- `getDateForLeftPosition()` returned dates 1 ms early.

## [1.1.0] - 2026-12-03

### Performance

- Rendering is much faster, especially for long ranges: first render and
  re-render are 58–99% faster, scrolling and `updateWidths()` 54–97% faster
  (Chromium, Firefox and WebKit). For example, a 100 year range in Year
  resolution renders in about 7 ms instead of 450 ms, and a one year range in
  Hour resolution in about 11 ms instead of 160 ms.
- Header and resolution rows are now built from a calendar data model and
  rendered with Lit templates. Repeated scroll events are combined into one
  refill.

### Changed

- **The public API is now explicit.** Only the documented attributes and the
  members listed in the README's API section are public. All other members of
  `TimelineElement` are private (Lit lifecycle hooks are protected). Newly
  marked public: `updateWidths()`, `getFirstResolutionElementWidth()` and
  `isTimelineOverflowingHorizontally()`.
- `minWidth`, `normalStartDate`, `normalEndDate`, `lastDayOfWeek`,
  `firstDayOfRange` and `firstHourOfRange` are internal state: private, no
  longer reactive properties, and no longer listed as attributes.
- Resolution blocks outside the visible area are rendered empty instead of
  keeping captions from an earlier scroll position.

### Removed

- Undocumented internal methods of `TimelineElement`, among them
  `isAlwaysCalculatePixelWidths()`, `createCalcCssValue()`,
  `create*ResolutionBlock()`, `updateSpacerBlocks()`, `isCurrentDay()`,
  `formatWeekCaption()` and the old block filling helpers. The modes they
  belonged to (IE `calc()` widths, pixel width spacers, per-block positioning)
  could not be enabled.
- Internal modules `dist/src/model/blockRowData.js`,
  `dist/src/model/IResolutionBlockRegisterer.js` and
  `dist/src/model/IResolutionBlockFiller.js`.

### Upgrading from 1.0.x

No changes are needed when using the documented attributes and API (such as
[tltv-gantt-element](https://github.com/tltv/gantt-element)). Code that called
undocumented `TimelineElement` methods or read its internal fields must switch
to the public API.

## [1.0.26] - 2026-12-03

### Changed

- **`lit` is now a peer dependency** (`^2.8.0 || ^3.0.0`). The timeline uses
  the Lit version of the application instead of bundling its own copy.
  npm 7 and later install it automatically if it is missing.
- Diagnostic console logging is off by default; enable it with the new `debug`
  attribute. Configuration errors (unsupported resolution, missing locale data
  provider) are reported with `console.warn`.

### Added

- CSS custom properties for minimum block widths: `--timeline-col-min-width`
  (day and hour), `--timeline-col-week-min-width`,
  `--timeline-col-month-min-width` and `--timeline-col-year-min-width`.
- `debug` attribute and property.
- TypeScript: `document.querySelector('timeline-element')` returns a
  `TimelineElement` (`HTMLElementTagNameMap`).

### Fixed

- `monthrowvisible="false"` and `yearrowvisible="false"` did not hide the rows.
- `firstdayofweek` set as an attribute was a string, which broke week
  boundaries.
- `user-select: none` was never applied to header rows and resolution blocks.

## [1.0.25] - 2026-12-02

### Changed

- **Daylight saving time semantics of `ILocaleDataProvider` corrected.**
  `getDaylightAdjustment()` and `isDaylightTime()` returned inverted values
  (DST in winter, none in summer). They now return the DST amount during DST,
  and `toNormalDate()` in `dateTimeUtil` adds it instead of subtracting it.
  Custom `ILocaleDataProvider` implementations must follow the corrected
  semantics.
- **Package is ES modules only** (`"type": "module"`) with an `exports` map.
  `main`, `module` and `types` point to `dist/src/timeline-element.js`, and
  deep imports from `dist/src/*` keep working. The published package contains
  only the build output, sources, README and license.
- Date and time zone handling uses the native `Intl` API (new
  `dist/src/util/zonedTime.js`) instead of `date-fns` and `date-fns-tz`, which
  are no longer dependencies.
- `DefaultLocaleDataProvider.formatDate()` supports a documented subset of
  pattern tokens and throws for unsupported ones.
- Removed `getDSTAdjustedDate()` from `dateTimeUtil` and the underscore-prefixed
  internals of `DefaultLocaleDataProvider`; added `getStandardOffset(year)`.

### Added

- Custom Elements Manifest (`custom-elements.json`, referenced by the
  `customElements` field) for IDEs and documentation tools.

### Fixed

- Weekend highlighting, week boundaries and week numbers used the browser's
  time zone instead of the `timezone` attribute.
- Start and end hours that a DST switch repeats or skips, days without a
  midnight (e.g. America/Santiago) and dates a time zone skipped (e.g. Samoa,
  2011-12-30) are handled correctly.
- `firstHourOfRange` was not recalculated when the start changed.
- Percentage positioning methods returned `"NaN%"` when the timeline, a parent
  element or a parent range had zero width or length; they return `"0%"`.
- Midnight could be shown as `24` instead of `00` in 24 hour format.

### Development

- Real browser tests with Vitest and Playwright under several time zones, plus
  Firefox and WebKit; Vite dev server and `tsc` build instead of Webpack;
  ESLint; CI for pull requests. `dist/` is no longer committed.

## Earlier versions

Changes before 1.0.25 are not listed here; see the
[commit history](https://github.com/tltv/timeline-element/commits/master).

[Unreleased]: https://github.com/tltv/timeline-element/compare/v1.1.5...HEAD
[1.1.5]: https://github.com/tltv/timeline-element/compare/v1.1.4...v1.1.5
[1.1.4]: https://github.com/tltv/timeline-element/compare/v1.1.3...v1.1.4
[1.1.3]: https://github.com/tltv/timeline-element/compare/v1.1.2...v1.1.3
[1.1.2]: https://github.com/tltv/timeline-element/compare/v1.1.1...v1.1.2
[1.1.1]: https://github.com/tltv/timeline-element/compare/v1.1.0...v1.1.1
[1.1.0]: https://github.com/tltv/timeline-element/compare/v1.0.26...v1.1.0
[1.0.26]: https://github.com/tltv/timeline-element/compare/v1.0.25...v1.0.26
[1.0.25]: https://github.com/tltv/timeline-element/compare/v1.0.24...v1.0.25
