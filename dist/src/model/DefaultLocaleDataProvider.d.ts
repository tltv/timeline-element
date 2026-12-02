import { ILocaleDataProvider } from './ILocaleDataProvider';
export declare class DefaultLocaleDataProvider implements ILocaleDataProvider {
    locale: string;
    timeZone: string;
    twelveHourClock: boolean;
    firstDayOfWeek: number;
    monthNames: string[];
    weekDayNames: string[];
    browserTimeZone: string;
    /** Standard (non-DST) UTC offset per year, keyed by "year|timeZone". */
    _standardOffsetCache: Map<string, number>;
    constructor(locale: string, timeZone: string, firstDayOfWeek: number, twelveHourClock: boolean);
    getMonthNames(): string[];
    getWeekdayNames(): string[];
    getFirstDayOfWeek(): number;
    formatDate(date: Date, pattern: string): string;
    formatTime(date: Date, pattern: string): string;
    isTwelveHourClock(): boolean;
    getLocale(): string;
    getTimeZone(): string;
    /**
     * DST adjustment in milliseconds at the given instant: how far the zone's
     * clocks are ahead of its standard time (e.g. 3 600 000 in London summer,
     * 0 in winter). Southern hemisphere zones are in DST around January.
     */
    getDaylightAdjustment(zonedDate: Date): number;
    isDaylightTime(zonedDate: Date): boolean;
    getTimezoneOffset(zonedDate: Date): number;
    /**
     * Standard time offset of the zone for the given year: the smaller of the
     * January and July offsets (DST always moves clocks forward).
     */
    getStandardOffset(year: number): number;
}
