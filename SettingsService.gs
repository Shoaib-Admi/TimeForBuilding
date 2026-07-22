/**
 * SettingsService.gs
 * -----------------------------------------------------------------------
 * Settings Domain — Phase D (Task 4.2)
 *
 * PURPOSE
 * Centralized management of all system configuration settings stored in
 * the Settings sheet. Provides a structured API for saving, retrieving,
 * and validating shop settings, invoice configuration, tax rates, and
 * system preferences.
 *
 * RESPONSIBILITIES
 * - Save individual or batch settings with validation
 * - Retrieve settings by category or key
 * - Validate setting values against predefined constraints
 * - Audit all setting changes
 * - Provide default values for missing settings
 *
 * DESIGN PRINCIPLES
 * - Uses Database.gs for all data access (no direct Sheet operations)
 * - All functions return ResponseEnvelope for consistent error handling
 * - Permission checks via AuthService for write operations
 * - Comprehensive JSDoc documentation
 * - Private helper functions prefixed with '_'
 *
 * INTEGRATION POINTS
 * - Database.gs: CRUD operations on Settings sheet
 * - AuthService.gs: Permission validation
 * - ResponseEnvelope.gs: Standardized response format
 * - DateUtils.gs: Date/time formatting
 *
 * SRS REFERENCES
 * - Module 10: Settings Management
 * - §3.2: Derived fields and script-maintained values
 * - §10.1: Shop Information settings
 * - §10.2: Invoice Configuration settings
 * - §10.3: Installment Settings
 * - §10.4: System Settings
 * -----------------------------------------------------------------------
 */

var SettingsService = (function () {
  'use strict';

  // ==================== CONSTANTS ======================================

  var SETTING_CATEGORIES = {
    SHOP: 'Shop',
    INVOICE: 'Invoice',
    INSTALLMENT: 'Installment',
    SYSTEM: 'System'
  };

  // Default values for common settings
  var DEFAULT_SETTINGS = {
    // Shop Settings
    'ShopName': 'My Retail Shop',
    'ShopAddress': '',
    'ShopPhone': '',
    'ShopEmail': '',
    'ShopWebsite': '',
    'ShopLogoUrl': '',
    'Currency': 'BDT',
    'CurrencySymbol': '৳',
    'Timezone': 'Asia/Dhaka',
    'FiscalYearStartMonth': '1', // January
    'DateFormat': 'yyyy-MM-dd',
    'NumberFormat': 'en-BD',
    
    // Invoice Settings
    'InvoicePrefix': 'INV-',
    'InvoiceSuffix': '',
    'InvoiceDigitLength': '5',
    'QuotePrefix': 'QT-',
    'QuoteDigitLength': '5',
    'POPrefix': 'PO-',
    'PODigitLength': '5',
    'DefaultPaymentTerms': '0', // Net days
    'EarlyPaymentDiscountPercent': '0',
    'EarlyPaymentDiscountDays': '0',
    'ShowLogoOnInvoice': 'true',
    'ShowFooterOnInvoice': 'true',
    'InvoiceFooterText': 'Thank you for your business!',
    'InvoiceColorScheme': 'blue',
    
    // Tax Settings
    'DefaultTaxRate': '0',
    'TaxEnabled': 'false',
    'TaxLabel': 'VAT',
    'TaxNumber': '',
    
    // Installment Settings
    'InstallmentEnabled': 'true',
    'DefaultInstallmentMonths': '12',
    'MinDownPaymentPercent': '10',
    'DefaultInterestRate': '0',
    'LateFeePercent': '0',
    'LateFeeGracePeriodDays': '3',
    
    // System Settings
    'LowStockThreshold': '5',
    'EnableNotifications': 'true',
    'NotificationEmail': '',
    'BackupFrequency': 'daily',
    'SessionTimeoutMinutes': '480', // 8 hours
    'MaxLoginAttempts': '5',
    'LockoutDurationMinutes': '30',
    'Language': 'en',
    'Theme': 'light'
  };

  // Validation rules for settings
  var VALIDATION_RULES = {
    'ShopName': { required: true, maxLength: 100 },
    'ShopPhone': { phone: true },
    'ShopEmail': { email: true },
    'ShopWebsite': { url: true },
    'Currency': { required: true, maxLength: 3 },
    'CurrencySymbol': { maxLength: 5 },
    'Timezone': { required: true, maxLength: 50 },
    'FiscalYearStartMonth': { number: true, min: 1, max: 12 },
    'DateFormat': { enum: ['yyyy-MM-dd', 'dd-MM-yyyy', 'MM/dd/yyyy'] },
    'NumberFormat': { enum: ['en-BD', 'en-US', 'bn-BD'] },
    
    'InvoicePrefix': { maxLength: 10 },
    'InvoiceSuffix': { maxLength: 10 },
    'InvoiceDigitLength': { number: true, min: 3, max: 10 },
    'QuotePrefix': { maxLength: 10 },
    'QuoteDigitLength': { number: true, min: 3, max: 10 },
    'POPrefix': { maxLength: 10 },
    'PODigitLength': { number: true, min: 3, max: 10 },
    'DefaultPaymentTerms': { number: true, min: 0, max: 365 },
    'EarlyPaymentDiscountPercent': { number: true, min: 0, max: 100 },
    'EarlyPaymentDiscountDays': { number: true, min: 0, max: 365 },
    'ShowLogoOnInvoice': { boolean: true },
    'ShowFooterOnInvoice': { boolean: true },
    'InvoiceColorScheme': { enum: ['blue', 'green', 'red', 'purple', 'orange', 'gray'] },
    
    'DefaultTaxRate': { number: true, min: 0, max: 100 },
    'TaxEnabled': { boolean: true },
    'TaxLabel': { maxLength: 20 },
    
    'InstallmentEnabled': { boolean: true },
    'DefaultInstallmentMonths': { number: true, min: 1, max: 60 },
    'MinDownPaymentPercent': { number: true, min: 0, max: 100 },
    'DefaultInterestRate': { number: true, min: 0, max: 100 },
    'LateFeePercent': { number: true, min: 0, max: 100 },
    'LateFeeGracePeriodDays': { number: true, min: 0, max: 30 },
    
    'LowStockThreshold': { number: true, min: 0, max: 1000 },
    'EnableNotifications': { boolean: true },
    'NotificationEmail': { email: true },
    'BackupFrequency': { enum: ['hourly', 'daily', 'weekly', 'monthly'] },
    'SessionTimeoutMinutes': { number: true, min: 5, max: 1440 },
    'MaxLoginAttempts': { number: true, min: 1, max: 20 },
    'LockoutDurationMinutes': { number: true, min: 1, max: 1440 },
    'Language': { enum: ['en', 'bn'] },
    'Theme': { enum: ['light', 'dark', 'auto'] }
  };

  // ==================== PUBLIC API =====================================

  /**
   * Saves one or more settings to the Settings sheet.
   * 
   * @param {string} sessionToken - User's session token for authentication
   * @param {Object|Array} settingsData - Single setting object or array of settings
   *   For single setting: { SettingKey: string, SettingValue: string, Category: string }
   *   For batch: Array of setting objects
   * @return {ResponseEnvelope} Success message or error details
   * 
   * PERMISSION REQUIRED: Settings.CanEdit OR IsAdminOnly
   * 
   * EXAMPLE USAGE:
   *   // Single setting
   *   SettingsService.api_saveSettings(sessionToken, {
   *     SettingKey: 'ShopName',
   *     SettingValue: 'ABC Retail Store',
   *     Category: 'Shop'
   *   });
   *   
   *   // Batch settings
   *   SettingsService.api_saveSettings(sessionToken, [
   *     { SettingKey: 'ShopName', SettingValue: 'ABC Store', Category: 'Shop' },
   *     { SettingKey: 'Currency', SettingValue: 'BDT', Category: 'Shop' }
   *   ]);
   */
  function api_saveSettings(sessionToken, settingsData) {
    try {
      // Validate session and permissions
      var sessionResult = _validateSessionAndPermission(sessionToken, 'Settings', 'CanEdit');
      if (!sessionResult.success) {
        return ResponseEnvelope.fail(sessionResult.error);
      }
      var currentUser = sessionResult.user;

      // Normalize to array
      var settingsArray = Array.isArray(settingsData) ? settingsData : [settingsData];

      if (settingsArray.length === 0) {
        return ResponseEnvelope.fail('No settings provided');
      }

      // Validate each setting
      for (var i = 0; i < settingsArray.length; i++) {
        var setting = settingsArray[i];
        var validationError = _validateSetting(setting);
        if (validationError) {
          return ResponseEnvelope.fail('Setting ' + (i + 1) + ': ' + validationError);
        }
      }

      // Prepare data for database insert/update
      var rowsToInsert = [];
      var keysToUpdate = [];
      var existingSettings = _getAllSettingsMap();

      for (var j = 0; j < settingsArray.length; j++) {
        var s = settingsArray[j];
        var rowData = {
          SettingKey: s.SettingKey,
          SettingValue: String(s.SettingValue),
          Category: s.Category || _determineCategory(s.SettingKey),
          UpdatedAt: DateUtils.formatDateTime(new Date()),
          UpdatedBy: currentUser.Username
        };

        if (existingSettings.hasOwnProperty(s.SettingKey)) {
          keysToUpdate.push(s.SettingKey);
          // Update existing row
          var updateResult = Database.updateRow(
            'Settings',
            { SettingKey: s.SettingKey },
            rowData
          );
          if (!updateResult.success) {
            return ResponseEnvelope.fail('Failed to update setting ' + s.SettingKey + ': ' + updateResult.error);
          }
        } else {
          rowsToInsert.push(rowData);
        }
      }

      // Insert new settings in batch
      if (rowsToInsert.length > 0) {
        var insertResult = Database.insertRows('Settings', rowsToInsert);
        if (!insertResult.success) {
          return ResponseEnvelope.fail('Failed to insert new settings: ' + insertResult.error);
        }
      }

      // Log audit trail
      _logAuditEvent(currentUser.Username, 'SETTINGS_UPDATED', 
        'Updated ' + settingsArray.length + ' setting(s): ' + 
        settingsArray.map(function(s) { return s.SettingKey; }).join(', '));

      return ResponseEnvelope.ok({
        message: 'Successfully saved ' + settingsArray.length + ' setting(s)',
        inserted: rowsToInsert.length,
        updated: keysToUpdate.length,
        keys: settingsArray.map(function(s) { return s.SettingKey; })
      });

    } catch (e) {
      return ResponseEnvelope.fail('Unexpected error in api_saveSettings: ' + e.toString());
    }
  }

  /**
   * Retrieves all settings from the Settings sheet.
   * 
   * @param {string} [sessionToken] - Optional session token (public read allowed)
   * @return {ResponseEnvelope} Object with categorized settings
   * 
   * EXAMPLE USAGE:
   *   var result = SettingsService.api_getSettings();
   *   if (result.success) {
   *     var shopName = result.data.Shop.ShopName;
   *     var currency = result.data.Shop.Currency;
   *   }
   */
  function api_getSettings(sessionToken) {
    try {
      // Optional session validation (settings are readable by all authenticated users)
      if (sessionToken) {
        var sessionResult = AuthService.api_validateSession(sessionToken);
        if (!sessionResult.success) {
          // Continue without user context if session invalid
          sessionResult = { user: null };
        }
      } else {
        sessionResult = { user: null };
      }

      var settingsMap = _getAllSettingsMap();
      
      // If no settings exist, initialize with defaults
      if (Object.keys(settingsMap).length === 0) {
        _initializeDefaultSettings(sessionResult.user);
        settingsMap = _getAllSettingsMap();
      }

      // Organize by category
      var categorized = {
        Shop: {},
        Invoice: {},
        Installment: {},
        System: {}
      };

      for (var key in settingsMap) {
        if (settingsMap.hasOwnProperty(key)) {
          var setting = settingsMap[key];
          var category = setting.Category || _determineCategory(key);
          
          // Ensure category exists
          if (!categorized.hasOwnProperty(category)) {
            categorized[category] = {};
          }
          
          // Convert value types appropriately
          var typedValue = _parseSettingValue(key, setting.SettingValue);
          categorized[category][key] = typedValue;
        }
      }

      // Add merged view for convenience
      categorized.All = settingsMap;
      
      // Create flat merged object for easy access
      categorized.Merged = {};
      for (var cat in categorized) {
        if (categorized.hasOwnProperty(cat) && cat !== 'All' && cat !== 'Merged') {
          for (var k in categorized[cat]) {
            if (categorized[cat].hasOwnProperty(k)) {
              categorized.Merged[k] = categorized[cat][k];
            }
          }
        }
      }

      return ResponseEnvelope.ok(categorized);

    } catch (e) {
      return ResponseEnvelope.fail('Unexpected error in api_getSettings: ' + e.toString());
    }
  }

  /**
   * Retrieves a single setting by key.
   * 
   * @param {string} sessionToken - User's session token
   * @param {string} settingKey - The key of the setting to retrieve
   * @return {ResponseEnvelope} Setting value or error
   * 
   * EXAMPLE USAGE:
   *   var result = SettingsService.api_getSetting(sessionToken, 'ShopName');
   *   if (result.success) {
   *     Logger.log('Shop name: ' + result.data);
   *   }
   */
  function api_getSetting(sessionToken, settingKey) {
    try {
      // Validate session (read requires authentication)
      var sessionResult = AuthService.api_validateSession(sessionToken);
      if (!sessionResult.success) {
        return ResponseEnvelope.fail('Authentication required');
      }

      var result = Database.findBy('Settings', { SettingKey: settingKey });
      if (!result.success || !result.data || result.data.length === 0) {
        // Return default if exists
        if (DEFAULT_SETTINGS.hasOwnProperty(settingKey)) {
          return ResponseEnvelope.ok({
            SettingKey: settingKey,
            SettingValue: DEFAULT_SETTINGS[settingKey],
            IsDefault: true
          });
        }
        return ResponseEnvelope.fail('Setting not found: ' + settingKey);
      }

      var setting = result.data[0];
      setting.SettingValue = _parseSettingValue(settingKey, setting.SettingValue);
      
      return ResponseEnvelope.ok(setting);

    } catch (e) {
      return ResponseEnvelope.fail('Unexpected error in api_getSetting: ' + e.toString());
    }
  }

  /**
   * Saves multiple settings in a structured object format.
   * 
   * @param {string} sessionToken - User's session token
   * @param {Object} settingsObject - Object with setting keys and values
   *   Category is auto-determined from key names
   * @return {ResponseEnvelope} Success message or error details
   * 
   * EXAMPLE USAGE:
   *   SettingsService.api_saveSettingsBatch(sessionToken, {
   *     ShopName: 'ABC Store',
   *     Currency: 'BDT',
   *     InvoicePrefix: 'INV-'
   *   });
   */
  function api_saveSettingsBatch(sessionToken, settingsObject) {
    try {
      if (typeof settingsObject !== 'object' || settingsObject === null) {
        return ResponseEnvelope.fail('Settings must be an object');
      }

      var settingsArray = [];
      for (var key in settingsObject) {
        if (settingsObject.hasOwnProperty(key)) {
          settingsArray.push({
            SettingKey: key,
            SettingValue: String(settingsObject[key]),
            Category: _determineCategory(key)
          });
        }
      }

      return api_saveSettings(sessionToken, settingsArray);

    } catch (e) {
      return ResponseEnvelope.fail('Unexpected error in api_saveSettingsBatch: ' + e.toString());
    }
  }

  /**
   * Resets a setting to its default value.
   * 
   * @param {string} sessionToken - User's session token
   * @param {string} settingKey - The key of the setting to reset
   * @return {ResponseEnvelope} Success message or error
   * 
   * PERMISSION REQUIRED: Settings.CanEdit OR IsAdminOnly
   */
  function api_resetSetting(sessionToken, settingKey) {
    try {
      var sessionResult = _validateSessionAndPermission(sessionToken, 'Settings', 'CanEdit');
      if (!sessionResult.success) {
        return ResponseEnvelope.fail(sessionResult.error);
      }
      var currentUser = sessionResult.user;

      if (!DEFAULT_SETTINGS.hasOwnProperty(settingKey)) {
        return ResponseEnvelope.fail('No default value for setting: ' + settingKey);
      }

      var defaultValue = DEFAULT_SETTINGS[settingKey];
      var category = _determineCategory(settingKey);

      var updateResult = Database.updateRow(
        'Settings',
        { SettingKey: settingKey },
        {
          SettingValue: defaultValue,
          Category: category,
          UpdatedAt: DateUtils.formatDateTime(new Date()),
          UpdatedBy: currentUser.Username
        }
      );

      if (!updateResult.success) {
        return ResponseEnvelope.fail('Failed to reset setting: ' + updateResult.error);
      }

      _logAuditEvent(currentUser.Username, 'SETTING_RESET', 
        'Reset setting ' + settingKey + ' to default value');

      return ResponseEnvelope.ok({
        message: 'Setting reset successfully',
        SettingKey: settingKey,
        SettingValue: defaultValue
      });

    } catch (e) {
      return ResponseEnvelope.fail('Unexpected error in api_resetSetting: ' + e.toString());
    }
  }

  /**
   * Resets all settings to their default values.
   * 
   * @param {string} sessionToken - User's session token
   * @return {ResponseEnvelope} Success message or error
   * 
   * PERMISSION REQUIRED: IsAdminOnly (Super Admin)
   */
  function api_resetAllSettings(sessionToken) {
    try {
      var sessionResult = _validateSessionAndPermission(sessionToken, null, null, true);
      if (!sessionResult.success) {
        return ResponseEnvelope.fail(sessionResult.error);
      }
      var currentUser = sessionResult.user;

      var settingsArray = [];
      var now = DateUtils.formatDateTime(new Date());
      
      for (var key in DEFAULT_SETTINGS) {
        if (DEFAULT_SETTINGS.hasOwnProperty(key)) {
          settingsArray.push({
            SettingKey: key,
            SettingValue: DEFAULT_SETTINGS[key],
            Category: _determineCategory(key),
            UpdatedAt: now,
            UpdatedBy: currentUser.Username
          });
        }
      }

      // Delete all existing settings first
      var allSettings = _getAllSettingsMap();
      for (var existingKey in allSettings) {
        if (allSettings.hasOwnProperty(existingKey)) {
          var deleteResult = Database.deleteRow('Settings', { SettingKey: existingKey });
          if (!deleteResult.success) {
            return ResponseEnvelope.fail('Failed to delete existing setting: ' + existingKey);
          }
        }
      }

      // Insert all defaults
      var insertResult = Database.insertRows('Settings', settingsArray);
      if (!insertResult.success) {
        return ResponseEnvelope.fail('Failed to insert default settings: ' + insertResult.error);
      }

      _logAuditEvent(currentUser.Username, 'ALL_SETTINGS_RESET', 
        'Reset all ' + settingsArray.length + ' settings to defaults');

      return ResponseEnvelope.ok({
        message: 'All settings reset to defaults',
        count: settingsArray.length
      });

    } catch (e) {
      return ResponseEnvelope.fail('Unexpected error in api_resetAllSettings: ' + e.toString());
    }
  }

  /**
   * Validates a settings object without saving.
   * 
   * @param {Object} settingsObject - Object with setting keys and values
   * @return {ResponseEnvelope} Validation results with errors array
   * 
   * EXAMPLE USAGE:
   *   var result = SettingsService.api_validateSettings({
   *     ShopName: 'A'.repeat(150), // Too long
   *     Currency: 'BDT'
   *   });
   *   if (!result.success) {
   *     Logger.log('Validation errors: ' + JSON.stringify(result.error));
   *   }
   */
  function api_validateSettings(settingsObject) {
    try {
      var errors = [];
      var warnings = [];

      for (var key in settingsObject) {
        if (settingsObject.hasOwnProperty(key)) {
          var value = settingsObject[key];
          var rule = VALIDATION_RULES[key];
          
          if (!rule) {
            warnings.push('Unknown setting key: ' + key);
            continue;
          }

          var error = _validateSingleSetting(key, String(value), rule);
          if (error) {
            errors.push(key + ': ' + error);
          }
        }
      }

      if (errors.length > 0) {
        return ResponseEnvelope.fail({
          valid: false,
          errors: errors,
          warnings: warnings
        });
      }

      return ResponseEnvelope.ok({
        valid: true,
        errors: [],
        warnings: warnings
      });

    } catch (e) {
      return ResponseEnvelope.fail('Unexpected error in api_validateSettings: ' + e.toString());
    }
  }

  /**
   * Exports all settings as JSON for backup.
   * 
   * @param {string} sessionToken - User's session token
   * @return {ResponseEnvelope} JSON string of all settings
   * 
   * PERMISSION REQUIRED: Settings.CanView
   */
  function api_exportSettings(sessionToken) {
    try {
      var sessionResult = _validateSessionAndPermission(sessionToken, 'Settings', 'CanView');
      if (!sessionResult.success) {
        return ResponseEnvelope.fail(sessionResult.error);
      }

      var settingsMap = _getAllSettingsMap();
      var exportData = {
        exportedAt: DateUtils.formatDateTime(new Date()),
        exportedBy: sessionResult.user.Username,
        settings: settingsMap
      };

      return ResponseEnvelope.ok(JSON.stringify(exportData, null, 2));

    } catch (e) {
      return ResponseEnvelope.fail('Unexpected error in api_exportSettings: ' + e.toString());
    }
  }

  /**
   * Imports settings from JSON (for restore/migration).
   * 
   * @param {string} sessionToken - User's session token
   * @param {string} jsonString - JSON string containing settings
   * @param {boolean} [overwrite=false] - Whether to overwrite existing settings
   * @return {ResponseEnvelope} Import results
   * 
   * PERMISSION REQUIRED: IsAdminOnly
   */
  function api_importSettings(sessionToken, jsonString, overwrite) {
    try {
      var sessionResult = _validateSessionAndPermission(sessionToken, null, null, true);
      if (!sessionResult.success) {
        return ResponseEnvelope.fail(sessionResult.error);
      }
      var currentUser = sessionResult.user;

      var importData;
      try {
        importData = JSON.parse(jsonString);
      } catch (parseError) {
        return ResponseEnvelope.fail('Invalid JSON format: ' + parseError.toString());
      }

      if (!importData.settings || typeof importData.settings !== 'object') {
        return ResponseEnvelope.fail('Invalid import data structure');
      }

      var settingsArray = [];
      var now = DateUtils.formatDateTime(new Date());
      var imported = 0;
      var skipped = 0;
      var errors = [];

      for (var key in importData.settings) {
        if (importData.settings.hasOwnProperty(key)) {
          var setting = importData.settings[key];
          
          // Check if setting already exists
          if (!overwrite) {
            var existing = Database.findBy('Settings', { SettingKey: key });
            if (existing.success && existing.data && existing.data.length > 0) {
              skipped++;
              continue;
            }
          }

          var validationError = _validateSingleSetting(key, String(setting.SettingValue), VALIDATION_RULES[key]);
          if (validationError) {
            errors.push(key + ': ' + validationError);
            continue;
          }

          settingsArray.push({
            SettingKey: key,
            SettingValue: String(setting.SettingValue),
            Category: setting.Category || _determineCategory(key),
            UpdatedAt: now,
            UpdatedBy: currentUser.Username
          });
          imported++;
        }
      }

      if (errors.length > 0) {
        return ResponseEnvelope.fail({
          message: 'Import completed with errors',
          imported: imported,
          skipped: skipped,
          errors: errors
        });
      }

      // Delete existing if overwrite
      if (overwrite) {
        var allSettings = _getAllSettingsMap();
        for (var existingKey in allSettings) {
          if (allSettings.hasOwnProperty(existingKey)) {
            Database.deleteRow('Settings', { SettingKey: existingKey });
          }
        }
      }

      if (settingsArray.length > 0) {
        var insertResult = Database.insertRows('Settings', settingsArray);
        if (!insertResult.success) {
          return ResponseEnvelope.fail('Failed to import settings: ' + insertResult.error);
        }
      }

      _logAuditEvent(currentUser.Username, 'SETTINGS_IMPORTED', 
        'Imported ' + imported + ' settings' + (overwrite ? ' (overwrite)' : ''));

      return ResponseEnvelope.ok({
        message: 'Settings imported successfully',
        imported: imported,
        skipped: skipped
      });

    } catch (e) {
      return ResponseEnvelope.fail('Unexpected error in api_importSettings: ' + e.toString());
    }
  }

  // ==================== PRIVATE HELPERS ================================

  /**
   * Validates session token and checks permissions.
   * @private
   */
  function _validateSessionAndPermission(sessionToken, module, action, requireAdmin) {
    var sessionResult = AuthService.api_validateSession(sessionToken);
    if (!sessionResult.success) {
      return { success: false, error: 'Authentication failed', user: null };
    }

    var user = sessionResult.data;
    
    if (requireAdmin) {
      // Check for Super Admin role
      if (user.RoleName !== 'Super Admin') {
        return { success: false, error: 'Super Admin access required', user: user };
      }
      return { success: true, user: user };
    }

    // Check specific permission
    var permResult = AuthService.api_checkPermission(sessionToken, module, action);
    if (!permResult.success) {
      return { success: false, error: permResult.error, user: user };
    }

    return { success: true, user: user };
  }

  /**
   * Gets all settings as a map keyed by SettingKey.
   * @private
   */
  function _getAllSettingsMap() {
    var result = Database.getRows('Settings');
    if (!result.success || !result.data) {
      return {};
    }

    var map = {};
    for (var i = 0; i < result.data.length; i++) {
      var setting = result.data[i];
      map[setting.SettingKey] = setting;
    }
    return map;
  }

  /**
   * Determines the category for a setting key based on naming conventions.
   * @private
   */
  function _determineCategory(settingKey) {
    var key = settingKey || '';
    
    // Invoice-related keys
    if (key.indexOf('Invoice') === 0 || key.indexOf('Quote') === 0 || 
        key.indexOf('PO') === 0 || key.indexOf('PaymentTerms') > -1 ||
        key.indexOf('EarlyPayment') > -1 || key.indexOf('ShowLogo') > -1 ||
        key.indexOf('ShowFooter') > -1 || key.indexOf('InvoiceColor') > -1 ||
        key.indexOf('InvoiceDigit') > -1 || key.indexOf('InvoicePrefix') > -1 ||
        key.indexOf('InvoiceSuffix') > -1) {
      return SETTING_CATEGORIES.INVOICE;
    }
    
    // Installment-related keys
    if (key.indexOf('Installment') === 0 || key.indexOf('DownPayment') > -1 ||
        key.indexOf('InterestRate') > -1 || key.indexOf('LateFee') > -1) {
      return SETTING_CATEGORIES.INSTALLMENT;
    }
    
    // Tax-related keys (part of Invoice category per SRS)
    if (key.indexOf('Tax') === 0) {
      return SETTING_CATEGORIES.INVOICE;
    }
    
    // System-related keys
    if (key.indexOf('LowStock') === 0 || key.indexOf('Notification') > -1 ||
        key.indexOf('Backup') === 0 || key.indexOf('Session') === 0 ||
        key.indexOf('Login') > -1 || key.indexOf('Lockout') > -1 ||
        key.indexOf('Language') === 0 || key.indexOf('Theme') === 0 ||
        key.indexOf('Enable') === 0) {
      return SETTING_CATEGORIES.SYSTEM;
    }
    
    // Default to Shop
    return SETTING_CATEGORIES.SHOP;
  }

  /**
   * Validates a single setting against its rules.
   * @private
   */
  function _validateSetting(setting) {
    if (!setting.SettingKey) {
      return 'SettingKey is required';
    }

    if (!setting.SettingValue && setting.SettingValue !== '0' && setting.SettingValue !== '') {
      return 'SettingValue is required';
    }

    var key = setting.SettingKey;
    var value = String(setting.SettingValue);
    var rule = VALIDATION_RULES[key];

    // Unknown keys are allowed but logged
    if (!rule) {
      Logger.log('Warning: Unknown setting key: ' + key);
      return null;
    }

    return _validateSingleSetting(key, value, rule);
  }

  /**
   * Validates a setting value against a specific rule.
   * @private
   */
  function _validateSingleSetting(key, value, rule) {
    if (!rule) {
      return null;
    }

    // Required check
    if (rule.required && (value === '' || value === null || value === undefined)) {
      return 'is required';
    }

    // Skip further validation if empty and not required
    if (value === '' || value === null || value === undefined) {
      return null;
    }

    // Max length check
    if (rule.maxLength && value.length > rule.maxLength) {
      return 'exceeds maximum length of ' + rule.maxLength;
    }

    // Number validation
    if (rule.number) {
      var num = parseFloat(value);
      if (isNaN(num)) {
        return 'must be a number';
      }
      if (rule.min !== undefined && num < rule.min) {
        return 'must be at least ' + rule.min;
      }
      if (rule.max !== undefined && num > rule.max) {
        return 'must be at most ' + rule.max;
      }
    }

    // Boolean validation
    if (rule.boolean) {
      if (value !== 'true' && value !== 'false' && value !== true && value !== false) {
        return 'must be true or false';
      }
    }

    // Enum validation
    if (rule.enum && rule.enum.indexOf(value) === -1) {
      return 'must be one of: ' + rule.enum.join(', ');
    }

    // Phone validation
    if (rule.phone) {
      var phoneResult = PhoneUtils.normalize(value);
      if (!phoneResult.valid) {
        return 'invalid phone format';
      }
    }

    // Email validation
    if (rule.email) {
      var emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(value)) {
        return 'invalid email format';
      }
    }

    // URL validation
    if (rule.url) {
      var urlRegex = /^https?:\/\/.+/i;
      if (!urlRegex.test(value)) {
        return 'invalid URL format (must start with http:// or https://)';
      }
    }

    return null;
  }

  /**
   * Parses a setting value to its appropriate type.
   * @private
   */
  function _parseSettingValue(key, value) {
    var rule = VALIDATION_RULES[key];
    
    if (!rule) {
      return value;
    }

    // Boolean conversion
    if (rule.boolean) {
      return value === 'true' || value === true;
    }

    // Number conversion
    if (rule.number) {
      var num = parseFloat(value);
      return isNaN(num) ? value : num;
    }

    return value;
  }

  /**
   * Initializes default settings if none exist.
   * @private
   */
  function _initializeDefaultSettings(user) {
    var now = DateUtils.formatDateTime(new Date());
    var updatedBy = user ? user.Username : 'System';
    
    var settingsArray = [];
    for (var key in DEFAULT_SETTINGS) {
      if (DEFAULT_SETTINGS.hasOwnProperty(key)) {
        settingsArray.push({
          SettingKey: key,
          SettingValue: DEFAULT_SETTINGS[key],
          Category: _determineCategory(key),
          UpdatedAt: now,
          UpdatedBy: updatedBy
        });
      }
    }

    if (settingsArray.length > 0) {
      Database.insertRows('Settings', settingsArray);
      Logger.log('Initialized ' + settingsArray.length + ' default settings');
    }
  }

  /**
   * Logs an audit event for setting changes.
   * @private
   */
  function _logAuditEvent(username, action, details) {
    try {
      Database.insertRow('Audit_Log', {
        Timestamp: DateUtils.formatDateTime(new Date()),
        UserID: username,
        Action: action,
        Details: details,
        Status: 'Success'
      });
    } catch (e) {
      Logger.log('Failed to log audit event: ' + e.toString());
    }
  }

  // ==================== MODULE EXPORTS ================================

  return {
    api_saveSettings: api_saveSettings,
    api_getSettings: api_getSettings,
    api_getSetting: api_getSetting,
    api_saveSettingsBatch: api_saveSettingsBatch,
    api_resetSetting: api_resetSetting,
    api_resetAllSettings: api_resetAllSettings,
    api_validateSettings: api_validateSettings,
    api_exportSettings: api_exportSettings,
    api_importSettings: api_importSettings
  };

})();
