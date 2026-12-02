import { ILocaleDataProvider } from './ILocaleDataProvider.js';
import { formatInZone, getOffsetMs, getZonedFields, zonedWallTimeToInstant } from '../util/zonedTime.js';

export class DefaultLocaleDataProvider implements ILocaleDataProvider {

    public locale: string = "en-US";
    public timeZone: string = "Europe/London";
    public twelveHourClock: boolean = false;
    public firstDayOfWeek: number = 1; // sunday
    public monthNames: string[] = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
    public weekDayNames: string[] = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
    public browserTimeZone: string;

    /** Standard (non-DST) UTC offset per year, keyed by "year|timeZone". */
    _standardOffsetCache: Map<string, number> = new Map();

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
        const options: Intl.DateTimeFormatOptions = {
            hour: "numeric",
            timeZone: this.getTimeZone(),
            // hourCycle (not hour12) so midnight is "00", never "24".
            hourCycle: (pattern == 'h') ? 'h12' : 'h23',
        };
        return new Intl.DateTimeFormat(this.getLocale(), options).format(date);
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
        let offset = this._standardOffsetCache.get(key);
        if (offset === undefined) {
            const jan = getOffsetMs(zonedWallTimeToInstant({ year, month: 1, day: 1, hour: 12 }, this.getTimeZone()), this.getTimeZone());
            const jul = getOffsetMs(zonedWallTimeToInstant({ year, month: 7, day: 1, hour: 12 }, this.getTimeZone()), this.getTimeZone());
            offset = Math.min(jan, jul);
            this._standardOffsetCache.set(key, offset);
        }
        return offset;
    }
}
