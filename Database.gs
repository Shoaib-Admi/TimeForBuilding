/**
 * Database.gs
 * -----------------------------------------------------------------------
 * Database Layer — Task 2.2
 *
 * PURPOSE
 * Generic, schema-driven CRUD for all 34 sheets. This is the ONLY way
 * Services may read/write sheet data — no Service ever calls
 * SpreadsheetApp or SheetIO directly.
 *
 * RESPONSIBILITIES
 * 1. Batch reads: getRows() returns array of objects keyed by header
 *    name, with DateUtils.serializeDates() applied so no raw Date
 *    escapes to Services (and eventually to the client).
 * 2. Single-row writes: insertRow() generates PKs, timestamps,
 *    createdBy metadata, strips derived fields, and appends one row.
 * 3. Bulk inserts: insertRows() for inserting multiple child rows in
 *    one call (e.g. all Invoice_Items for an invoice).
 * 4. Updates: updateRow() by primary key value — finds the row,
 *    validates it exists, merges updates, writes back.
 * 5. Lookups: findBy() for querying by arbitrary column values;
 *    findById() as a convenience wrapper for PK lookups.
 * 6. Atomic counters: getNextSequence() for document numbering
 *    (INV-####, PUR-####, etc.) using PropertiesService + LockUtils.
 *
 * DESIGN RULES
 * - NO business logic here. This layer does not know what a "sale" or
 *   "customer" is — it only knows sheets, columns, and types.
 * - All validation is shape-only (required columns exist, types match).
 *   Business validation (e.g. "phone must be unique", "price > 0")
 *   belongs in Services.
 * - Every read runs DateUtils.serializeDates() on the result before
 *   returning.
 * - Derived fields (SRS §3.2) are stripped from incoming payloads
 *   automatically — only the owning Service may write them, inside a
 *   lock, at transaction time.
 *
 * USED BY
 * - Every Service (ProductService, CustomerService, SalesService, etc.)
 *   for all sheet access.
 * - SettingsService for sheet bootstrap verification.
 * - Backup/Restore (Phase 18) for raw sheet dumps.
 * -----------------------------------------------------------------------
 */

var Database = (function () {

  /**
   * Reads all rows from a sheet as objects, applying date serialization.
   * @param {string} sheetName
   * @returns {Array<Object>}
   */
  function getRows(sheetName) {
    var rows = SheetIO.readAllAsObjects(sheetName);
    return DateUtils.serializeDates(rows);
  }

  /**
   * Reads a single row by its primary key value. Returns null if not
   * found. Applies date serialization.
   * @param {string} sheetName
   * @param {string} pkValue
   * @returns {Object|null}
   */
  function findById(sheetName, pkValue) {
    var schema = SchemaDefinitions.getSchema(sheetName);
    var pkColumn = schema.primaryKey;
    var rows = getRows(sheetName);
    for (var i = 0; i < rows.length; i++) {
      if (String(rows[i][pkColumn]) === String(pkValue)) {
        return rows[i];
      }
    }
    return null;
  }

  /**
   * Finds all rows matching a set of column filters. Example:
   *   findBy('Customers', { Phone: '01712345678', Status: 'Active' })
   * @param {string} sheetName
   * @param {Object} filters - key/value pairs
   * @returns {Array<Object>}
   */
  function findBy(sheetName, filters) {
    var rows = getRows(sheetName);
    var filterKeys = Object.keys(filters);
    if (filterKeys.length === 0) return rows;

    return rows.filter(function (row) {
      for (var i = 0; i < filterKeys.length; i++) {
        var key = filterKeys[i];
        var expected = String(filters[key]);
        var actual = row[key] !== null && row[key] !== undefined
          ? String(row[key])
          : '';
        if (actual !== expected) {
          return false;
        }
      }
      return true;
    });
  }

  /**
   * Inserts a single row into a sheet. Handles:
   * - Primary key generation (e.g. "CUST-0001")
   * - Stripping derived fields from payload
   * - Injecting createdAt/createdBy/updatedAt timestamps
   * - Type coercion based on schema
   *
   * @param {string} sheetName
   * @param {Object} payload - key/value pairs matching column names
   * @param {string} createdBy - UserID from current session
   * @returns {Object} the inserted row with generated PK
   */
  function insertRow(sheetName, payload, createdBy) {
    var schema = SchemaDefinitions.getSchema(sheetName);
    var pkName = schema.primaryKey;
    var derivedFields = SchemaDefinitions.getDerivedFields(sheetName);
    var columns = schema.columns;

    // Strip derived fields — these are script-maintained only.
    var cleanPayload = _stripFields(payload, derivedFields);

    // Generate PK if not already present (for bulk inserts caller may
    // pre-generate to link child rows).
    if (!cleanPayload[pkName]) {
      cleanPayload[pkName] = _generatePK(sheetName);
    }

    // Inject audit/timestamp fields if they exist in schema.
    var now = DateUtils.nowTimestamp();
    if (_columnExists(columns, 'CreatedAt')) {
      cleanPayload.CreatedAt = now;
    }
    if (_columnExists(columns, 'CreatedBy') && createdBy) {
      cleanPayload.CreatedBy = createdBy;
    }
    if (_columnExists(columns, 'UpdatedAt')) {
      cleanPayload.UpdatedAt = now;
    }

    // Coerce payload values to expected types.
    var typedPayload = _coerceTypes(cleanPayload, columns);

    // Append to sheet.
    SheetIO.appendObject(sheetName, typedPayload);

    // Return the full inserted row (with server-generated fields).
    return findById(sheetName, typedPayload[pkName]);
  }

  /**
   * Inserts multiple rows in a single batched write. Use this for
   * child records (e.g. Invoice_Items, Installment_Schedules) where
   * you need to insert many rows as part of one transaction.
   *
   * Caller is responsible for:
   * - Generating unique PKs for each row (use _generatePK helper)
   * - Stripping derived fields
   * - Setting timestamps if needed
   *
   * @param {string} sheetName
   * @param {Array<Object>} payloads
   * @param {string} createdBy
   * @returns {Array<Object>} inserted rows
   */
  function insertRows(sheetName, payloads, createdBy) {
    if (!payloads || payloads.length === 0) return [];

    var schema = SchemaDefinitions.getSchema(sheetName);
    var pkName = schema.primaryKey;
    var derivedFields = SchemaDefinitions.getDerivedFields(sheetName);
    var columns = schema.columns;
    var now = DateUtils.nowTimestamp();

    var prepared = payloads.map(function (payload) {
      var clean = _stripFields(payload, derivedFields);
      if (!clean[pkName]) {
        clean[pkName] = _generatePK(sheetName);
      }
      if (_columnExists(columns, 'CreatedAt')) {
        clean.CreatedAt = now;
      }
      if (_columnExists(columns, 'CreatedBy') && createdBy) {
        clean.CreatedBy = createdBy;
      }
      if (_columnExists(columns, 'UpdatedAt')) {
        clean.UpdatedAt = now;
      }
      return _coerceTypes(clean, columns);
    });

    SheetIO.appendObjects(sheetName, prepared);

    // Return inserted rows by looking them up via PK.
    return prepared.map(function (p) {
      return findById(sheetName, p[pkName]);
    });
  }

  /**
   * Updates a single row identified by its primary key. Merges the
   * updatePayload into the existing row, strips derived fields,
   * coerces types, and writes back in a single setValues() call.
   *
   * @param {string} sheetName
   * @param {string} pkValue
   * @param {Object} updatePayload
   * @param {string} updatedBy - UserID from current session
   * @returns {Object} the updated row
   */
  function updateRow(sheetName, pkValue, updatePayload, updatedBy) {
    var schema = SchemaDefinitions.getSchema(sheetName);
    var pkName = schema.primaryKey;
    var statusField = schema.statusField;
    var derivedFields = SchemaDefinitions.getDerivedFields(sheetName);
    var columns = schema.columns;

    var existing = findById(sheetName, pkValue);
    if (!existing) {
      throw new Error('Row not found: ' + sheetName + '.' + pkName + '=' + pkValue);
    }

    // Strip derived fields and PK from update payload.
    var cleanUpdate = _stripFields(updatePayload, derivedFields.concat([pkName]));

    // Merge into existing row.
    var merged = {};
    for (var key in existing) {
      if (existing.hasOwnProperty(key)) {
        merged[key] = existing[key];
      }
    }
    for (var k in cleanUpdate) {
      if (cleanUpdate.hasOwnProperty(k)) {
        merged[k] = cleanUpdate[k];
      }
    }

    // Inject UpdatedAt/UpdatedBy if present.
    var now = DateUtils.nowTimestamp();
    if (_columnExists(columns, 'UpdatedAt')) {
      merged.UpdatedAt = now;
    }
    if (_columnExists(columns, 'UpdatedBy') && updatedBy) {
      merged.UpdatedBy = updatedBy;
    }

    // Coerce types.
    var typed = _coerceTypes(merged, columns);

    // Find the sheet row number and write back.
    var headers = SheetIO.getHeaders(sheetName);
    var rowNum = SheetIO.findRowNumberByColumnValue(sheetName, pkName, pkValue);
    if (rowNum === -1) {
      throw new Error('Row disappeared during update: ' + sheetName + '.' + pkName + '=' + pkValue);
    }

    var rowData = headers.map(function (h) { return typed[h] !== undefined ? typed[h] : ''; });
    SheetIO.batchUpdateRowsByIndex(sheetName, [{ rowNumber: rowNum, values: rowData }]);

    return findById(sheetName, pkValue);
  }

  /**
   * Soft-deletes a row by setting its status field to 'Inactive'.
   * Throws if the sheet has no status field (e.g. line-item sheets).
   * @param {string} sheetName
   * @param {string} pkValue
   * @param {string} deletedBy
   */
  function softDelete(sheetName, pkValue, deletedBy) {
    var statusField = SchemaDefinitions.getStatusField(sheetName);
    if (!statusField) {
      throw new Error('Sheet ' + sheetName + ' does not support soft-delete (no status field).');
    }
    updateRow(sheetName, pkValue, [statusField, 'Inactive'], deletedBy);
  }

  /**
   * Generates the next sequential primary key for a sheet using an
   * atomic counter stored in PropertiesService. Format:
   *   PREFIX-NNNN (e.g. CUST-0001, INV-00042)
   *
   * The prefix is derived from the sheet name:
   *   Customers → CUST, Invoices → INV, etc.
   *
   * This function acquires the script lock internally to ensure
   * uniqueness under concurrent execution.
   *
   * @param {string} sheetName
   * @returns {string}
   */
  function _generatePK(sheetName) {
    return LockUtils.withLock(function () {
      var prefix = _getPrefixForSheet(sheetName);
      var counterKey = 'SEQ_' + prefix;
      var props = PropertiesService.getScriptProperties();

      var current = parseInt(props.getProperty(counterKey) || '0', 10);
      var next = current + 1;
      props.setProperty(counterKey, String(next));

      return prefix + '-' + _padNumber(next, 4);
    });
  }

  /**
   * Gets the next sequence number for document numbering (separate
   * from PK generation). Used for things like:
   *   - InvoiceNumber: INV-0001, INV-0002, ...
   *   - VoucherNumber: INS-0001, INS-0002, ...
   *
   * Unlike _generatePK(), this is exposed for Services to call
   * explicitly when they need a document number rather than a DB PK.
   *
   * @param {string} prefix e.g. 'INV', 'PUR', 'INS'
   * @returns {number} the next sequence number (not zero-padded)
   */
  function getNextSequence(prefix) {
    return LockUtils.withLock(function () {
      var counterKey = 'SEQ_' + prefix;
      var props = PropertiesService.getScriptProperties();
      var current = parseInt(props.getProperty(counterKey) || '0', 10);
      var next = current + 1;
      props.setProperty(counterKey, String(next));
      return next;
    });
  }

  // ---- Internal helpers --------------------------------------------------

  /**
   * Derives a short prefix from a sheet name for PK/sequence keys.
   * Convention: first 4 letters of sheet name, uppercased.
   *   Customers → CUST, Invoices → INVO → adjusted manually for common
   *   cases to match SRS document numbering.
   * @param {string} sheetName
   * @returns {string}
   * @private
   */
  function _getPrefixForSheet(sheetName) {
    // Manual mapping for clarity and to match SRS examples.
    var mapping = {
      'Customers': 'CUST',
      'Suppliers': 'SUP',
      'Products': 'PROD',
      'Categories': 'CAT',
      'Units': 'UNIT',
      'Invoices': 'INV',
      'Sales_Returns': 'SR',
      'Purchases': 'PUR',
      'Purchase_Returns': 'PR',
      'Installment_Sales': 'INS',
      'Installment_Collections': 'INC',
      'Expenses': 'EXP',
      'Expense_Categories': 'EXPC',
      'Users': 'USR',
      'Roles': 'ROLE',
      'Permissions': 'PERM',
      'Settings': 'SET',
      'Customer_Ledger': 'CL',
      'Customer_Payments': 'CP',
      'Customer_Advance_Payments': 'CAP',
      'Supplier_Ledger': 'SL',
      'Supplier_Payments': 'SP',
      'Supplier_Credits': 'SC',
      'Stock_Movements': 'SM',
      'Stock_Adjustments': 'SA',
      'Cash_Sessions': 'CS',
      'Cash_Transactions': 'CT',
      'Invoice_Items': 'II',
      'Sales_Return_Items': 'SRI',
      'Installment_Schedules': 'IS',
      'Purchase_Items': 'PI',
      'Purchase_Return_Items': 'PRI',
      'Audit_Log': 'AUD',
      'Backups': 'BAK'
    };
    return mapping[sheetName] || sheetName.substring(0, 4).toUpperCase();
  }

  /**
   * Zero-pads a number to a fixed width.
   * @param {number} num
   * @param {number} width
   * @returns {string}
   * @private
   */
  function _padNumber(num, width) {
    var s = String(num);
    while (s.length < width) {
      s = '0' + s;
    }
    return s;
  }

  /**
   * Removes specified keys from an object, returning a shallow copy.
   * @param {Object} obj
   * @param {string[]} keysToRemove
   * @returns {Object}
   * @private
   */
  function _stripFields(obj, keysToRemove) {
    var result = {};
    for (var key in obj) {
      if (obj.hasOwnProperty(key) && keysToRemove.indexOf(key) === -1) {
        result[key] = obj[key];
      }
    }
    return result;
  }

  /**
   * Checks if a column name exists in a column metadata array.
   * @param {Array<Object>} columns
   * @param {string} columnName
   * @returns {boolean}
   * @private
   */
  function _columnExists(columns, columnName) {
    for (var i = 0; i < columns.length; i++) {
      if (columns[i].name === columnName) {
        return true;
      }
    }
    return false;
  }

  /**
   * Coerces payload values to their expected types based on schema.
   * - 'id', 'string' → String()
   * - 'number' → Number(), preserving decimals unless integer:true
   * - 'date' → expects 'yyyy-MM-dd' string, passthrough
   * - 'datetime' → expects 'yyyy-MM-dd HH:mm:ss', passthrough
   * - 'boolean' → Boolean(value && value !== 'false')
   * - 'enum' → passthrough (validation elsewhere)
   *
   * @param {Object} payload
   * @param {Array<Object>} columns
   * @returns {Object}
   * @private
   */
  function _coerceTypes(payload, columns) {
    var result = {};
    for (var i = 0; i < columns.length; i++) {
      var col = columns[i];
      var val = payload[col.name];

      if (val === undefined || val === null) {
        result[col.name] = '';
        continue;
      }

      switch (col.type) {
        case 'id':
        case 'string':
          result[col.name] = String(val);
          break;

        case 'number':
          var n = Number(val);
          if (isNaN(n)) {
            n = 0;
          }
          if (col.integer === true) {
            n = Math.round(n);
          }
          result[col.name] = n;
          break;

        case 'date':
        case 'datetime':
          // Expecting already-formatted string from caller.
          result[col.name] = String(val);
          break;

        case 'boolean':
          result[col.name] = (val === true || val === 'true');
          break;

        case 'enum':
          result[col.name] = String(val);
          break;

        default:
          result[col.name] = val;
      }
    }
    return result;
  }

  return {
    // Reads
    getRows: getRows,
    findById: findById,
    findBy: findBy,

    // Writes
    insertRow: insertRow,
    insertRows: insertRows,
    updateRow: updateRow,
    softDelete: softDelete,

    // Sequence counters
    getNextSequence: getNextSequence
  };

})();
