import { LitElement, html, css, nothing, render, PropertyValues } from 'lit';
import { customElement, property, query } from 'lit/decorators.js';
import { Resolution } from './model/Resolution.js';
import { Weekday } from './model/Weekday.js';
import { ILocaleDataProvider } from './model/ILocaleDataProvider.js';
import * as DateUtil from './util/dateTimeUtil.js';
import { DateTimeConstants } from './util/dateTimeUtil.js';
import * as ElementUtil from './util/elementUtil.js';
import {
  epochDay, forEachHourInZone, fromEpochDay, getZonedFields, isoWeekOfYear, parseWallTime,
  skippedDates, zonedWallTimeToInstant,
} from './util/zonedTime.js';
import { DefaultLocaleDataProvider } from './model/DefaultLocaleDataProvider.js';

/* One block of a header row (year, month or day): its caption and length in days (hours for Hour resolution). */
interface HeaderBlock {
  key: string;
  caption: string;
  length: number;
  /* Day row only: the date as 'yyyy-MM-dd', used for the current-date highlight. */
  date?: string;
}

/* Content of one rendered resolution block (hour, day, week, month or year). */
interface ResolutionBlock {
  caption: string;
  even?: boolean;
  weekend?: boolean;
  current?: boolean;
  /* Short first week (f-col) / last week (l-col) block. */
  first?: boolean;
  last?: boolean;
  /* Explicit CSS width (Month and Year resolution). */
  width?: string;
}

/* Adds one day (or hour) to a header row: extends the last block, or starts a new one when the key changes. */
function appendToRow(row: HeaderBlock[], key: string, caption: string, date?: string) {
  const last = row[row.length - 1];
  if (last && last.key === key) {
    last.length++;
  } else {
    row.push({ key, caption, length: 1, date });
  }
}

const pad2 = (n: number) => (n < 10 ? '0' : '') + n;

/* Attribute converter: truncates a date-time to hour accuracy ("yyyy-MM-ddTHH"). */
function toHourAccuracy(value: string | null): string | null {
  return (value && value.length > 13) ? value.substring(0, 13) : value;
}

/* Attribute converter for default-true flags: only the value "false" turns them off. */
function visibleUnlessFalse(value: string | null): boolean {
  return value !== 'false';
}

/**
 * Scalable, time zone aware timeline header. Renders a date range as year,
 * month and day rows above a resolution row of hours, days, weeks, months or
 * years ({@link Resolution}), and provides an API for converting between dates
 * and horizontal positions.
 *
 * When the range fits in the parent element, the timeline stretches to fill it
 * and widths are calculated as percentages. Otherwise blocks get their minimum
 * width, the timeline scrolls horizontally with its scroll container and only
 * the visible resolution blocks are rendered.
 *
 * Set `startDateTime`, `endDateTime` and `resolution`; the timeline renders and
 * calculates its widths when attached. The positioning API can be used after
 * the first update has completed.
 *
 * @summary Scalable, time zone aware timeline header for scheduling views.
 *
 * @cssprop [--timeline-row-background=#d0d0d0] - Background of header rows (year, month, day).
 * @cssprop [--timeline-row-even-background=#ddd] - Background of every even month and day block in the header.
 * @cssprop [--timeline-row-height=15px] - Height of a header row.
 * @cssprop [--timeline-row-font-size=10px] - Font size of a header row.
 * @cssprop [--timeline-col-background-color=#ddd] - Background of resolution blocks.
 * @cssprop [--timeline-col-even-background-color=#ccc] - Background of even resolution blocks.
 * @cssprop [--timeline-col-weekend=#ccc] - Background of weekend resolution blocks.
 * @cssprop [--timeline-col-font-size=10px] - Font size of resolution blocks.
 * @cssprop [--timeline-col-current=#ffe082] - Background of the current-date highlight.
 * @cssprop [--timeline-col-current-color=inherit] - Text color of the current-date highlight.
 * @cssprop [--timeline-border-color=#A9A9A9] - Color of the borders between header row blocks and resolution blocks.
 * @cssprop --timeline-col-min-width - Minimum width of a day or hour block. Default: width of the text "MM".
 * @cssprop --timeline-col-week-min-width - Minimum width of a week block. Default: 4px per day.
 * @cssprop --timeline-col-month-min-width - Minimum width of a 30 day month block. Default: 4px per day.
 * @cssprop --timeline-col-year-min-width - Minimum width of a 365 day year block. Default: 1px per day.
 */
@customElement('timeline-element')
export class TimelineElement extends LitElement {

  private static readonly STYLE_ROW: string =       "row";
  private static readonly STYLE_COL: string =       "col";
  private static readonly STYLE_MONTH: string =     "month";
  private static readonly STYLE_YEAR: string =      "year";
  private static readonly STYLE_DAY: string =       "day";
  private static readonly STYLE_WEEK: string =      "w";
  private static readonly STYLE_MONTH_RES: string = "m";
  private static readonly STYLE_YEAR_RES: string =  "y";
  private static readonly STYLE_RESOLUTION: string = "resolution";
  private static readonly STYLE_EVEN: string =      "even";
  private static readonly STYLE_WEEKEND: string =   "weekend";
  private static readonly STYLE_FIRST: string =     "f-col";
  private static readonly STYLE_CENTER: string =    "c-col";
  private static readonly STYLE_LAST: string =      "l-col";
  private static readonly STYLE_MEASURE: string =   "measure";
  private static readonly STYLE_CURRENT: string =   "current";
  private static readonly CURRENT_DAY_FORMAT: string = "yyyy-MM-dd";
  // Offset is included to tell apart the repeated hour when daylight saving time ends.
  private static readonly CURRENT_HOUR_FORMAT: string = "yyyy-MM-dd HH xxx";

  private readonly resolutionWeekDayblockWidth: number = 4;
  /* Default minimum width (px) of one day inside a month resolution block. */
  private readonly resolutionMonthDayblockWidth: number = 4;
  /* Default minimum width (px) of one day inside a year resolution block. */
  private readonly resolutionYearDayblockWidth: number = 1;
  /* Average day counts used to convert a measured month/year block width to a day width. */
  private static readonly AVERAGE_DAYS_IN_MONTH: number = 30;
  private static readonly AVERAGE_DAYS_IN_YEAR: number = 365;

  @property({
    reflect: true,
    converter: {
      // Attribute holds the enum name, e.g. "Week".
      fromAttribute: (value: string | null): Resolution => Resolution[value as keyof typeof Resolution],
      toAttribute: (value: Resolution): string => Resolution[value],
    }
  })
  public resolution: Resolution = Resolution.Day;
  /* Inclusive start Date (hour accuracy). E.g. "2020-04-01" or "2020-04-01T00" for Hour resolution.*/
  @property({ reflect: true, converter: { fromAttribute: toHourAccuracy } })
  public startDateTime: string;
  /* Inclusive end Date (hour accuracy). E.g. "2020-04-01" or "2020-04-01T00" for Hour resolution. */
  @property({ reflect: true, converter: { fromAttribute: toHourAccuracy } })
  public endDateTime: string;
  /**
   * First instant of the timeline: the start of `startDateTime`'s hour (Hour
   * resolution) or day in `timeZone`. Calculated on update; read only.
   */
  public internalInclusiveStartDateTime: Date;
  /**
   * Last instant of the timeline: the last millisecond of `endDateTime`'s hour
   * (Hour resolution) or day in `timeZone`. Calculated on update; read only.
   */
  public internalInclusiveEndDateTime: Date;
  /** Timezone for date and time formatting. Doesn't match with actual start and end Date object's time zone. */
  @property({ reflect: true}) 
  public timeZone: string = "Europe/London";
  @property({ reflect: true}) 
  public locale: string = "en-US";
  /** First day of the week, 1 (Sunday) to 7 (Saturday). */
  @property({ reflect: true, type: Number }) firstDayOfWeek: number = 1;
  @property({ reflect: true, type: Boolean }) twelveHourClock: boolean = false;

  // Calculated state (not reactive properties: changing them must not trigger a re-render).
  /** Minimum width of the timeline in pixels, set by updateWidths(). */
  private minWidth: number;
  /** Start of the range with the DST adjustment removed (see toNormalDate()). */
  private normalStartDate: Date;
  /** End of the range with the DST adjustment removed (see toNormalDate()). */
  private normalEndDate: Date;
  /** Last day of the week, 1 (Sunday) to 7 (Saturday). */
  private lastDayOfWeek: number;
  /** Weekday of the first day of the range, 1 (Sunday) to 7 (Saturday). */
  private firstDayOfRange: number;
  /** Hour (0-23) of the first hour of the range. */
  private firstHourOfRange: number;

  @property({ reflect: true }) scrollContainerId: string;

  /**
   * Whether the timeline is inside its scroll container (default). Set to
   * false when the timeline is outside it, e.g. a header above a scrolling
   * content area (`scrollContainerId`): the timeline then moves itself with
   * `style.left` to follow the container's horizontal scrolling.
   */
  get directlyInsideScrollContainer(): boolean {
    return this._directlyInsideScrollContainer;
  }

  set directlyInsideScrollContainer(value: boolean) {
    this._directlyInsideScrollContainer = value;
    this.applyScrollShift();
  }

  private _directlyInsideScrollContainer: boolean = true;

  /** Show the month header row. Visible by default; hide with `monthrowvisible="false"`. */
  @property({ converter: { fromAttribute: visibleUnlessFalse } }) monthRowVisible: boolean = true;
  /** Show the year header row. Visible by default; hide with `yearrowvisible="false"`. */
  @property({ converter: { fromAttribute: visibleUnlessFalse } }) yearRowVisible: boolean = true;

  @property() monthNames: string[];
  @property() weekdayNames: string[];

  /* When true, the resolution block (and the day row block) covering the current date/time is highlighted with 'current' style. */
  @property({ reflect: true, type: Boolean }) currentDateVisible: boolean = false;

  /** Log diagnostic messages to the browser console. */
  @property({ type: Boolean }) debug: boolean = false;

  private localeDataProvider: ILocaleDataProvider;
  /* Current day formatted as 'yyyy-MM-dd' in the timeline's time zone. Refreshed before each fill. */
  private currentDayString: string = null;
  private currentHourString: string = null;
  /* Current day last applied to the day row blocks; undefined after a render created new blocks. */
  private dayRowCurrentDayApplied: string | null | undefined = undefined;

  /*
   * number of blocks in resolution range. Days for Day/Week/Month/Year
   * resolution, Hours for hour resolution..
   */
  private blocksInRange: number = 0;
  /*
   * number of elements in resolution range. Same as blocksInRange for
   * Day/Hour resolution. blocksInRange / 7 for Week resolution. Number of
   * (partial) months/years for Month/Year resolution.
   */
  private resolutionBlockCount: number = 0;
  private firstResBlockCount: number = 0;
  private lastResBlockCount: number = 0;
  /*
   * Month/Year resolution only: number of days in each resolution block, its
   * caption and a key ('yyyy-MM' or 'yyyy') identifying the block. Blocks have
   * variable length (28-31 or 365-366 days, first and last block may be partial).
   */
  private resBlockDayCounts: number[] = [];
  private resBlockCaptions: string[] = [];
  private resBlockKeys: string[] = [];
  private timelineOverflowingHorizontally: boolean;
  /* Number of rendered resolution blocks: all of them, or only enough to cover the visible area when overflowing. */
  private visibleResolutionBlockCount: number = 0;

  /**
   * The resolution row. Its child elements are the rendered resolution
   * blocks (hours, days, weeks, months or years), e.g. for measuring block
   * widths. Rendered by the timeline; read only, don't modify its children.
   */
  @query('#resolutionDiv')
  public resolutionDiv: HTMLDivElement;

  /* Header rows, rendered declaratively. The day row is used with Hour resolution only. */
  private yearRow: HeaderBlock[] = [];
  private monthRow: HeaderBlock[] = [];
  private dayRow: HeaderBlock[] = [];

  /*
     * Currently active widths. Updated each time when timeline column widths
     * are updated.
     */
  private dayWidthPercentage: number = 0;
  private dayOrHourWidthPx: number = 0;
  private resBlockMinWidthPx: number = 0;
  private resBlockWidthPx: number = 0;
  private resBlockWidthPercentage: number = 0;

  private minResolutionWidth: number = -1;
  private positionLeft: number = 0;
  /* True when the scroll container was found by scrollContainerId (not the parent element). */
  private scrollContainerFoundById: boolean = false;
  /* True while style.left is set by applyScrollShift(). */
  private scrollShiftApplied: boolean = false;

  private lazyResolutionPaint: ReturnType<typeof setTimeout>;

  private scrollHandler: () => void;
  private scrollContainer: HTMLElement | Window;
  private previousContainerScrollLeft: number = 0;
  private previousContainerScrollTop: number = 0;

  connectedCallback() {
    super.connectedCallback();
    if (this.scrollContainer && this.scrollHandler) {
      this.scrollContainer.addEventListener('scroll', this.scrollHandler);
    }
  }

  disconnectedCallback() {
    super.disconnectedCallback();
    if (this.scrollContainer && this.scrollHandler) {
      this.scrollContainer.removeEventListener('scroll', this.scrollHandler);
    }
    if (this.lazyResolutionPaint !== undefined) {
      clearTimeout(this.lazyResolutionPaint);
      this.lazyResolutionPaint = undefined;
    }
  }
  
  static get styles() {
    return css`
      :host {
        display: block;
        overflow: hidden;
        position: relative;
      }
      :host([hidden]) {
        display: none;
      }

      .year,
      .month,
      .day {
        padding-left: 2px;
        text-overflow: ellipsis;
        white-space: nowrap;
        border-right: 1px solid var(--timeline-border-color, #A9A9A9);
        box-sizing: border-box;
      }
      .year.spacer,
      .month.spacer,
      .day.spacer {
        padding-left: 0px;
      }

      .month:nth-of-type(even),
      .day:nth-of-type(even) {
        background-color: var(--timeline-row-even-background, #ddd);
      }
      .col.even {
        background-color: var(--timeline-col-even-background-color, #ccc);
      }

      .col {
        position: var(--timeline-col-position);
        left: var(--timeline-col-left);
        height: 100%;
        float: left;
        overflow: hidden;
        border-right: 1px solid var(--timeline-border-color, #A9A9A9);
        background-color: var(--timeline-col-background-color, #ddd);
        font-size: var(--timeline-col-font-size, 10px);
        text-align: center;
        box-sizing: border-box;
        -webkit-touch-callout: none;
        -webkit-user-select: none;
        user-select: none;
      }

      .c-col {
        width: var(--timeline-col-center-width);
      }

      .f-col {
        width: var(--timeline-col-first-width);
      }

      .l-col {
        width: var(--timeline-col-last-width);
      }

      .col.w,
      .col.m,
      .col.y {
        text-align: left;
      }

      .col.weekend {
        background-color: var(--timeline-col-weekend, #ccc);
      }

      .col.current,
      .day.current {
        background-color: var(--timeline-col-current, #ffe082);
        color: var(--timeline-col-current-color, inherit);
      }

      /*
       * Minimum block widths are measured from these hidden elements (see
       * calculateResolutionMinWidth()). An unset custom property leaves
       * min-width unset, so the defaults apply.
       */
      .col.measure {
        /* Day and hour block. */
        min-width: var(--timeline-col-min-width);
      }
      .col.w.measure {
        /* One week block. */
        min-width: var(--timeline-col-week-min-width);
      }
      .col.m.measure {
        /* A 30 day month block. */
        min-width: var(--timeline-col-month-min-width);
      }
      .col.y.measure {
        /* A 365 day year block. */
        min-width: var(--timeline-col-year-min-width);
      }

      .row {
        width: 100%;
        float: left;
        overflow: hidden;
        height: var(--timeline-row-height, 15px);
        font-size: var(--timeline-row-font-size, 10px);
        background-color: var(--timeline-row-background, #d0d0d0);
        -webkit-touch-callout: none;
        -webkit-user-select: none;
        user-select: none;
      }
    `;
  }

  protected render() {
    /*
     * Header block widths and the day row 'current' class are not bound here:
     * widths depend on the layout (overflow state), and both must be updatable
     * synchronously without a render (updateWidths(), refreshCurrentDate()).
     * They are set directly on the rendered elements instead, which is safe
     * because:
     * - rows are mapped without keys, so Lit reuses elements by position and
     *   element i always belongs to row[i] (don't switch to repeat()/keys);
     * - every render is followed by updated() -> updateWidths(), which rewrites
     *   all header widths and resets the day row highlight bookkeeping.
     */
    return html`
      ${this.isYearRowVisible() ? this.yearRow.map((b) => html`<div class="row year">${b.caption}</div>`) : nothing}
      ${this.isMonthRowVisible() ? this.monthRow.map((b) => html`<div class="row month">${b.caption}</div>`) : nothing}
      ${this.isDayRowVisible() ? this.dayRow.map((b) => html`<div class="row day" data-day=${b.date}>${b.caption}</div>`) : nothing}
      <div id="resolutionDiv" class="row resolution"></div>`;
  }

  /* Rendered header blocks of a row, in the same order as the row data. */
  private headerElements(rowClass: string): NodeListOf<HTMLElement> {
    return this.renderRoot.querySelectorAll<HTMLElement>(`.row.${rowClass}`);
  }

  protected shouldUpdate(changedProperties: PropertyValues<this>) {
    return changedProperties.has('resolution')
        || changedProperties.has('startDateTime')
        || changedProperties.has('endDateTime')
        || changedProperties.has('locale')
        || changedProperties.has('timeZone')
        || changedProperties.has('firstDayOfWeek')
        || changedProperties.has('twelveHourClock')
        || changedProperties.has('yearRowVisible')
        || changedProperties.has('monthRowVisible')
        || changedProperties.has('monthNames')
        || changedProperties.has('weekdayNames')
        || changedProperties.has('currentDateVisible')
        ;
  }

  protected willUpdate(changedProps: PropertyValues<this>) {
    if (changedProps.has('resolution')) {
      this.minResolutionWidth = -1;
    }
    if(changedProps.has('resolution') || changedProps.has('startDateTime') || changedProps.has('timeZone')) {
      this.firstDayOfRange = null;
      this.firstHourOfRange = null;
      // Start is the first instant of the given hour/day (like Temporal's
      // startOfDay): a repeated hour starts at its first occurrence, and a
      // skipped midnight/hour starts at the first wall time that exists.
      const start = parseWallTime(this.startDateTime.substring(0, this.resolution === Resolution.Hour ? 13 : 10));
      this.internalInclusiveStartDateTime = zonedWallTimeToInstant(start, this.timeZone);
    }
    if (changedProps.has('resolution') || changedProps.has('endDateTime') || changedProps.has('timeZone')) {
      // End is the last millisecond of the given hour/day, i.e. 1 ms before the next
      // hour/day starts: 1AM becomes "01:59:59.999". A repeated end hour includes
      // both occurrences; a skipped end hour adds nothing after the previous hour.
      const end = parseWallTime(this.endDateTime.substring(0, this.resolution === Resolution.Hour ? 13 : 10));
      const next = this.resolution === Resolution.Hour ? { ...end, hour: end.hour + 1 } : { ...end, day: end.day + 1 };
      this.internalInclusiveEndDateTime = new Date(zonedWallTimeToInstant(next, this.timeZone).getTime() - 1);
    }

    this.updateTimeLine(this.resolution, this.internalInclusiveStartDateTime, this.internalInclusiveEndDateTime, new DefaultLocaleDataProvider(this.locale, this.timeZone, this.firstDayOfWeek, this.twelveHourClock));
  }

  protected updated(): void {
    // The render may have created or reused day row blocks: re-apply their current-day highlight.
    this.dayRowCurrentDayApplied = undefined;
    if(!(this.resolution) || !this.internalInclusiveStartDateTime || !this.internalInclusiveEndDateTime) {
      return;
    }
    if (this.resolution !== Resolution.Day && this.resolution !== Resolution.Week && this.resolution !== Resolution.Hour
        && !this.isMonthOrYearResolution()) {
      console.warn("TimelineElement resolution " + (this.resolution ? Resolution[this.resolution] : "null")
        + " is not supported");
      return;
    }

    this.log("TimelineElement Constructed content.");
    this.updateWidths();
    this.log("TimelineElement is updated for resolution " + Resolution[this.resolution] + ".");

    this.registerScrollHandler();
  }
  
  /**
   * <p>
   * Updates the content of this component. Builds the time-line and calculates
   * width and heights for the content (calls in the end
   * {@link #updateWidths()}). This should be called explicitly. Otherwise the
   * component will be empty.
   * <p>
   * Date values should always follow specification in {@link Date#getTime()}.
   * Start and end date is always required.
   *
   * @param resolution
   *            Resolution enum (not null)
   * @param startDate
   *            Time-line's start date. (inclusive; not null)
   * @param endDate
   *            Time-line's end date. (inclusive; not null)
   * @param localeDataProvider
   *            Data provider for locale specific data. month names, first day
   *            of week etc.
   *
   */
  private updateTimeLine(resolution: Resolution, startDate: Date, endDate: Date,
                localeDataProvider: ILocaleDataProvider) {
    if (!localeDataProvider) {
      console.warn("TimelineElement requires ILocaleDataProvider. Can't complete update(...) operation.");
      return;
    }
    this.clear();
    this.log("TimelineElement content cleared.");

    if(!(resolution) || !startDate || !endDate) {
      return;
    }
    this.log("TimelineElement Updating content.");
    
    this.localeDataProvider = localeDataProvider;
    this.resolution = resolution;
    this.resetDateRange(startDate, endDate);
    this.lastDayOfWeek = (localeDataProvider.getFirstDayOfWeek() == 1) ? 7 : Math.max((localeDataProvider.getFirstDayOfWeek() - 1) % 8, 1);
    this.monthNames = this.monthNames || localeDataProvider.getMonthNames();
    this.weekdayNames = this.weekdayNames || localeDataProvider.getWeekdayNames();

    if (this.minResolutionWidth < 0) {
      this.minResolutionWidth = this.calculateResolutionMinWidth();
    }

    if (this.resolution === Resolution.Day || this.resolution === Resolution.Week || this.isMonthOrYearResolution()) {
      this.prepareTimelineForDayOrWeekResolution(this.internalInclusiveStartDateTime, this.internalInclusiveEndDateTime);
    } else if (this.resolution === Resolution.Hour) {
      this.prepareTimelineForHourResolution(this.internalInclusiveStartDateTime, this.internalInclusiveEndDateTime);
    }
  }

  private resetDateRange(startDate: Date, endDate: Date) {
    this.internalInclusiveStartDateTime = startDate;
    this.internalInclusiveEndDateTime = endDate;
    this.normalStartDate = this.toNormalDate(this.internalInclusiveStartDateTime);
    this.normalEndDate = this.toNormalDate(this.internalInclusiveEndDateTime);
    // Weekday and hour in the timeline's time zone (not the browser's).
    const zonedStart = getZonedFields(this.internalInclusiveStartDateTime, this.localeDataProvider.getTimeZone());
    // zonedStart.dayOfWeek is ISO (Monday = 1 ... Sunday = 7); firstDayOfRange is 1-based from Sunday (Sunday = 1).
    this.firstDayOfRange = this.firstDayOfRange || (zonedStart.dayOfWeek % 7) + 1;
    this.firstHourOfRange = this.firstHourOfRange || zonedStart.hour;
  }

  private registerScrollHandler() {
    if (this.scrollHandler) {
      return;
    }
    this.scrollContainer = this.setupScrollContainer();
    this.scrollHandler = () => {
      window.requestAnimationFrame(() => {
        const container = this.scrollContainer;
        const sl: number = container instanceof Window ? container.scrollX : container.scrollLeft;
        const st: number = container instanceof Window ? container.scrollY : container.scrollTop;
        if (sl != this.previousContainerScrollLeft) {
          this.setScrollLeft(sl);
          this.previousContainerScrollLeft = sl;
        }
        if (st != this.previousContainerScrollTop) {
          this.previousContainerScrollTop = st;
        }
      });
    };
    this.scrollContainer.addEventListener('scroll', this.scrollHandler);
  }

  private setupScrollContainer(): HTMLElement | Window {
    let scrollContainer: HTMLElement;
    if(this.scrollContainerId) {
      scrollContainer = this.getParentElement(this).querySelector<HTMLElement>('#' + this.scrollContainerId);
      if(!scrollContainer) {
        scrollContainer = document.querySelector<HTMLElement>('#' + this.scrollContainerId);
      }
      if(scrollContainer) {
        scrollContainer.style.overflowX = "auto";
      }
    }
    this.scrollContainerFoundById = !!scrollContainer;
    if(!scrollContainer) {
      scrollContainer = this.getParentElement(this);
      if(scrollContainer === document.body) {
        return window; // window scrolls by default, not body
      }
    }
    return scrollContainer;
  }

  private clear() {
    this.yearRow = [];
    this.monthRow = [];
    this.dayRow = [];
  }

  private calculateResolutionMinWidth(): number {
    const resDivMeasure: HTMLDivElement = document.createElement('div');
    resDivMeasure.classList.add(TimelineElement.STYLE_ROW, TimelineElement.STYLE_RESOLUTION);
    const resBlockMeasure: HTMLDivElement = document.createElement('div');
    if (this.resolution === Resolution.Week) {
      // configurable with '.col.w.measure' selector
      resBlockMeasure.classList.add(TimelineElement.STYLE_COL, TimelineElement.STYLE_WEEK, TimelineElement.STYLE_MEASURE);
    } else if (this.resolution === Resolution.Month) {
      // configurable with '.col.m.measure' selector
      resBlockMeasure.classList.add(TimelineElement.STYLE_COL, TimelineElement.STYLE_MONTH_RES, TimelineElement.STYLE_MEASURE);
    } else if (this.resolution === Resolution.Year) {
      // configurable with '.col.y.measure' selector
      resBlockMeasure.classList.add(TimelineElement.STYLE_COL, TimelineElement.STYLE_YEAR_RES, TimelineElement.STYLE_MEASURE);
    } else {
      // measure for text 'MM'
      resBlockMeasure.innerText = "MM";
      // configurable with '.col.measure' selector
      resBlockMeasure.classList.add(TimelineElement.STYLE_COL, TimelineElement.STYLE_MEASURE);
    }
    resDivMeasure.appendChild(resBlockMeasure);
    this.shadowRoot.appendChild(resDivMeasure);
    let width: number = resBlockMeasure.clientWidth;
    if (this.resolution === Resolution.Week) {
      // divide given width by number of days in week
      width = width / DateTimeConstants.DAYS_IN_WEEK;
    }
    let minDayWidth: number = this.resolutionWeekDayblockWidth;
    if (this.resolution === Resolution.Month) {
      // divide given width by average number of days in month
      width = width / TimelineElement.AVERAGE_DAYS_IN_MONTH;
      minDayWidth = this.resolutionMonthDayblockWidth;
    } else if (this.resolution === Resolution.Year) {
      // divide given width by number of days in year
      width = width / TimelineElement.AVERAGE_DAYS_IN_YEAR;
      minDayWidth = this.resolutionYearDayblockWidth;
    }
    width = (width < minDayWidth) ? minDayWidth : width;
    this.shadowRoot.removeChild(resDivMeasure);
    return width;
  }

  private registerHourResolutionBlock() {
    this.blocksInRange++;
    this.resolutionBlockCount++;
  }

  private registerDayResolutionBlock() {
    this.blocksInRange++;
    this.resolutionBlockCount++;
  }

  private registerWeekResolutionBlock(index: number, weekDay: Weekday, lastBlock: boolean, firstWeek: boolean) {
    if (index == 0 || weekDay === Weekday.First) {
      this.resolutionBlockCount++;
    }

    if (firstWeek && (weekDay === Weekday.Last || lastBlock)) {
      this.firstResBlockCount = index + 1;
    } else if (lastBlock) {
      this.lastResBlockCount = (index + 1 - this.firstResBlockCount) % 7;
    }

    this.blocksInRange++;
  }

  /*
   * Registers one day for Month or Year resolution. A new resolution block is
   * started whenever the month (or year) of the date changes.
   */
  private registerMonthOrYearResolutionBlock(year: number, month: number) {
    const yearResolution: boolean = this.resolution === Resolution.Year;
    // 'yyyy' for Year resolution, 'yyyy-MM' for Month resolution
    const key: string = yearResolution ? String(year) : `${year}-${pad2(month)}`;
    const lastIndex: number = this.resBlockKeys.length - 1;
    if (lastIndex < 0 || this.resBlockKeys[lastIndex] !== key) {
      this.resolutionBlockCount++;
      this.resBlockKeys.push(key);
      this.resBlockCaptions.push(yearResolution ? String(year) : this.monthNames[month - 1]);
      this.resBlockDayCounts.push(1);
    } else {
      this.resBlockDayCounts[lastIndex]++;
    }
    this.firstResBlockCount = this.resBlockDayCounts[0];
    this.lastResBlockCount = this.resBlockDayCounts[this.resBlockDayCounts.length - 1];
    this.blocksInRange++;
  }

  private isMonthOrYearResolution(): boolean {
    return this.resolution === Resolution.Month || this.resolution === Resolution.Year;
  }

  /* Year row is hidden with Year resolution as the resolution row shows years already. */
  private isYearRowVisible(): boolean {
    return this.yearRowVisible && this.resolution !== Resolution.Year;
  }

  /* Month row is hidden with Month and Year resolutions: Month resolution row shows months already,
   * and Year resolution shows a single year row. */
  private isMonthRowVisible(): boolean {
    return this.monthRowVisible && !this.isMonthOrYearResolution();
  }

  /** Clears Daylight saving time adjustment from the given time. */
  private toNormalDate(zonedDate: Date): Date {
    return DateUtil.toNormalDate(zonedDate, this.localeDataProvider.getDaylightAdjustment(zonedDate));
  }

  private getParentElement(node: Node): HTMLElement {
    const parent = node.parentNode;
    if (!parent || parent.nodeType != Node.ELEMENT_NODE) {
      return null;
    }
    return parent as HTMLElement;
  }

  /* Logs a diagnostic message when the debug property is set. */
  private log(message: string) {
    if (this.debug) {
      console.log(message);
    }
  }

  private isWeekEnd(dayCounter: number): boolean {
    return dayCounter == 1 || dayCounter == 7;
  }

  /*
   * Days from a day (dayCounter 1 = Sunday ... 7 = Saturday) to the Monday of
   * the same calendar week, where weeks start on firstDayOfWeek.
   */
  private daysToMonday(dayCounter: number): number {
    const firstDayOfWeek = this.localeDataProvider.getFirstDayOfWeek();
    const daysFromWeekStart = (dayCounter - firstDayOfWeek + 7) % 7;
    const mondayFromWeekStart = (2 - firstDayOfWeek + 7) % 7;
    return mondayFromWeekStart - daysFromWeekStart;
  }

  private getWeekday(dayCounter: number): Weekday {
      if (dayCounter === this.localeDataProvider.getFirstDayOfWeek()) {
          return Weekday.First;
      }
      if (dayCounter === this.lastDayOfWeek) {
          return Weekday.Last;
      }
      return Weekday.Between;
  }

  /*
   * Builds the data for Hour resolution: one resolution block per real hour
   * (23 or 25 on DST switch days), and the year, month and day header rows.
   */
  private prepareTimelineForHourResolution(startDate: Date, endDate: Date) {
    this.resetBlockCounts();
    const yearRowVisible: boolean = this.isYearRowVisible();
    const monthRowVisible: boolean = this.isMonthRowVisible();
    forEachHourInZone(startDate, endDate, this.localeDataProvider.getTimeZone(), (instant, wall) => {
      this.registerHourResolutionBlock();
      if (yearRowVisible) {
        appendToRow(this.yearRow, String(wall.year), String(wall.year));
      }
      if (monthRowVisible) {
        appendToRow(this.monthRow, `${wall.year}-${wall.month}`, this.monthNames[wall.month - 1]);
      }
      const date = `${wall.year}-${pad2(wall.month)}-${pad2(wall.day)}`;
      appendToRow(this.dayRow, date, String(wall.day), date);
    });
  }

  /*
   * Builds the data for Day, Week, Month and Year resolutions: one entry per
   * calendar day of the range in the timeline's zone, and the year and month
   * header rows. Uses calendar arithmetic; only dates the zone skipped
   * entirely (e.g. a date line change) need a time zone lookup.
   */
  private prepareTimelineForDayOrWeekResolution(startDate: Date, endDate: Date) {
    this.resetBlockCounts();
    const timeZone: string = this.localeDataProvider.getTimeZone();
    const start = getZonedFields(startDate, timeZone);
    const end = getZonedFields(endDate, timeZone);
    const firstDay: number = epochDay(start.year, start.month, start.day);
    const lastDay: number = epochDay(end.year, end.month, end.day);
    const skipped: Set<number> = skippedDates(firstDay, lastDay, timeZone);
    const yearRowVisible: boolean = this.isYearRowVisible();
    const monthRowVisible: boolean = this.isMonthRowVisible();

    let dayCounter: number = this.firstDayOfRange;
    let firstWeek: boolean = true;
    let index: number = 0;
    for (let day = firstDay; day <= lastDay; day++) {
      if (skipped.has(day)) {
        continue;
      }
      const { year, month } = fromEpochDay(day);
      const lastTimelineBlock: boolean = day === lastDay;
      const weekday: Weekday = this.getWeekday(dayCounter);

      if (this.isMonthOrYearResolution()) {
        this.registerMonthOrYearResolutionBlock(year, month);
      } else if (this.resolution === Resolution.Week) {
        this.registerWeekResolutionBlock(index, weekday, lastTimelineBlock, firstWeek);
        if (firstWeek && (weekday === Weekday.Last || lastTimelineBlock)) {
          firstWeek = false;
        }
      } else {
        this.registerDayResolutionBlock();
      }

      if (yearRowVisible) {
        appendToRow(this.yearRow, String(year), String(year));
      }
      if (monthRowVisible) {
        appendToRow(this.monthRow, `${year}-${month}`, this.monthNames[month - 1]);
      }
      dayCounter = Math.max((dayCounter + 1) % 8, 1);
      index++;
    }
  }

  private resetBlockCounts() {
    this.blocksInRange = 0;
    this.resolutionBlockCount = 0;
    this.firstResBlockCount = 0;
    this.lastResBlockCount = 0;
    this.resBlockDayCounts = [];
    this.resBlockCaptions = [];
    this.resBlockKeys = [];
  }

  private isDayRowVisible(): boolean {
    return this.resolution === Resolution.Hour;
  }

  /**
 * Get actual width of the timeline.
 *
 * @return
 */
  public getResolutionWidth(): number {
    if (!this.isTimelineOverflowingHorizontally()) {
      return this.calculateTimelineWidth();
    }
    return this.getResolutionDivWidth();
  }

  /**
 * Calculate the exact width of the timeline. Excludes any spacers in the
 * end.
 *
 * @return
 */
  public calculateTimelineWidth(): number {
    const last: HTMLElement = this.getLastResolutionElement();
    if (last === null) {
      return 0.0;
    }
    const r: number = ElementUtil.getRight(last);
    const l: number = ElementUtil.getLeft(this.getFirstResolutionElement());
    const timelineRealWidth: number = r - l;
    return timelineRealWidth;
  }

  /*
   * Get width of the resolution div element.
   */
  private getResolutionDivWidth(): number {
    if (!this.isTimelineOverflowingHorizontally()) {
      return ElementUtil.getWidth(this.resolutionDiv);
    }
    return this.blocksInRange * this.minResolutionWidth;
  }

  /**
 * Calculate matching left offset in percentage for a date (
 * {@link Date#getTime()}).
 *
 * @param date
 *            Target date in milliseconds.
 * @param contentWidth
 *            Width of the content that the given 'date' is relative to.
 * @return Left offset in percentage.
 */
  public getLeftPositionPercentageForDate(date: Date, contentWidth: number): number {
    const timelineLeft: number = this.getLeftPositionForDate(date);
    const relativeLeft: number = this.convertRelativeLeftPosition(timelineLeft, contentWidth);

    const width: number = this.getResolutionWidth();
    if (width <= 0) {
      return 0; // not rendered (yet)
    }
    return (100.0 / width) * relativeLeft;
  }

  /**
   * Calculate CSS value for 'left' property matching left offset in
   * percentage for a date ( {@link Date#getTime()}), e.g. '2.123456%'.
   *
   * @param date
   *            Target date in milliseconds.
   * @param contentWidth
   *            Width of the content that the given 'date' is relative to.
   * @return Left offset as a String value.
   */
  public getLeftPositionPercentageStringForDate(date: Date, contentWidth: number): string {
    return this.getLeftPositionPercentageForDate(date, contentWidth) + "%";
  }

  public getLeftPositionPercentageStringForDateRange(date: Date, rangeWidth: number, rangeStartDate: Date,
    rangeEndDate: Date): string {
    if (!(rangeWidth > 0)) {
      return "0%"; // e.g. parent element not rendered (yet)
    }
    const rangeLeft: number = this.getLeftPositionForDateRange(date, rangeWidth, rangeStartDate, rangeEndDate);
    return (100.0 / rangeWidth) * rangeLeft + "%";
  }

  /**
   * Calculate CSS value for 'width' property matching date interval inside
   * the time-line. Returns percentage value, e.g. '2.123456%'. Interval is in
   * milliseconds.
   *
   * @param interval
   *            Date interval in milliseconds.
   * @return
   */
  public getWidthPercentageStringForDateInterval(interval: number): string {
    return this.getWidthPercentageStringForDateIntervalForRange(interval, this.getTimelineRange());
  }

  /** @see #getWidthPercentageStringForDateInterval(long) */
  public getWidthPercentageStringForDateIntervalForRange(interval: number, range: number): string {
    if (!(range > 0)) {
      return "0%"; // e.g. zero-length parent range
    }
    return (100.0 / range) * interval + "%";
  }

  /**
   * Calculate matching left offset in pixels for a date (
   * {@link Date#getTime()}).
   *
   * @param date
   *            Target date in milliseconds.
   * @return Left offset in pixels.
   */
  public getLeftPositionForDate(date: Date): number {
    return this.getLeftPositionForDateRange(date, this.getResolutionWidth(), this.internalInclusiveStartDateTime,
      new Date(this.internalInclusiveStartDateTime.getTime() + this.getTimelineRange()));
  }

  /**
   * Length of the timeline in milliseconds: from the inclusive start to the
   * exclusive end (inclusive end + 1 ms). The resolution blocks fill whole
   * days/hours, so e.g. a 30 day timeline is exactly 30 * 24h wide and the
   * start of day N is at N/30 of the width.
   */
  private getTimelineRange(): number {
    return this.internalInclusiveEndDateTime.getTime() + 1 - this.internalInclusiveStartDateTime.getTime();
  }

  public getLeftPositionForDateRange(date: Date, rangeWidth: number, rangeStartDate: Date, rangeEndDate: Date): number {
    const width: number = rangeWidth;
    const range: number = rangeEndDate.getTime() - rangeStartDate.getTime();
    if (range <= 0) {
      return 0;
    }
    const p: number = width / range;
    const offset: number = date.getTime() - rangeStartDate.getTime();
    const left: number = p * offset;
    return left;
  }

  /**
   * Calculate matching date ({@link Date#getTime()}) for the target left
   * pixel offset.
   *
   * @param left
   *            Left offset in pixels.
   * @return Date in a milliseconds or null if timeline width is invalid (<=0).
   */
  public getDateForLeftPosition(left: number): Date {
    return this.getDateForLeftPositionNoticeDST(left, this.resolution === Resolution.Hour);
  }

  public getDateForLeftPositionNoticeDST(left: number, noticeDST: boolean): Date {
    const width: number = this.getResolutionWidth();
    if (width <= 0) {
      return null;
    }
    // Wall-clock range up to the exclusive end (see getTimelineRange()).
    let range: number = this.normalEndDate.getTime() + 1 - this.normalStartDate.getTime();
    if (noticeDST) {
      range = this.adjustDateRangeByDST(range);
    }
    const p: number = range / width;
    // Round: new Date() truncates fractions, so floating point noise like
    // 172799999.99999997 would otherwise become 1 ms early.
    const offset: number = Math.round(p * left);
    const date: Date = new Date(this.internalInclusiveStartDateTime.getTime() + offset);

    if (this.debug) {
      this.log("Zoned: " + this.localeDataProvider.formatDate(date, "dd. HH:mm") + "  DST: "
        + this.localeDataProvider.getDaylightAdjustment(date) / 60000);
    }
    return date;
  }

  /**
   * Convert left position for other relative target width.
   *
   * @param left
   * @param contentWidthToConvertFor
   * @return
   */
  public convertRelativeLeftPosition(left: number, contentWidthToConvertFor: number): number {
      const width: number = this.getResolutionWidth();
      if (width <= 0 || contentWidthToConvertFor <= 0) {
          return 0;
      }

      const relativePosition: number = (1.0 / contentWidthToConvertFor) * left;
      const timelineLeft: number = relativePosition * width;
      return timelineLeft;
  }

  private adjustDateRangeByDST(range: number): number {
    /*
     * Notice extra block(s) or missing block(s) in range when start time is
     * in DST and end time is not, or vice versa.
     */
    // 'range' is a wall-clock range (see toNormalDate()); remove the DST
    // difference between start and end to get the real elapsed range.
    const dstStart = this.localeDataProvider.getDaylightAdjustment(this.internalInclusiveStartDateTime);
    const dstEnd = this.localeDataProvider.getDaylightAdjustment(this.internalInclusiveEndDateTime);
    return range - (dstEnd - dstStart);
  }

  /**
   * Set horizontal scroll position for the time-line.
   *
   * @param left
   *            Scroll position in pixels.
   */
  public setScrollLeft(left: number) {
      if (this.positionLeft === left) {
          return;
      }
      this.positionLeft = left || 0;
      this.applyScrollShift();
      // Throttle: while a refill is pending, it will pick up the latest positionLeft.
      // (Not a debounce: cancelling the pending refill on every scroll frame would
      // postpone refilling until scrolling stops, leaving empty blocks while scrolling.)
      if (this.lazyResolutionPaint === undefined) {
        this.lazyResolutionPaint = setTimeout(() => {
          this.lazyResolutionPaint = undefined;
          this.fillVisibleTimeline();
        }, 20);
      }
  }
  
  /*
   * A timeline outside its scroll container (directlyInsideScrollContainer
   * false) follows the container's horizontal scrolling by moving itself.
   */
  private applyScrollShift() {
    if (!this.directlyInsideScrollContainer && this.scrollContainerFoundById) {
      this.style.left = -this.positionLeft + "px";
      this.scrollShiftApplied = true;
    } else if (this.scrollShiftApplied) {
      this.style.removeProperty('left');
      this.scrollShiftApplied = false;
    }
  }

  /**
   * Re-calculates widths and re-renders the visible resolution blocks for the
   * current size of the parent element. Call it after the parent is resized.
   * Synchronous: block widths can be measured right after it returns.
   */
  public updateWidths() {
      if (this.resolutionDiv == null) {
          this.log("TimelineElement is not ready for updateWidths() call. Call update(...) instead.");
          return;
      }
      this.log("TimelineElement Started updating widths.");

      this.setMinWidth(this.blocksInRange * this.minResolutionWidth);

      // update horizontal overflow state here, after min-width is updated.
      this.updateTimelineOverflowingHorizontally();
      this.visibleResolutionBlockCount = this.calculateVisibleResolutionBlockCount();

      // calculate new block width for day-resolution.
      // Year and month blocks are vertically in-line with days.
      this.dayWidthPercentage = 100.0 / this.blocksInRange;
      this.dayOrHourWidthPx = this.calculateDayOrHourResolutionBlockWidthPx(this.blocksInRange);

      // calculate block width for currently selected resolution
      // (day,week,...)
      // resolution div's content may not be vertically in-line with
      // year/month blocks. This is the case for example with Week resolution.
      this.resBlockMinWidthPx = this.minResolutionWidth;
      this.resBlockWidthPx = this.calculateActualResolutionBlockWidthPx(this.dayOrHourWidthPx);
      this.resBlockWidthPercentage = 100.0 / this.resolutionBlockCount;
      if (this.resolution === Resolution.Week) {
        this.resBlockMinWidthPx = DateTimeConstants.DAYS_IN_WEEK * this.minResolutionWidth;
        this.resBlockWidthPercentage = this.dayWidthPercentage * DateTimeConstants.DAYS_IN_WEEK;
      } else if (this.isMonthOrYearResolution()) {
        // Month and year blocks have variable widths; this value represents an average block.
        this.resBlockMinWidthPx = this.calculateMinimumResolutionBlockWidth();
      }

      // Day, hour and week block widths are CSS custom properties; month and
      // year blocks get their widths when rendered.
      if (!this.isMonthOrYearResolution()) {
        this.updateResolutionBlockWidths();
      }

      // render the resolution blocks
      this.fillVisibleTimeline();

      if (this.isYearRowVisible()) {
        this.updateHeaderWidths(this.yearRow, TimelineElement.STYLE_YEAR);
      }
      if (this.isMonthRowVisible()) {
        this.updateHeaderWidths(this.monthRow, TimelineElement.STYLE_MONTH);
      }
      if (this.isDayRowVisible()) {
        this.updateHeaderWidths(this.dayRow, TimelineElement.STYLE_DAY);
      }

      this.log("TimelineElement Widths are updated.");
  }

  /*
   * Sets the width of each rendered header block from its length in days (or
   * hours). Relies on element i rendering row[i]; see the comment in render().
   */
  private updateHeaderWidths(row: HeaderBlock[], rowClass: string) {
    const elements = this.headerElements(rowClass);
    const count: number = Math.min(elements.length, row.length);
    for (let i = 0; i < count; i++) {
      this.setWidth(elements[i], row[i].length);
    }
  }

  /**
   * Set minimum width (pixels) of this widget's root DIV element. Default is
   * -1. Notice that
   * {@link #update(Resolution, long, long, int, int, LocaleDataProvider)}
   * will calculate min-width and call this internally.
   *
   * @param minWidth
   *            Minimum width in pixels.
   */
  private setMinWidth(minWidth: number) {
      this.minWidth = minWidth;
      this.style.minWidth = this.minWidth + "px";
      this.resolutionDiv.style.minWidth = this.minWidth + "px";
  }

  /**
   * Returns true when the timeline is wider than its parent element, i.e. the
   * blocks have their minimum widths and the timeline scrolls horizontally.
   * False when the timeline stretches to fill its parent. Updated by
   * updateWidths().
   */
  public isTimelineOverflowingHorizontally(): boolean {
    return this.timelineOverflowingHorizontally;
  }

  /**
  * Update horizontal overflow state.
  */
  private updateTimelineOverflowingHorizontally() {
    this.timelineOverflowingHorizontally = (ElementUtil.getWidth(this.resolutionDiv) > ElementUtil.getWidth(this.getParentElement(this)));
  }

  /*
   * Number of resolution blocks to render. When the timeline overflows, only
   * enough blocks to cover the visible area are rendered; their content
   * changes on scroll.
   */
  private calculateVisibleResolutionBlockCount(): number {
    let blocks: number = this.resolutionBlockCount;
    // Month and Year resolutions have variable width blocks and only a few of
    // them even for long ranges, so all of them are created.
    if (this.isTimelineOverflowingHorizontally() && !this.isMonthOrYearResolution()) {
      blocks = Math.floor((ElementUtil.getWidth(this.getParentElement(this))
        / this.calculateMinimumResolutionBlockWidth()));
      if (this.resolutionBlockCount < blocks) {
        // blocks need to be scaled up to fit the screen
        blocks = this.resolutionBlockCount;
      } else {
        // Partly visible blocks on both sides. In Week resolution the rendered
        // row can start up to one short first week plus one week before the
        // scroll position, which needs one block more.
        blocks += (this.resolution === Resolution.Week) ? 3 : 2;
      }
    }

    this.log(`TimelineElement Renders ${blocks} visible timeline elements for resolution ${Resolution[this.resolution]}`);
    return blocks;
  }

  private calculateMinimumResolutionBlockWidth(): number {
    if (this.resolution === Resolution.Week) {
      return DateTimeConstants.DAYS_IN_WEEK * this.minResolutionWidth;
    } else if (this.resolution === Resolution.Month) {
      return TimelineElement.AVERAGE_DAYS_IN_MONTH * this.minResolutionWidth;
    } else if (this.resolution === Resolution.Year) {
      return TimelineElement.AVERAGE_DAYS_IN_YEAR * this.minResolutionWidth;
    }
    return this.minResolutionWidth;
  }

  /* Static classes of a resolution block in the current resolution. */
  private resolutionBlockClass(): string {
    switch (this.resolution) {
      case Resolution.Hour: return `${TimelineElement.STYLE_COL} h ${TimelineElement.STYLE_CENTER}`;
      case Resolution.Week: return `${TimelineElement.STYLE_COL} ${TimelineElement.STYLE_WEEK} ${TimelineElement.STYLE_CENTER}`;
      // month and year block widths are set per block
      case Resolution.Month: return `${TimelineElement.STYLE_COL} ${TimelineElement.STYLE_MONTH_RES}`;
      case Resolution.Year: return `${TimelineElement.STYLE_COL} ${TimelineElement.STYLE_YEAR_RES}`;
      default: return `${TimelineElement.STYLE_COL} ${TimelineElement.STYLE_CENTER}`;
    }
  }

  /*
   * Renders the resolution row: computes the content of the visible
   * resolution blocks for the current scroll position and renders them into
   * #resolutionDiv synchronously, so they can be measured right after.
   */
  private fillVisibleTimeline() {
    if (!this.resolutionDiv || !this.localeDataProvider || !this.internalInclusiveStartDateTime) {
      return;
    }
    const blocks: ResolutionBlock[] = [];
    for (let i = 0; i < this.visibleResolutionBlockCount; i++) {
      blocks.push({ caption: '' });
    }
    if (this.isMonthOrYearResolution()) {
      // all month/year blocks exist and are positioned statically; scrolling needs no re-positioning.
      this.showAllResolutionBlocks(blocks);
    } else if (this.isTimelineOverflowingHorizontally()) {
      this.showResolutionBlocksOnView(blocks);
    } else {
      this.showAllResolutionBlocks(blocks);
    }
    this.renderResolutionBlocks(blocks);
  }

  private renderResolutionBlocks(blocks: ResolutionBlock[]) {
    const base: string = this.resolutionBlockClass();
    render(html`${blocks.map((b) => html`<div
      class="${base}${b.even ? ' even' : ''}${b.weekend ? ' weekend' : ''}${b.current ? ' current' : ''}${b.first ? ' f-col' : ''}${b.last ? ' l-col' : ''}"
      style=${b.width ? `width: ${b.width}` : nothing}>${b.caption}</div>`)}`, this.resolutionDiv);
  }

  private showResolutionBlocksOnView(blocks: ResolutionBlock[]) {
    const positionLeftSnapshot: number = this.positionLeft;
    let datePos: number = positionLeftSnapshot;

    let left: number = Math.floor(positionLeftSnapshot);
    if (positionLeftSnapshot > 0 && this.resBlockWidthPx > 0) {
      const firstResBlockShort: boolean = this.isFirstResBlockShort();
      const overflow: number = this.getScrollOverflowForResolutionBlock(positionLeftSnapshot, left, firstResBlockShort);
      left = Math.floor(positionLeftSnapshot - overflow);
      datePos = this.adjustLeftPositionForDateDetection(left);
    }
    if (datePos < 0.0) {
      datePos = positionLeftSnapshot;
    }
    const noticeDst: boolean = this.resolution === Resolution.Hour;
    const leftDate: Date = this.getDateForLeftPositionNoticeDST(datePos, noticeDst);

    const containerWidth: number = ElementUtil.getWidth(this.getParentElement(this));
    this.fillTimelineForResolution(blocks, leftDate,
      // Fill past the visible right edge by one day (or hour) so the block at the edge is
      // included. 'left' (and datePos) can be more than a block before positionLeft.
      new Date(Math.min(this.internalInclusiveEndDateTime.getTime(),
        this.getDateForLeftPositionNoticeDST(positionLeftSnapshot + containerWidth + this.dayOrHourWidthPx, noticeDst).getTime())));

    this.style.setProperty("--timeline-col-position", "relative");
    this.style.setProperty("--timeline-col-left", left + "px");

    this.log(`TimelineElement Updated visible timeline elements for horizontal scroll position ${left} (plus ${datePos-left} to center-of-first-block)`);
  }

  private showAllResolutionBlocks(blocks: ResolutionBlock[]) {
    this.style.setProperty("--timeline-col-position", "relative");
    this.style.setProperty("--timeline-col-left", "0px");
    this.fillTimelineForResolution(blocks, this.internalInclusiveStartDateTime, this.internalInclusiveEndDateTime);
  }

  /**
   * Re-applies 'current' style to the currently shown resolution blocks and day
   * row blocks without rebuilding the timeline. Call this when the current day
   * or hour changes.
   */
  public refreshCurrentDate() {
    if (!this.localeDataProvider || !this.resolutionDiv || !this.internalInclusiveStartDateTime
        || !this.internalInclusiveEndDateTime || this.resolutionDiv.childElementCount === 0) {
      return;
    }
    this.fillVisibleTimeline();
  }

  private updateCurrentDayString() {
    this.currentDayString = (this.currentDateVisible && this.localeDataProvider)
      ? this.localeDataProvider.formatDate(new Date(), TimelineElement.CURRENT_DAY_FORMAT)
      : null;
    this.currentHourString = (this.currentDateVisible && this.localeDataProvider)
      ? this.localeDataProvider.formatDate(new Date(), TimelineElement.CURRENT_HOUR_FORMAT)
      : null;
  }

  private isCurrentHour(date: Date): boolean {
    // Compare the hour bucket in the configured time zone, so the result does
    // not depend on where inside the hour the given date falls.
    return this.currentHourString != null && date != null
      && this.localeDataProvider.formatDate(date, TimelineElement.CURRENT_HOUR_FORMAT) === this.currentHourString;
  }

  private setCurrentStyle(element: HTMLElement, current: boolean) {
    if (current) {
      element.classList.add(TimelineElement.STYLE_CURRENT);
    } else {
      element.classList.remove(TimelineElement.STYLE_CURRENT);
    }
  }

  private updateDayRowCurrentStyles() {
    if (!this.isDayRowVisible()) {
      return;
    }
    // Day row blocks only change on render (updated() resets dayRowCurrentDayApplied);
    // skip when the highlight is already up to date. See the comment in render().
    if (this.dayRowCurrentDayApplied === this.currentDayString) {
      return;
    }
    for (const block of this.headerElements(TimelineElement.STYLE_DAY)) {
      this.setCurrentStyle(block, this.currentDayString != null && block.dataset.day === this.currentDayString);
    }
    this.dayRowCurrentDayApplied = this.currentDayString;
  }

  private fillTimelineForResolution(blocks: ResolutionBlock[], startDate: Date, endDate: Date) {
    this.updateCurrentDayString();
    this.updateDayRowCurrentStyles();
    if (this.isMonthOrYearResolution()) {
      this.fillTimelineForMonthOrYearResolution(blocks);
    } else if (this.resolution === Resolution.Day || this.resolution === Resolution.Week) {
      this.fillTimelineForDayOrWeekResolution(blocks, startDate, endDate);
    } else if (this.resolution == Resolution.Hour) {
      this.fillTimelineForHourResolution(blocks, startDate, endDate);
    } else {
      console.warn("TimelineElement resolution " + (this.resolution != null ? Resolution[this.resolution] : "null")
        + " is not supported");
      return;
    }
    this.log("TimelineElement Filled new data and styles to visible timeline elements");
  }

  private isFirstResBlockShort(): boolean {
    return this.firstResBlockCount > 0 && ((this.resolution === Resolution.Week && this.firstResBlockCount < DateTimeConstants.DAYS_IN_WEEK));
  }

  private isLastResBlockShort(): boolean {
    return this.lastResBlockCount > 0 && ((this.resolution === Resolution.Week && this.lastResBlockCount < DateTimeConstants.DAYS_IN_WEEK));
  }

  private getScrollOverflowForResolutionBlock(positionLeftSnapshot: number, left: number, firstResBlockShort: boolean): number {
    let overflow: number;
    if (firstResBlockShort && left <= this.getFirstResolutionElementWidth()) {
      overflow = this.getScrollOverflowForShortFirstResolutionBlock(positionLeftSnapshot);
    } else {
      overflow = this.getScrollOverflowForRegularResoultionBlock(positionLeftSnapshot, firstResBlockShort);
    }
    return overflow;
  }

  private getScrollOverflowForRegularResoultionBlock(positionLeftSnapshot: number, firstResBlockShort: boolean): number {
    let overflow: number;
    const firstBlockWidth: number = this.getFirstResolutionElementWidth();
    const positionLeft: number = (positionLeftSnapshot - (firstResBlockShort ? firstBlockWidth : 0));
    overflow = positionLeft % this.resBlockWidthPx;
    if (firstResBlockShort) {
      overflow += firstBlockWidth;
    }
    return overflow;
  }

  private getScrollOverflowForShortFirstResolutionBlock(positionLeftSnapshot: number): number {
    let overflow;
    // need to notice a short resolution block due to timeline's
    // start date which is in middle of a week.
    overflow = positionLeftSnapshot % this.getFirstResolutionElementWidth();
    if (overflow == 0.0) {
      overflow = this.getFirstResolutionElementWidth();
    }
    return overflow;
  }

  /**
   * Width in pixels of the first resolution block of the timeline (which can
   * be shorter than the others, e.g. a partial first week or month).
   */
  public getFirstResolutionElementWidth(): number {
    if (this.isMonthOrYearResolution()) {
      if (this.isTimelineOverflowingHorizontally()) {
        return this.firstResBlockCount * this.minResolutionWidth;
      } else {
        return ElementUtil.getWidth(this.getFirstResolutionElement());
      }
    }
    if (this.isFirstResBlockShort()) {
      if (this.isTimelineOverflowingHorizontally()) {
        return this.firstResBlockCount * this.minResolutionWidth;
      } else {
        return ElementUtil.getWidth(this.getFirstResolutionElement());
      }
    } else {
      if (this.isTimelineOverflowingHorizontally()) {
        return this.resBlockMinWidthPx;
      } else {
        return ElementUtil.getWidth(this.getFirstResolutionElement());
      }
    }
  }

  private getFirstResolutionElement(): HTMLElement {
    return <HTMLElement>this.resolutionDiv?.firstElementChild ?? null;
  }

  private getLastResolutionElement(): HTMLElement {
    return <HTMLElement>this.resolutionDiv?.lastElementChild ?? null;
  }

  /*
 * Calculates either day or hour resolution block width depending on the
 * current resolution.
 */
  private calculateDayOrHourResolutionBlockWidthPx(blockCount: number): number {
    let dayOrHourWidthPx: number = Math.round(this.resolutionDiv.clientWidth / blockCount);
    while ((blockCount * dayOrHourWidthPx) < this.resolutionDiv.clientWidth) {
      dayOrHourWidthPx++;
    }
    return dayOrHourWidthPx;
  }

  /*
 * Calculates the actual width of one resolution block element. For example:
 * week resolution will return 7 * dayOrHourBlockWidthPx.
 */
  private calculateActualResolutionBlockWidthPx(dayOrHourBlockWidthPx: number): number {
    if (this.resolution === Resolution.Week) {
      return DateTimeConstants.DAYS_IN_WEEK * dayOrHourBlockWidthPx;
    } else if (this.resolution === Resolution.Month) {
      // average width; actual month block widths vary by number of days.
      return TimelineElement.AVERAGE_DAYS_IN_MONTH * dayOrHourBlockWidthPx;
    } else if (this.resolution === Resolution.Year) {
      // average width; actual year block widths vary by number of days.
      return TimelineElement.AVERAGE_DAYS_IN_YEAR * dayOrHourBlockWidthPx;
    }
    return dayOrHourBlockWidthPx;
  }

  /**
 * Adjust left position for optimal position to detect accurate date with
 * the current resolution.
 */
  private adjustLeftPositionForDateDetection(left: number): number {
    let datePos: number;
    if (this.resolution === Resolution.Week) {
      // detect date from the center of the first day block inside the
      // week block.
      datePos = left + this.dayOrHourWidthPx / 2;
    } else {
      // detect date from the center of the block (day/hour)
      datePos = left + this.resBlockWidthPx / 2;
    }
    return datePos;
  }

  /*
   * Sets day, hour and week block widths through CSS custom properties on the
   * host: one value for regular blocks, and separate values for a short first
   * and last week.
   */
  private updateResolutionBlockWidths() {
    const center: string = this.getWidthStyleValue();
    let first: string = center;
    let last: string = center;
    if (this.isFirstResBlockShort()) {
      first = this.getWidth(this.firstResBlockCount);
    }
    if (this.isLastResBlockShort()) {
      last = this.getWidth(this.lastResBlockCount);
    }
    this.style.setProperty("--timeline-col-center-width", center);
    this.style.setProperty("--timeline-col-first-width", first);
    this.style.setProperty("--timeline-col-last-width", last);
  }

  /* CSS width of a block that is `multiplier` days (or hours) long. */
  private getWidth(multiplier: number): string {
    if (this.isTimelineOverflowingHorizontally()) {
      return (multiplier * this.minResolutionWidth) + "px";
    }
    return (multiplier * this.dayWidthPercentage) + "%";
  }

  private setWidth(element: HTMLElement, multiplier: number) {
    element.style.width = this.getWidth(multiplier);
  }

  /* CSS width of a regular (full) resolution block. */
  private getWidthStyleValue(): string {
    if (this.isTimelineOverflowingHorizontally()) {
      return this.resBlockMinWidthPx + "px";
    }
    return this.resBlockWidthPercentage + "%";
  }

  /*
   * Fills captions and styles for all Month/Year resolution blocks. Uses block
   * data collected in prepareTimelineForDayOrWeekResolution().
   */
  private fillTimelineForMonthOrYearResolution(blocks: ResolutionBlock[]) {
    // currentDayString is 'yyyy-MM-dd'; take 'yyyy-MM' or 'yyyy' part of it.
    let currentKey: string = null;
    if (this.currentDayString != null) {
      currentKey = this.currentDayString.substring(0, this.resolution === Resolution.Year ? 4 : 7);
    }
    for (let i = 0; i < this.resBlockCaptions.length; i++) {
      if (!this.isValidChildIndex(i, blocks.length)) {
        this.logIndexOutOfBounds(this.resolution === Resolution.Year ? "year" : "month", i, blocks.length);
        return;
      }
      blocks[i] = {
        caption: this.resBlockCaptions[i],
        even: i % 2 === 1,
        current: currentKey != null && this.resBlockKeys[i] === currentKey,
        // width follows the number of days, keeping blocks in line with the day based header rows
        width: this.getWidth(this.resBlockDayCounts[i]),
      };
    }
  }

  /* Fills one block per real hour from startDate to endDate. */
  private fillTimelineForHourResolution(blocks: ResolutionBlock[], startDate: Date, endDate: Date) {
    let even: boolean = this.isEvenHour(startDate);
    const pattern: string = this.localeDataProvider.isTwelveHourClock() ? "h" : "HH";
    let index: number = 0;
    for (let t = startDate.getTime(); t <= endDate.getTime(); t += DateTimeConstants.HOUR_INTERVAL) {
      if (this.isValidChildIndex(index, blocks.length)) {
        const date: Date = new Date(t);
        blocks[index] = {
          caption: this.localeDataProvider.formatTime(date, pattern),
          even,
          current: this.isCurrentHour(date),
        };
        even = !even;
      } else {
        this.logIndexOutOfBounds("hour", index, blocks.length);
      }
      index++;
    }
  }

  /* True when the hour block at the given date is an even block counted from the start of the range. */
  private isEvenHour(startDate: Date): boolean {
    const normalDate: Date = this.toNormalDate(startDate);
    if (this.normalStartDate.getTime() < normalDate.getTime()) {
      const hours: number = Math.floor(((normalDate.getTime() - this.normalStartDate.getTime()) / DateTimeConstants.HOUR_INTERVAL));
      return (hours % 2) == 1;
    }
    return false;
  }

  /*
   * Fills Day blocks (one per calendar day) or Week blocks (one per week, the
   * first visible week may start mid-week) for the calendar days from
   * startDate to endDate in the timeline's zone.
   */
  private fillTimelineForDayOrWeekResolution(blocks: ResolutionBlock[], startDate: Date, endDate: Date) {
    const timeZone: string = this.localeDataProvider.getTimeZone();
    const start = getZonedFields(startDate, timeZone);
    const end = getZonedFields(endDate, timeZone);
    const firstDay: number = epochDay(start.year, start.month, start.day);
    // A day is included when its 12:00 is not after endDate.
    let lastDay: number = epochDay(end.year, end.month, end.day) - (end.hour < 12 ? 1 : 0);
    const skipped: Set<number> = skippedDates(firstDay, Math.max(firstDay, lastDay), timeZone);
    while (lastDay > firstDay && skipped.has(lastDay)) {
      lastDay--;
    }
    lastDay = Math.max(firstDay, lastDay);
    // endDate is either the end of the visible area or the end of the range.
    const rangeEnd: boolean = endDate.getTime() >= this.internalInclusiveEndDateTime.getTime();

    const week: boolean = this.resolution === Resolution.Week;
    let dayCounter: number = this.getFirstDayOfVisibleRange(startDate);
    let even: boolean = this.isEvenWeek(startDate, this.firstDayOfRange);
    let firstWeek: boolean = true;
    let weekIndex: number = 0;
    let index: number = 0;
    for (let day = firstDay; day <= lastDay; day++) {
      if (skipped.has(day)) {
        continue;
      }
      const date = fromEpochDay(day);
      const isoDate: string = `${date.year}-${pad2(date.month)}-${pad2(date.day)}`;
      const current: boolean = this.currentDayString != null && isoDate === this.currentDayString;
      const lastBlock: boolean = day === lastDay;
      const weekday: Weekday = this.getWeekday(dayCounter);

      if (week) {
        if (index > 0 && weekday == Weekday.First) {
          weekIndex++;
          firstWeek = false;
          even = !even;
        }
        let filled: boolean = true;
        if (index == 0 || weekday == Weekday.First) {
          if (this.isValidChildIndex(weekIndex, blocks.length)) {
            // caption is the ISO week of the Monday in the block's calendar week,
            // so Sunday-start weeks get the same number as Monday-start ones
            const monday = fromEpochDay(day + this.daysToMonday(dayCounter));
            blocks[weekIndex] = { caption: String(isoWeekOfYear(monday.year, monday.month, monday.day)), even };
          } else {
            this.logIndexOutOfBounds("week", weekIndex, blocks.length);
            filled = false;
          }
        }
        if (filled) {
          if (current && this.isValidChildIndex(weekIndex, blocks.length)) {
            blocks[weekIndex].current = true;
          }
          if (blocks.length > 0) {
            if (firstWeek && (weekday === Weekday.Last || lastBlock)) {
              blocks[0].first = true;
            } else if (lastBlock && rangeEnd && this.isValidChildIndex(weekIndex, blocks.length)) {
              blocks[weekIndex].last = true;
            }
          }
        }
      } else if (this.isValidChildIndex(index, blocks.length)) {
        blocks[index] = { caption: String(date.day), weekend: this.isWeekEnd(dayCounter), current };
      } else {
        this.logIndexOutOfBounds("day", index, blocks.length);
      }

      dayCounter = Math.max((dayCounter + 1) % 8, 1);
      index++;
    }
  }

  /*
   * True when the week block containing the first visible day is an even block
   * counted from the start of the range. startDay is the weekday of the range's
   * first day; the first block covers the days from it to the end of its week.
   */
  private isEvenWeek(startDate: Date, startDay: number): boolean {
    const visibleRangeNormalStartDate: Date = this.toNormalDate(startDate);
    if (this.normalStartDate.getTime() < visibleRangeNormalStartDate.getTime()) {
      const daysHidden: number = Math.floor(((visibleRangeNormalStartDate.getTime() - this.normalStartDate.getTime()) / DateTimeConstants.DAY_INTERVAL));
      // Days of the range's first week that are before the range start.
      const daysBeforeRangeInFirstWeek: number = (startDay - this.localeDataProvider.getFirstDayOfWeek() + DateTimeConstants.DAYS_IN_WEEK) % DateTimeConstants.DAYS_IN_WEEK;
      const weekIndex: number = Math.floor((daysHidden + daysBeforeRangeInFirstWeek) / DateTimeConstants.DAYS_IN_WEEK);
      return (weekIndex % 2) === 1;
    }
    return false;
  }

  /* Weekday (1 = Sunday ... 7 = Saturday) of the first visible day. */
  private getFirstDayOfVisibleRange(startDate: Date): number {
    const visibleRangeNormalStartDate: Date = this.toNormalDate(startDate);
    if (this.normalStartDate.getTime() < visibleRangeNormalStartDate.getTime()) {
      const days: number = Math.floor(((visibleRangeNormalStartDate.getTime() - this.normalStartDate.getTime()) / DateTimeConstants.DAY_INTERVAL));
      return ((this.firstDayOfRange - 1 + days) % 7) + 1;
    }
    return this.firstDayOfRange;
  }

  private logIndexOutOfBounds(indexName: string, index: number, childCount: number) {
    this.log(`${indexName} index ${index} out of bounds with childCount ${childCount}. Can't fill content.`);
  }

  private isValidChildIndex(index: number, childCount: number): boolean {
    return (index >= 0) && (index < childCount);
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'timeline-element': TimelineElement;
  }
}
