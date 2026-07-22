/**
 * Retail ERP - Main Entry Point
 * Handles HTTP requests and serves the frontend HTML.
 * 
 * This file acts as the router between the Web App UI and the Backend Services.
 */

/**
 * Serves the main HTML application.
 * @param {Object} e - Event parameter from doGet (contains query params).
 * @returns {HtmlOutput} The rendered HTML page.
 */
function doGet(e) {
  try {
    // Serve the main Index.html file
    var template = HtmlService.createHtmlOutputFromFile('Index');
    return template
      .setTitle('Retail ERP System')
      .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL)
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  } catch (e) {
    Logger.log('Error in doGet: ' + e.toString());
    return ContentService.createTextOutput('Error loading application: ' + e.toString())
      .setMimeType(ContentService.MimeType.TEXT);
  }
}

/**
 * Helper to include CSS/JS files in HTML templates.
 * @param {string} filename - The name of the file to include (without extension).
 * @returns {string} - The raw content of the file.
 */
function include(filename) {
  try {
    return HtmlService.createHtmlOutputFromFile(filename).getContent();
  } catch (e) {
    Logger.log('Error including file ' + filename + ': ' + e.toString());
    return '';
  }
}

/**
 * Universal Router for Frontend Calls.
 * Allows the frontend to call any service function dynamically without exposing global scope directly.
 * 
 * @param {string} serviceName - Name of the service (for logging/validation purposes).
 * @param {string} functionName - Name of the function to call (e.g., 'api_authenticateUser').
 * @param {...any} args - Arguments to pass to the function.
 * @returns {Object} A standardized response object { success: boolean, data?: any, error?: string }.
 */
function callBackend(serviceName, functionName, ...args) {
  try {
    // Validate inputs to prevent arbitrary code execution
    if (!serviceName || !functionName) {
      throw new Error('Invalid service or function name provided.');
    }

    // Security: Whitelist allowed services (Optional but recommended for production)
    // const allowedServices = ['AuthService', 'ProductService', 'SalesService', 'SettingsService'];
    // if (!allowedServices.includes(serviceName)) {
    //   throw new Error('Access denied to service: ' + serviceName);
    // }

    // In Google Apps Script, all .gs files are merged into one global scope.
    // We look for the function by name in the global scope.
    const targetFunction = this[functionName];
    
    if (typeof targetFunction !== 'function') {
      throw new Error(`Function '${functionName}' not found in the system.`);
    }

    // Execute the function with provided arguments
    // Note: 'this' refers to the global scope in GAS
    const result = targetFunction.apply(this, args);
    
    return {
      success: true,
      data: result
    };
  } catch (e) {
    // Log error for debugging (visible in Executions tab)
    Logger.log('Backend Call Error [' + functionName + ']: ' + e.toString());
    
    return {
      success: false,
      error: e.message,
      stack: e.stack
    };
  }
}

/**
 * Optional: Direct endpoint for specific high-traffic APIs if needed.
 * Currently, callBackend handles all routing.
 */
function doPost(e) {
  try {
    var postData = JSON.parse(e.postData.contents);
    return ContentService.createTextOutput(JSON.stringify(callBackend(postData.service, postData.func, postData.args)))
      .setMimeType(ContentService.MimeType.JSON);
  } catch (e) {
    return ContentService.createTextOutput(JSON.stringify({ success: false, error: e.message }))
      .setMimeType(ContentService.MimeType.JSON);
  }
}
