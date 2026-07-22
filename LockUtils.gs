/**
 * LockUtils.gs
 * -----------------------------------------------------------------------
 * Utilities Layer — Task 1.4
 *
 * PURPOSE
 * Enforces SRS §9 / claude_context.md Rule #3: every compound write
 * operation acquires a SINGLE script-wide lock for its full duration,
 * released in a finally block. Nested lock acquisition is a bug — this
 * helper actively guards against it.
 *
 * USED BY
 * - Every Service function that performs a compound write (Complete
 *   Sale, Complete Purchase, Receive Payment, Cancel Invoice, atomic
 *   numbering, stock adjustment, etc.) wraps its transaction body in
 *   LockUtils.withLock(fn).
 * - Database.gs's atomic sequence-counter function (Task 2.3) uses this
 *   internally to read-increment-write a PropertiesService counter
 *   safely.
 *
 * RULES ENFORCED HERE
 * 1. Only ONE lock is ever held at a time by this script execution
 *    (re-entrancy guard via a module-level flag).
 * 2. If the lock cannot be acquired within LOCK_TIMEOUT_MS, the call
 *    fails with the exact user-facing message required by SRS §9:
 *    "System busy, please retry."
 * 3. The lock is always released in a finally block, even if `fn`
 *    throws.
 *
 * EXAMPLE
 *   function completeSale(payload) {
 *     return LockUtils.withLock(function () {
 *       // ...validate, write invoice, decrement stock, update ledger...
 *       return invoiceResult;
 *     });
 *   }
 * -----------------------------------------------------------------------
 */

var LockUtils = (function () {

  var DEFAULT_TIMEOUT_MS = 10000; // 10s bounded wait, per SRS §9 retry policy
  var PROP_KEY_TIMEOUT = 'LOCK_TIMEOUT_MS';

  // Re-entrancy guard: true while this script execution already holds
  // the script lock. Apps Script LockService itself does not throw on
  // nested tryLock() within the SAME execution in all cases, so we
  // enforce the "no nested locks" rule explicitly ourselves.
  var _holdingLock = false;

  /**
   * Resolves the configured timeout, falling back to the default if
   * Settings hasn't set one in PropertiesService yet.
   * @returns {number} milliseconds
   */
  function _getTimeoutMs() {
    try {
      var props = PropertiesService.getScriptProperties();
      var val = props.getProperty(PROP_KEY_TIMEOUT);
      var parsed = val ? parseInt(val, 10) : NaN;
      return (!isNaN(parsed) && parsed > 0) ? parsed : DEFAULT_TIMEOUT_MS;
    } catch (e) {
      return DEFAULT_TIMEOUT_MS;
    }
  }

  /**
   * Acquires the script-wide lock, runs `fn`, and guarantees release.
   * Throws a plain Error with the standard "system busy" message if the
   * lock can't be acquired in time, or an Error("Nested lock ...") if
   * called while a lock from this same execution is already held —
   * both are meant to be caught by ResponseEnvelope.wrap() at the
   * api_* boundary.
   *
   * @param {function(): *} fn - the compound write to run under lock
   * @param {number} [timeoutMs] - optional override of the wait bound
   * @returns {*} whatever `fn` returns
   */
  function withLock(fn, timeoutMs) {
    if (_holdingLock) {
      // This is a programming bug, not a runtime condition — surfaced
      // loudly rather than silently allowing nested acquisition.
      throw new Error(
        'LockUtils.withLock called while a lock is already held in this ' +
        'execution. Nested locks are not allowed — refactor so only the ' +
        'outermost Service call acquires the lock.'
      );
    }

    var lock = LockService.getScriptLock();
    var acquired = false;

    try {
      acquired = lock.tryLock(timeoutMs || _getTimeoutMs());
      if (!acquired) {
        throw new Error('System busy, please retry.');
      }

      _holdingLock = true;
      return fn();

    } finally {
      _holdingLock = false;
      if (acquired) {
        lock.releaseLock();
      }
    }
  }

  /**
   * Read-only helper for Services that want to assert they are
   * currently inside a withLock() block (e.g. a sub-routine that must
   * never be called standalone). Not required for normal use.
   * @returns {boolean}
   */
  function isLockHeld() {
    return _holdingLock;
  }

  return {
    withLock: withLock,
    isLockHeld: isLockHeld,
    DEFAULT_TIMEOUT_MS: DEFAULT_TIMEOUT_MS
  };

})();
