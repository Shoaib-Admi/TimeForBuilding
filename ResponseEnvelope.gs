/**
 * ResponseEnvelope.gs
 * -----------------------------------------------------------------------
 * Utilities Layer — Task 1.2
 *
 * PURPOSE
 * Enforces SRS §8.2: every server function reachable from the client
 * returns a structured {success, data, error} envelope — never a bare
 * value, never a thrown exception reaching the client.
 *
 * USED BY
 * - EVERY api_* function (the thin wrapper layer described in SRS §2.2)
 *   must return the result of ok(), fail(), or wrap() — nothing else.
 * - Services themselves do NOT need to return envelopes internally
 *   (they can throw normal JS errors); it is the api_* wrapper's job to
 *   catch those and convert them to fail(). This keeps Services
 *   composable (one Service calling another) without nested envelopes.
 *
 * EXAMPLE
 *   function api_getProduct(productId) {
 *     return ResponseEnvelope.wrap(function () {
 *       Auth.checkPermission('Products', 'View');
 *       return ProductService.getById(productId);
 *     });
 *   }
 * -----------------------------------------------------------------------
 */

var ResponseEnvelope = (function () {

  /**
   * Builds a success envelope. Runs the payload through
   * DateUtils.serializeDates() so no raw Date can ever leak through,
   * even if a Service forgot to format one.
   * @param {*} data
   * @returns {{success: boolean, data: *, error: string}}
   */
  function ok(data) {
    return {
      success: true,
      data: (typeof DateUtils !== 'undefined') ? DateUtils.serializeDates(data) : data,
      error: ''
    };
  }

  /**
   * Builds a failure envelope. `data` is always null on failure so the
   * client's central wrapper can rely on a single shape.
   * @param {string|Error} error
   * @returns {{success: boolean, data: null, error: string}}
   */
  function fail(error) {
    var message;
    if (error instanceof Error) {
      message = error.message;
    } else if (typeof error === 'string') {
      message = error;
    } else {
      message = 'Unknown error';
    }
    // Server-side log for diagnosis; the client only ever sees `message`.
    try { Logger.log('ResponseEnvelope.fail: ' + message); } catch (e) { /* no-op outside Apps Script */ }
    return {
      success: false,
      data: null,
      error: message
    };
  }

  /**
   * Runs `fn` and converts the outcome into an envelope automatically.
   * This is the standard shape every api_* function should use so that
   * NO exception can ever reach the client unhandled.
   *
   * @param {function(): *} fn - business logic to execute; may throw
   * @returns {{success: boolean, data: *, error: string}}
   */
  function wrap(fn) {
    try {
      var result = fn();
      return ok(result);
    } catch (e) {
      return fail(e);
    }
  }

  return {
    ok: ok,
    fail: fail,
    wrap: wrap
  };

})();
