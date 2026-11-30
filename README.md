Timeline LitElement web component

Migrated from GWT Timeline widget for Gantt component (Java/Vaadin Framework 8).

Guide to how to use LitElements:
https://lit-element.polymer-project.org/guide/use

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

The defaults are unchanged from earlier versions, so existing styling keeps working.
Custom properties inherit through shadow DOM boundaries, so they can also be set
on a host element such as `gantt-element`. Example dark theme:

```css
html[theme~="dark"] {
  --timeline-row-background: var(--lumo-shade-70pct);
  --timeline-row-even-background: var(--lumo-shade-60pct);
  --timeline-col-background-color: var(--lumo-shade-70pct);
  --timeline-col-even-background-color: var(--lumo-shade-60pct);
  --timeline-col-weekend: var(--lumo-shade-40pct);
}
```