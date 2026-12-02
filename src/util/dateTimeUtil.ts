import { getZonedFields, zonedWallTimeToInstant } from './zonedTime.js';

export class DateTimeConstants {
  static readonly DAYS_IN_WEEK: number = 7;
  static readonly HOURS_IN_DAY: number = 24;
  static readonly DAY_INTERVAL: number = 24 * 60 * 60 * 1000;
  static readonly HOUR_INTERVAL: number = 60 * 60 * 1000;
}

export function atEndOfDay(date: Date): Date {
  const endOfDay = new Date(date);
  endOfDay.setHours(23, 59, 59, 999);
  return endOfDay;
}

export function atStartOfDay(date: Date): Date {
  const startOfDay = new Date(date);
  startOfDay.setHours(0, 0, 0, 0);
  return startOfDay;
}

export function atEndOfHour(date: Date): Date {
  const endOfHour = new Date(date);
  endOfHour.setMinutes(59, 59, 999);
  return endOfHour;
}

export function atStartOfHour(date: Date): Date {
  const startOfHour = new Date(date);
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
export function toNormalDate(zonedDate: Date, adjustment: number): Date {
  return new Date(zonedDate.getTime() + adjustment);
}

/** Returns 12:00 (wall-clock) on the same calendar day in the given time zone. */
export function adjustToMiddleOfDay(zonedDate: Date, timeZone: string): Date {
  const { year, month, day } = getZonedFields(zonedDate, timeZone);
  return zonedWallTimeToInstant({ year, month, day, hour: 12 }, timeZone);
}