/**
 * Date formatting for authored content.
 *
 * Frontmatter dates arrive as `Date` objects parsed from ISO strings, which are
 * UTC midnight. Formatting them in the machine's local timezone would render the
 * previous day for anyone west of UTC, so both helpers pin the timezone to UTC.
 * That keeps the published date identical to the date written in frontmatter.
 */

/** Long form, e.g. `4 October 2026`. */
const DISPLAY = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
});

/** Human-readable publication date. */
export const formatDisplayDate = (date: Date): string => DISPLAY.format(date);

/**
 * Machine-readable `YYYY-MM-DD` for a `<time datetime>` attribute, which must
 * not carry a timezone designator or the value stops being a plain calendar day.
 */
export const toCalendarDate = (date: Date): string => date.toISOString().slice(0, 10);