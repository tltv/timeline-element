import { getZonedFields, zonedWallTimeToInstant } from './zonedTime';
export class DateTimeConstants {
}
DateTimeConstants.DAYS_IN_WEEK = 7;
DateTimeConstants.HOURS_IN_DAY = 24;
DateTimeConstants.DAY_INTERVAL = 24 * 60 * 60 * 1000;
DateTimeConstants.HOUR_INTERVAL = 60 * 60 * 1000;
export function atEndOfDay(date) {
    let endOfDay = new Date(date);
    endOfDay.setHours(23, 59, 59, 999);
    return endOfDay;
}
export function atStartOfDay(date) {
    let startOfDay = new Date(date);
    startOfDay.setHours(0, 0, 0, 0);
    return startOfDay;
}
export function atEndOfHour(date) {
    let endOfHour = new Date(date);
    endOfHour.setMinutes(59, 59, 999);
    return endOfHour;
}
export function atStartOfHour(date) {
    let startOfHour = new Date(date);
    startOfHour.setMinutes(0, 0, 0);
    return startOfHour;
}
/**
 * Clears the daylight saving time adjustment from the given time: adds the DST
 * amount so that differences between "normal" dates are wall-clock
 * differences (a DST switch day counts as 24 hours).
 *
 * @param adjustment DST adjustment at zonedDate, see ILocaleDataProvider#getDaylightAdjustment.
 */
export function toNormalDate(zonedDate, adjustment) {
    return new Date(zonedDate.getTime() + adjustment);
}
/** Returns 12:00 (wall-clock) on the same calendar day in the given time zone. */
export function adjustToMiddleOfDay(zonedDate, timeZone) {
    const { year, month, day } = getZonedFields(zonedDate, timeZone);
    return zonedWallTimeToInstant({ year, month, day, hour: 12 }, timeZone);
}
//# sourceMappingURL=dateTimeUtil.js.map