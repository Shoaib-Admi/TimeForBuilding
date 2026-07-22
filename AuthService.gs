/**
 * AuthService.gs — Authentication & Authorization Service
 * 
 * Handles user authentication, session management, password hashing,
 * and permission verification for the Retail ERP system.
 * 
 * Design Principles:
 * 1. Security-first: Passwords are never stored in plain text
 * 2. Session-based auth: Users get time-limited sessions after login
 * 3. Role-based permissions: Every action is checked against user's role
 * 4. Audit logging: All auth events are logged
 * 5. No business logic: Only auth-related operations
 */

// ============================================================================
// CONSTANTS & CONFIGURATION
// ============================================================================

/**
 * Session timeout in milliseconds (8 hours)
 * Users must re-login after this period
 */
var SESSION_TIMEOUT_MS = 8 * 60 * 60 * 1000;

/**
 * Salt prefix for password hashing
 * Combined with user-specific salt for security
 */
var GLOBAL_SALT_PREFIX = 'retail_erp_v3_';

/**
 * Number of iterations for hash strengthening
 */
var HASH_ITERATIONS = 1000;

// ============================================================================
// PUBLIC API FUNCTIONS
// ============================================================================

/**
 * Authenticates a user with username and password
 * 
 * @param {string} username - The user's username
 * @param {string} password - The user's plain-text password
 * @returns {object} ResponseEnvelope with session data on success
 * 
 * Business Rules:
 * - Username is case-insensitive
 * - Password is verified using salted hash
 * - Failed attempts are logged (but not locked out to avoid DoS)
 * - Returns session token on success
 */
function api_authenticateUser(username, password) {
  return ResponseEnvelope.wrap(function() {
    // Validate inputs
    if (!username || typeof username !== 'string') {
      throw new Error('Username is required');
    }
    if (!password || typeof password !== 'string') {
      throw new Error('Password is required');
    }
    
    // Normalize username (case-insensitive)
    var normalizedUsername = username.trim().toLowerCase();
    
    // Find user by username
    var users = Database.getRows('Users', {Username: normalizedUsername}, true);
    
    if (users.length === 0) {
      // Log failed attempt (don't reveal if user exists)
      _logAuthEvent(normalizedUsername, 'LOGIN_FAILED', 'Invalid username or password');
      throw new Error('Invalid username or password');
    }
    
    var user = users[0];
    
    // Check if user is active
    if (user.Status !== 'Active') {
      _logAuthEvent(normalizedUsername, 'LOGIN_FAILED', 'User account is inactive');
      throw new Error('User account is inactive. Contact administrator.');
    }
    
    // Verify password
    var passwordValid = _verifyPassword(password, user.PasswordHash, user.Salt);
    
    if (!passwordValid) {
      _logAuthEvent(normalizedUsername, 'LOGIN_FAILED', 'Invalid password');
      throw new Error('Invalid username or password');
    }
    
    // Create session
    var sessionToken = _createSession(user);
    
    // Log successful login
    _logAuthEvent(normalizedUsername, 'LOGIN_SUCCESS', 'User logged in successfully');
    
    // Return user data (excluding sensitive fields)
    return {
      SessionToken: sessionToken,
      User: {
        UserID: user.UserID,
        Username: user.Username,
        FullName: user.FullName,
        Email: user.Email,
        Phone: user.Phone,
        RoleID: user.RoleID,
        RoleName: user.RoleName,
        LastLogin: new Date()
      }
    };
  });
}

/**
 * Validates a session token and returns user data if valid
 * 
 * @param {string} sessionToken - The session token to validate
 * @returns {object} ResponseEnvelope with user data if valid
 * 
 * Business Rules:
 * - Checks if session exists and is not expired
 * - Verifies user is still active
 * - Returns false if session is invalid/expired
 */
function api_validateSession(sessionToken) {
  return ResponseEnvelope.wrap(function() {
    if (!sessionToken) {
      return { Valid: false };
    }
    
    // Get session from PropertiesService
    var sessionKey = 'SESSION_' + sessionToken;
    var sessionData = PropertiesService.getUserProperties().getProperty(sessionKey);
    
    if (!sessionData) {
      return { Valid: false };
    }
    
    var session = JSON.parse(sessionData);
    
    // Check expiration
    if (new Date().getTime() > session.ExpiresAt) {
      // Clean up expired session
      PropertiesService.getUserProperties().deleteProperty(sessionKey);
      return { Valid: false, Reason: 'Session expired' };
    }
    
    // Verify user still exists and is active
    var users = Database.getRows('Users', {UserID: session.UserID}, true);
    
    if (users.length === 0 || users[0].Status !== 'Active') {
      // Invalidate session
      PropertiesService.getUserProperties().deleteProperty(sessionKey);
      return { Valid: false, Reason: 'User account inactive or deleted' };
    }
    
    var user = users[0];
    
    // Extend session (sliding expiration)
    session.ExpiresAt = new Date().getTime() + SESSION_TIMEOUT_MS;
    PropertiesService.getUserProperties().setProperty(sessionKey, JSON.stringify(session));
    
    return {
      Valid: true,
      User: {
        UserID: user.UserID,
        Username: user.Username,
        FullName: user.FullName,
        Email: user.Email,
        Phone: user.Phone,
        RoleID: user.RoleID,
        RoleName: user.RoleName
      }
    };
  });
}

/**
 * Logs out the current user by invalidating their session
 * 
 * @param {string} sessionToken - The session token to invalidate
 * @returns {object} ResponseEnvelope confirming logout
 */
function api_logout(sessionToken) {
  return ResponseEnvelope.wrap(function() {
    if (sessionToken) {
      var sessionKey = 'SESSION_' + sessionToken;
      var sessionData = PropertiesService.getUserProperties().getProperty(sessionKey);
      
      if (sessionData) {
        var session = JSON.parse(sessionData);
        _logAuthEvent(session.Username, 'LOGOUT', 'User logged out');
        PropertiesService.getUserProperties().deleteProperty(sessionKey);
      }
    }
    
    return { Success: true };
  });
}

/**
 * Checks if the current user has permission to perform an action
 * 
 * @param {string} sessionToken - The user's session token
 * @param {string} module - The module name (e.g., 'Sales', 'Products')
 * @param {string} action - The action type ('Create', 'Read', 'Update', 'Delete', 'Cancel', 'Admin')
 * @returns {object} ResponseEnvelope with HasPermission boolean
 * 
 * Business Rules:
 * - Super Admin has all permissions
 * - Permissions are defined in Roles and Permissions sheets
 * - Returns false if user lacks permission (never throws for permission denied)
 */
function api_checkPermission(sessionToken, module, action) {
  return ResponseEnvelope.wrap(function() {
    if (!sessionToken) {
      return { HasPermission: false, Reason: 'No session' };
    }
    
    // Validate session
    var validation = api_validateSession(sessionToken).data;
    
    if (!validation.Valid) {
      return { HasPermission: false, Reason: validation.Reason || 'Invalid session' };
    }
    
    var user = validation.User;
    
    // Super Admin bypasses all checks
    if (user.RoleName === 'Super Admin') {
      return { HasPermission: true };
    }
    
    // Check permission in database
    var permissions = Database.getRows('Permissions', {
      RoleID: user.RoleID,
      Module: module,
      Action: action
    }, true);
    
    if (permissions.length > 0 && permissions[0].Allowed === true) {
      return { HasPermission: true };
    }
    
    return { HasPermission: false, Reason: 'Permission denied' };
  });
}

/**
 * Creates a new user (Admin/Super Admin only)
 * 
 * @param {string} sessionToken - Admin's session token
 * @param {object} userData - User data object
 * @returns {object} ResponseEnvelope with created user data
 * 
 * Required fields in userData:
 * - Username (required, unique, case-insensitive)
 * - Password (required, min 6 chars)
 * - FullName (required)
 * - Email (optional, must be unique if provided)
 * - Phone (optional, must be unique if provided)
 * - RoleID (required, must exist)
 */
function api_createUser(sessionToken, userData) {
  return ResponseEnvelope.wrap(function() {
    // Check admin permission
    var permCheck = api_checkPermission(sessionToken, 'Users', 'Create');
    if (!permCheck.HasPermission) {
      throw new Error('Permission denied: Cannot create users');
    }
    
    // Validate input
    _validateUserData(userData, true);
    
    // Check username uniqueness
    var existingUsers = Database.getRows('Users', {Username: userData.Username.trim().toLowerCase()}, true);
    if (existingUsers.length > 0) {
      throw new Error('Username already exists');
    }
    
    // Check email uniqueness if provided
    if (userData.Email) {
      var existingByEmail = Database.getRows('Users', {Email: userData.Email.trim().toLowerCase()}, true);
      if (existingByEmail.length > 0) {
        throw new Error('Email already exists');
      }
    }
    
    // Check phone uniqueness if provided
    if (userData.Phone) {
      var existingByPhone = Database.getRows('Users', {Phone: PhoneUtils.normalize(userData.Phone)}, true);
      if (existingByPhone.length > 0) {
        throw new Error('Phone number already exists');
      }
    }
    
    // Verify role exists
    var roles = Database.getRows('Roles', {RoleID: userData.RoleID}, true);
    if (roles.length === 0) {
      throw new Error('Invalid role ID');
    }
    
    // Generate salt and hash password
    var salt = _generateSalt();
    var passwordHash = _hashPassword(userData.Password, salt);
    
    // Prepare user record
    var newUser = {
      Username: userData.Username.trim().toLowerCase(),
      PasswordHash: passwordHash,
      Salt: salt,
      FullName: userData.FullName.trim(),
      Email: userData.Email ? userData.Email.trim().toLowerCase() : '',
      Phone: userData.Phone ? PhoneUtils.normalize(userData.Phone) : '',
      RoleID: userData.RoleID,
      RoleName: roles[0].RoleName,
      Status: 'Active',
      CreatedBy: _getCurrentUserFromSession(sessionToken),
      CreatedDate: new Date()
    };
    
    // Insert user
    var result = Database.insertRow('Users', newUser);
    
    // Audit log
    _logAuthEvent(newUser.Username, 'USER_CREATED', 'User created by ' + _getCurrentUserFromSession(sessionToken));
    
    return {
      UserID: result.ID,
      Username: newUser.Username,
      FullName: newUser.FullName,
      Email: newUser.Email,
      Phone: newUser.Phone,
      RoleID: newUser.RoleID,
      RoleName: newUser.RoleName
    };
  });
}

/**
 * Updates an existing user (Admin/Super Admin only)
 * 
 * @param {string} sessionToken - Admin's session token
 * @param {number} userID - The ID of the user to update
 * @param {object} userData - Fields to update
 * @returns {object} ResponseEnvelope with updated user data
 * 
 * Allowed updates:
 * - FullName, Email, Phone, RoleID, Status
 * - Password (requires current password verification for non-admin updates)
 */
function api_updateUser(sessionToken, userID, userData) {
  return ResponseEnvelope.wrap(function() {
    // Check admin permission
    var permCheck = api_checkPermission(sessionToken, 'Users', 'Update');
    if (!permCheck.HasPermission) {
      throw new Error('Permission denied: Cannot update users');
    }
    
    // Find user
    var users = Database.getRows('Users', {UserID: userID}, true);
    if (users.length === 0) {
      throw new Error('User not found');
    }
    
    var user = users[0];
    
    // Prevent updating own role if not Super Admin
    var currentUser = _getCurrentUserFromSession(sessionToken);
    if (user.Username === currentUser && userData.RoleID) {
      var currentRole = Database.getRows('Users', {Username: currentUser}, true)[0].RoleName;
      if (currentRole !== 'Super Admin') {
        throw new Error('Cannot change your own role');
      }
    }
    
    // Check email uniqueness if changing email
    if (userData.Email && userData.Email !== user.Email) {
      var existingByEmail = Database.getRows('Users', {Email: userData.Email.trim().toLowerCase()}, true);
      if (existingByEmail.length > 0 && existingByEmail[0].UserID !== userID) {
        throw new Error('Email already exists');
      }
    }
    
    // Check phone uniqueness if changing phone
    if (userData.Phone && PhoneUtils.normalize(userData.Phone) !== user.Phone) {
      var normalizedPhone = PhoneUtils.normalize(userData.Phone);
      var existingByPhone = Database.getRows('Users', {Phone: normalizedPhone}, true);
      if (existingByPhone.length > 0 && existingByPhone[0].UserID !== userID) {
        throw new Error('Phone number already exists');
      }
    }
    
    // Build update object
    var updates = {};
    
    if (userData.FullName !== undefined) {
      updates.FullName = userData.FullName.trim();
    }
    
    if (userData.Email !== undefined) {
      updates.Email = userData.Email ? userData.Email.trim().toLowerCase() : '';
    }
    
    if (userData.Phone !== undefined) {
      updates.Phone = userData.Phone ? PhoneUtils.normalize(userData.Phone) : '';
    }
    
    if (userData.RoleID !== undefined) {
      var roles = Database.getRows('Roles', {RoleID: userData.RoleID}, true);
      if (roles.length === 0) {
        throw new Error('Invalid role ID');
      }
      updates.RoleID = userData.RoleID;
      updates.RoleName = roles[0].RoleName;
    }
    
    if (userData.Status !== undefined) {
      if (['Active', 'Inactive'].indexOf(userData.Status) === -1) {
        throw new Error('Invalid status value');
      }
      updates.Status = userData.Status;
    }
    
    // Handle password change separately
    if (userData.Password) {
      if (userData.Password.length < 6) {
        throw new Error('Password must be at least 6 characters');
      }
      var newSalt = _generateSalt();
      updates.PasswordHash = _hashPassword(userData.Password, newSalt);
      updates.Salt = newSalt;
    }
    
    if (Object.keys(updates).length === 0) {
      throw new Error('No valid fields to update');
    }
    
    // Add audit fields
    updates.UpdatedBy = currentUser;
    updates.UpdatedDate = new Date();
    
    // Update user
    Database.updateRow('Users', 'UserID', userID, updates);
    
    // Audit log
    _logAuthEvent(user.Username, 'USER_UPDATED', 'User updated by ' + currentUser);
    
    // Return updated user
    var updatedUsers = Database.getRows('Users', {UserID: userID}, true);
    var updatedUser = updatedUsers[0];
    
    return {
      UserID: updatedUser.UserID,
      Username: updatedUser.Username,
      FullName: updatedUser.FullName,
      Email: updatedUser.Email,
      Phone: updatedUser.Phone,
      RoleID: updatedUser.RoleID,
      RoleName: updatedUser.RoleName,
      Status: updatedUser.Status
    };
  });
}

/**
 * Gets all users (for admin panel)
 * 
 * @param {string} sessionToken - Admin's session token
 * @returns {object} ResponseEnvelope with array of users (excluding password data)
 */
function api_getAllUsers(sessionToken) {
  return ResponseEnvelope.wrap(function() {
    // Check admin permission
    var permCheck = api_checkPermission(sessionToken, 'Users', 'Read');
    if (!permCheck.HasPermission) {
      throw new Error('Permission denied: Cannot view users');
    }
    
    var users = Database.getRows('Users', {}, true);
    
    // Remove sensitive data
    return users.map(function(user) {
      return {
        UserID: user.UserID,
        Username: user.Username,
        FullName: user.FullName,
        Email: user.Email,
        Phone: user.Phone,
        RoleID: user.RoleID,
        RoleName: user.RoleName,
        Status: user.Status,
        CreatedDate: user.CreatedDate,
        UpdatedDate: user.UpdatedDate,
        LastLogin: user.LastLogin
      };
    });
  });
}

/**
 * Changes the current user's password
 * 
 * @param {string} sessionToken - User's session token
 * @param {string} currentPassword - Current password for verification
 * @param {string} newPassword - New password (min 6 chars)
 * @returns {object} ResponseEnvelope confirming success
 */
function api_changePassword(sessionToken, currentPassword, newPassword) {
  return ResponseEnvelope.wrap(function() {
    // Validate session
    var validation = api_validateSession(sessionToken).data;
    if (!validation.Valid) {
      throw new Error('Invalid or expired session');
    }
    
    // Validate new password
    if (!newPassword || newPassword.length < 6) {
      throw new Error('New password must be at least 6 characters');
    }
    
    // Get user
    var users = Database.getRows('Users', {UserID: validation.User.UserID}, true);
    if (users.length === 0) {
      throw new Error('User not found');
    }
    
    var user = users[0];
    
    // Verify current password
    if (!_verifyPassword(currentPassword, user.PasswordHash, user.Salt)) {
      throw new Error('Current password is incorrect');
    }
    
    // Generate new salt and hash
    var newSalt = _generateSalt();
    var newPasswordHash = _hashPassword(newPassword, newSalt);
    
    // Update password
    Database.updateRow('Users', 'UserID', user.UserID, {
      PasswordHash: newPasswordHash,
      Salt: newSalt,
      UpdatedBy: user.Username,
      UpdatedDate: new Date()
    });
    
    // Audit log
    _logAuthEvent(user.Username, 'PASSWORD_CHANGED', 'User changed their password');
    
    return { Success: true };
  });
}

/**
 * Gets all roles (for dropdowns and admin panel)
 * 
 * @param {string} sessionToken - User's session token
 * @returns {object} ResponseEnvelope with array of roles
 */
function api_getAllRoles(sessionToken) {
  return ResponseEnvelope.wrap(function() {
    // Basic permission check - any logged-in user can see roles
    var validation = api_validateSession(sessionToken).data;
    if (!validation.Valid) {
      throw new Error('Invalid or expired session');
    }
    
    var roles = Database.getRows('Roles', {}, true);
    
    return roles.map(function(role) {
      return {
        RoleID: role.RoleID,
        RoleName: role.RoleName,
        Description: role.Description,
        IsSystem: role.IsSystem,
        Status: role.Status
      };
    });
  });
}

/**
 * Gets permissions for a specific role
 * 
 * @param {string} sessionToken - Admin's session token
 * @param {number} roleID - The role ID to get permissions for
 * @returns {object} ResponseEnvelope with array of permissions
 */
function api_getRolePermissions(sessionToken, roleID) {
  return ResponseEnvelope.wrap(function() {
    // Check admin permission
    var permCheck = api_checkPermission(sessionToken, 'Roles', 'Read');
    if (!permCheck.HasPermission) {
      throw new Error('Permission denied: Cannot view role permissions');
    }
    
    var permissions = Database.getRows('Permissions', {RoleID: roleID}, true);
    
    return permissions.map(function(perm) {
      return {
        PermissionID: perm.PermissionID,
        RoleID: perm.RoleID,
        Module: perm.Module,
        Action: perm.Action,
        Allowed: perm.Allowed
      };
    });
  });
}

/**
 * Updates permissions for a role (Super Admin only)
 * 
 * @param {string} sessionToken - Super Admin's session token
 * @param {number} roleID - The role ID to update
 * @param {array} permissions - Array of permission objects
 * @returns {object} ResponseEnvelope confirming success
 * 
 * permissions format:
 * [{Module: 'Sales', Action: 'Create', Allowed: true}, ...]
 */
function api_updateRolePermissions(sessionToken, roleID, permissions) {
  return ResponseEnvelope.wrap(function() {
    // Only Super Admin can update permissions
    var validation = api_validateSession(sessionToken).data;
    if (!validation.Valid) {
      throw new Error('Invalid or expired session');
    }
    
    if (validation.User.RoleName !== 'Super Admin') {
      throw new Error('Only Super Admin can update role permissions');
    }
    
    // Verify role exists and is not a system role
    var roles = Database.getRows('Roles', {RoleID: roleID}, true);
    if (roles.length === 0) {
      throw new Error('Role not found');
    }
    
    if (roles[0].IsSystem === true) {
      throw new Error('Cannot modify system role permissions');
    }
    
    // Delete existing permissions for this role
    var existingPerms = Database.getRows('Permissions', {RoleID: roleID}, true);
    existingPerms.forEach(function(perm) {
      Database.softDelete('Permissions', 'PermissionID', perm.PermissionID);
    });
    
    // Insert new permissions
    permissions.forEach(function(perm) {
      Database.insertRow('Permissions', {
        RoleID: roleID,
        Module: perm.Module,
        Action: perm.Action,
        Allowed: perm.Allowed === true
      });
    });
    
    // Audit log
    _logAuthEvent(validation.User.Username, 'PERMISSIONS_UPDATED', 'Updated permissions for role ' + roleID);
    
    return { Success: true };
  });
}

// ============================================================================
// PRIVATE HELPER FUNCTIONS
// ============================================================================

/**
 * Generates a random salt for password hashing
 * 
 * @returns {string} A 16-character random salt
 */
function _generateSalt() {
  var chars = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
  var salt = '';
  for (var i = 0; i < 16; i++) {
    salt += chars.charAt(Math.floor(Math.random() * chars.length));
  }
  return salt;
}

/**
 * Hashes a password using the provided salt
 * 
 * Uses SHA-256 with multiple iterations for security
 * 
 * @param {string} password - Plain-text password
 * @param {string} salt - User-specific salt
 * @returns {string} Hashed password (hex string)
 */
function _hashPassword(password, salt) {
  var combined = GLOBAL_SALT_PREFIX + salt + password;
  var hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, combined);
  
  // Convert to hex string
  var hexString = '';
  for (var i = 0; i < hash.length; i++) {
    var hex = (hash[i] < 0 ? hash[i] + 256 : hash[i]).toString(16);
    hexString += (hex.length === 1 ? '0' : '') + hex;
  }
  
  // Apply additional iterations for strengthening
  for (var j = 1; j < HASH_ITERATIONS; j++) {
    hash = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, hexString);
    hexString = '';
    for (var i = 0; i < hash.length; i++) {
      var hex = (hash[i] < 0 ? hash[i] + 256 : hash[i]).toString(16);
      hexString += (hex.length === 1 ? '0' : '') + hex;
    }
  }
  
  return hexString;
}

/**
 * Verifies a password against a stored hash
 * 
 * @param {string} password - Plain-text password to verify
 * @param {string} storedHash - The stored password hash
 * @param {string} salt - The user's salt
 * @returns {boolean} True if password matches
 */
function _verifyPassword(password, storedHash, salt) {
  var computedHash = _hashPassword(password, salt);
  return computedHash === storedHash;
}

/**
 * Creates a new session for a logged-in user
 * 
 * @param {object} user - The user object from database
 * @returns {string} The generated session token
 */
function _createSession(user) {
  // Generate unique token
  var token = Utilities.getUuid() + '_' + new Date().getTime();
  
  // Create session data
  var session = {
    SessionToken: token,
    UserID: user.UserID,
    Username: user.Username,
    RoleID: user.RoleID,
    RoleName: user.RoleName,
    CreatedAt: new Date().getTime(),
    ExpiresAt: new Date().getTime() + SESSION_TIMEOUT_MS
  };
  
  // Store in PropertiesService
  var sessionKey = 'SESSION_' + token;
  PropertiesService.getUserProperties().setProperty(sessionKey, JSON.stringify(session));
  
  // Update user's last login
  Database.updateRow('Users', 'UserID', user.UserID, {
    LastLogin: new Date()
  });
  
  return token;
}

/**
 * Logs an authentication event to the Audit_Log sheet
 * 
 * @param {string} username - The username involved
 * @param {string} eventType - Type of event (LOGIN_SUCCESS, LOGIN_FAILED, etc.)
 * @param {string} details - Additional details about the event
 */
function _logAuthEvent(username, eventType, details) {
  try {
    Database.insertRow('Audit_Log', {
      Timestamp: new Date(),
      UserID: username,
      Module: 'Auth',
      Action: eventType,
      Details: details,
      IPAddress: 'N/A' // Apps Script doesn't provide IP in most contexts
    });
  } catch (e) {
    // Don't fail auth operations if audit logging fails
    Logger.log('Audit logging failed: ' + e.toString());
  }
}

/**
 * Gets the current username from a session token
 * 
 * @param {string} sessionToken - The session token
 * @returns {string} The username or 'SYSTEM' if unavailable
 */
function _getCurrentUserFromSession(sessionToken) {
  try {
    if (!sessionToken) return 'SYSTEM';
    
    var sessionKey = 'SESSION_' + sessionToken;
    var sessionData = PropertiesService.getUserProperties().getProperty(sessionKey);
    
    if (sessionData) {
      var session = JSON.parse(sessionData);
      return session.Username || 'SYSTEM';
    }
  } catch (e) {
    // Ignore errors
  }
  
  return 'SYSTEM';
}

/**
 * Validates user data for creation/update operations
 * 
 * @param {object} userData - The user data to validate
 * @param {boolean} isNew - Whether this is a new user (true) or update (false)
 * @throws {Error} If validation fails
 */
function _validateUserData(userData, isNew) {
  if (!userData) {
    throw new Error('User data is required');
  }
  
  if (isNew) {
    if (!userData.Username || typeof userData.Username !== 'string') {
      throw new Error('Username is required');
    }
    
    if (userData.Username.trim().length < 3) {
      throw new Error('Username must be at least 3 characters');
    }
    
    if (!userData.Password || userData.Password.length < 6) {
      throw new Error('Password must be at least 6 characters');
    }
    
    if (!userData.FullName || userData.FullName.trim().length === 0) {
      throw new Error('Full name is required');
    }
    
    if (!userData.RoleID) {
      throw new Error('Role is required');
    }
  }
  
  // Validate email format if provided
  if (userData.Email) {
    var emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(userData.Email)) {
      throw new Error('Invalid email format');
    }
  }
  
  // Validate phone format if provided
  if (userData.Phone) {
    var normalizedPhone = PhoneUtils.normalize(userData.Phone);
    if (normalizedPhone.length < 10 || normalizedPhone.length > 15) {
      throw new Error('Invalid phone number');
    }
  }
}
