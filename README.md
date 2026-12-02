Timeline LitElement web component

Migrated from GWT Timeline widget for Gantt component (Java/Vaadin Framework 8).

Guide to how to use LitElements:
https://lit-element.polymer-project.org/guide/use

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
- Minimum block widths are measured from the `min-width` of the
  `.col.w.measure` (one week), `.col.m.measure` (a 30 day month) and
  `.col.y.measure` (a 365 day year) rules in the element's styles. When no
  `min-width` is set, the defaults are 4px per day for week and month, and
  1px per day for year.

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