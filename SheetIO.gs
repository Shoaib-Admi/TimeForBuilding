/**
 * SheetIO.gs
 * -----------------------------------------------------------------------
 * Utilities Layer — Task 1.6
 *
 * PURPOSE
 * Enforces SRS §7 / claude_context.md Rule #2: every read is a single
 * batched getValues(), every write is a single batched setValues() or
 * appendRow() — no per-cell loops, anywhere in the codebase.
 *
 * This file is intentionally "dumb" — it knows how to move rectangular
 * blocks of data in and out of a sheet efficiently, and how to turn
 * rows into objects using a header row. It has NO knowledge of schemas,
 * sheet names as business concepts, or validation. That belongs to
 * Database.gs (Task 2.2, which will be built on top of these helpers)
 * and to the Services above it.
 *
 * USED BY
 * - Database.gs (Phase 2) is the primary and, ideally, ONLY caller of
 *   SheetIO.gs. Services should call Database.gs, not SheetIO.gs
 *   directly, so that schema/validation stays centralized. SheetIO.gs
 *   is exposed at the Utilities layer (rather than folded into
 *   Database.gs) because it has zero business awareness and is
 *   reusable for things like Backup/Restore (Phase 18) and the sheet
 *   bootstrap script (Task 4.1), which also need raw batched I/O
 *   without going through the schema-aware CRUD layer.
 *
 * KEY CONVENTIONS
 * - "objects" mode: row 1 of the sheet is treated as a header row;
 *   readAllAsObjects()/readRangeAsObjects() return arrays of
 *   {header: value} objects; appendObjects()/writeObjects() do the
 *   reverse mapping.
 * - All read/write functions operate on the FULL contiguous data block
 *   in one call. If you need to update three rows, do NOT call
 *   updateRow() three times — build one contiguous range write instead
 *   (or use batchUpdateRowsByIndex() below).
 * -----------------------------------------------------------------------
 */

var SheetIO = (function () {

  /**
   * Gets a sheet by name, throwing a clear error if it doesn't exist.
   * @param {string} sheetName
   * @returns {GoogleAppsScript.Spreadsheet.Sheet}
   */
  function getSheet(sheetName) {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = ss.getSheetByName(sheetName);
    if (!sheet) {
      throw new Error('Sheet not found: ' + sheetName);
    }
    return sheet;
  }

  /**
   * Reads the header row (row 1) of a sheet as an array of strings.
   * @param {string} sheetName
   * @returns {string[]}
   */
  function getHeaders(sheetName) {
    var sheet = getSheet(sheetName);
    var lastCol = sheet.getLastColumn();
    if (lastCol === 0) return [];
    return sheet.getRange(1, 1, 1, lastCol).getValues()[0];
  }

  /**
   * Reads the ENTIRE data block (all rows below the header, all
   * columns) in a single batched getValues() call.
   * @param {string} sheetName
   * @returns {Array<Array<*>>} raw 2D array, no header row
   */
  function readAllRaw(sheetName) {
    var sheet = getSheet(sheetName);
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow < 2 || lastCol === 0) return [];
    return sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();
  }

  /**
   * Reads the entire sheet and maps each row to an object keyed by the
   * header row, in a single batched read.
   * @param {string} sheetName
   * @returns {Array<Object>}
   */
  function readAllAsObjects(sheetName) {
    var sheet = getSheet(sheetName);
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();
    if (lastRow < 2 || lastCol === 0) return [];

    var headers = sheet.getRange(1, 1, 1, lastCol).getValues()[0];
    var rows = sheet.getRange(2, 1, lastRow - 1, lastCol).getValues();

    return rows.map(function (row) {
      return _rowToObject(headers, row);
    });
  }

  /**
   * Appends one row (given as a plain object keyed by header name) to
   * the sheet. Missing keys are written as ''. This is a single
   * appendRow() call — fine for single-record inserts, but a compound
   * write that inserts many rows (e.g. invoice items) should use
   * appendObjects() instead to stay within "one write" per operation.
   * @param {string} sheetName
   * @param {Object} obj
   */
  function appendObject(sheetName, obj) {
    var headers = getHeaders(sheetName);
    var sheet = getSheet(sheetName);
    sheet.appendRow(_objectToRow(headers, obj));
  }

  /**
   * Appends MULTIPLE rows (array of plain objects) in a single batched
   * write. This is the preferred way to insert more than one row (e.g.
   * all Invoice_Items for one invoice, all Installment_Schedules for
   * one installment sale).
   * @param {string} sheetName
   * @param {Array<Object>} objects
   */
  function appendObjects(sheetName, objects) {
    if (!objects || objects.length === 0) return;
    var headers = getHeaders(sheetName);
    var sheet = getSheet(sheetName);
    var rows = objects.map(function (obj) {
      return _objectToRow(headers, obj);
    });
    var startRow = sheet.getLastRow() + 1;
    sheet.getRange(startRow, 1, rows.length, headers.length).setValues(rows);
  }

  /**
   * Overwrites specific rows by their 1-based SHEET row number (i.e.
   * including the header offset — row 2 is the first data row) using
   * as FEW setValues() calls as possible. Rows are grouped into
   * contiguous runs so a batch of adjacent updates still costs one
   * call; non-adjacent rows cost one call per contiguous run (never
   * one call per row).
   *
   * @param {string} sheetName
   * @param {Array<{rowNumber: number, values: Array<*>}>} updates
   *        values must already be in header-column order (full row
   *        width) — use Database.gs to build these from objects.
   */
  function batchUpdateRowsByIndex(sheetName, updates) {
    if (!updates || updates.length === 0) return;
    var sheet = getSheet(sheetName);

    // Sort by rowNumber to allow contiguous-run grouping.
    var sorted = updates.slice().sort(function (a, b) {
      return a.rowNumber - b.rowNumber;
    });

    var i = 0;
    while (i < sorted.length) {
      var runStart = i;
      var runRowStart = sorted[i].rowNumber;
      var runValues = [sorted[i].values];
      i++;
      while (
        i < sorted.length &&
        sorted[i].rowNumber === sorted[i - 1].rowNumber + 1
      ) {
        runValues.push(sorted[i].values);
        i++;
      }
      var numCols = runValues[0].length;
      sheet.getRange(runRowStart, 1, runValues.length, numCols).setValues(runValues);
    }
  }

  /**
   * Overwrites the FULL data block (all rows/cols below the header) in
   * one setValues() call. Used sparingly — mainly by admin/maintenance
   * flows (e.g. rewriting a whole sheet after a bulk correction), not
   * by normal transactional Services.
   * @param {string} sheetName
   * @param {Array<Array<*>>} rows - raw 2D array, no header row
   */
  function overwriteAllRaw(sheetName, rows) {
    var sheet = getSheet(sheetName);
    var lastRow = sheet.getLastRow();
    var lastCol = sheet.getLastColumn();

    // Clear existing data block (if any) below the header first.
    if (lastRow > 1 && lastCol > 0) {
      sheet.getRange(2, 1, lastRow - 1, lastCol).clearContent();
    }
    if (rows.length === 0) return;

    var numCols = rows[0].length;
    sheet.getRange(2, 1, rows.length, numCols).setValues(rows);
  }

  /**
   * Finds the 1-based SHEET row number (header-inclusive offset) of the
   * first row where `columnName` equals `value` (using the same
   * comparison rules as JS `===` after String() coercion, so this is
   * safe for phone/ID lookups). Performs a single batched read of the
   * target column only. Returns -1 if not found.
   * @param {string} sheetName
   * @param {string} columnName
   * @param {*} value
   * @returns {number}
   */
  function findRowNumberByColumnValue(sheetName, columnName, value) {
    var headers = getHeaders(sheetName);
    var colIndex = headers.indexOf(columnName);
    if (colIndex === -1) {
      throw new Error('Column not found: ' + columnName + ' in sheet ' + sheetName);
    }
    var sheet = getSheet(sheetName);
    var lastRow = sheet.getLastRow();
    if (lastRow < 2) return -1;

    var colValues = sheet.getRange(2, colIndex + 1, lastRow - 1, 1).getValues();
    var target = String(value);
    for (var i = 0; i < colValues.length; i++) {
      if (String(colValues[i][0]) === target) {
        return i + 2; // +2: 1-based, plus header row offset
      }
    }
    return -1;
  }

  // ---- internal ------------------------------------------------------

  /**
   * @private
   */
  function _rowToObject(headers, row) {
    var obj = {};
    for (var c = 0; c < headers.length; c++) {
      obj[headers[c]] = row[c];
    }
    return obj;
  }

  /**
   * @private
   */
  function _objectToRow(headers, obj) {
    return headers.map(function (h) {
      var v = obj[h];
      return (v === undefined || v === null) ? '' : v;
    });
  }

  return {
    getSheet: getSheet,
    getHeaders: getHeaders,
    readAllRaw: readAllRaw,
    readAllAsObjects: readAllAsObjects,
    appendObject: appendObject,
    appendObjects: appendObjects,
    batchUpdateRowsByIndex: batchUpdateRowsByIndex,
    overwriteAllRaw: overwriteAllRaw,
    findRowNumberByColumnValue: findRowNumberByColumnValue
  };

})();
