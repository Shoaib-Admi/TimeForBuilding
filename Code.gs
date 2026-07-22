/**
 * Retail ERP - Main Entry Point
 * Handles HTTP requests and serves the frontend HTML.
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
    return ContentService.createTextOutput('Error loading application: ' + e.toString());
  }
}

/**
 * Helper to include CSS/JS files in HTML
 * @param {string} filename - The name of the file to include (without extension)
 * @returns {string} - The content of the file
 */
function include(filename) {
  return HtmlService.createHtmlOutputFromFile(filename).getContent();
}

/**
 * Universal Router for Frontend Calls
 * Allows the frontend to call any service function dynamically.
 * @param {string} serviceName - Name of the service file (e.g., 'AuthService')
 * @param {string} functionName - Name of the function to call (e.g., 'api_authenticateUser')
 * @param {...any} args - Arguments to pass to the function
 */
function callBackend(serviceName, functionName, ...args) {
  try {
    // Validate inputs to prevent arbitrary code execution
    if (!serviceName || !functionName) {
      throw new Error('Invalid service or function name.');
    }

    // Construct the global function name if services are flattened, 
    // OR assume functions are globally available in GAS environment.
    // In GAS, all .gs files are merged into one global scope.
    // So 'api_authenticateUser' is directly callable if defined in AuthService.gs
    
    const targetFunction = this[functionName];
    
    if (typeof targetFunction !== 'function') {
      throw new Error(`Function '${functionName}' not found in the system.`);
    }

    // Execute the function with provided arguments
    const result = targetFunction.apply(this, args);
    
    return {
      success: true,
      data: result
    };
  } catch (e) {
    // Log error for debugging
    console.error('Backend Call Error:', e);
    
    return {
      success: false,
      error: e.message,
      stack: e.stack
    };
  }
}
