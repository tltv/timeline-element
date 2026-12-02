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

const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * 60 * MINUTE_MS;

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

const fieldFormatters = new Map<string, Intl.DateTimeFormat>();
const nameFormatters = new Map<string, Intl.DateTimeFormat>();

function fieldFormatter(timeZone: string): Intl.DateTimeFormat {
  let formatter = fieldFormatters.get(timeZone);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat('en-US', {
      timeZone,
      calendar: 'gregory',
      numberingSystem: 'latn',
      hourCycle: 'h23',
      year: 'numeric',
      month: 'numeric',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric',
      second: 'numeric',
    });
    fieldFormatters.set(timeZone, formatter);
  }
  return formatter;
}

function nameFormatter(timeZone: string, option: 'month-short' | 'month-long' | 'weekday-short' | 'weekday-long'): Intl.DateTimeFormat {
  const key = `${timeZone}|${option}`;
  let formatter = nameFormatters.get(key);
  if (!formatter) {
    const [field, width] = option.split('-') as ['month' | 'weekday', 'short' | 'long'];
    formatter = new Intl.DateTimeFormat('en-US', { timeZone, calendar: 'gregory', [field]: width });
    nameFormatters.set(key, formatter);
  }
  return formatter;
}

/** Epoch milliseconds of the given wall time as if it were UTC. Handles overflow (e.g. day 32). */
function wallTimeAsUtcMs(w: WallTime): number {
  const d = new Date(Date.UTC(2000, 0, 1));
  d.setUTCFullYear(w.year, w.month - 1, w.day);
  d.setUTCHours(w.hour ?? 0, w.minute ?? 0, w.second ?? 0, w.millisecond ?? 0);
  return d.getTime();
}

function assertValid(instant: Date): number {
  const t = instant.getTime();
  if (Number.isNaN(t)) {
    throw new RangeError('Invalid Date');
  }
  return t;
}

/** Wall-clock fields and UTC offset of an instant in the given IANA time zone. */
export function getZonedFields(instant: Date, timeZone: string): ZonedFields {
  const t = assertValid(instant);
  const fields: Record<string, number> = {};
  for (const part of fieldFormatter(timeZone).formatToParts(instant)) {
    if (part.type !== 'literal') {
      fields[part.type] = Number(part.value);
    }
  }
  const year = fields.year;
  const month = fields.month;
  const day = fields.day;
  const hour = fields.hour % 24; // guard against engines that still print "24" at midnight
  const minute = fields.minute;
  const second = fields.second;
  const millisecond = ((t % 1000) + 1000) % 1000;
  const wallMs = wallTimeAsUtcMs({ year, month, day, hour, minute, second, millisecond });
  const sundayBased = new Date(wallMs).getUTCDay(); // 0 = Sunday
  return {
    year, month, day, hour, minute, second, millisecond,
    dayOfWeek: sundayBased === 0 ? 7 : sundayBased,
    offsetMs: wallMs - t,
  };
}

/** UTC offset in milliseconds of the instant in the given time zone. */
export function getOffsetMs(instant: Date, timeZone: string): number {
  return getZonedFields(instant, timeZone).offsetMs;
}

/**
 * Wall-clock time as "linear" milliseconds: the instant shifted by its UTC
 * offset. Differences between two such values are wall-clock differences
 * (a DST switch day is 24h long, not 23h or 25h).
 */
export function wallClockMs(instant: Date, timeZone: string): number {
  return instant.getTime() + getOffsetMs(instant, timeZone);
}

/**
 * Converts a wall-clock time in the given time zone to an instant.
 *
 * With the default 'compatible' disambiguation a repeated wall time (DST ends)
 * resolves to the earlier instant, and a skipped wall time (DST starts) is
 * moved forward by the length of the gap; this matches Temporal and
 * java.time.
 */
export function zonedWallTimeToInstant(wall: WallTime, timeZone: string, disambiguation: Disambiguation = 'compatible'): Date {
  const wallMs = wallTimeAsUtcMs(wall);
  // Offsets a day before and after cover any single transition near the wall time.
  const offsetBefore = getOffsetMs(new Date(wallMs - DAY_MS), timeZone);
  const offsetAfter = getOffsetMs(new Date(wallMs + DAY_MS), timeZone);
  const candidates = Array.from(new Set([wallMs - offsetBefore, wallMs - offsetAfter])).sort((a, b) => a - b);
  const matching = candidates.filter((t) => wallClockMs(new Date(t), timeZone) === wallMs);

  if (matching.length > 0) {
    return new Date(disambiguation === 'later' ? matching[matching.length - 1] : matching[0]);
  }
  // Wall time falls into a gap (clocks moved forward).
  if (disambiguation === 'reject') {
    throw new RangeError(`Wall time does not exist in ${timeZone}`);
  }
  // Using the offset before the gap lands after it (shift forward); the offset after lands before it.
  return new Date(disambiguation === 'earlier' ? wallMs - offsetAfter : wallMs - offsetBefore);
}

/**
 * Adds calendar days keeping the wall-clock time, like
 * Temporal.ZonedDateTime#add({ days }). Across a DST switch the result is
 * 23 or 25 hours away, not 24.
 */
export function addDaysInZone(instant: Date, days: number, timeZone: string): Date {
  const f = getZonedFields(instant, timeZone);
  const shifted = new Date(wallTimeAsUtcMs({ ...f, day: f.day + days }));
  return zonedWallTimeToInstant({
    year: shifted.getUTCFullYear(),
    month: shifted.getUTCMonth() + 1,
    day: shifted.getUTCDate(),
    hour: f.hour,
    minute: f.minute,
    second: f.second,
    millisecond: f.millisecond,
  }, timeZone);
}

/**
 * ISO 8601 week number (1-53) of a calendar date, like
 * Temporal.PlainDate#weekOfYear. Weeks start on Monday and week 1 is the week
 * containing the year's first Thursday, so early January can be week 52/53
 * and late December week 1.
 */
export function isoWeekOfYear(year: number, month: number, day: number): number {
  const date = new Date(wallTimeAsUtcMs({ year, month, day }));
  const isoDayOfWeek = date.getUTCDay() || 7; // Monday = 1 ... Sunday = 7
  // The Thursday of this week decides which year the week belongs to.
  date.setUTCDate(date.getUTCDate() + 4 - isoDayOfWeek);
  const firstDayOfWeekYear = wallTimeAsUtcMs({ year: date.getUTCFullYear(), month: 1, day: 1 });
  return Math.floor((date.getTime() - firstDayOfWeekYear) / DAY_MS / 7) + 1;
}

const WALL_TIME_PATTERN = /^(\d{4})-(\d{2})-(\d{2})(?:T(\d{2})(?::(\d{2})(?::(\d{2})(?:\.(\d{1,3}))?)?)?)?$/;

/**
 * Parses an ISO 8601 local date-time without offset: "2020-04-01",
 * "2020-04-01T08", "2020-04-01T08:30", "2020-04-01T08:30:15.250".
 */
export function parseWallTime(value: string): WallTime {
  const m = WALL_TIME_PATTERN.exec(value ?? '');
  if (!m) {
    throw new RangeError(`Invalid local date-time: "${value}"`);
  }
  return {
    year: Number(m[1]),
    month: Number(m[2]),
    day: Number(m[3]),
    hour: Number(m[4] ?? 0),
    minute: Number(m[5] ?? 0),
    second: Number(m[6] ?? 0),
    millisecond: Number((m[7] ?? '0').padEnd(3, '0')),
  };
}

function pad(value: number, length: number): string {
  return String(Math.abs(value)).padStart(length, '0');
}

function formatOffset(offsetMs: number, token: string): string {
  const sign = offsetMs < 0 ? '-' : '+';
  const totalMinutes = Math.round(Math.abs(offsetMs) / MINUTE_MS);
  const hours = pad(Math.floor(totalMinutes / 60), 2);
  const minutes = pad(totalMinutes % 60, 2);
  switch (token) {
    case 'x': return `${sign}${hours}${minutes === '00' ? '' : minutes}`;
    case 'xx': return `${sign}${hours}${minutes}`;
    default: return `${sign}${hours}:${minutes}`;
  }
}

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
export function formatInZone(instant: Date, timeZone: string, pattern: string): string {
  const f = getZonedFields(instant, timeZone);
  return pattern.replace(/'((?:[^']|'')*)'|([A-Za-z])\2*/g, (token: string, quoted: string | undefined) => {
    if (quoted !== undefined) {
      return quoted.replace(/''/g, "'");
    }
    if (token === "''") {
      return "'";
    }
    switch (token) {
      case 'yyyy': return pad(f.year, 4);
      case 'yy': return pad(f.year % 100, 2);
      case 'y': return String(f.year);
      case 'MMMM': return nameFormatter(timeZone, 'month-long').format(instant);
      case 'MMM': return nameFormatter(timeZone, 'month-short').format(instant);
      case 'MM': return pad(f.month, 2);
      case 'M': return String(f.month);
      case 'dd': return pad(f.day, 2);
      case 'd': return String(f.day);
      case 'EEEE': return nameFormatter(timeZone, 'weekday-long').format(instant);
      case 'EEE': return nameFormatter(timeZone, 'weekday-short').format(instant);
      case 'HH': return pad(f.hour, 2);
      case 'H': return String(f.hour);
      case 'hh': return pad(f.hour % 12 || 12, 2);
      case 'h': return String(f.hour % 12 || 12);
      case 'a': return f.hour < 12 ? 'AM' : 'PM';
      case 'mm': return pad(f.minute, 2);
      case 'm': return String(f.minute);
      case 'ss': return pad(f.second, 2);
      case 's': return String(f.second);
      case 'SSS': return pad(f.millisecond, 3);
      case 'xxx':
      case 'xx':
      case 'x': return formatOffset(f.offsetMs, token);
      default:
        throw new RangeError(`Unsupported date format token "${token}" in pattern "${pattern}"`);
    }
  });
}
