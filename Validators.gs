/**
 * Validators.gs
 * -----------------------------------------------------------------------
 * Utilities Layer — Task 1.5
 *
 * PURPOSE
 * Shared, reusable validation used by every Service before a write is
 * attempted. Keeps validation rules consistent (e.g. "positive number"
 * means the same thing everywhere) and out of individual Services.
 *
 * DESIGN
 * Every check function returns true/false OR throws, depending on which
 * is more convenient at the call site:
 *   - is*(value) -> boolean, for building up your own error messages
 *   - require*(value, fieldName) -> throws Error(...) on failure, for
 *     fast-fail validation blocks at the top of a Service function
 *
 * Because Services throw plain Errors (not envelopes) and the api_*
 * wrapper converts them via ResponseEnvelope.wrap(), throwing from a
 * require* function is the normal, expected pattern.
 *
 * USED BY
 * - Every Service's create/update/transaction functions, e.g.:
 *
 *     function create(customer) {
 *       Validators.requireFields(customer, ['Name', 'Phone']);
 *       Validators.requirePhone(customer.Phone, 'Phone');
 *       Validators.requireNonNegativeNumber(customer.OpeningBalance, 'Opening Balance');
 *       ...
 *     }
 * -----------------------------------------------------------------------
 */

var Validators = (function () {

  // ---- boolean checks --------------------------------------------------

  /**
   * True if value is not null/undefined and not an empty/whitespace
   * string.
   * @param {*} value
   * @returns {boolean}
   */
  function isPresent(value) {
    if (value === null || value === undefined) return false;
    if (typeof value === 'string' && value.trim() === '') return false;
    return true;
  }

  /**
   * True if value is a finite number (or numeric string) and > 0.
   * @param {*} value
   * @returns {boolean}
   */
  function isPositiveNumber(value) {
    var n = _toNumber(value);
    return n !== null && n > 0;
  }

  /**
   * True if value is a finite number (or numeric string) and >= 0.
   * @param {*} value
   * @returns {boolean}
   */
  function isNonNegativeNumber(value) {
    var n = _toNumber(value);
    return n !== null && n >= 0;
  }

  /**
   * True if value is a finite integer (or integer-valued numeric
   * string) and > 0. Useful for quantities.
   * @param {*} value
   * @returns {boolean}
   */
  function isPositiveInteger(value) {
    var n = _toNumber(value);
    return n !== null && n > 0 && Math.floor(n) === n;
  }

  /**
   * True if value passes PhoneUtils' shape check after normalization.
   * @param {*} value
   * @returns {boolean}
   */
  function isValidPhone(value) {
    if (!isPresent(value)) return false;
    return PhoneUtils.isValidShape(value);
  }

  /**
   * True if str length is within [min, max] (inclusive) after
   * trimming. Pass max = null for "no upper bound".
   * @param {string} value
   * @param {number} min
   * @param {number|null} max
   * @returns {boolean}
   */
  function isLengthInRange(value, min, max) {
    if (typeof value !== 'string') return false;
    var len = value.trim().length;
    if (len < min) return false;
    if (max !== null && max !== undefined && len > max) return false;
    return true;
  }

  // ---- throwing "require" wrappers --------------------------------------

  /**
   * Throws if any of `fieldNames` is missing/empty on `obj`.
   * @param {Object} obj
   * @param {string[]} fieldNames
   */
  function requireFields(obj, fieldNames) {
    var missing = [];
    for (var i = 0; i < fieldNames.length; i++) {
      var name = fieldNames[i];
      if (!obj || !isPresent(obj[name])) {
        missing.push(name);
      }
    }
    if (missing.length > 0) {
      throw new Error('Required field(s) missing: ' + missing.join(', '));
    }
  }

  /**
   * Throws unless value is a positive number.
   * @param {*} value
   * @param {string} fieldName - used in the error message
   */
  function requirePositiveNumber(value, fieldName) {
    if (!isPositiveNumber(value)) {
      throw new Error(fieldName + ' must be a positive number.');
    }
  }

  /**
   * Throws unless value is zero or a positive number.
   * @param {*} value
   * @param {string} fieldName
   */
  function requireNonNegativeNumber(value, fieldName) {
    if (!isNonNegativeNumber(value)) {
      throw new Error(fieldName + ' cannot be negative.');
    }
  }

  /**
   * Throws unless value is a positive integer (e.g. a quantity).
   * @param {*} value
   * @param {string} fieldName
   */
  function requirePositiveInteger(value, fieldName) {
    if (!isPositiveInteger(value)) {
      throw new Error(fieldName + ' must be a whole number greater than zero.');
    }
  }

  /**
   * Throws unless value looks like a valid phone number.
   * @param {*} value
   * @param {string} fieldName
   */
  function requirePhone(value, fieldName) {
    if (!isValidPhone(value)) {
      throw new Error((fieldName || 'Phone') + ' is not a valid phone number.');
    }
  }

  /**
   * Throws unless value is one of `allowedValues`.
   * @param {*} value
   * @param {Array} allowedValues
   * @param {string} fieldName
   */
  function requireOneOf(value, allowedValues, fieldName) {
    if (allowedValues.indexOf(value) === -1) {
      throw new Error(
        fieldName + ' must be one of: ' + allowedValues.join(', ') +
        ' (received: ' + value + ')'
      );
    }
  }

  // ---- internal ----------------------------------------------------------

  /**
   * Coerces a value to a finite number, or returns null if it can't be.
   * Accepts numbers and numeric strings (e.g. "1200.50").
   * @param {*} value
   * @returns {number|null}
   * @private
   */
  function _toNumber(value) {
    if (typeof value === 'number') {
      return isFinite(value) ? value : null;
    }
    if (typeof value === 'string' && value.trim() !== '') {
      var n = Number(value);
      return isFinite(n) ? n : null;
    }
    return null;
  }

  return {
    // boolean checks
    isPresent: isPresent,
    isPositiveNumber: isPositiveNumber,
    isNonNegativeNumber: isNonNegativeNumber,
    isPositiveInteger: isPositiveInteger,
    isValidPhone: isValidPhone,
    isLengthInRange: isLengthInRange,
    // throwing requires
    requireFields: requireFields,
    requirePositiveNumber: requirePositiveNumber,
    requireNonNegativeNumber: requireNonNegativeNumber,
    requirePositiveInteger: requirePositiveInteger,
    requirePhone: requirePhone,
    requireOneOf: requireOneOf
  };

})();
