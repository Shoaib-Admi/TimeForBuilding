/**
 * DateUtils.gs
 * -----------------------------------------------------------------------
 * Utilities Layer — Task 1.1
 *
 * PURPOSE
 * Enforces the project's #1 reliability rule (SRS §8.1 / claude_context.md
 * Rule #1): a raw JavaScript Date object must NEVER cross the
 * google.script.run boundary, in either direction.
 *
 * Every Sheet read that may contain a Date must be passed through
 * serializeDates() before being wrapped in a response envelope.
 * Every server function's final return value should be run through
 * serializeDates() as a safety net (ResponseEnvelope.gs does this
 * automatically — see Task 1.2).
 *
 * USED BY
 * - Database.gs: after every getValues() batch read, before rows are
 *   handed to a Service.
 * - ResponseEnvelope.gs: ok()/wrap() run the outgoing payload through
 *   serializeDates() as a last line of defense.
 * - Every Service: whenever composing objects to send to the client
 *   (e.g. an invoice view model), use formatDate()/formatDateTime() to
 *   produce display strings, and never hand back a Date instance.
 * -----------------------------------------------------------------------
 */

var DateUtils = (function () {

  /** Canonical string formats used across the whole system. */
  var DATE_FORMAT = 'yyyy-MM-dd';
  var DATETIME_FORMAT = 'yyyy-MM-dd HH:mm:ss';
  var TIMEZONE = Session.getScriptTimeZone() || 'Asia/Dhaka';

  /**
   * Formats a Date as 'yyyy-MM-dd'. Returns '' for null/undefined.
   * @param {Date} date
   * @returns {string}
   */
  function formatDate(date) {
    if (!date) return '';
    if (!(date instanceof Date)) date = new Date(date);
    if (isNaN(date.getTime())) return '';
    return Utilities.formatDate(date, TIMEZONE, DATE_FORMAT);
  }

  /**
   * Formats a Date as 'yyyy-MM-dd HH:mm:ss'. Returns '' for null/undefined.
   * @param {Date} date
   * @returns {string}
   */
  function formatDateTime(date) {
    if (!date) return '';
    if (!(date instanceof Date)) date = new Date(date);
    if (isNaN(date.getTime())) return '';
    return Utilities.formatDate(date, TIMEZONE, DATETIME_FORMAT);
  }

  /**
   * Returns today's date as 'yyyy-MM-dd' (script timezone).
   * @returns {string}
   */
  function today() {
    return formatDate(new Date());
  }

  /**
   * Returns the current timestamp as 'yyyy-MM-dd HH:mm:ss'.
   * @returns {string}
   */
  function nowTimestamp() {
    return formatDateTime(new Date());
  }

  /**
   * Parses a 'yyyy-MM-dd' (or full datetime) string back into a Date.
   * ONLY for server-side internal math (e.g. computing "days overdue").
   * The resulting Date must never itself be sent back through
   * google.script.run — re-serialize with formatDate()/formatDateTime()
   * before returning.
   * @param {string} str
   * @returns {Date|null}
   */
  function parse(str) {
    if (!str) return null;
    if (str instanceof Date) return str; // defensive: already a Date
    var d = new Date(str);
    return isNaN(d.getTime()) ? null : d;
  }

  /**
   * Adds N days to a date string or Date, returns a new 'yyyy-MM-dd' string.
   * Used for installment schedule due dates, reminder windows, etc.
   * @param {string|Date} dateOrStr
   * @param {number} days
   * @returns {string}
   */
  function addDays(dateOrStr, days) {
    var d = (dateOrStr instanceof Date) ? new Date(dateOrStr) : parse(dateOrStr);
    if (!d) return '';
    d.setDate(d.getDate() + days);
    return formatDate(d);
  }

  /**
   * Adds N months to a date string or Date, returns a new 'yyyy-MM-dd'
   * string. Used for monthly installment schedule generation.
   * @param {string|Date} dateOrStr
   * @param {number} months
   * @returns {string}
   */
  function addMonths(dateOrStr, months) {
    var d = (dateOrStr instanceof Date) ? new Date(dateOrStr) : parse(dateOrStr);
    if (!d) return '';
    d.setMonth(d.getMonth() + months);
    return formatDate(d);
  }

  /**
   * Whole-day difference (target - reference), reference defaults to
   * today. Positive = target is in the future. Used for installment
   * reminder badges (overdue / due-soon / upcoming).
   * @param {string} targetDateStr 'yyyy-MM-dd'
   * @param {string} [referenceDateStr] 'yyyy-MM-dd', defaults to today
   * @returns {number|null}
   */
  function daysBetween(targetDateStr, referenceDateStr) {
    var target = parse(targetDateStr);
    var reference = parse(referenceDateStr || today());
    if (!target || !reference) return null;
    // Normalize both to midnight to avoid partial-day drift.
    var t = new Date(target.getFullYear(), target.getMonth(), target.getDate());
    var r = new Date(reference.getFullYear(), reference.getMonth(), reference.getDate());
    var msPerDay = 24 * 60 * 60 * 1000;
    return Math.round((t - r) / msPerDay);
  }

  /**
   * Recursively walks any value (primitive, array, or plain object) and
   * converts every Date instance found into a 'yyyy-MM-dd HH:mm:ss'
   * string. Non-Date values pass through unchanged. This is the safety
   * net that guarantees nothing containing a raw Date ever reaches
   * google.script.run.
   *
   * @param {*} value
   * @returns {*} the same shape, with all Dates replaced by strings
   */
  function serializeDates(value) {
    if (value === null || value === undefined) return value;

    if (value instanceof Date) {
      return formatDateTime(value);
    }

    if (Array.isArray(value)) {
      var out = new Array(value.length);
      for (var i = 0; i < value.length; i++) {
        out[i] = serializeDates(value[i]);
      }
      return out;
    }

    if (typeof value === 'object') {
      // Guard against Apps Script special objects (e.g. Blob) — only
      // walk plain objects.
      if (value.constructor && value.constructor !== Object) {
        return value;
      }
      var result = {};
      for (var key in value) {
        if (Object.prototype.hasOwnProperty.call(value, key)) {
          result[key] = serializeDates(value[key]);
        }
      }
      return result;
    }

    return value;
  }

  return {
    DATE_FORMAT: DATE_FORMAT,
    DATETIME_FORMAT: DATETIME_FORMAT,
    formatDate: formatDate,
    formatDateTime: formatDateTime,
    today: today,
    nowTimestamp: nowTimestamp,
    parse: parse,
    addDays: addDays,
    addMonths: addMonths,
    daysBetween: daysBetween,
    serializeDates: serializeDates
  };

})();
