/**
 * SetupService.gs
 * 
 * Handles system initialization, sheet creation, and schema deployment.
 * Creates all 34 required sheets with proper headers and formatting.
 * 
 * Dependencies:
 * - SchemaDefinitions.gs (Column definitions for all sheets)
 * - Database.gs (For checking existing sheets)
 * - ResponseEnvelope.gs (Standard response format)
 * 
 * Usage:
 *   Run setupSystem() once to initialize the entire ERP system
 *   Or run setupIndividualSheet(sheetName) for targeted setup
 */

// --- Constants ---

const SETUP_LOCK_NAME = 'system_setup_lock';
const SETUP_TIMEOUT_MS = 30000; // 30 seconds for setup operations

/**
 * Main setup function - creates all 34 sheets with headers
 * Should be run once during initial system deployment
 * @returns {ResponseEnvelope} Success or error message
 */
function api_setupSystem() {
  return LockUtils.withLock(SETUP_LOCK_NAME, function() {
    try {
      var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
      var results = {
        created: [],
        skipped: [],
        errors: []
      };
      
      // Get all sheet names from SchemaDefinitions
      var sheetConfigs = SchemaDefinitions.getAllSchemas();
      
      Logger.log('Starting system setup. Found ' + sheetConfigs.length + ' sheet configurations.');
      
      // Iterate through each sheet configuration
      for (var sheetName in sheetConfigs) {
        if (!sheetConfigs.hasOwnProperty(sheetName)) {
          continue;
        }
        
        var config = sheetConfigs[sheetName];
        var setupResult = _createSheetWithHeaders(spreadsheet, sheetName, config);
        
        if (setupResult.success) {
          if (setupResult.created) {
            results.created.push(sheetName);
          } else {
            results.skipped.push(sheetName);
          }
        } else {
          results.errors.push({
            sheet: sheetName,
            error: setupResult.error
          });
        }
      }
      
      // Create system properties if they don't exist
      _initializeSystemProperties();
      
      return ResponseEnvelope.ok({
        message: 'System setup completed',
        summary: {
          totalSheets: Object.keys(sheetConfigs).length,
          created: results.created.length,
          skipped: results.skipped.length,
          errors: results.errors.length
        },
        details: results
      });
      
    } catch (error) {
      Logger.log('System setup failed: ' + error.toString());
      return ResponseEnvelope.fail('SYSTEM_SETUP_FAILED', 'Failed to setup system: ' + error.message);
    }
  }, SETUP_TIMEOUT_MS);
}

/**
 * Creates a single sheet with headers if it doesn't exist
 * @param {Spreadsheet} spreadsheet - The spreadsheet object
 * @param {string} sheetName - Name of the sheet to create
 * @param {object} config - Sheet configuration from SchemaDefinitions
 * @returns {object} {success: boolean, created: boolean, error?: string}
 * @private
 */
function _createSheetWithHeaders(spreadsheet, sheetName, config) {
  try {
    // Check if sheet already exists
    var existingSheet = spreadsheet.getSheetByName(sheetName);
    
    if (existingSheet) {
      Logger.log('Sheet "' + sheetName + '" already exists. Skipping creation.');
      return {
        success: true,
        created: false
      };
    }
    
    // Create new sheet
    var newSheet = spreadsheet.insertSheet(sheetName);
    Logger.log('Created sheet: ' + sheetName);
    
    // Extract column headers from schema
    var columns = config.columns || [];
    if (columns.length === 0) {
      // Fallback: extract from schema fields
      columns = _extractColumnsFromSchema(config.schema);
    }
    
    // Write headers to first row
    if (columns.length > 0) {
      var headerRange = newSheet.getRange(1, 1, 1, columns.length);
      headerRange.setValues([columns]);
      
      // Format headers
      _formatHeaderRow(headerRange);
      
      // Freeze header row
      newSheet.setFrozenRows(1);
      
      // Auto-resize columns for better visibility
      _autoResizeColumns(newSheet, columns.length);
      
      Logger.log('Added ' + columns.length + ' headers to sheet: ' + sheetName);
    }
    
    // Apply data validation rules if defined in schema
    if (config.schema) {
      _applyDataValidations(newSheet, config.schema, columns);
    }
    
    return {
      success: true,
      created: true
    };
    
  } catch (error) {
    Logger.log('Failed to create sheet "' + sheetName + '": ' + error.toString());
    return {
      success: false,
      error: error.message
    };
  }
}

/**
 * Extracts column names from schema definition
 * @param {object} schema - Schema object with field definitions
 * @returns {string[]} Array of column names
 * @private
 */
function _extractColumnsFromSchema(schema) {
  var columns = [];
  
  if (!schema) {
    return columns;
  }
  
  // Iterate through schema fields
  for (var fieldName in schema) {
    if (schema.hasOwnProperty(fieldName)) {
      columns.push(fieldName);
    }
  }
  
  return columns;
}

/**
 * Formats the header row with bold text and background color
 * @param {Range} range - The header row range
 * @private
 */
function _formatHeaderRow(range) {
  range.setFontWeight('bold');
  range.setBackground('#4285f4'); // Google Blue
  range.setFontColor('#ffffff');
  range.setHorizontalAlignment('center');
  range.setVerticalAlignment('middle');
}

/**
 * Auto-resizes columns to fit content
 * @param {Sheet} sheet - The sheet object
 * @param {number} columnCount - Number of columns to resize
 * @private
 */
function _autoResizeColumns(sheet, columnCount) {
  try {
    // Resize first 20 columns automatically (avoid performance issues with too many columns)
    var columnsToResize = Math.min(columnCount, 20);
    
    for (var i = 1; i <= columnsToResize; i++) {
      sheet.autoResizeColumn(i);
    }
  } catch (error) {
    Logger.log('Auto-resize failed: ' + error.toString());
    // Non-critical error, continue
  }
}

/**
 * Applies data validation rules based on schema
 * @param {Sheet} sheet - The sheet object
 * @param {object} schema - Schema with validation rules
 * @param {string[]} columns - Column names for mapping
 * @private
 */
function _applyDataValidations(sheet, schema, columns) {
  try {
    for (var i = 0; i < columns.length; i++) {
      var columnName = columns[i];
      var fieldDef = schema[columnName];
      
      if (!fieldDef) {
        continue;
      }
      
      var colIndex = i + 1; // 1-based index for Apps Script
      
      // Boolean fields - add checkbox
      if (fieldDef.type === 'boolean') {
        var rule = SpreadsheetApp.newDataValidation()
          .requireCheckbox()
          .build();
        sheet.getRange(2, colIndex, 1000, 1).setDataValidation(rule);
      }
      
      // Number fields with min/max
      if (fieldDef.type === 'number') {
        var validationBuilder = SpreadsheetApp.newDataValidation();
        
        if (typeof fieldDef.min !== 'undefined' && typeof fieldDef.max !== 'undefined') {
          validationBuilder.requireNumberBetween(fieldDef.min, fieldDef.max);
        } else if (typeof fieldDef.min !== 'undefined') {
          validationBuilder.requireNumberGreaterThanOrEqualTo(fieldDef.min);
        } else if (typeof fieldDef.max !== 'undefined') {
          validationBuilder.requireNumberLessThanOrEqualTo(fieldDef.max);
        } else {
          validationBuilder.requireNumber();
        }
        
        sheet.getRange(2, colIndex, 1000, 1).setDataValidation(validationBuilder.build());
      }
      
      // Date fields
      if (fieldDef.type === 'date' || fieldDef.type === 'datetime') {
        var rule = SpreadsheetApp.newDataValidation()
          .requireDate()
          .build();
        sheet.getRange(2, colIndex, 1000, 1).setDataValidation(rule);
      }
    }
  } catch (error) {
    Logger.log('Data validation application failed: ' + error.toString());
    // Non-critical error, continue
  }
}

/**
 * Initializes system-wide properties in PropertiesService
 * @private
 */
function _initializeSystemProperties() {
  var scriptProps = PropertiesService.getScriptProperties();
  var userProps = PropertiesService.getUserProperties();
  
  // Initialize default settings if not present
  var defaults = {
    'SYSTEM_VERSION': '3.0.0',
    'SYSTEM_INITIALIZED': new Date().toISOString(),
    'DEFAULT_CURRENCY': 'USD',
    'DEFAULT_TAX_RATE': '0',
    'SESSION_TIMEOUT_HOURS': '8',
    'MAX_LOGIN_ATTEMPTS': '5',
    'LOCK_TIMEOUT_MS': '5000'
  };
  
  for (var key in defaults) {
    if (defaults.hasOwnProperty(key)) {
      if (!scriptProps.getProperty(key)) {
        scriptProps.setProperty(key, defaults[key]);
        Logger.log('Initialized property: ' + key + ' = ' + defaults[key]);
      }
    }
  }
}

/**
 * Resets a specific sheet (deletes and recreates with headers)
 * WARNING: This will delete all data in the sheet!
 * @param {string} sheetName - Name of the sheet to reset
 * @returns {ResponseEnvelope} Success or error message
 */
function api_resetSheet(sheetName) {
  return LockUtils.withLock(SETUP_LOCK_NAME, function() {
    try {
      var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
      var existingSheet = spreadsheet.getSheetByName(sheetName);
      
      if (!existingSheet) {
        return ResponseEnvelope.fail('SHEET_NOT_FOUND', 'Sheet "' + sheetName + '" does not exist');
      }
      
      // Delete the sheet
      spreadsheet.deleteSheet(existingSheet);
      Logger.log('Deleted sheet: ' + sheetName);
      
      // Recreate with headers
      var config = SchemaDefinitions.getSchema(sheetName);
      if (!config) {
        return ResponseEnvelope.fail('SCHEMA_NOT_FOUND', 'No schema found for sheet: ' + sheetName);
      }
      
      var result = _createSheetWithHeaders(spreadsheet, sheetName, config);
      
      if (result.success) {
        return ResponseEnvelope.ok({
          message: 'Sheet "' + sheetName + '" has been reset successfully',
          sheetName: sheetName
        });
      } else {
        return ResponseEnvelope.fail('SHEET_RESET_FAILED', 'Failed to recreate sheet: ' + result.error);
      }
      
    } catch (error) {
      Logger.log('Sheet reset failed: ' + error.toString());
      return ResponseEnvelope.fail('SHEET_RESET_FAILED', 'Error resetting sheet: ' + error.message);
    }
  }, SETUP_TIMEOUT_MS);
}

/**
 * Adds missing columns to an existing sheet based on current schema
 * @param {string} sheetName - Name of the sheet to update
 * @returns {ResponseEnvelope} Success or error message with details
 */
function api_syncSheetSchema(sheetName) {
  try {
    var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = spreadsheet.getSheetByName(sheetName);
    
    if (!sheet) {
      return ResponseEnvelope.fail('SHEET_NOT_FOUND', 'Sheet "' + sheetName + '" does not exist');
    }
    
    var config = SchemaDefinitions.getSchema(sheetName);
    if (!config) {
      return ResponseEnvelope.fail('SCHEMA_NOT_FOUND', 'No schema found for sheet: ' + sheetName);
    }
    
    var currentHeaders = sheet.getRange(1, 1, 1, sheet.getLastColumn()).getValues()[0] || [];
    var expectedColumns = _extractColumnsFromSchema(config.schema);
    
    var missingColumns = [];
    var addedColumns = [];
    
    // Find missing columns
    for (var i = 0; i < expectedColumns.length; i++) {
      var colName = expectedColumns[i];
      if (currentHeaders.indexOf(colName) === -1) {
        missingColumns.push({name: colName, position: i});
      }
    }
    
    // Add missing columns
    if (missingColumns.length > 0) {
      for (var j = 0; j < missingColumns.length; j++) {
        var missingCol = missingColumns[j];
        var targetCol = missingCol.position + 1;
        
        // Insert column at the correct position
        sheet.insertColumnAfter(targetCol - 1);
        
        // Set header
        sheet.getRange(1, targetCol).setValue(missingCol.name);
        
        // Format
        _formatHeaderRow(sheet.getRange(1, targetCol));
        
        addedColumns.push(missingCol.name);
        Logger.log('Added missing column: ' + missingCol.name + ' at position ' + targetCol);
      }
      
      // Re-freeze header row
      sheet.setFrozenRows(1);
    }
    
    return ResponseEnvelope.ok({
      message: 'Sheet schema synchronized',
      sheetName: sheetName,
      columnsAdded: addedColumns.length,
      addedColumns: addedColumns,
      wasUpToDate: missingColumns.length === 0
    });
    
  } catch (error) {
    Logger.log('Schema sync failed: ' + error.toString());
    return ResponseEnvelope.fail('SCHEMA_SYNC_FAILED', 'Error synchronizing schema: ' + error.message);
  }
}

/**
 * Gets setup status - which sheets exist and their state
 * @returns {ResponseEnvelope} Status of all sheets
 */
function api_getSetupStatus() {
  try {
    var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    var allSheets = spreadsheet.getSheets();
    var existingSheetNames = allSheets.map(function(s) { return s.getName(); });
    
    var sheetConfigs = SchemaDefinitions.getAllSchemas();
    var status = {
      existing: [],
      missing: [],
      total: Object.keys(sheetConfigs).length
    };
    
    for (var sheetName in sheetConfigs) {
      if (!sheetConfigs.hasOwnProperty(sheetName)) {
        continue;
      }
      
      if (existingSheetNames.indexOf(sheetName) !== -1) {
        var sheet = spreadsheet.getSheetByName(sheetName);
        status.existing.push({
          name: sheetName,
          rowCount: sheet.getLastRow(),
          columnCount: sheet.getLastColumn()
        });
      } else {
        status.missing.push(sheetName);
      }
    }
    
    return ResponseEnvelope.ok({
      isComplete: status.missing.length === 0,
      summary: {
        existing: status.existing.length,
        missing: status.missing.length,
        total: status.total
      },
      details: status
    });
    
  } catch (error) {
    Logger.log('Setup status check failed: ' + error.toString());
    return ResponseEnvelope.fail('STATUS_CHECK_FAILED', 'Error checking setup status: ' + error.message);
  }
}

/**
 * Utility function to manually create a single sheet (for testing)
 * @param {string} sheetName - Name of sheet to create
 * @returns {ResponseEnvelope} Success or error
 */
function api_createSheet(sheetName) {
  try {
    var spreadsheet = SpreadsheetApp.getActiveSpreadsheet();
    var config = SchemaDefinitions.getSchema(sheetName);
    
    if (!config) {
      return ResponseEnvelope.fail('SCHEMA_NOT_FOUND', 'No schema defined for: ' + sheetName);
    }
    
    var result = _createSheetWithHeaders(spreadsheet, sheetName, config);
    
    if (result.success) {
      return ResponseEnvelope.ok({
        message: result.created ? 'Sheet created successfully' : 'Sheet already existed',
        sheetName: sheetName,
        created: result.created
      });
    } else {
      return ResponseEnvelope.fail('SHEET_CREATION_FAILED', result.error);
    }
    
  } catch (error) {
    Logger.log('Sheet creation failed: ' + error.toString());
    return ResponseEnvelope.fail('SHEET_CREATION_FAILED', 'Error creating sheet: ' + error.message);
  }
}
