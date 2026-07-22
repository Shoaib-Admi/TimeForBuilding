/**
 * PhoneUtils.gs
 * -----------------------------------------------------------------------
 * Utilities Layer — Task 1.3
 *
 * PURPOSE
 * Enforces the project's unique-identifier rule (SRS §1.2 / §5.1):
 * phone number is the unique key for Customers and Suppliers, and must
 * always be normalized (whitespace/dashes stripped) before any
 * comparison, lookup, or uniqueness check.
 *
 * USED BY
 * - CustomerService.resolveWalkIn() / create() / update() — normalize
 *   before writing and before the uniqueness check.
 * - SupplierService.create() / update() — same.
 * - Any search-by-phone feature (POS invoice search, return-without-
 *   invoice customer lookup, etc.) — normalize the search term before
 *   comparing against stored (already-normalized) phone values.
 * - Validators.gs — isValidPhone() uses normalize() internally.
 *
 * CONVENTION
 * Phone numbers are stored in sheets ALREADY normalized (this is the
 * Service layer's responsibility at write time). PhoneUtils.normalize()
 * should therefore be applied to incoming/user-typed values, not to
 * every value already read from a sheet — though calling it twice is
 * harmless (idempotent).
 * -----------------------------------------------------------------------
 */

var PhoneUtils = (function () {

  /**
   * Strips whitespace and dashes from a phone number string.
   * Idempotent — safe to call on an already-normalized value.
   * @param {string} phone
   * @returns {string} normalized phone, or '' if input is empty/invalid
   */
  function normalize(phone) {
    if (phone === null || phone === undefined) return '';
    var str = String(phone);
    // Strip all whitespace (spaces, tabs) and dashes/hyphens.
    return str.replace(/[\s\-]/g, '').trim();
  }

  /**
   * Compares two phone numbers after normalizing both. Use this instead
   * of `a === b` anywhere phone equality matters (uniqueness checks,
   * search matches).
   * @param {string} a
   * @param {string} b
   * @returns {boolean}
   */
  function equals(a, b) {
    return normalize(a) === normalize(b) && normalize(a) !== '';
  }

  /**
   * Basic shape check for a Bangladeshi mobile number after
   * normalization: optional leading +880/880, then 11 digits starting
   * with 0, OR a bare 10-11 digit local number. Kept intentionally
   * permissive since Settings may later expose a stricter/looser rule
   * per shop preference — this is a sanity check, not a hard telecom
   * validator.
   * @param {string} phone
   * @returns {boolean}
   */
  function isValidShape(phone) {
    var n = normalize(phone);
    if (!n) return false;
    // Accept: 01XXXXXXXXX (11 digits), +8801XXXXXXXXX, 8801XXXXXXXXX
    var patterns = [
      /^01[0-9]{9}$/,        // 01XXXXXXXXX
      /^\+8801[0-9]{9}$/,    // +8801XXXXXXXXX
      /^8801[0-9]{9}$/       // 8801XXXXXXXXX
    ];
    for (var i = 0; i < patterns.length; i++) {
      if (patterns[i].test(n)) return true;
    }
    return false;
  }

  return {
    normalize: normalize,
    equals: equals,
    isValidShape: isValidShape
  };

})();
