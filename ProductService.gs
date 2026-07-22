/**
 * ProductService.gs
 * 
 * Handles all logic related to Product Master Data.
 * Manages SKU, Categories, Pricing, Tax, and Inventory thresholds.
 * 
 * Dependencies:
 * - Database.gs (Data Access)
 * - AuthService.gs (Permission Checks)
 * - Utilities.gs (ResponseEnvelope, Validation)
 * 
 * SRS Reference: Module 4 - Product Management
 */

// --- Constants & Configuration ---

const PRODUCT_SHEET_ID = 'Products';
const PRODUCT_SCHEMA = {
  productID: { type: 'string', required: true, unique: true }, // Generated if missing
  sku: { type: 'string', required: true, unique: true },
  name: { type: 'string', required: true },
  description: { type: 'string', required: false },
  category: { type: 'string', required: true },
  subCategory: { type: 'string', required: false },
  brand: { type: 'string', required: false },
  unitOfMeasure: { type: 'string', required: true, default: 'PCS' }, // PCS, KG, LTR, MTR
  costPrice: { type: 'number', required: true, min: 0 },
  sellingPrice: { type: 'number', required: true, min: 0 },
  taxRate: { type: 'number', required: true, default: 0 }, // Percentage
  reorderLevel: { type: 'number', required: true, default: 0 },
  maxStockLevel: { type: 'number', required: false },
  isActive: { type: 'boolean', required: true, default: true },
  createdBy: { type: 'string', required: true }, // UserID
  createdAt: { type: 'date', required: true }, // System generated
  updatedBy: { type: 'string', required: false },
  updatedAt: { type: 'date', required: false },
  deletedAt: { type: 'date', required: false } // Soft delete
};

// --- Public API Functions ---

/**
 * Creates a new product.
 * @param {string} sessionToken - The user's session token.
 * @param {object} productData - The product details.
 * @returns {ResponseEnvelope} Result containing the new Product ID or error.
 */
function api_createProduct(sessionToken, productData) {
  try {
    // 1. Authenticate & Authorize
    const authResult = AuthService.api_validateSession(sessionToken);
    if (!authResult.success) return authResult;
    
    const user = authResult.data.user;
    const permCheck = AuthService.api_checkPermission(sessionToken, 'PRODUCTS', 'CREATE');
    if (!permCheck.success) return permCheck;

    // 2. Validate Input
    const validation = _validateProductData(productData, true);
    if (!validation.valid) {
      return ResponseEnvelope.error(validation.message, 400);
    }

    // 3. Prepare Data
    const newProduct = { ...productData };
    
    // Generate IDs if missing
    if (!newProduct.productID) {
      newProduct.productID = _generateProductID(newProduct.category);
    }
    
    // Enforce uniqueness for SKU and ProductID
    if (_checkProductExists(newProduct.productID)) {
      return ResponseEnvelope.error('Product ID already exists.', 409);
    }
    if (_checkSkuExists(newProduct.sku)) {
      return ResponseEnvelope.error('SKU already exists.', 409);
    }

    // Set System Fields
    newProduct.createdBy = user.userID;
    newProduct.createdAt = new Date();
    newProduct.isActive = true;

    // 4. Save to Database
    const saveResult = Database.createRow(PRODUCT_SHEET_ID, PRODUCT_SCHEMA, newProduct);
    
    if (!saveResult.success) {
      return saveResult; // Propagate DB error
    }

    // 5. Audit Log (Optional but recommended)
    // Logger.log(`Product ${newProduct.productID} created by ${user.userID}`);

    return ResponseEnvelope.success(saveResult.data, 'Product created successfully.');

  } catch (e) {
    return ResponseEnvelope.exception(e);
  }
}

/**
 * Retrieves a product by ID.
 * @param {string} sessionToken - The user's session token.
 * @param {string} productID - The unique product identifier.
 * @returns {ResponseEnvelope} Result containing the product object.
 */
function api_getProduct(sessionToken, productID) {
  try {
    // 1. Auth & Perm Check (Read)
    const authResult = AuthService.api_validateSession(sessionToken);
    if (!authResult.success) return authResult;
    
    const permCheck = AuthService.api_checkPermission(sessionToken, 'PRODUCTS', 'READ');
    if (!permCheck.success) return permCheck;

    // 2. Fetch Data
    // We construct a filter for the Database layer
    const filter = { productID: productID, deletedAt: null };
    const result = Database.readRows(PRODUCT_SHEET_ID, PRODUCT_SCHEMA, filter, 1);

    if (!result.success || !result.data || result.data.length === 0) {
      return ResponseEnvelope.error('Product not found.', 404);
    }

    return ResponseEnvelope.success(result.data[0]);

  } catch (e) {
    return ResponseEnvelope.exception(e);
  }
}

/**
 * Retrieves a list of products with optional filtering and pagination.
 * @param {string} sessionToken - The user's session token.
 * @param {object} filters - Key-value pairs for filtering (e.g., {category: 'Electronics'}).
 * @param {number} page - Page number (default 1).
 * @param {number} pageSize - Items per page (default 20).
 * @returns {ResponseEnvelope} Result containing array of products and total count.
 */
function api_getProductList(sessionToken, filters, page, pageSize) {
  try {
    // 1. Auth & Perm Check
    const authResult = AuthService.api_validateSession(sessionToken);
    if (!authResult.success) return authResult;
    
    const permCheck = AuthService.api_checkPermission(sessionToken, 'PRODUCTS', 'READ');
    if (!permCheck.success) return permCheck;

    // 2. Prepare Filter
    const queryFilter = filters || {};
    queryFilter.deletedAt = null; // Always exclude soft-deleted items by default

    // 3. Fetch Data
    // Note: Database.readRows handles basic filtering. Complex pagination might need post-processing 
    // if the DB layer doesn't support offset/limit natively yet. 
    // Assuming DB layer returns all matching rows for now, we slice in memory for simplicity 
    // unless the dataset is massive (in which case, DB layer needs optimization).
    const result = Database.readRows(PRODUCT_SHEET_ID, PRODUCT_SCHEMA, queryFilter);

    if (!result.success) {
      return result;
    }

    const allData = result.data;
    const totalCount = allData.length;

    // Client-side pagination simulation
    const safePage = Math.max(1, page || 1);
    const safePageSize = Math.min(100, pageSize || 20);
    const startIndex = (safePage - 1) * safePageSize;
    const paginatedData = allData.slice(startIndex, startIndex + safePageSize);

    return ResponseEnvelope.success({
      items: paginatedData,
      totalCount: totalCount,
      page: safePage,
      pageSize: safePageSize,
      totalPages: Math.ceil(totalCount / safePageSize)
    });

  } catch (e) {
    return ResponseEnvelope.exception(e);
  }
}

/**
 * Updates an existing product.
 * @param {string} sessionToken - The user's session token.
 * @param {string} productID - The unique product identifier.
 * @param {object} updateData - Fields to update.
 * @returns {ResponseEnvelope} Result confirming update.
 */
function api_updateProduct(sessionToken, productID, updateData) {
  try {
    // 1. Auth & Perm Check
    const authResult = AuthService.api_validateSession(sessionToken);
    if (!authResult.success) return authResult;
    
    const user = authResult.data.user;
    const permCheck = AuthService.api_checkPermission(sessionToken, 'PRODUCTS', 'UPDATE');
    if (!permCheck.success) return permCheck;

    // 2. Verify Existence
    const existingCheck = api_getProduct(sessionToken, productID);
    if (!existingCheck.success) return existingCheck; // Returns 404 if missing
    const existingProduct = existingCheck.data;

    // 3. Validate Update Data
    // Merge with existing to validate full object constraints if necessary, 
    // but here we validate only the incoming fields against schema types
    const validation = _validateProductData(updateData, false); // false = partial update
    if (!validation.valid) {
      return ResponseEnvelope.error(validation.message, 400);
    }

    // Prevent changing immutable fields
    if (updateData.productID && updateData.productID !== productID) {
      return ResponseEnvelope.error('Cannot change Product ID.', 400);
    }
    if (updateData.createdBy || updateData.createdAt) {
      return ResponseEnvelope.error('Cannot change system audit fields.', 400);
    }

    // Check SKU uniqueness if changed
    if (updateData.sku && updateData.sku !== existingProduct.sku) {
      if (_checkSkuExists(updateData.sku)) {
        return ResponseEnvelope.error('SKU already exists.', 409);
      }
    }

    // 4. Prepare Update Payload
    const finalUpdate = { ...updateData };
    finalUpdate.updatedBy = user.userID;
    finalUpdate.updatedAt = new Date();

    // 5. Execute Update
    const filter = { productID: productID };
    const updateResult = Database.updateRow(PRODUCT_SHEET_ID, PRODUCT_SCHEMA, filter, finalUpdate);

    if (!updateResult.success) {
      return updateResult;
    }

    return ResponseEnvelope.success(null, 'Product updated successfully.');

  } catch (e) {
    return ResponseEnvelope.exception(e);
  }
}

/**
 * Soft deletes a product.
 * @param {string} sessionToken - The user's session token.
 * @param {string} productID - The unique product identifier.
 * @returns {ResponseEnvelope} Result confirming deletion.
 */
function api_deleteProduct(sessionToken, productID) {
  try {
    // 1. Auth & Perm Check
    const authResult = AuthService.api_validateSession(sessionToken);
    if (!authResult.success) return authResult;
    
    const permCheck = AuthService.api_checkPermission(sessionToken, 'PRODUCTS', 'DELETE');
    if (!permCheck.success) return permCheck;

    // 2. Verify Existence (and ensure not already deleted)
    const existingCheck = api_getProduct(sessionToken, productID);
    if (!existingCheck.success) return existingCheck;

    // 3. Execute Soft Delete
    const filter = { productID: productID };
    const updateData = {
      deletedAt: new Date(),
      isActive: false
    };

    const deleteResult = Database.updateRow(PRODUCT_SHEET_ID, PRODUCT_SCHEMA, filter, updateData);

    if (!deleteResult.success) {
      return deleteResult;
    }

    return ResponseEnvelope.success(null, 'Product deleted successfully.');

  } catch (e) {
    return ResponseEnvelope.exception(e);
  }
}

/**
 * Bulk imports products (Admin only).
 * @param {string} sessionToken - The user's session token.
 * @param {array} productsArray - Array of product objects.
 * @returns {ResponseEnvelope} Result with counts of success/failure.
 */
function api_bulkImportProducts(sessionToken, productsArray) {
  try {
    // 1. Auth & Perm Check
    const authResult = AuthService.api_validateSession(sessionToken);
    if (!authResult.success) return authResult;
    
    const user = authResult.data.user;
    // Require higher privilege for bulk ops
    const permCheck = AuthService.api_checkPermission(sessionToken, 'PRODUCTS', 'CREATE'); 
    if (!permCheck.success) return permCheck;

    if (!Array.isArray(productsArray) || productsArray.length === 0) {
      return ResponseEnvelope.error('Invalid or empty product list.', 400);
    }

    const validProducts = [];
    const errors = [];

    // 2. Pre-validation Loop
    for (let i = 0; i < productsArray.length; i++) {
      const item = productsArray[i];
      const rowIdx = i + 1; // For error reporting
      
      const validation = _validateProductData(item, true);
      if (!validation.valid) {
        errors.push({ row: rowIdx, sku: item.sku || 'N/A', error: validation.message });
        continue;
      }

      // Generate ID
      let pid = item.productID || _generateProductID(item.category);
      
      // Check duplicates within the batch or existing DB
      // Simple check: if PID exists in validProducts array (batch duplicate)
      if (validProducts.some(p => p.productID === pid)) {
        errors.push({ row: rowIdx, sku: item.sku, error: 'Duplicate Product ID in batch.' });
        continue;
      }
      
      // Check DB existence (expensive in loop, but necessary for correctness)
      if (_checkProductExists(pid)) {
        errors.push({ row: rowIdx, sku: item.sku, error: 'Product ID already exists in DB.' });
        continue;
      }
      if (_checkSkuExists(item.sku)) {
        errors.push({ row: rowIdx, sku: item.sku, error: 'SKU already exists in DB.' });
        continue;
      }

      // Prepare final object
      validProducts.push({
        ...item,
        productID: pid,
        createdBy: user.userID,
        createdAt: new Date(),
        isActive: true
      });
    }

    if (validProducts.length === 0) {
      return ResponseEnvelope.error('No valid products to import.', 400, { errors });
    }

    // 3. Batch Write
    const batchResult = Database.createRows(PRODUCT_SHEET_ID, PRODUCT_SCHEMA, validProducts);

    if (!batchResult.success) {
      return batchResult;
    }

    return ResponseEnvelope.success({
      imported: validProducts.length,
      failed: errors.length,
      details: errors
    }, 'Bulk import completed.');

  } catch (e) {
    return ResponseEnvelope.exception(e);
  }
}

// --- Private Helper Functions ---

/**
 * Validates product data against the schema.
 * @param {object} data - The data to validate.
 * @param {boolean} isCreate - If true, all required fields must be present.
 * @returns {object} { valid: boolean, message: string }
 */
function _validateProductData(data, isCreate) {
  if (!data || typeof data !== 'object') {
    return { valid: false, message: 'Product data must be an object.' };
  }

  const schema = PRODUCT_SCHEMA;
  
  // Check Required Fields
  if (isCreate) {
    for (const [key, config] of Object.entries(schema)) {
      if (config.required && (data[key] === undefined || data[key] === null || data[key] === '')) {
        return { valid: false, message: `Missing required field: ${key}` };
      }
    }
  } else {
    // For updates, only validate fields that are present
    for (const [key, value] of Object.entries(data)) {
      if (schema[key]) {
        const config = schema[key];
        if (value === null && config.required) {
           return { valid: false, message: `Field ${key} cannot be null.` };
        }
      }
    }
  }

  // Type Checking & Constraints
  if (data.sku && typeof data.sku !== 'string') return { valid: false, message: 'SKU must be a string.' };
  if (data.name && typeof data.name !== 'string') return { valid: false, message: 'Name must be a string.' };
  
  if (data.costPrice !== undefined) {
    if (typeof data.costPrice !== 'number' || data.costPrice < 0) {
      return { valid: false, message: 'Cost Price must be a non-negative number.' };
    }
  }
  
  if (data.sellingPrice !== undefined) {
    if (typeof data.sellingPrice !== 'number' || data.sellingPrice < 0) {
      return { valid: false, message: 'Selling Price must be a non-negative number.' };
    }
  }

  if (data.taxRate !== undefined) {
    if (typeof data.taxRate !== 'number' || data.taxRate < 0 || data.taxRate > 100) {
      return { valid: false, message: 'Tax Rate must be between 0 and 100.' };
    }
  }

  if (data.reorderLevel !== undefined) {
    if (typeof data.reorderLevel !== 'number' || data.reorderLevel < 0) {
      return { valid: false, message: 'Reorder Level must be non-negative.' };
    }
  }

  // Business Logic: Selling Price should ideally be > Cost Price (Warning only, not error)
  // if (data.sellingPrice !== undefined && data.costPrice !== undefined) {
  //   if (data.sellingPrice < data.costPrice) {
  //     Logger.log(`Warning: Product ${data.sku || 'New'} has negative margin.`);
  //   }
  // }

  return { valid: true, message: 'OK' };
}

/**
 * Generates a unique Product ID based on Category.
 * Format: CAT-XXXXX (e.g., ELE-00123)
 * @param {string} category - The product category.
 * @returns {string} Generated Product ID.
 */
function _generateProductID(category) {
  const prefix = category.substring(0, 3).toUpperCase();
  // Use Database sequence counter for thread-safe unique numbering per category
  // We create a unique sequence key per category prefix
  const sequenceKey = `PROD_SEQ_${prefix}`;
  const count = Database.getSequence(sequenceKey);
  
  // Pad number to 5 digits
  const paddedNum = String(count).padStart(5, '0');
  
  return `${prefix}-${paddedNum}`;
}

/**
 * Checks if a Product ID already exists in the sheet (ignoring deleted).
 * @param {string} productID 
 * @returns {boolean}
 */
function _checkProductExists(productID) {
  const result = Database.readRows(PRODUCT_SHEET_ID, PRODUCT_SCHEMA, { productID: productID, deletedAt: null }, 1);
  return result.success && result.data && result.data.length > 0;
}

/**
 * Checks if a SKU already exists in the sheet (ignoring deleted).
 * @param {string} sku 
 * @returns {boolean}
 */
function _checkSkuExists(sku) {
  const result = Database.readRows(PRODUCT_SHEET_ID, PRODUCT_SCHEMA, { sku: sku, deletedAt: null }, 1);
  return result.success && result.data && result.data.length > 0;
}
