/**
 * Date and time zone helpers built on the native Intl.DateTimeFormat API
 * (replaces date-fns and date-fns-tz).
 *
 * The functions mirror Temporal semantics so this module can later be swapped
 * to Temporal.ZonedDateTime without touching callers:
 * - getZonedFields()          ~ Instant.toZonedDateTimeISO(tz) fields
 * - zonedWallTimeToInstant()  ~ PlainDateTime.toZonedDateTime(tz, { disambiguation })
 * - addDaysInZone()           ~ ZonedDateTime.add({ days })
 * - isoWeekOfYear()           ~ PlainDate.weekOfYear
 *
 * All values are computed from the time zone database of the browser, so DST
 * rules are always those of the actual zone, independent of the browser's own
 * time zone.
 */
/** Wall-clock (local) date and time in some time zone. Month is 1-12. */
export interface WallTime {
    year: number;
    month: number;
    day: number;
    hour?: number;
    minute?: number;
    second?: number;
    millisecond?: number;
}
export interface ZonedFields extends Required<WallTime> {
    /** ISO day of week like Temporal: 1 = Monday ... 7 = Sunday. */
    dayOfWeek: number;
    /** UTC offset in milliseconds, e.g. +3 600 000 for "+01:00". */
    offsetMs: number;
}
/**
 * How to resolve a wall time that occurs twice (DST ends) or never (DST
 * starts). Same meaning as Temporal's `disambiguation` option.
 */
export type Disambiguation = 'compatible' | 'earlier' | 'later' | 'reject';
/** Wall-clock fields and UTC offset of an instant in the given IANA time zone. */
export declare function getZonedFields(instant: Date, timeZone: string): ZonedFields;
/** UTC offset in milliseconds of the instant in the given time zone. */
export declare function getOffsetMs(instant: Date, timeZone: string): number;
/**
 * Wall-clock time as "linear" milliseconds: the instant shifted by its UTC
 * offset. Differences between two such values are wall-clock differences
 * (a DST switch day is 24h long, not 23h or 25h).
 */
export declare function wallClockMs(instant: Date, timeZone: string): number;
/**
 * Converts a wall-clock time in the given time zone to an instant.
 *
 * With the default 'compatible' disambiguation a repeated wall time (DST ends)
 * resolves to the earlier instant, and a skipped wall time (DST starts) is
 * moved forward by the length of the gap; this matches Temporal and
 * java.time.
 */
export declare function zonedWallTimeToInstant(wall: WallTime, timeZone: string, disambiguation?: Disambiguation): Date;
/**
 * Adds calendar days keeping the wall-clock time, like
 * Temporal.ZonedDateTime#add({ days }). Across a DST switch the result is
 * 23 or 25 hours away, not 24.
 */
export declare function addDaysInZone(instant: Date, days: number, timeZone: string): Date;
/**
 * ISO 8601 week number (1-53) of a calendar date, like
 * Temporal.PlainDate#weekOfYear. Weeks start on Monday and week 1 is the week
 * containing the year's first Thursday, so early January can be week 52/53
 * and late December week 1.
 */
export declare function isoWeekOfYear(year: number, month: number, day: number): number;
/**
 * Parses an ISO 8601 local date-time without offset: "2020-04-01",
 * "2020-04-01T08", "2020-04-01T08:30", "2020-04-01T08:30:15.250".
 */
export declare function parseWallTime(value: string): WallTime;
/**
 * Formats an instant in the given time zone with a subset of the Unicode
 * (date-fns compatible) pattern tokens:
 *
 * yyyy yy y · MMMM MMM MM M · dd d · EEEE EEE · HH H · hh h · a · mm m · ss s
 * · SSS · xxx xx x · 'quoted text'
 *
 * Month and weekday names are English. Unsupported letters throw a RangeError
 * instead of silently producing wrong output.
 */
export declare function formatInZone(instant: Date, timeZone: string, pattern: string): string;
