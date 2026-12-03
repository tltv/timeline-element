import { ILocaleDataProvider } from './ILocaleDataProvider.js';
import { formatInZone, getOffsetMs, getZonedFields, zonedWallTimeToInstant } from '../util/zonedTime.js';

/*
 * Caches shared by all providers: the timeline creates a new provider on each
 * update, and these values only depend on the keys.
 */
/** Standard (non-DST) UTC offset per year, keyed by "year|timeZone". */
const standardOffsetCache: Map<string, number> = new Map();
/** Hour formatters, keyed by "locale|timeZone|hourCycle". Creating an Intl.DateTimeFormat is expensive. */
const timeFormatters: Map<string, Intl.DateTimeFormat> = new Map();

export class DefaultLocaleDataProvider implements ILocaleDataProvider {

    public locale: string = "en-US";
    public timeZone: string = "Europe/London";
    public twelveHourClock: boolean = false;
    public firstDayOfWeek: number = 1; // sunday
    public monthNames: string[] = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    public weekDayNames: string[] = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    public browserTimeZone: string;

    constructor(locale: string, timeZone: string, firstDayOfWeek: number, twelveHourClock: boolean) {
        this.locale = locale;
        this.timeZone = timeZone;
        this.firstDayOfWeek = firstDayOfWeek;
        this.twelveHourClock = twelveHourClock;
        this.browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    }

    getMonthNames(): string[] {
        return this.monthNames;
    }
    getWeekdayNames(): string[] {
        return this.weekDayNames;
    }
    getFirstDayOfWeek(): number {
        return this.firstDayOfWeek;
    }
    formatDate(date: Date, pattern: string): string {
        return formatInZone(date, this.getTimeZone(), pattern);
    }
    formatTime(date: Date, pattern: string): string {
        const hourCycle = (pattern == 'h') ? 'h12' : 'h23';
        const key = `${this.getLocale()}|${this.getTimeZone()}|${hourCycle}`;
        let formatter = timeFormatters.get(key);
        if (!formatter) {
            formatter = new Intl.DateTimeFormat(this.getLocale(), {
                hour: "numeric",
                timeZone: this.getTimeZone(),
                // hourCycle (not hour12) so midnight is "00", never "24".
                hourCycle,
            });
            timeFormatters.set(key, formatter);
        }
        return formatter.format(date);
    }
    isTwelveHourClock(): boolean {
        return this.twelveHourClock;
    }
    getLocale(): string {
        return this.locale;
    }
    getTimeZone(): string {
        return this.timeZone;
    }

    /**
     * DST adjustment in milliseconds at the given instant: how far the zone's
     * clocks are ahead of its standard time (e.g. 3 600 000 in London summer,
     * 0 in winter). Southern hemisphere zones are in DST around January.
     */
    getDaylightAdjustment(zonedDate: Date): number {
        const zoned = getZonedFields(zonedDate, this.getTimeZone());
        return Math.max(0, zoned.offsetMs - this.getStandardOffset(zoned.year));
    }

    isDaylightTime(zonedDate: Date): boolean {
        return this.getDaylightAdjustment(zonedDate) > 0;
    }

    getTimezoneOffset(zonedDate: Date): number {
        return getOffsetMs(zonedDate, this.getTimeZone());
    }

    /**
     * Standard time offset of the zone for the given year: the smaller of the
     * January and July offsets (DST always moves clocks forward).
     */
    getStandardOffset(year: number): number {
        const key = `${year}|${this.getTimeZone()}`;
        let offset = standardOffsetCache.get(key);
        if (offset === undefined) {
            const jan = getOffsetMs(zonedWallTimeToInstant({ year, month: 1, day: 1, hour: 12 }, this.getTimeZone()), this.getTimeZone());
            const jul = getOffsetMs(zonedWallTimeToInstant({ year, month: 7, day: 1, hour: 12 }, this.getTimeZone()), this.getTimeZone());
            offset = Math.min(jan, jul);
            standardOffsetCache.set(key, offset);
        }
        return offset;
    }
}
