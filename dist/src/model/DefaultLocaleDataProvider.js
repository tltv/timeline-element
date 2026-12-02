import { formatInZone, getOffsetMs, getZonedFields, zonedWallTimeToInstant } from '../util/zonedTime';
export class DefaultLocaleDataProvider {
    constructor(locale, timeZone, firstDayOfWeek, twelveHourClock) {
        this.locale = "en-US";
        this.timeZone = "Europe/London";
        this.twelveHourClock = false;
        this.firstDayOfWeek = 1; // sunday
        this.monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
        this.weekDayNames = ["sunday", "monday", "tuesday", "wednesday", "thursday", "friday", "saturday"];
        /** Standard (non-DST) UTC offset per year, keyed by "year|timeZone". */
        this._standardOffsetCache = new Map();
        this.locale = locale;
        this.timeZone = timeZone;
        this.firstDayOfWeek = firstDayOfWeek;
        this.twelveHourClock = twelveHourClock;
        this.browserTimeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    }
    getMonthNames() {
        return this.monthNames;
    }
    getWeekdayNames() {
        return this.weekDayNames;
    }
    getFirstDayOfWeek() {
        return this.firstDayOfWeek;
    }
    formatDate(date, pattern) {
        return formatInZone(date, this.getTimeZone(), pattern);
    }
    formatTime(date, pattern) {
        let options = {
            hour: "numeric",
            timeZone: this.getTimeZone(),
            // hourCycle (not hour12) so midnight is "00", never "24".
            hourCycle: (pattern == 'h') ? 'h12' : 'h23',
        };
        return new Intl.DateTimeFormat(this.getLocale(), options).format(date);
    }
    isTwelveHourClock() {
        return this.twelveHourClock;
    }
    getLocale() {
        return this.locale;
    }
    getTimeZone() {
        return this.timeZone;
    }
    /**
     * DST adjustment in milliseconds at the given instant: how far the zone's
     * clocks are ahead of its standard time (e.g. 3 600 000 in London summer,
     * 0 in winter). Southern hemisphere zones are in DST around January.
     */
    getDaylightAdjustment(zonedDate) {
        let zoned = getZonedFields(zonedDate, this.getTimeZone());
        return Math.max(0, zoned.offsetMs - this.getStandardOffset(zoned.year));
    }
    isDaylightTime(zonedDate) {
        return this.getDaylightAdjustment(zonedDate) > 0;
    }
    getTimezoneOffset(zonedDate) {
        return getOffsetMs(zonedDate, this.getTimeZone());
    }
    /**
     * Standard time offset of the zone for the given year: the smaller of the
     * January and July offsets (DST always moves clocks forward).
     */
    getStandardOffset(year) {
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
//# sourceMappingURL=DefaultLocaleDataProvider.js.map