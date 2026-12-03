import { LitElement, html, css, nothing, PropertyValues } from 'lit';
import { customElement, property, query } from 'lit/decorators.js';
import { Resolution } from './model/Resolution.js';
import { Weekday } from './model/Weekday.js';
import { BlockRowData } from './model/blockRowData.js';
import { ILocaleDataProvider } from './model/ILocaleDataProvider.js';
import { IResolutionBlockFiller } from './model/IResolutionBlockFiller.js';
import { IResolutionBlockRegisterer } from './model/IResolutionBlockRegisterer.js';
import * as DateUtil from './util/dateTimeUtil.js';
import { DateTimeConstants } from './util/dateTimeUtil.js';
import * as ElementUtil from './util/elementUtil.js';
import { addDaysInZone, getZonedFields, isoWeekOfYear, parseWallTime, zonedWallTimeToInstant } from './util/zonedTime.js';
import { DefaultLocaleDataProvider } from './model/DefaultLocaleDataProvider.js';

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
  private static readonly STYLE_SPACER: string =    "spacer";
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
  /** Start Date of the timeline. Native Date object can be in "wrong" time zone, as it matches browser's time zone. */
  public internalInclusiveStartDateTime: Date;
  /** End Date of the timeline. */
  public internalInclusiveEndDateTime: Date; // internalEndDateTime may be adjusted for resolution
  /** Timezone for date and time formatting. Doesn't match with actual start and end Date object's time zone. */
  @property({ reflect: true}) 
  public timeZone: string = "Europe/London";
  @property({ reflect: true}) 
  public locale: string = "en-US";
  /** First day of the week, 1 (Sunday) to 7 (Saturday). */
  @property({ reflect: true, type: Number }) firstDayOfWeek: number = 1;
  @property({ reflect: true, type: Boolean }) twelveHourClock: boolean = false;

  @property() minWidth: number;

  @property() normalStartDate: Date;
  @property() normalEndDate: Date;
  @property() lastDayOfWeek: number;
  /* First day of the whole range. Allowed values are 1-7. 1 is Sunday. Required with {@link Resolution#Week} and weekend tracking. */
  @property() firstDayOfRange: number;
  /* First hour of the range. Allowed values are 0-23. Required with {@link Resolution#Hour}. */
  @property() firstHourOfRange: number;
  @property({ reflect: true }) scrollContainerId: string;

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
   * Month/Year resolution only: number of days in each resolution block, the
   * date of the first day in each block and a key ('yyyy-MM' or 'yyyy')
   * identifying the block. Blocks have variable length (28-31 or 365-366 days,
   * first and last block may be partial).
   */
  private resBlockDayCounts: number[] = [];
  private resBlockStartDates: Date[] = [];
  private resBlockKeys: string[] = [];
  private firstDay: boolean;
  private timelineOverflowingHorizontally: boolean;
  private monthFormat: string;
  private yearFormat: string;
  private weekFormat: string;
  private dayFormat: string;

  /*
   * resolutionDiv contains the resolution specific elements that represents a
   * timeline's sub-parts like hour, day or week.
   */
  @query('#resolutionDiv')
  public resolutionDiv: HTMLDivElement;
  private resSpacerDiv: HTMLDivElement;
  private spacerBlocks: HTMLDivElement[] = [];

  private yearRowData: BlockRowData = new BlockRowData();
  private monthRowData: BlockRowData = new BlockRowData();
  // days/daysLength are needed only with resolutions smaller than Day.
  private dayRowData: BlockRowData = new BlockRowData();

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
  private calcPixels: boolean = false;
  private positionLeft: number = 0;

  private setPositionForEachBlock: boolean = false;

  private firstWeekBlockHidden: boolean = false;

  private ie: boolean = false; // deprecated property

  private lazyResolutionPaint: ReturnType<typeof setTimeout>;

  /* directlyInsideScrollContainer: 
      true: timeline element is a child element inside a container with scroll bar. 
      false: timeline.style.left is adjusted by scrollHandler. */
  private directlyInsideScrollContainer: boolean = true;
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
        border-right: 1px solid #A9A9A9;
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
        border-right: 1px solid #A9A9A9;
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

  render() {
    return html`
      ${this.yearBlocks()}
      ${this.monthBlocks()}
      ${this.dayBlocks()}
      <div id="resolutionDiv" class="row resolution"></div>`;
  }
  
  yearBlocks() {
    if (this.isYearRowVisible()) {
      return this.timelineBlocks(this.yearRowData, TimelineElement.STYLE_YEAR);
    }
    return nothing;
  }

  monthBlocks() {
    if (this.isMonthRowVisible()) {
      return this.timelineBlocks(this.monthRowData, TimelineElement.STYLE_MONTH);
    }
    return nothing;
  }

  dayBlocks() {
    if (this.isDayRowVisible()) {
      return this.timelineBlocks(this.dayRowData, TimelineElement.STYLE_DAY);
    }
    return nothing;
  }

  shouldUpdate(changedProperties: PropertyValues<this>) {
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

  willUpdate(changedProps: PropertyValues<this>) {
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
  updateTimeLine(resolution: Resolution, startDate: Date, endDate: Date,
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

  resetDateRange(startDate: Date, endDate: Date) {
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

  registerScrollHandler() {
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

  setupScrollContainer(): HTMLElement | Window {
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
    if(!scrollContainer) {
      scrollContainer = this.getParentElement(this);
      this.directlyInsideScrollContainer = true;
      if(scrollContainer === document.body) {
        return window; // window scrolls by default, not body
      }
    }
    return scrollContainer;
  }

  clear() {
    this.spacerBlocks = [];
    this.yearRowData.clear();
    this.monthRowData.clear();
    this.dayRowData.clear();
  }

  calculateResolutionMinWidth(): number {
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

  registerHourResolutionBlock() {
    this.blocksInRange++;
    this.resolutionBlockCount++;
  }

  registerDayResolutionBlock() {
    this.blocksInRange++;
    this.resolutionBlockCount++;
  }

  registerWeekResolutionBlock(index: number, weekDay: Weekday, lastBlock: boolean, firstWeek: boolean) {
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
   * started whenever the month (or year) of the given date changes.
   */
  registerMonthOrYearResolutionBlock(index: number, date: Date) {
    const key: string = this.getMonthOrYearResolutionBlockKey(date);
    const lastIndex: number = this.resBlockKeys.length - 1;
    if (index == 0 || lastIndex < 0 || this.resBlockKeys[lastIndex] !== key) {
      this.resolutionBlockCount++;
      this.resBlockKeys.push(key);
      this.resBlockStartDates.push(date);
      this.resBlockDayCounts.push(1);
    } else {
      this.resBlockDayCounts[lastIndex]++;
    }
    this.firstResBlockCount = this.resBlockDayCounts[0];
    this.lastResBlockCount = this.resBlockDayCounts[this.resBlockDayCounts.length - 1];
    this.blocksInRange++;
  }

  /* Returns 'yyyy-MM' key for Month resolution and 'yyyy' key for Year resolution. */
  getMonthOrYearResolutionBlockKey(date: Date): string {
    return this.localeDataProvider.formatDate(date, this.resolution === Resolution.Year ? "yyyy" : "yyyy-MM");
  }

  isMonthOrYearResolution(): boolean {
    return this.resolution === Resolution.Month || this.resolution === Resolution.Year;
  }

  /* Year row is hidden with Year resolution as the resolution row shows years already. */
  isYearRowVisible(): boolean {
    return this.yearRowVisible && this.resolution !== Resolution.Year;
  }

  /* Month row is hidden with Month and Year resolutions: Month resolution row shows months already,
   * and Year resolution shows a single year row. */
  isMonthRowVisible(): boolean {
    return this.monthRowVisible && !this.isMonthOrYearResolution();
  }

  timelineBlocks(rowData: BlockRowData, style: string) {
    const itemTemplates = [];
    for (const entry of rowData.getBlockEntries()) {
      itemTemplates.push(html`${entry[1]}`);
    }
    if (this.isAlwaysCalculatePixelWidths()) {
      itemTemplates.push(html`${this.createSpacerBlock(style)}`);
    }
    return itemTemplates;
  }

  /**
 * Returns true if Widget is set to calculate widths by itself. Default is
 * false.
 *
 * @return
 */
  isAlwaysCalculatePixelWidths(): boolean {
    return this.calcPixels;
  }

  createSpacerBlock(className: string): HTMLDivElement {
      const block: HTMLDivElement = document.createElement('div');
      block.classList.add(TimelineElement.STYLE_ROW, className, TimelineElement.STYLE_SPACER);
      block.innerText = " ";
      block.style.display = "none"; // not visible by default
      this.spacerBlocks.push(block);
      return block;
  }

  /** Clears Daylight saving time adjustment from the given time. */
  toNormalDate(zonedDate: Date): Date {
    return DateUtil.toNormalDate(zonedDate, this.localeDataProvider.getDaylightAdjustment(zonedDate));
  }

  getParentElement(node: Node): HTMLElement {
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

  getDay(date: Date): string {
    // by adjusting the date to the middle of the day before formatting is a
    // workaround to avoid DST issues with DateTimeFormatter.
    const adjusted: Date = DateUtil.adjustToMiddleOfDay(date, this.localeDataProvider.getTimeZone());
    return this.localeDataProvider.formatDate(adjusted, "d");
  }

  getYear(date: Date): string {
      return this.localeDataProvider.formatDate(date, "yyyy");
  }

  getMonth(date: Date): number {
      const m: string = this.localeDataProvider.formatDate(date, "M");
      return parseInt(m) - 1;
  }

  isWeekEnd(dayCounter: number): boolean {
    return dayCounter == 1 || dayCounter == 7;
  }

  key(prefix: string, rowData: BlockRowData): string {
    return prefix + "_" + (rowData.size());
  }

  newKey(prefix: string, rowData: BlockRowData): string {
    return prefix + "_" + (rowData.size() + 1);
  }

  addBlock(current: string, target: string, date: Date, rowData: BlockRowData, operation: (target: string, value: string, date: Date) => void): string {
    let key: string;
    if (target !== current) {
      current = target;
      key = this.newKey("" + current, rowData);
      operation(target, key, date);
    } else {
      key = this.key("" + current, rowData);
      rowData.setBlockLength(key, rowData.getBlockLength(key) + 1);
    }
    return current;
  }

  addDayBlock(currentDay: string, date: Date): string {
    const day: string = this.getDay(date);

    return this.addBlock(currentDay, day, date, this.dayRowData, (day: string, key: string, date: Date) => {
      const block: HTMLDivElement = this.addDayBlockElement(key, this.formatDayCaption(day, date));
      block.dataset.day = this.localeDataProvider.formatDate(date, TimelineElement.CURRENT_DAY_FORMAT);
    });
  }

  addMonthBlock(currentMonth: string, date: Date): string {
    const month: number = this.getMonth(date);

    return this.addBlock(currentMonth, ""+month, date, this.monthRowData, (target: string, key: string, date: Date) => {
      this.addMonthBlockElement(key, this.formatMonthCaption(month, date));
    });
  }

  addYearBlock(currentYear: string, date: Date): string {
    const year: string = this.getYear(date);

    return this.addBlock(currentYear, year, date, this.yearRowData, (year: string, key: string, date: Date) => {
      this.addYearBlockElement(key, this.formatYearCaption(year, date));
    });
  }

  addMonthBlockElement(key: string, text: string) {
    this.createTimelineBlock(key, text, TimelineElement.STYLE_MONTH, this.monthRowData);
  }

  addYearBlockElement(key: string, text: string) {
    this.createTimelineBlock(key, text, TimelineElement.STYLE_YEAR, this.yearRowData);
  }

  addDayBlockElement(key: string, text: string): HTMLDivElement {
    return this.createTimelineBlock(key, text, TimelineElement.STYLE_DAY, this.dayRowData);
  }

  createTimelineBlock(key: string, text: string, styleSuffix: string, rowData: BlockRowData): HTMLDivElement {
      const div: HTMLDivElement = document.createElement('div');
      div.classList.add(TimelineElement.STYLE_ROW, styleSuffix);
      div.innerText = text;
      rowData.setBlockLength(key, 1);
      rowData.setBlock(key, div);
      return div;
  }

  formatDayCaption(day: string, date: Date): string {
      if (!this.dayFormat || this.dayFormat === "") {
          return day;
      }
      return this.localeDataProvider.formatDate(date, this.dayFormat);
  }

  formatYearCaption(year: string, date: Date): string {
      if (!this.yearFormat || this.yearFormat === "") {
          return year;
      }
      return this.localeDataProvider.formatDate(date, this.yearFormat);
  }

  formatWeekCaption(date: Date): string {
      if (!this.weekFormat || this.weekFormat === "") {
          // ISO week of the calendar date in the timeline's zone.
          const { year, month, day } = getZonedFields(date, this.localeDataProvider.getTimeZone());
          return "" + isoWeekOfYear(year, month, day);
      }
      return this.localeDataProvider.formatDate(date, this.weekFormat);
  }

  formatMonthCaption(month: number, date: Date): string {
      if (!this.monthFormat || this.monthFormat === "") {
          return this.monthNames[month];
      }
      return this.localeDataProvider.formatDate(date, this.monthFormat);
  }

  getWeekday(dayCounter: number): Weekday {
      if (dayCounter === this.localeDataProvider.getFirstDayOfWeek()) {
          return Weekday.First;
      }
      if (dayCounter === this.lastDayOfWeek) {
          return Weekday.Last;
      }
      return Weekday.Between;
  }

  prepareTimelineForHourResolution(startDate: Date, endDate: Date) {
    const timeline = this;
    this.firstDay = true;
    let hourCounter: number = this.firstHourOfRange;
    this.prepareTimelineForHour(DateTimeConstants.HOUR_INTERVAL, startDate, endDate, <IResolutionBlockRegisterer>{

      registerResolutionBlock(index: number, date: Date, currentYear: string, lastTimelineBlock: boolean) {
        timeline.registerHourResolutionBlock();
        hourCounter = Math.max((hourCounter + 1) % 25, 1);
      }
    });
  }

  prepareTimelineForHour(interval: number, startDate: Date, endDate: Date, resBlockRegisterer: IResolutionBlockRegisterer) {
    this.blocksInRange = 0;
    this.resolutionBlockCount = 0;
    this.firstResBlockCount = 0;
    this.lastResBlockCount = 0;
    let currentYear = null;
    let currentMonth = null;
    let currentDay = null;
    let pos: Date = startDate;
    const end: Date = endDate;
    let index: number = 0;
    let lastTimelineBlock: boolean;
    let date: Date;

    while (pos.getTime() <= end.getTime()) {
      date = pos;
      const nextHour: Date = new Date(pos.getTime() + interval);
      lastTimelineBlock = nextHour.getTime() > end.getTime();

      resBlockRegisterer.registerResolutionBlock(index, date, currentYear, lastTimelineBlock);

      if (this.yearRowVisible) {
        currentYear = this.addYearBlock(currentYear, date);
      }
      if (this.monthRowVisible) {
        currentMonth = this.addMonthBlock(currentMonth, date);
      }
      if (this.isDayRowVisible()) {
        currentDay = this.addDayBlock(currentDay, date);
      }
      pos = nextHour;
      index++;
    }
  }

  prepareTimelineForDayOrWeekResolution(startDate: Date, endDate: Date) {
    const timeline = this;
    let dayCounter: number = this.firstDayOfRange;
    let weekday: Weekday;
    let firstWeek: boolean = true;
    this.resBlockDayCounts = [];
    this.resBlockStartDates = [];
    this.resBlockKeys = [];
    this.prepareTimelineForDayOrWeek(DateTimeConstants.DAY_INTERVAL, startDate, endDate, <IResolutionBlockRegisterer>{
      registerResolutionBlock: function (index: number, date: Date, currentYear: string, lastTimelineBlock: boolean) {

        weekday = timeline.getWeekday(dayCounter);

        if (timeline.isMonthOrYearResolution()) {
          timeline.registerMonthOrYearResolutionBlock(index, date);
        } else if (timeline.resolution === Resolution.Week) {
          timeline.registerWeekResolutionBlock(index, weekday, lastTimelineBlock, firstWeek);
          if (firstWeek && (weekday === Weekday.Last || lastTimelineBlock)) {
            firstWeek = false;
          }
        } else {
          timeline.registerDayResolutionBlock();
        }

        dayCounter = Math.max((dayCounter + 1) % 8, 1);
      }
    });
  }

  prepareTimelineForDayOrWeek(interval: number, startDate: Date, endDate: Date,
          resBlockRegisterer: IResolutionBlockRegisterer) {
      this.blocksInRange = 0;
      this.resolutionBlockCount = 0;
      this.firstResBlockCount = 0;
      this.lastResBlockCount = 0;
      let currentYear: string = null;
      let currentMonth: string = null;
      let currentDay: string = null;
      const timeZone: string = this.localeDataProvider.getTimeZone();
      // One block per calendar day, positioned at 12:00 wall-clock time. Stepping by
      // calendar days in the zone handles 23h/25h DST switch days.
      let date: Date = DateUtil.adjustToMiddleOfDay(startDate, timeZone);
      const end: Date = endDate;
      let index: number = 0;
      let lastTimelineBlock: boolean = false;

      while (!lastTimelineBlock) {
          const next: Date = addDaysInZone(date, 1, timeZone);
          lastTimelineBlock = next.getTime() > end.getTime();

          resBlockRegisterer.registerResolutionBlock(index, date, currentYear, lastTimelineBlock);

          if (this.isYearRowVisible()) {
              currentYear = this.addYearBlock(currentYear, date);
          }
          if (this.isMonthRowVisible()) {
              currentMonth = this.addMonthBlock(currentMonth, date);
          }
          if (this.isDayRowVisible()) {
              currentDay = this.addDayBlock(currentDay, date);
          }
          date = next;
          index++;
      }
  }

  isDayRowVisible(): boolean {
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

    let width: number = this.getResolutionDivWidth();
    if (this.isAlwaysCalculatePixelWidths() && this.containsResBlockSpacer()) {
      width = width - ElementUtil.getWidth(this.resSpacerDiv);
    }
    return width;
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
   * percentage for a date ( {@link Date#getTime()}).
   * <p>
   * May return '2.123456%' or 'calc(2.123456%)' if IE;
   *
   * @param date
   *            Target date in milliseconds.
   * @param contentWidth
   *            Width of the content that the given 'date' is relative to.
   * @return Left offset as a String value.
   */
  public getLeftPositionPercentageStringForDate(date: Date, contentWidth: number): string {
    const timelineLeft: number = this.getLeftPositionForDate(date);
    const relativeLeft: number = this.convertRelativeLeftPosition(timelineLeft, contentWidth);

    const width: number = this.getResolutionWidth();
    if (width <= 0) {
      return "0%"; // not rendered (yet)
    }
    const calc: string = this.createCalcCssValue(width, relativeLeft);

    if (calc != null) {
      return calc;
    }
    return (100.0 / width) * relativeLeft + "%";
  }

  public getLeftPositionPercentageStringForDateRange(date: Date, rangeWidth: number, rangeStartDate: Date,
    rangeEndDate: Date): string {
    if (!(rangeWidth > 0)) {
      return "0%"; // e.g. parent element not rendered (yet)
    }
    const rangeLeft: number = this.getLeftPositionForDateRange(date, rangeWidth, rangeStartDate, rangeEndDate);
    const width: number = rangeWidth;
    const calc: string = this.createCalcCssValue(width, rangeLeft);

    if (calc != null) {
      return calc;
    }
    return (100.0 / width) * rangeLeft + "%";
  }

  /**
   * Calculate CSS value for 'width' property matching date interval inside
   * the time-line. Returns percentage value. Interval is in milliseconds.
   * <p>
   * May return '2.123456%' or 'calc(2.123456%)' if IE;
   *
   * @param interval
   *            Date interval in milliseconds.
   * @return
   */
  public getWidthPercentageStringForDateInterval(interval: number): string {
    const range: number = this.internalInclusiveEndDateTime.getTime() - this.internalInclusiveStartDateTime.getTime();
    return this.getWidthPercentageStringForDateIntervalForRange(interval, range);
  }

  /** @see #getWidthPercentageStringForDateInterval(long) */
  public getWidthPercentageStringForDateIntervalForRange(interval: number, range: number): string {
    if (!(range > 0)) {
      return "0%"; // e.g. zero-length parent range
    }
    const calc: string = this.createCalcCssValue(range, interval);
    if (calc != null) {
      return calc;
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
    return this.getLeftPositionForDateRange(date, this.getResolutionWidth(), this.internalInclusiveStartDateTime, this.internalInclusiveEndDateTime);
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
    let range: number = this.normalEndDate.getTime() - this.normalStartDate.getTime();
    if (noticeDST) {
      range = this.adjustDateRangeByDST(range);
    }
    const p: number = range / width;
    const offset: number = p * left;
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

  adjustDateRangeByDST(range: number): number {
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
      if(!this.directlyInsideScrollContainer) {
        this.style.left = -this.positionLeft + "px";
      }
      this.lazyResolutionPaint = setTimeout(() => this.fillVisibleTimeline(), 20);
  }
  
  /**
   * Re-calculates required widths for this widget.
   * <p>
   * Re-creates and fills the visible part of the resolution element.
   */
  updateWidths() {
      if (this.resolutionDiv == null) {
          this.log("TimelineElement is not ready for updateWidths() call. Call update(...) instead.");
          return;
      }
      this.log("TimelineElement Started updating widths.");

      // start by clearing old content in resolution element
      while (this.resolutionDiv.firstChild) {
        this.resolutionDiv.removeChild(this.resolutionDiv.lastChild);
      }

      this.setMinWidth(this.blocksInRange * this.minResolutionWidth);

      // update horizontal overflow state here, after min-width is updated.
      this.updateTimelineOverflowingHorizontally();

      this.createTimelineElementsOnVisibleArea();
      // fill timeline
      this.fillVisibleTimeline();

      // remove spacer block if it exist
      this.removeResolutionSpacerBlock();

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
      let pct: string = this.createCalcCssValue(this.resolutionBlockCount, null);
      if (this.resolution === Resolution.Week) {
        this.resBlockMinWidthPx = DateTimeConstants.DAYS_IN_WEEK * this.minResolutionWidth;
        this.resBlockWidthPercentage = this.dayWidthPercentage * DateTimeConstants.DAYS_IN_WEEK;
        pct = this.createCalcCssValue(this.blocksInRange, DateTimeConstants.DAYS_IN_WEEK);
      } else if (this.isMonthOrYearResolution()) {
        // Month and year blocks have variable widths; these values represent an average block.
        this.resBlockMinWidthPx = this.calculateMinimumResolutionBlockWidth();
        this.resBlockWidthPercentage = 100.0 / this.resolutionBlockCount;
      }

      // update resolution block widths
      if (this.isMonthOrYearResolution()) {
        this.updateMonthOrYearResolutionBlockWidths();
      } else {
        this.updateResolutionBlockWidths(pct);
      }

      if (this.isYearRowVisible()) {
          // update year block widths
          this.updateBlockWidths(this.yearRowData);
      }

      if (this.isMonthRowVisible()) {
          // update month block widths
          this.updateBlockWidths(this.monthRowData);
      }

      if (this.isDayRowVisible()) {
        this.updateBlockWidths(this.dayRowData);
      }

      if (this.isAlwaysCalculatePixelWidths()) {
        this.updateSpacerBlocks(this.dayOrHourWidthPx);
      }

      this.log("TimelineElement Widths are updated.");
  }

  updateBlockWidths(rowData: BlockRowData) {
    for (const entry of rowData.getBlockEntries()) {
      this.setWidth(entry[1], rowData.getBlockLength(entry[0]));
    }
  }

  updateSpacerBlocks(dayWidthPx: number) {
    const spaceLeft: number = this.getResolutionDivWidth() - (this.blocksInRange * dayWidthPx);
    if (spaceLeft > 0) {
      for (const e of this.spacerBlocks) {
        e.style.removeProperty("display");
        e.style.width = spaceLeft + "px";
      }

      this.resSpacerDiv = this.createResolutionBlock();
      this.resSpacerDiv.classList.add(TimelineElement.STYLE_SPACER);
      this.resSpacerDiv.style.width = spaceLeft + "px";
      this.resSpacerDiv.innerText = " ";
      this.resolutionDiv.appendChild(this.resSpacerDiv);
    } else {
      this.hideSpacerBlocks();
    }
  }

  hideSpacerBlocks() {
    for (const e of this.spacerBlocks) {
      e.style.display = "none";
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
  setMinWidth(minWidth: number) {
      this.minWidth = minWidth;
      this.style.minWidth = this.minWidth + "px";
      this.resolutionDiv.style.minWidth = this.minWidth + "px";
  }

  /**
   * Returns true if the timeline is overflowing the parent's width. This
   * works only when this widget is attached to some parent.
   *
   * @return True when timeline width is more than the parent's width (@see
   *         {@link Element#getClientWidth()}).
   */
  isTimelineOverflowingHorizontally(): boolean {
    return this.timelineOverflowingHorizontally;
  }

  /**
  * Update horizontal overflow state.
  */
  updateTimelineOverflowingHorizontally() {
    this.timelineOverflowingHorizontally = (ElementUtil.getWidth(this.resolutionDiv) > ElementUtil.getWidth(this.getParentElement(this)));
  }

  createTimelineElementsOnVisibleArea() {
    // create place holder elements that represents weeks/days/hours
    // depending on the resolution in the timeline.
    // Only visible blocks are created, and only once, content will change
    // on scroll.

    // first: detect how many blocks we can fit in the screen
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
        blocks += 2;
      }
    }

    let element: HTMLDivElement = null;
    for (let i = 0; i < blocks; i++) {
      switch (this.resolution) {
        case Resolution.Hour:
          element = this.createHourResolutionBlock();
          break;
        case Resolution.Day:
          element = this.createDayResolutionBlock();
          break;
        case Resolution.Week:
          element = this.createWeekResolutionBlock();
          break;
        case Resolution.Month:
          element = this.createMonthResolutionBlock();
          break;
        case Resolution.Year:
          element = this.createYearResolutionBlock();
          break;
      }
      this.resolutionDiv.appendChild(element);
    }

    this.log(`TimelineElement Added ${blocks} visible timeline elements for resolution ${Resolution[this.resolution]}`);
  }

  calculateMinimumResolutionBlockWidth(): number {
    if (this.resolution === Resolution.Week) {
      return DateTimeConstants.DAYS_IN_WEEK * this.minResolutionWidth;
    } else if (this.resolution === Resolution.Month) {
      return TimelineElement.AVERAGE_DAYS_IN_MONTH * this.minResolutionWidth;
    } else if (this.resolution === Resolution.Year) {
      return TimelineElement.AVERAGE_DAYS_IN_YEAR * this.minResolutionWidth;
    }
    return this.minResolutionWidth;
  }

  createResolutionBlock(): HTMLDivElement {
    const resBlock: HTMLDivElement = document.createElement('div');
    resBlock.classList.add("col");
    return resBlock;
  }

  createHourResolutionBlock(): HTMLDivElement {
    const resBlock: HTMLDivElement = this.createResolutionBlock();
    resBlock.classList.add("h", TimelineElement.STYLE_CENTER);
    return resBlock;
  }

  createDayResolutionBlock(): HTMLDivElement {
    const resBlock: HTMLDivElement = this.createResolutionBlock();
    resBlock.classList.add(TimelineElement.STYLE_CENTER);
    return resBlock;
  }

  createWeekResolutionBlock(): HTMLDivElement {
    const resBlock: HTMLDivElement = this.createResolutionBlock();
    resBlock.classList.add("w", TimelineElement.STYLE_CENTER);
    return resBlock;
  }

  createMonthResolutionBlock(): HTMLDivElement {
    // width is set explicitly for each block, see updateMonthOrYearResolutionBlockWidths()
    const resBlock: HTMLDivElement = this.createResolutionBlock();
    resBlock.classList.add(TimelineElement.STYLE_MONTH_RES);
    return resBlock;
  }

  createYearResolutionBlock(): HTMLDivElement {
    // width is set explicitly for each block, see updateMonthOrYearResolutionBlockWidths()
    const resBlock: HTMLDivElement = this.createResolutionBlock();
    resBlock.classList.add(TimelineElement.STYLE_YEAR_RES);
    return resBlock;
  }

  fillVisibleTimeline() {
    if (this.isMonthOrYearResolution()) {
      // all month/year blocks exist and are positioned statically; scrolling needs no re-positioning.
      this.showAllResolutionBlocks();
    } else if (this.isTimelineOverflowingHorizontally()) {
      this.showResolutionBlocksOnView();
    } else {
      this.showAllResolutionBlocks();
    }
  }

  showResolutionBlocksOnView() {
    const positionLeftSnapshot: number = this.positionLeft;
    let datePos: number = positionLeftSnapshot;
    this.firstWeekBlockHidden = false;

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
    this.fillTimelineForResolution(leftDate,
      new Date(Math.min(this.internalInclusiveEndDateTime.getTime(), this.getDateForLeftPositionNoticeDST(datePos + containerWidth, noticeDst).getTime())), left);

    this.style.setProperty("--timeline-col-position", "relative");
    this.style.setProperty("--timeline-col-left", left + "px");

    this.log(`TimelineElement Updated visible timeline elements for horizontal scroll position ${left} (plus ${datePos-left} to center-of-first-block)`);
  }

  showAllResolutionBlocks() {
    this.style.setProperty("--timeline-col-position", "relative");
    this.style.setProperty("--timeline-col-left", "0px");
    this.fillTimelineForResolution(this.internalInclusiveStartDateTime, this.internalInclusiveEndDateTime, 0);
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

  updateCurrentDayString() {
    this.currentDayString = (this.currentDateVisible && this.localeDataProvider)
      ? this.localeDataProvider.formatDate(new Date(), TimelineElement.CURRENT_DAY_FORMAT)
      : null;
    this.currentHourString = (this.currentDateVisible && this.localeDataProvider)
      ? this.localeDataProvider.formatDate(new Date(), TimelineElement.CURRENT_HOUR_FORMAT)
      : null;
  }

  isCurrentDay(date: Date): boolean {
    return this.currentDayString != null && date != null
      && this.localeDataProvider.formatDate(date, TimelineElement.CURRENT_DAY_FORMAT) === this.currentDayString;
  }

  isCurrentHour(date: Date): boolean {
    // Compare the hour bucket in the configured time zone, so the result does
    // not depend on where inside the hour the given date falls.
    return this.currentHourString != null && date != null
      && this.localeDataProvider.formatDate(date, TimelineElement.CURRENT_HOUR_FORMAT) === this.currentHourString;
  }

  setCurrentStyle(element: HTMLElement, current: boolean) {
    if (current) {
      element.classList.add(TimelineElement.STYLE_CURRENT);
    } else {
      element.classList.remove(TimelineElement.STYLE_CURRENT);
    }
  }

  updateDayRowCurrentStyles() {
    if (!this.isDayRowVisible()) {
      return;
    }
    for (const entry of this.dayRowData.getBlockEntries()) {
      const block: HTMLElement = <HTMLElement>entry[1];
      this.setCurrentStyle(block, this.currentDayString != null && block.dataset.day === this.currentDayString);
    }
  }

  fillTimelineForResolution(startDate: Date, endDate: Date, left: number) {
    this.updateCurrentDayString();
    this.updateDayRowCurrentStyles();
    if (this.isMonthOrYearResolution()) {
      this.fillTimelineForMonthOrYearResolution();
    } else if (this.resolution === Resolution.Day || this.resolution === Resolution.Week) {
      this.fillTimelineForDayResolution(startDate, endDate, left);
    } else if (this.resolution == Resolution.Hour) {
      this.fillTimelineForHourResolution(startDate, endDate, left);
    } else {
      console.warn("TimelineElement resolution " + (this.resolution != null ? Resolution[this.resolution] : "null")
        + " is not supported");
      return;
    }
    this.log("TimelineElement Filled new data and styles to visible timeline elements");
  }

  isFirstResBlockShort(): boolean {
    return this.firstResBlockCount > 0 && ((this.resolution === Resolution.Week && this.firstResBlockCount < DateTimeConstants.DAYS_IN_WEEK));
  }

  isLastResBlockShort(): boolean {
    return this.lastResBlockCount > 0 && ((this.resolution === Resolution.Week && this.lastResBlockCount < DateTimeConstants.DAYS_IN_WEEK));
  }

  getScrollOverflowForResolutionBlock(positionLeftSnapshot: number, left: number, firstResBlockShort: boolean): number {
    let overflow: number;
    if (firstResBlockShort && left <= this.getFirstResolutionElementWidth()) {
      overflow = this.getScrollOverflowForShortFirstResolutionBlock(positionLeftSnapshot);
    } else {
      overflow = this.getScrollOverflowForRegularResoultionBlock(positionLeftSnapshot, firstResBlockShort);
    }
    return overflow;
  }

  getScrollOverflowForRegularResoultionBlock(positionLeftSnapshot: number, firstResBlockShort: boolean): number {
    let overflow: number;
    const firstBlockWidth: number = this.getFirstResolutionElementWidth();
    const positionLeft: number = (positionLeftSnapshot - (firstResBlockShort ? firstBlockWidth : 0));
    overflow = positionLeft % this.resBlockWidthPx;
    if (firstResBlockShort) {
      overflow += firstBlockWidth;
      this.firstWeekBlockHidden = true;
    }
    return overflow;
  }

  getScrollOverflowForShortFirstResolutionBlock(positionLeftSnapshot: number): number {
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
   * Returns a width of the first resolution block.
   *
   * @return
   */
  getFirstResolutionElementWidth(): number {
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

  getFirstResolutionElement(): HTMLElement {
    if (this.resolutionDiv.hasChildNodes()) {
      return <HTMLElement>this.resolutionDiv.firstElementChild;
    }
    return null;
  }

  getLastResolutionElement(): HTMLElement {
    const div: HTMLDivElement = this.resolutionDiv;
    if (!div) {
      return null;
    }
    const nodeList: NodeListOf<ChildNode> = div.childNodes;
    if (!nodeList) {
      return null;
    }
    const blockCount: number = nodeList.length;
    if (blockCount < 1) {
      return null;
    }
    if (this.containsResBlockSpacer()) {
      const index: number = blockCount - 2;
      if (blockCount > 1 && index >= 0) {
        return <HTMLElement>this.resolutionDiv.childNodes.item(index);
      }
      return null;
    }
    return <HTMLElement>this.resolutionDiv.lastChild;
  }

  containsResBlockSpacer(): boolean {
    return this.resSpacerDiv != null && this.resSpacerDiv.parentElement
      && this.resSpacerDiv.parentElement === this.resolutionDiv;
  }

  removeResolutionSpacerBlock() {
    if (this.containsResBlockSpacer()) {
      this.resSpacerDiv.parentNode.removeChild(this.resSpacerDiv);
    }
  }

  /*
 * Calculates either day or hour resolution block width depending on the
 * current resolution.
 */
  calculateDayOrHourResolutionBlockWidthPx(blockCount: number): number {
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
  calculateActualResolutionBlockWidthPx(dayOrHourBlockWidthPx: number): number {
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
  adjustLeftPositionForDateDetection(left: number): number {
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

  createCalcCssValue(v: number, multiplier: number): string {
    if (this.ie) {
      // see comments in createCalcCssValue(int, Integer)
      const percents: number = 100.0 / v * multiplier;
      return "calc(" + percents + "%)";
    }
    return null;
  }

  updateResolutionBlockWidths(pct: string) {
    if (this.setPositionForEachBlock) {
      if (!this.isTimelineOverflowingHorizontally()) {
        this.resolutionDiv.style.display = "flex";
      } else {
        this.resolutionDiv.style.removeProperty("display");
      }
      const firstResBlockIsShort: boolean = this.isFirstResBlockShort();
      const lastResBlockIsShort: boolean = this.isLastResBlockShort();
      // when setPositionForEachBlock is true, set width for each block explicitly.
      let count: number = this.resolutionDiv.childElementCount;
      if (this.containsResBlockSpacer()) {
        count--;
      }
      const lastIndex: number = count - 1;
      let i: number;
      let resBlock: HTMLElement;
      for (i = 0; i < count; i++) {
        resBlock = <HTMLElement>this.resolutionDiv.childNodes.item(i);

        // first and last week blocks may be thinner than other
        // resolution blocks.
        if (firstResBlockIsShort && i == 0) {
          this.setWidth(resBlock, this.firstResBlockCount);
        } else if (lastResBlockIsShort && i == lastIndex) {
          this.setWidth(resBlock, this.lastResBlockCount);
        } else {
          this.setWidthPct(this.resBlockWidthPx, pct, resBlock);
        }
      }

    } else {
      // set widths by updating injected styles in one place. Faster than
      // setting widths explicitly for each element.
      const center: string = this.getWidthStyleValue(pct);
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
  }

  /*
   * Sets the width explicitly for each Month/Year resolution block based on
   * the number of days in the block. Blocks are kept vertically in-line with
   * the day based year and month rows.
   */
  updateMonthOrYearResolutionBlockWidths() {
    this.resolutionDiv.style.removeProperty("display");
    const count: number = Math.min(this.resolutionDiv.childElementCount, this.resBlockDayCounts.length);
    for (let i = 0; i < count; i++) {
      const resBlock: HTMLElement = <HTMLElement>this.resolutionDiv.children.item(i);
      if (resBlock === this.resSpacerDiv) {
        continue;
      }
      this.setWidth(resBlock, this.resBlockDayCounts[i]);
    }
  }

  getWidth(multiplier: number): string {
    if (this.isTimelineOverflowingHorizontally()) {
      return (multiplier * this.minResolutionWidth) + "px";
    } else {
      if (this.isAlwaysCalculatePixelWidths()) {
        return multiplier * this.dayOrHourWidthPx + "px";
      } else {
        return this.getCssPercentageWidth(this.blocksInRange, this.dayWidthPercentage, multiplier);
      }
    }
  }

  setWidth(element: HTMLElement, multiplier: number) {
    if (this.isTimelineOverflowingHorizontally()) {
      element.style.width = (multiplier * this.minResolutionWidth) + "px";
    } else {
      if (this.isAlwaysCalculatePixelWidths()) {
        element.style.width = (multiplier * this.dayOrHourWidthPx) + "px";
      } else {
        this.setCssPercentageWidth(element, this.blocksInRange, this.dayWidthPercentage, multiplier);
      }
    }
  }

  setWidthPct(resBlockWidthPx: number, pct: string, element: HTMLElement) {
    if (this.isTimelineOverflowingHorizontally()) {
      element.style.width = this.resBlockMinWidthPx + "px";
    } else {
      if (this.isAlwaysCalculatePixelWidths()) {
        element.style.width = resBlockWidthPx + "px";
      } else {
        if (this.ie) {
          element.style.flex = "1";
        }
        this.setCssPercentageWidthFor(element, this.resBlockWidthPercentage, pct);
      }
    }
  }

  setCssPercentageWidth(element: HTMLElement, daysInRange: number, width: number, position: number) {
    const pct: string = this.createCalcCssValue(daysInRange, position);
    this.setCssPercentageWidthFor(element, position * width, pct);
  }

  getCssPercentageWidth(daysInRange: number, width: number, position: number): string {
    const pct: string = this.createCalcCssValue(daysInRange, position);
    return this.getPercentageWidthString(position * width, pct);
  }

  setCssPercentageWidthFor(element: HTMLElement, nValue: number, pct: string) {
    if (pct) {
      element.style.width = pct;
    } else {
      element.style.width = nValue + "%";
    }
  }

  getPercentageWidthString(nValue: number, pct: string): string {
    if (pct) {
      return pct;
    } else {
      return nValue + "%";
    }
  }

  getWidthStyleValue(pct: string): string {
    if (this.isTimelineOverflowingHorizontally()) {
      return this.resBlockMinWidthPx + "px";
    } else {
      if (this.isAlwaysCalculatePixelWidths()) {
        return this.resBlockWidthPx + "px";
      } else {
        return this.getPercentageWidthString(this.resBlockWidthPercentage, pct);
      }
    }
  }

  /*
   * Fills captions and styles for all Month/Year resolution blocks. Uses block
   * data collected in prepareTimelineForDayOrWeekResolution().
   */
  fillTimelineForMonthOrYearResolution() {
    const childCount: number = this.resolutionDiv.childElementCount;
    // currentDayString is 'yyyy-MM-dd'; take 'yyyy-MM' or 'yyyy' part of it.
    let currentKey: string = null;
    if (this.currentDayString != null) {
      currentKey = this.currentDayString.substring(0, this.resolution === Resolution.Year ? 4 : 7);
    }
    for (let i = 0; i < this.resBlockStartDates.length; i++) {
      if (!this.isValidChildIndex(i, childCount)) {
        this.logIndexOutOfBounds(this.resolution === Resolution.Year ? "year" : "month", i, childCount);
        return;
      }
      const resBlock: HTMLElement = <HTMLElement>this.resolutionDiv.children.item(i);
      const date: Date = this.resBlockStartDates[i];
      this.fillMonthOrYearResolutionBlock(resBlock, date, i % 2 === 1, currentKey != null && this.resBlockKeys[i] === currentKey);
    }
  }

  fillMonthOrYearResolutionBlock(resBlock: HTMLElement, date: Date, even: boolean, current: boolean) {
    if (this.resolution === Resolution.Year) {
      resBlock.innerText = this.formatYearCaption(this.getYear(date), date);
    } else {
      resBlock.innerText = this.formatMonthCaption(this.getMonth(date), date);
    }
    if (even) {
      resBlock.classList.add(TimelineElement.STYLE_EVEN);
    } else {
      resBlock.classList.remove(TimelineElement.STYLE_EVEN);
    }
    this.setCurrentStyle(resBlock, current);
  }

  fillTimelineForHourResolution(startDate: Date, endDate: Date, left: number) {
    const timeline = this;
    this.firstDay = true;
    let hourCounter: number;
    let even: boolean;
    this.fillTimelineForHour(DateTimeConstants.HOUR_INTERVAL, startDate, endDate, <IResolutionBlockFiller>{

      setup() {
        hourCounter = this.getFirstHourOfVisibleRange(startDate);
        even = this.isEven(startDate);
      },

      fillResolutionBlock(index: number, date: Date, currentYear: string, lastTimelineBlock: boolean) {
        const childCount: number = timeline.resolutionDiv.childElementCount;
        if (timeline.isValidChildIndex(index, childCount)) {
          const resBlock: HTMLDivElement = <HTMLDivElement>timeline.resolutionDiv.childNodes.item(index);
          timeline.fillHourResolutionBlock(resBlock, date, index, hourCounter, lastTimelineBlock, left, even);
          hourCounter = (hourCounter + 1) % 24;
          even = !even;
        } else {
          timeline.logIndexOutOfBounds("hour", index, childCount);
          return;
        }
      },

      isEven(startDate: Date): boolean {
        const normalDate: Date = timeline.toNormalDate(startDate);
        if (timeline.normalStartDate.getTime() < normalDate.getTime()) {
          const hours: number = Math.floor(((normalDate.getTime() - timeline.normalStartDate.getTime()) / DateTimeConstants.HOUR_INTERVAL));
          return (hours % 2) == 1;
        }
        return false;
      },

      getFirstHourOfVisibleRange(startDate: Date): number {
        const normalDate: Date = timeline.toNormalDate(startDate);
        if (timeline.normalStartDate.getTime() < normalDate.getTime()) {
          const hours: number = Math.floor(((normalDate.getTime() - timeline.normalStartDate.getTime()) / DateTimeConstants.HOUR_INTERVAL));
          return ((timeline.firstHourOfRange + hours) % 24);
        }
        return timeline.firstHourOfRange;
      }
    });
  }

  fillTimelineForDayResolution(startDate: Date, endDate: Date, left: number) {
    const timeline = this;
    let dayCounter: number;
    let even: boolean;
    let firstWeek: boolean = true;
    let weekIndex: number = 0;
    let weekday: Weekday;

    this.fillTimelineForDayOrWeek(DateTimeConstants.DAY_INTERVAL, startDate, endDate, <IResolutionBlockFiller>{
      setup: function () {
        dayCounter = this.getFirstDayOfVisibleRange(startDate);
        even = this.isEven(startDate, timeline.firstDayOfRange);
      },

      fillResolutionBlock: function (index: number, date: Date, currentYear: string, lastTimelineBlock: boolean) {
        try {
          weekday = timeline.getWeekday(dayCounter);

          if (timeline.resolution === Resolution.Week) {
            this.fillWeekBlock(left, index, date, lastTimelineBlock);
          } else {
            this.fillDayBlock(left, index, date);
          }

        } finally {
          dayCounter = Math.max((dayCounter + 1) % 8, 1);
        }
      },

      fillDayBlock: function (left: number, index: number, date: Date) {
        const childCount: number = timeline.resolutionDiv.childElementCount;
        if (timeline.isValidChildIndex(index, childCount)) {
          const resBlock: HTMLDivElement = <HTMLDivElement>timeline.resolutionDiv.childNodes.item(index);
          timeline.fillDayResolutionBlock(resBlock, date, index, timeline.isWeekEnd(dayCounter), left);
        } else {
          timeline.logIndexOutOfBounds("day", index, childCount);
          return;
        }
      },

      fillWeekBlock: function (left: number, index: number, date: Date, lastTimelineBlock: boolean) {
        let resBlock: HTMLDivElement = null;
        if (index > 0 && weekday == Weekday.First) {
          weekIndex++;
          firstWeek = false;
          even = !even;
        }
        if (index == 0 || weekday == Weekday.First) {
          const childCount: number = timeline.resolutionDiv.childElementCount;
          if (timeline.isValidChildIndex(weekIndex, childCount)) {
            resBlock = <HTMLDivElement>timeline.resolutionDiv.childNodes.item(weekIndex);
          } else {
            timeline.logIndexOutOfBounds("week", weekIndex, childCount);
            return;
          }
        }
        timeline.fillWeekResolutionBlock(resBlock, date, weekIndex, weekday, firstWeek, lastTimelineBlock, left, even);
      },

      calcDaysLeftInFirstWeek: function (startDay: number): number {
        let daysLeftInWeek: number = 0;
        if (startDay != timeline.firstDayOfWeek) {
          for (let i = startDay; ; i++) {
            daysLeftInWeek++;
            if (Math.max(i % 8, 1) === timeline.lastDayOfWeek) {
              break;
            }
          }
        }
        return daysLeftInWeek;
      },

      isEven: function (startDate: Date, startDay: number): boolean {
        const visibleRangeNormalStartDate: Date = timeline.toNormalDate(startDate);
        if (timeline.normalStartDate.getTime() < visibleRangeNormalStartDate.getTime()) {
          let daysHidden: number = Math.floor(((visibleRangeNormalStartDate.getTime() - timeline.normalStartDate.getTime()) / DateTimeConstants.DAY_INTERVAL));
          timeline.log("Days hidden: " + daysHidden);
          timeline.log("firstWeekBlockHidden = " + timeline.firstWeekBlockHidden);
          if (daysHidden === 0) {
            return false;
          }
          const daysLeftInFirstWeek: number = this.calcDaysLeftInFirstWeek(startDay);
          if (daysHidden > daysLeftInFirstWeek) {
            daysHidden -= daysLeftInFirstWeek;
          }
          const weeks: number = daysHidden / DateTimeConstants.DAYS_IN_WEEK;
          const even: boolean = (weeks % 2) === 1;
          return (timeline.firstWeekBlockHidden) ? !even : even;
        }
        return false;
      },

      getFirstDayOfVisibleRange: function (startDate: Date): number {
        const visibleRangeNormalStartDate: Date = timeline.toNormalDate(startDate);
        if (timeline.normalStartDate.getTime() < visibleRangeNormalStartDate.getTime()) {
          const days: number = Math.floor(((visibleRangeNormalStartDate.getTime() - timeline.normalStartDate.getTime()) / DateTimeConstants.DAY_INTERVAL));
          return ((timeline.firstDayOfRange - 1 + days) % 7) + 1;
        }
        return timeline.firstDayOfRange;
      }

    });
  }

  logIndexOutOfBounds(indexName: string, index: number, childCount: number) {
    this.log(`${indexName} index ${index} out of bounds with childCount ${childCount}. Can't fill content.`);
  }

  fillTimelineForHour(interval: number, startDate: Date, endDate: Date,
    resBlockFiller: IResolutionBlockFiller) {
    const currentYear: string = null;
    let pos: Date = startDate;
    const end: Date = endDate;
    let index: number = 0;
    let lastTimelineBlock: boolean;
    let date: Date;

    resBlockFiller.setup();

    while (pos <= end) {
      date = pos;
      const nextHour: Date = new Date(pos.getTime() + interval);
      lastTimelineBlock = nextHour.getTime() > end.getTime();

      resBlockFiller.fillResolutionBlock(index, date, currentYear, lastTimelineBlock);

      pos = nextHour;
      index++;
    }
  }

  fillTimelineForDayOrWeek(interval: number, startDate: Date, endDate: Date, resBlockFiller: IResolutionBlockFiller) {
    const currentYear: string = null;
    const timeZone: string = this.localeDataProvider.getTimeZone();
    // Same calendar-day stepping as prepareTimelineForDayOrWeek().
    let date: Date = DateUtil.adjustToMiddleOfDay(startDate, timeZone);
    const end: Date = endDate;
    let index: number = 0;
    let lastTimelineBlock: boolean = false;

    resBlockFiller.setup();

    while (!lastTimelineBlock) {
      const next: Date = addDaysInZone(date, 1, timeZone);
      lastTimelineBlock = next.getTime() > end.getTime();

      resBlockFiller.fillResolutionBlock(index, date, currentYear, lastTimelineBlock);

      date = next;
      index++;
    }
  }

  isValidChildIndex(index: number, childCount: number): boolean {
    return (index >= 0) && (index < childCount);
  }

  fillDayResolutionBlock(resBlock: HTMLDivElement, date: Date, index: number, weekend: boolean, left: number) {
    resBlock.innerText = this.localeDataProvider.formatDate(date, "d");
    if (weekend) {
      resBlock.classList.add(TimelineElement.STYLE_WEEKEND);
    } else {
      resBlock.classList.remove(TimelineElement.STYLE_WEEKEND);
    }
    this.setCurrentStyle(resBlock, this.isCurrentDay(date));

    if (this.setPositionForEachBlock && this.isTimelineOverflowingHorizontally()) {
      resBlock.style.position = "relative";
      resBlock.style.left = left + "px";
    }
  }

  fillWeekResolutionBlock(resBlock: HTMLDivElement, date: Date, index: number, weekDay: Weekday, firstWeek: boolean,
    lastBlock: boolean, left: number, even: boolean) {
    if (resBlock != null) {
      resBlock.innerText = this.formatWeekCaption(date);

      if (even) {
        resBlock.classList.add(TimelineElement.STYLE_EVEN);
      } else {
        resBlock.classList.remove(TimelineElement.STYLE_EVEN);
      }

      if (this.setPositionForEachBlock && this.isTimelineOverflowingHorizontally()) {
        resBlock.style.position = "relative";
        resBlock.style.left = left + "px";
      }

      resBlock.classList.remove(TimelineElement.STYLE_FIRST, TimelineElement.STYLE_LAST);
      // block is (re)filled starting from its first visible day; clear old state.
      this.setCurrentStyle(resBlock, false);
    }

    if (this.isCurrentDay(date) && this.isValidChildIndex(index, this.resolutionDiv.childElementCount)) {
      this.setCurrentStyle(<HTMLElement>this.resolutionDiv.childNodes.item(index), true);
    }

    if (firstWeek && (weekDay === Weekday.Last || lastBlock)) {
      const firstEl: HTMLElement = <HTMLElement>this.resolutionDiv.firstElementChild;
      if (!firstEl.classList.contains(TimelineElement.STYLE_FIRST)) {
        firstEl.classList.add(TimelineElement.STYLE_FIRST);
      }
    } else if (lastBlock) {
      const lastEl: HTMLElement = <HTMLElement>this.resolutionDiv.lastChild;
      if (!lastEl.classList.contains(TimelineElement.STYLE_LAST)) {
        lastEl.classList.add(TimelineElement.STYLE_LAST);
      }
    }
  }

  fillHourResolutionBlock(resBlock: HTMLDivElement, date: Date, index: number, hourCounter: number, lastBlock: boolean,
    left: number, even: boolean) {
    if (this.localeDataProvider.isTwelveHourClock()) {
      resBlock.innerText = this.localeDataProvider.formatTime(date, "h");
    } else {
      resBlock.innerText = this.localeDataProvider.formatTime(date, "HH");
    }

    if (even) {
      resBlock.classList.add(TimelineElement.STYLE_EVEN);
    } else {
      resBlock.classList.remove(TimelineElement.STYLE_EVEN);

    }
    this.setCurrentStyle(resBlock, this.isCurrentHour(date));

    if (this.firstDay && (hourCounter == 24 || lastBlock)) {
      this.firstDay = false;
      this.firstResBlockCount = index + 1;
    } else if (lastBlock) {
      this.lastResBlockCount = (index + 1 - this.firstResBlockCount) % 24;
    }

    if (this.setPositionForEachBlock && this.isTimelineOverflowingHorizontally()) {
      resBlock.style.position = "relative";
      resBlock.style.left = left + "px";
    }
  }
}

declare global {
  interface HTMLElementTagNameMap {
    'timeline-element': TimelineElement;
  }
}
