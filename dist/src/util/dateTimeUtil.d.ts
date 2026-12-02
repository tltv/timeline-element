export declare class DateTimeConstants {
    static readonly DAYS_IN_WEEK: number;
    static readonly HOURS_IN_DAY: number;
    static readonly DAY_INTERVAL: number;
    static readonly HOUR_INTERVAL: number;
}
export declare function atEndOfDay(date: Date): Date;
export declare function atStartOfDay(date: Date): Date;
export declare function atEndOfHour(date: Date): Date;
export declare function atStartOfHour(date: Date): Date;
/**
 * Clears the daylight saving time adjustment from the given time: adds the DST
 * amount so that differences between "normal" dates are wall-clock
 * differences (a DST switch day counts as 24 hours).
 *
 * @param adjustment DST adjustment at zonedDate, see ILocaleDataProvider#getDaylightAdjustment.
 */
export declare function toNormalDate(zonedDate: Date, adjustment: number): Date;
/** Returns 12:00 (wall-clock) on the same calendar day in the given time zone. */
export declare function adjustToMiddleOfDay(zonedDate: Date, timeZone: string): Date;
