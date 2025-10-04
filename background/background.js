// CodeSync Background Service Worker
// This service worker handles GitHub API authentication and message passing

// Initial load log
console.log('[CodeSync Background] Service worker loaded successfully');

// Centralized Logging System
function log(message, severity = 'info') {
  const prefix = '[CodeSync Background]';
  const timestamp = new Date().toISOString();
  const logMessage = `${prefix} [${timestamp}] ${message}`;
  
  switch (severity) {
    case 'error':
      console.error(logMessage);
      break;
    case 'warn':
      console.warn(logMessage);
      break;
    case 'info':
    default:
      console.log(logMessage);
      break;
  }
}

// Service Worker Lifecycle Logging
chrome.runtime.onInstalled.addListener(() => {
  log('Service worker installed');
});

self.addEventListener('activate', () => {
  log('Service worker activated');
});

// Network Timeout Configuration
const GITHUB_REQUEST_TIMEOUT_MS = 30000; // 30 seconds default - prevents indefinite hangs on slow/unstable networks

// Comprehensive Error Dictionary
const ERROR_MESSAGES = {
  INVALID_TOKEN: {
    message: 'GitHub token is invalid or expired',
    suggestion: 'Please update your token in the extension settings. Make sure it has the correct permissions.',
    helpUrl: 'https://github.com/settings/tokens',
    recoverable: true
  },
  INSUFFICIENT_PERMISSIONS: {
    message: 'GitHub token lacks required permissions',
    suggestion: 'Your token needs "repo" scope for private repositories or "public_repo" scope for public repositories.',
    helpUrl: 'https://docs.github.com/en/authentication/keeping-your-account-and-data-secure/creating-a-personal-access-token',
    recoverable: true
  },
  REPO_NOT_FOUND: {
    message: 'Repository not found',
    suggestion: 'Please verify the repository name format (username/repository) and ensure it exists on GitHub.',
    helpUrl: 'https://docs.github.com/en/repositories/creating-and-managing-repositories',
    recoverable: true
  },
  NO_WRITE_ACCESS: {
    message: 'No write access to repository',
    suggestion: 'You need write permissions to this repository. Check if you are the owner or have been granted access.',
    helpUrl: 'https://docs.github.com/en/repositories/managing-your-repositorys-settings-and-features/managing-repository-settings/managing-teams-and-people-with-access-to-your-repository',
    recoverable: true
  },
  RATE_LIMIT_EXCEEDED: {
    message: 'GitHub API rate limit exceeded',
    suggestion: 'Please wait for the rate limit to reset. Consider reducing sync frequency or upgrading to GitHub Pro.',
    helpUrl: 'https://docs.github.com/en/rest/overview/resources-in-the-rest-api#rate-limiting',
    recoverable: true
  },
  NETWORK_TIMEOUT: {
    message: 'Network request timed out',
    suggestion: 'Check your internet connection and try again. GitHub may be experiencing service issues.',
    helpUrl: 'https://www.githubstatus.com/',
    recoverable: true
  },
  NETWORK_ERROR: {
    message: 'Network connection failed',
    suggestion: 'Please check your internet connection and firewall settings. Try again in a few moments.',
    helpUrl: 'https://docs.github.com/en/rest/overview/troubleshooting',
    recoverable: true
  },
  VALIDATION_FAILED: {
    message: 'Data validation failed',
    suggestion: 'The problem data appears to be invalid or incomplete. Try refreshing the page and syncing again.',
    helpUrl: 'https://github.com/ritishsanala/CrosSync/blob/main/README.md#troubleshooting',
    recoverable: true
  },
  CONFLICT_ERROR: {
    message: 'File conflict detected',
    suggestion: 'A file with the same name already exists. Try refreshing your cache and syncing again.',
    helpUrl: 'https://docs.github.com/en/rest/repos/contents',
    recoverable: true
  },
  UNKNOWN_ERROR: {
    message: 'An unexpected error occurred',
    suggestion: 'Please check the browser console for more details and try again. If the issue persists, please report it.',
    helpUrl: 'https://github.com/ritishsanala/CrosSync/issues',
    recoverable: false
  }
};

// Enhanced Error Response Helper
function createErrorResponse(error, context = '', errorCode = null) {
  let detectedErrorCode = errorCode;
  let errorMessage = error.message || error.toString();
  
  // Detect error code from error message/status if not provided
  if (!detectedErrorCode) {
    if (errorMessage.includes('401') || errorMessage.includes('Authentication failed') || errorMessage.includes('Bad credentials')) {
      detectedErrorCode = 'INVALID_TOKEN';
    } else if (errorMessage.includes('403') || errorMessage.includes('Access forbidden') || errorMessage.includes('insufficient permissions')) {
      detectedErrorCode = 'INSUFFICIENT_PERMISSIONS';
    } else if (errorMessage.includes('404') && errorMessage.toLowerCase().includes('repository')) {
      detectedErrorCode = 'REPO_NOT_FOUND';
    } else if (errorMessage.includes('422') || errorMessage.includes('Validation Failed')) {
      detectedErrorCode = 'VALIDATION_FAILED';
    } else if (errorMessage.includes('409') || errorMessage.includes('conflict')) {
      detectedErrorCode = 'CONFLICT_ERROR';
    } else if (errorMessage.includes('AbortError') || errorMessage.includes('timed out')) {
      detectedErrorCode = 'NETWORK_TIMEOUT';
    } else if (errorMessage.includes('Failed to fetch') || errorMessage.includes('Network error')) {
      detectedErrorCode = 'NETWORK_ERROR';
    } else if (errorMessage.includes('rate limit')) {
      detectedErrorCode = 'RATE_LIMIT_EXCEEDED';
    } else if (errorMessage.includes('write access') || errorMessage.includes('permission denied')) {
      detectedErrorCode = 'NO_WRITE_ACCESS';
    } else {
      detectedErrorCode = 'UNKNOWN_ERROR';
    }
  }
  
  // Get structured error info from dictionary
  const errorInfo = ERROR_MESSAGES[detectedErrorCode] || ERROR_MESSAGES.UNKNOWN_ERROR;
  
  return {
    success: false,
    errorCode: detectedErrorCode,
    message: errorInfo.message,
    suggestion: errorInfo.suggestion,
    helpUrl: errorInfo.helpUrl,
    recoverable: errorInfo.recoverable,
    context: context,
    timestamp: new Date().toISOString(),
    // Keep original error for debugging
    originalError: errorMessage
  };
}

// Chrome Storage Helper
async function getConfig() {
  try {
    return new Promise((resolve, reject) => {
      chrome.storage.sync.get(['githubToken', 'repoName'], (result) => {
        if (chrome.runtime.lastError) {
          log(`Failed to retrieve configuration: ${chrome.runtime.lastError.message}`, 'error');
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          log('Configuration retrieved successfully');
          resolve({
            githubToken: result.githubToken || '',
            repoName: result.repoName || ''
          });
        }
      });
    });
  } catch (error) {
    log(`Error in getConfig: ${error.message}`, 'error');
    throw error;
  }
}

// GitHub API Token Validation
async function validateGitHubToken(token) {
  try {
    log(`Attempting to validate GitHub token`);
    
    if (!token) {
      return { isValid: false, error: 'No token provided' };
    }

    const response = await fetch('https://api.github.com/user', {
      method: 'GET',
      headers: {
        'Authorization': `token ${token}`,
        'Accept': 'application/vnd.github.v3+json',
        'User-Agent': 'CodeSync-Extension'
      }
    });

    if (response.ok) {
      const userData = await response.json();
      log(`Token validation successful for user: ${userData.login}`);
      return { isValid: true, user: userData };
    } else if (response.status === 401) {
      log('Token validation failed: Unauthorized (401)', 'warn');
      return { isValid: false, error: 'Invalid or expired token' };
    } else if (response.status === 403) {
      log('Token validation failed: Forbidden (403)', 'warn');
      return { isValid: false, error: 'Token lacks required permissions' };
    } else {
      log(`Token validation failed with status: ${response.status}`, 'warn');
      return { isValid: false, error: `GitHub API error: ${response.status}` };
    }
  } catch (error) {
    log(`Token validation error: ${error.message}`, 'error');
    return { isValid: false, error: `Network error: ${error.message}` };
  }
}

// GitHub API Request Wrapper (Internal - Direct API Call)
async function makeGitHubRequestInternal(endpoint, options = {}) {
  // Declare timeout and controller variables outside try block to ensure cleanup access
  let timeoutId = null;
  let controller = null;
  
  try {
    log(`Making GitHub API request to: ${endpoint}`);
    
    // Get configuration
    const config = await getConfig();
    if (!config.githubToken) {
      throw new Error('No GitHub token configured');
    }

    // Construct full URL
    const url = `https://api.github.com${endpoint}`;
    
    // Set default headers
    const defaultHeaders = {
      'Authorization': `token ${config.githubToken}`,
      'Accept': 'application/vnd.github.v3+json',
      'Content-Type': 'application/json',
      'User-Agent': 'CodeSync-Extension'
    };

    // Merge options with defaults
    const requestOptions = {
      method: 'GET',
      ...options,
      headers: {
        ...defaultHeaders,
        ...(options.headers || {})
      }
    };

    // Create AbortController for timeout
    controller = new AbortController();
    timeoutId = setTimeout(() => controller.abort(), GITHUB_REQUEST_TIMEOUT_MS);
    
    // Add signal to request options
    requestOptions.signal = controller.signal;

    // Make the request
    const response = await fetch(url, requestOptions);
    
    // Parse rate limit headers from response
    const limitHeader = parseInt(response.headers.get('X-RateLimit-Limit'));
    const remainingHeader = parseInt(response.headers.get('X-RateLimit-Remaining'));
    const resetHeader = parseInt(response.headers.get('X-RateLimit-Reset'));
    
    // Only fall back to previous state when parsing fails (not when value is 0)
    const rateLimitLimit = Number.isNaN(limitHeader) ? rateLimitState.limit : limitHeader;
    const rateLimitRemaining = Number.isNaN(remainingHeader) ? rateLimitState.remaining : remainingHeader;
    const rateLimitReset = Number.isNaN(resetHeader) ? rateLimitState.reset : resetHeader;
    
    // Update rate limit state
    const wasUnderThreshold = rateLimitState.remaining < RATE_LIMIT_PAUSE_THRESHOLD;
    const wasPaused = rateLimitState.isPaused;
    
    rateLimitState.limit = rateLimitLimit;
    rateLimitState.remaining = rateLimitRemaining;
    rateLimitState.reset = rateLimitReset;
    rateLimitState.lastUpdated = Date.now();
    
    // Format reset time for logging
    const resetTime = rateLimitReset ? new Date(rateLimitReset * 1000).toLocaleTimeString() : 'Unknown';
    
    // Log rate limit status
    log(`Rate limit: ${rateLimitRemaining}/${rateLimitLimit}, resets at ${resetTime}`, 'info');
    
    // Check threshold and update pause state
    if (rateLimitRemaining < RATE_LIMIT_PAUSE_THRESHOLD && !wasPaused) {
      rateLimitState.isPaused = true;
      log(`Rate limit threshold reached (${rateLimitRemaining}/${rateLimitLimit}), pausing API requests until ${resetTime}`, 'warn');
      
      // Schedule queue resume
      scheduleQueueResume();
      
      // Show notification to user
      try {
        await showNotification(
          'Rate Limit Warning',
          `GitHub API rate limit threshold reached. ${rateLimitRemaining} requests remaining. Resets at ${resetTime}.`,
          'basic'
        );
      } catch (notificationError) {
        log(`Failed to show rate limit notification: ${notificationError.message}`, 'warn');
      }
    } else if (rateLimitRemaining >= RATE_LIMIT_PAUSE_THRESHOLD && wasPaused) {
      rateLimitState.isPaused = false;
      log('Rate limit recovered, resuming API requests', 'info');
      
      // Resume queue processing
      processQueue();
    }
    
    // Additional rate limit warnings
    if (rateLimitRemaining < 500 && rateLimitRemaining >= RATE_LIMIT_PAUSE_THRESHOLD) {
      log(`Rate limit low: ${rateLimitRemaining} requests remaining`, 'warn');
    } else if (rateLimitRemaining < RATE_LIMIT_PAUSE_THRESHOLD) {
      log(`Rate limit critical: ${rateLimitRemaining} requests remaining, pausing API requests`, 'warn');
    }
    
    // Broadcast rate limit update to popup
    try {
      await broadcastToPopup({
        action: 'RATE_LIMIT_UPDATE',
        data: { ...rateLimitState }
      });
    } catch (broadcastError) {
      log(`Failed to broadcast rate limit update: ${broadcastError.message}`, 'warn');
    }
    
    // Handle response
    if (!response.ok) {
      let errorMessage = `GitHub API error: ${response.status}`;
      
      if (response.status === 401) {
        errorMessage = 'Authentication failed - check your GitHub token';
      } else if (response.status === 403) {
        errorMessage = 'Access forbidden - check token permissions or rate limits';
      } else if (response.status === 404) {
        errorMessage = 'Resource not found';
      } else if (response.status === 422) {
        errorMessage = 'Validation failed';
      }
      
      log(`GitHub API request failed: ${errorMessage}`, 'error');
      throw new Error(errorMessage);
    }

    // Handle empty responses (e.g., 204 No Content)
    if (response.status === 204 || response.headers.get('content-length') === '0') {
      // Clear timeout on success (only if it was set)
      if (timeoutId !== null) {
        clearTimeout(timeoutId);
      }
      log(`GitHub API request successful (empty response): ${endpoint}`);
      return null;
    }

    // Parse JSON response
    const data = await response.json();
    
    // Clear timeout on success (only if it was set)
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
    
    log(`GitHub API request successful: ${endpoint}`);
    return data;
    
  } catch (error) {
    // Clear timeout to prevent memory leaks (only if it was set)
    if (timeoutId !== null) {
      clearTimeout(timeoutId);
    }
    
    // Check if error is timeout (AbortError)
    if (error.name === 'AbortError') {
      throw new Error(`GitHub API request timed out after ${GITHUB_REQUEST_TIMEOUT_MS/1000}s. Please check your network connection.`);
    }
    
    log(`GitHub API request error: ${error.message}`, 'error');
    throw error;
  }
}

/**
 * GitHub API Request Wrapper with Queue Integration
 * @param {string} endpoint - API endpoint
 * @param {Object} options - Request options
 * @param {number} priority - Request priority (QUEUE_PRIORITY_HIGH or QUEUE_PRIORITY_NORMAL)
 * @returns {Promise} Promise that resolves when request is processed
 */
async function makeGitHubRequest(endpoint, options = {}, priority = QUEUE_PRIORITY_NORMAL) {
  // Check if request should bypass queue
  const shouldBypass = endpoint === '/user' || options.bypassQueue === true;
  
  if (shouldBypass) {
    // Bypass queue for token validation and other special cases
    log(`Bypassing queue for request: ${endpoint}`);
    return await makeGitHubRequestInternal(endpoint, options);
  }
  
  // Route through queue for normal requests
  return await enqueueRequest(endpoint, options, priority);
}

/**
 * Check if API requests should be paused due to rate limiting
 * @returns {boolean} True if requests should be paused
 */
function isRateLimitPaused() {
  return rateLimitState.isPaused;
}

/**
 * Get current rate limit state
 * @returns {Object} Copy of rate limit state
 */
function getRateLimitState() {
  return { ...rateLimitState };
}

/**
 * Format rate limit reset time for display
 * @returns {string} Formatted time until reset
 */
function formatRateLimitResetTime() {
  if (!rateLimitState.reset) return 'Unknown';
  const resetDate = new Date(rateLimitState.reset * 1000);
  const now = new Date();
  const diffMs = resetDate - now;
  if (diffMs <= 0) return 'Now';
  const diffMins = Math.floor(diffMs / 60000);
  if (diffMins < 60) return `${diffMins}m`;
  const diffHours = Math.floor(diffMs / 3600000);
  return `${diffHours}h ${diffMins % 60}m`;
}

// ============================================================================
// REPOSITORY VALIDATION AND CREATION MODULE
// ============================================================================

// In-memory cache for repository validation
const repositoryValidationCache = new Map();
const VALIDATION_CACHE_TTL = 300000; // 5 minutes

// Rate limit state management
const rateLimitState = {
  limit: 5000,
  remaining: 5000,
  reset: null,
  lastUpdated: null,
  isPaused: false
};

const RATE_LIMIT_PAUSE_THRESHOLD = 100;

// ============================================================================
// REQUEST QUEUE MODULE
// ============================================================================

// Queue State and Configuration
const queueState = {
  queue: [], // Array of pending request objects
  isProcessing: false, // Boolean flag to prevent concurrent queue processing
  processingTimer: null, // Reference to setTimeout for automatic resume
  nextRequestId: 1 // Counter for unique request IDs
};

// Queue Configuration Constants
const QUEUE_PRIORITY_HIGH = 1; // For manual syncs
const QUEUE_PRIORITY_NORMAL = 2; // For auto syncs and batch operations
const QUEUE_REQUEST_DELAY = 500; // Milliseconds between requests to avoid bursts
const QUEUE_MAX_RETRIES = 3; // Maximum retry attempts for failed requests

// Batch Configuration Constants
const BATCH_SIZE_DEFAULT = 10; // Default maximum problems per batch operation
const BATCH_SIZE_MAX = 50; // Maximum allowed batch size to prevent overload
const BATCH_CHUNK_SIZE = 5; // Number of problems to process before yielding control
const BATCH_CHUNK_DELAY = 2000; // Milliseconds to wait between chunks (2 seconds)
const SERVICE_WORKER_KEEPALIVE_INTERVAL = 20000; // Ping interval to keep worker alive (20 seconds)
const MEMORY_CHECK_THRESHOLD_MB = 50; // Memory usage threshold for warnings

// Batch Operation State Object
const batchOperationState = {
  isRunning: false,
  isCancelled: false,
  currentBatchId: null,
  totalProblems: 0,
  processedCount: 0,
  successCount: 0,
  failedCount: 0,
  currentChunk: 0,
  totalChunks: 0,
  startTime: null,
  keepAliveTimer: null,
  memorySnapshots: []
};

// In-Memory Cache Index Mirror
const cacheIndexMirror = {
  index: null,
  lastUpdated: null,
  isStale: true
};

/**
 * Enqueue a GitHub API request with priority handling
 * @param {string} endpoint - API endpoint
 * @param {Object} options - Request options
 * @param {number} priority - Request priority (QUEUE_PRIORITY_HIGH or QUEUE_PRIORITY_NORMAL)
 * @returns {Promise} Promise that resolves when request is processed
 */
async function enqueueRequest(endpoint, options = {}, priority = QUEUE_PRIORITY_NORMAL) {
  return new Promise((resolve, reject) => {
    // Generate unique request ID
    const requestId = queueState.nextRequestId++;
    
    // Create request object
    const request = {
      id: requestId,
      endpoint,
      options,
      priority,
      resolve,
      reject,
      timestamp: Date.now(),
      retryCount: 0
    };
    
    // Insert into queue based on priority
    if (priority === QUEUE_PRIORITY_HIGH) {
      // HIGH priority items go to front
      queueState.queue.unshift(request);
    } else {
      // NORMAL priority items go to back
      queueState.queue.push(request);
    }
    
    // Log queue addition
    const priorityName = priority === QUEUE_PRIORITY_HIGH ? 'HIGH' : 'NORMAL';
    log(`Request queued: ${endpoint} (ID: ${requestId}, Priority: ${priorityName})`);
    
    // Broadcast queue status update
    broadcastToPopup({
      action: 'QUEUE_UPDATED',
      data: getQueueStatus()
    });
    
    // Trigger processing if not already processing
    if (!queueState.isProcessing) {
      processQueue();
    }
  });
}

/**
 * Process the request queue sequentially with rate limit respect
 */
async function processQueue() {
  // Check if already processing or queue is empty
  if (queueState.isProcessing || queueState.queue.length === 0) {
    return;
  }
  
  // Check if rate limit is paused
  if (isRateLimitPaused()) {
    log('Queue processing paused due to rate limit threshold');
    scheduleQueueResume();
    return;
  }
  
  // Set processing flag
  queueState.isProcessing = true;
  
  // Sort queue by priority (HIGH first), then by timestamp (FIFO within priority)
  queueState.queue.sort((a, b) => {
    if (a.priority !== b.priority) {
      return a.priority - b.priority; // Lower number = higher priority
    }
    return a.timestamp - b.timestamp; // Earlier timestamp first
  });
  
  // Dequeue first request
  const request = queueState.queue.shift();
  
  if (!request) {
    queueState.isProcessing = false;
    return;
  }
  
  log(`Processing request: ${request.endpoint} (ID: ${request.id})`);
  
  try {
    // Call original makeGitHubRequest (will be renamed to makeGitHubRequestInternal)
    const result = await makeGitHubRequestInternal(request.endpoint, request.options);
    
    // Resolve the request's Promise
    request.resolve(result);
    
    log(`Request completed successfully: ${request.endpoint} (ID: ${request.id})`);
    
  } catch (error) {
    // Check retry count
    if (request.retryCount < QUEUE_MAX_RETRIES) {
      // Increment retry count and re-enqueue with exponential backoff
      request.retryCount++;
      const backoffDelay = Math.pow(2, request.retryCount) * 1000; // 2s, 4s, 8s
      
      log(`Request failed, retrying in ${backoffDelay}ms: ${request.endpoint} (ID: ${request.id}, Attempt: ${request.retryCount})`);
      
      setTimeout(() => {
        queueState.queue.unshift(request); // Re-add to front to maintain priority
        processQueue();
      }, backoffDelay);
      
    } else {
      // Max retries exceeded, reject Promise
      log(`Request failed after ${QUEUE_MAX_RETRIES} retries: ${request.endpoint} (ID: ${request.id})`, 'error');
      request.reject(error);
    }
  }
  
  // Broadcast queue status update
  broadcastToPopup({
    action: 'QUEUE_UPDATED',
    data: getQueueStatus()
  });
  
  // Wait before processing next request
  setTimeout(() => {
    queueState.isProcessing = false;
    
    // Process next request if queue not empty
    if (queueState.queue.length > 0) {
      processQueue();
    }
  }, QUEUE_REQUEST_DELAY);
}

/**
 * Schedule automatic queue resume after rate limit reset
 */
function scheduleQueueResume() {
  // Clear any existing timer
  if (queueState.processingTimer) {
    clearTimeout(queueState.processingTimer);
    queueState.processingTimer = null;
  }
  
  // Calculate delay until rate limit reset
  const delay = (rateLimitState.reset * 1000) - Date.now();
  
  if (delay <= 0) {
    // Reset time has passed, resume immediately
    log('Rate limit reset time has passed, resuming queue processing');
    processQueue();
    return;
  }
  
  // Schedule resume
  const resumeTime = new Date(rateLimitState.reset * 1000).toLocaleTimeString();
  log(`Queue processing scheduled to resume at ${resumeTime} (in ${Math.ceil(delay / 1000)}s)`);
  
  queueState.processingTimer = setTimeout(() => {
    log('Rate limit reset time reached, resuming queue processing');
    queueState.processingTimer = null;
    processQueue();
  }, delay);
  
  // Broadcast queue paused status
  broadcastToPopup({
    action: 'QUEUE_PAUSED',
    data: {
      resumeTime: rateLimitState.reset,
      delaySeconds: Math.ceil(delay / 1000)
    }
  });
}

/**
 * Get current queue status for UI display
 * @returns {Object} Queue status object
 */
function getQueueStatus() {
  const highPriorityCount = queueState.queue.filter(req => req.priority === QUEUE_PRIORITY_HIGH).length;
  const normalPriorityCount = queueState.queue.filter(req => req.priority === QUEUE_PRIORITY_NORMAL).length;
  
  return {
    totalPending: queueState.queue.length,
    highPriorityCount,
    normalPriorityCount,
    isPaused: isRateLimitPaused(),
    isProcessing: queueState.isProcessing,
    nextResumeTime: rateLimitState.reset
  };
}

/**
 * Clear all pending requests from queue
 */
function clearQueue() {
  // Reject all pending requests
  queueState.queue.forEach(request => {
    request.reject(new Error('Queue cleared'));
  });
  
  // Empty the queue
  queueState.queue = [];
  
  // Clear processing timer
  if (queueState.processingTimer) {
    clearTimeout(queueState.processingTimer);
    queueState.processingTimer = null;
  }
  
  // Reset processing flag
  queueState.isProcessing = false;
  
  log('Queue cleared - all pending requests rejected');
  
  // Broadcast queue cleared status
  broadcastToPopup({
    action: 'QUEUE_UPDATED',
    data: getQueueStatus()
  });
}

/**
 * Validate repository existence and write permissions
 * @param {Object} config - Configuration containing githubToken and repoName
 * @returns {Promise<Object>} Validation result object
 */
async function validateRepository(config, priority = QUEUE_PRIORITY_NORMAL) {
  const { githubToken, repoName } = config;
  
  if (!repoName || !githubToken) {
    throw new Error('GitHub token and repository name are required');
  }
  
  // Validate repository name format
  const repoNameRegex = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;
  if (!repoNameRegex.test(repoName)) {
    throw new Error('Invalid repository name format. Use "username/repository" format');
  }
  
  // Check cache first
  const cacheKey = `${repoName}:${githubToken.substring(0, 8)}`;
  const cached = repositoryValidationCache.get(cacheKey);
  if (cached && (Date.now() - cached.timestamp) < VALIDATION_CACHE_TTL) {
    log(`Using cached validation result for ${repoName}`);
    return cached.result;
  }
  
  log(`Validating repository: ${repoName}`);
  
  try {
    // Broadcast repository existence check
    await broadcastToPopup({
      action: 'SYNC_PROGRESS',
      data: { step: 'Checking repository existence...', repoName }
    });
    
    // Call GitHub API to check repository
    const response = await makeGitHubRequest(`/repos/${repoName}`, {}, priority);
    
    // Broadcast permission verification
    await broadcastToPopup({
      action: 'SYNC_PROGRESS',
      data: { step: 'Verifying write permissions...', repoName }
    });
    
    // Repository exists, check permissions
    const writable = response.permissions?.push === true;
    const defaultBranch = response.default_branch || 'main';
    
    const result = {
      exists: true,
      writable,
      defaultBranch,
      needsCreation: false,
      error: writable ? null : 'Insufficient permissions',
      repoData: response
    };
    
    // Broadcast validation complete
    await broadcastToPopup({
      action: 'SYNC_PROGRESS',
      data: { step: 'Repository validation complete', repoName }
    });
    
    log(`Repository validation result: exists=${result.exists}, writable=${result.writable}, branch=${result.defaultBranch}`);
    
    // Cache successful validation
    repositoryValidationCache.set(cacheKey, {
      result,
      timestamp: Date.now()
    });
    
    return result;
    
  } catch (error) {
    if (error.message.includes('Resource not found')) {
      // Repository doesn't exist
      const result = {
        exists: false,
        writable: false,
        defaultBranch: 'main',
        needsCreation: true,
        error: null,
        repoData: null
      };
      
      log(`Repository ${repoName} not found, needs creation`);
      
      // Cache the result
      repositoryValidationCache.set(cacheKey, {
        result,
        timestamp: Date.now()
      });
      
      return result;
      
    } else if (error.message.includes('Access forbidden')) {
      // Access forbidden
      const result = {
        exists: true, // Assume it exists but we can't access it
        writable: false,
        defaultBranch: 'main',
        needsCreation: false,
        error: 'Access forbidden',
        repoData: null
      };
      
      log(`Access forbidden for repository ${repoName}`);
      return result;
      
    } else if (error.message.includes('Authentication failed')) {
      // Authentication failed
      const result = {
        exists: false,
        writable: false,
        defaultBranch: 'main',
        needsCreation: false,
        error: 'Authentication failed',
        repoData: null
      };
      
      log(`Authentication failed for repository ${repoName}`);
      return result;
      
    } else {
      // Network or other error
      log(`Repository validation error for ${repoName}: ${error.message}`, 'error');
      throw error;
    }
  }
}

/**
 * Create a new GitHub repository
 * @param {string} repoName - Repository name in format "owner/repo"
 * @param {Object} config - Configuration containing githubToken
 * @returns {Promise<Object>} Creation result object
 */
async function createRepository(repoName, config) {
  const { githubToken } = config;
  
  if (!repoName || !githubToken) {
    throw new Error('Repository name and GitHub token are required');
  }
  
  const [owner, repo] = repoName.split('/');
  if (!owner || !repo) {
    throw new Error('Invalid repository name format');
  }
  
  log(`Attempting to create repository: ${repoName}`);
  
  try {
    // Broadcast repository creation start
    await broadcastToPopup({
      action: 'SYNC_PROGRESS',
      data: { step: 'Creating repository on GitHub...', repoName }
    });
    
    // Get authenticated user to determine if creating in personal account or org
    const userResponse = await makeGitHubRequest('/user', {
      method: 'GET'
    }, QUEUE_PRIORITY_HIGH);
    const isPersonalRepo = userResponse.login === owner;
    
    const createPayload = {
      name: repo,
      description: 'LeetCode solutions synced by CodeSync',
      private: false,
      auto_init: true,
      default_branch: 'main'
    };
    
    let endpoint;
    if (isPersonalRepo) {
      endpoint = '/user/repos';
    } else {
      endpoint = `/orgs/${owner}/repos`;
    }
    
    const response = await makeGitHubRequest(endpoint, {
      method: 'POST',
      body: JSON.stringify(createPayload)
    }, QUEUE_PRIORITY_HIGH);
    
    // Broadcast repository creation success
    await broadcastToPopup({
      action: 'SYNC_PROGRESS',
      data: { step: 'Repository created successfully', repoName }
    });
    
    log(`Repository created successfully: ${repoName}`);
    
    // Clear validation cache for this repo
    const cacheKey = `${repoName}:${githubToken.substring(0, 8)}`;
    repositoryValidationCache.delete(cacheKey);
    
    return {
      success: true,
      repoData: response,
      error: null
    };
    
  } catch (error) {
    log(`Repository creation failed: ${error.message}`, 'error');
    
    let errorMessage = error.message;
    if (error.message.includes('422')) {
      errorMessage = 'Repository name already exists or validation failed';
    } else if (error.message.includes('403')) {
      errorMessage = 'Insufficient permissions (need "repo" or "public_repo" scope)';
    } else if (error.message.includes('404')) {
      errorMessage = 'Organization not found or insufficient permissions';
    }
    
    return {
      success: false,
      repoData: null,
      error: errorMessage
    };
  }
}

/**
 * Request user confirmation for repository creation
 * @param {string} repoName - Repository name to create
 * @returns {Promise<boolean>} User confirmation result
 */
async function requestRepositoryCreationConfirmation(repoName) {
  return new Promise((resolve) => {
    // Create notification for user confirmation
    const notificationId = `create-repo-${Date.now()}`;
    
    chrome.notifications.create(notificationId, {
      type: 'basic',
      iconUrl: chrome.runtime.getURL('assets/icon-128.png'),
      title: 'Create GitHub Repository?',
      message: `Repository '${repoName}' doesn't exist. Click to create it automatically.`,
      priority: 2
    });
    
    // Set timeout for user response
    const timeout = setTimeout(() => {
      chrome.notifications.clear(notificationId);
      resolve(false);
    }, 30000); // 30 second timeout
    
    // Listen for notification click
    const clickListener = (clickedNotificationId) => {
      if (clickedNotificationId === notificationId) {
        clearTimeout(timeout);
        chrome.notifications.clear(notificationId);
        chrome.notifications.onClicked.removeListener(clickListener);
        resolve(true);
      }
    };
    
    chrome.notifications.onClicked.addListener(clickListener);
  });
}

/**
 * Get repository default branch
 * @param {string} repoName - Repository name
 * @param {Object} config - Configuration containing githubToken
 * @returns {Promise<string>} Default branch name
 */
async function getRepositoryDefaultBranch(repoName, config) {
  try {
    const response = await makeGitHubRequest(`/repos/${repoName}`, {
      method: 'GET'
    }, QUEUE_PRIORITY_NORMAL);
    return response.default_branch || 'main';
  } catch (error) {
    log(`Failed to get default branch for ${repoName}, defaulting to 'main'`, 'warn');
    return 'main';
  }
}

// ============================================================================
// BATCH CONFIGURATION MANAGEMENT
// ============================================================================

// Cached batch configuration
let cachedBatchConfig = null;
let batchConfigCacheTime = null;
const BATCH_CONFIG_CACHE_DURATION = 5 * 60 * 1000; // 5 minutes

/**
 * Get batch configuration from storage with caching
 * @returns {Promise<Object>} Batch configuration object
 */
async function getBatchConfig() {
  try {
    // Check if cached config is still valid
    if (cachedBatchConfig && batchConfigCacheTime && 
        (Date.now() - batchConfigCacheTime) < BATCH_CONFIG_CACHE_DURATION) {
      return cachedBatchConfig;
    }

    // Fetch from storage
    const result = await chrome.storage.sync.get(['batchConfig']);
    const config = result.batchConfig || {};

    // Apply defaults for missing values
    const batchConfig = {
      batchSize: config.batchSize || BATCH_SIZE_DEFAULT,
      chunkSize: config.chunkSize || BATCH_CHUNK_SIZE,
      enableChunking: config.enableChunking !== undefined ? config.enableChunking : true,
      enableMemoryMonitoring: config.enableMemoryMonitoring !== undefined ? config.enableMemoryMonitoring : true
    };

    // Cache the result
    cachedBatchConfig = batchConfig;
    batchConfigCacheTime = Date.now();

    log(`Batch config loaded: ${JSON.stringify(batchConfig)}`, 'info');
    return batchConfig;
  } catch (error) {
    log(`Error loading batch config: ${error.message}`, 'error');
    // Return defaults on error
    return {
      batchSize: BATCH_SIZE_DEFAULT,
      chunkSize: BATCH_CHUNK_SIZE,
      enableChunking: true,
      enableMemoryMonitoring: true
    };
  }
}

/**
 * Set batch configuration in storage
 * @param {Object} config - Batch configuration object
 * @returns {Promise<boolean>} Success status
 */
async function setBatchConfig(config) {
  try {
    // Validate batch size
    if (!config.batchSize || config.batchSize < 1 || config.batchSize > BATCH_SIZE_MAX) {
      throw new Error(`Batch size must be between 1 and ${BATCH_SIZE_MAX}`);
    }

    // Validate chunk size
    if (!config.chunkSize || config.chunkSize < 1 || config.chunkSize > config.batchSize) {
      throw new Error(`Chunk size must be between 1 and ${config.batchSize}`);
    }

    // Save to storage
    await chrome.storage.sync.set({ batchConfig: config });

    // Invalidate cache
    cachedBatchConfig = null;
    batchConfigCacheTime = null;

    log(`Batch config saved: ${JSON.stringify(config)}`, 'info');

    // Broadcast config update
    await broadcastToPopup({
      action: 'BATCH_CONFIG_UPDATED',
      data: config
    });

    return true;
  } catch (error) {
    log(`Error saving batch config: ${error.message}`, 'error');
    throw error;
  }
}

/**
 * Reset batch operation state to initial values
 */
function resetBatchOperationState() {
  // Clear keep-alive timer if exists
  if (batchOperationState.keepAliveTimer) {
    clearInterval(batchOperationState.keepAliveTimer);
  }

  // Reset all state fields
  Object.assign(batchOperationState, {
    isRunning: false,
    isCancelled: false,
    currentBatchId: null,
    totalProblems: 0,
    processedCount: 0,
    successCount: 0,
    failedCount: 0,
    currentChunk: 0,
    totalChunks: 0,
    startTime: null,
    keepAliveTimer: null,
    memorySnapshots: []
  });

  log('Batch operation state reset', 'info');
}

// ============================================================================
// SERVICE WORKER KEEP-ALIVE MECHANISM
// ============================================================================

/**
 * Start service worker keep-alive to prevent termination during long batch operations
 */
function startServiceWorkerKeepAlive() {
  if (batchOperationState.keepAliveTimer) {
    clearInterval(batchOperationState.keepAliveTimer);
  }

  batchOperationState.keepAliveTimer = setInterval(() => {
    log('Service worker keep-alive heartbeat', 'debug');
  }, SERVICE_WORKER_KEEPALIVE_INTERVAL);

  log('Service worker keep-alive started', 'info');
}

/**
 * Stop service worker keep-alive
 */
function stopServiceWorkerKeepAlive() {
  if (batchOperationState.keepAliveTimer) {
    clearInterval(batchOperationState.keepAliveTimer);
    batchOperationState.keepAliveTimer = null;
    log('Service worker keep-alive stopped', 'info');
  }
}

// ============================================================================
// MEMORY MONITORING FUNCTIONS
// ============================================================================

/**
 * Capture current memory snapshot if performance.memory API is available
 * @returns {Object|null} Memory snapshot or null if API unavailable
 */
function captureMemorySnapshot() {
  try {
    if (typeof performance !== 'undefined' && performance.memory) {
      const memory = performance.memory;
      return {
        timestamp: Date.now(),
        usedJSHeapSize: memory.usedJSHeapSize,
        totalJSHeapSize: memory.totalJSHeapSize,
        jsHeapSizeLimit: memory.jsHeapSizeLimit,
        usedMB: Math.round(memory.usedJSHeapSize / 1024 / 1024),
        totalMB: Math.round(memory.totalJSHeapSize / 1024 / 1024),
        usagePercentage: Math.round((memory.usedJSHeapSize / memory.jsHeapSizeLimit) * 100)
      };
    }
    return null;
  } catch (error) {
    log(`Error capturing memory snapshot: ${error.message}`, 'warn');
    return null;
  }
}

/**
 * Check current memory usage and log warnings if threshold exceeded
 * @returns {Object|null} Current memory usage info
 */
function checkMemoryUsage() {
  const snapshot = captureMemorySnapshot();
  if (!snapshot) return null;

  // Check if usage exceeds threshold
  if (snapshot.usedMB > MEMORY_CHECK_THRESHOLD_MB) {
    log(`High memory usage detected: ${snapshot.usedMB} MB (${snapshot.usagePercentage}%)`, 'warn');
    
    // Broadcast memory warning
    broadcastToPopup({
      action: 'MEMORY_WARNING',
      data: {
        currentUsage: snapshot.usedMB,
        threshold: MEMORY_CHECK_THRESHOLD_MB,
        percentage: snapshot.usagePercentage
      }
    });
  }

  // Add to snapshots array (keep only last 10)
  batchOperationState.memorySnapshots.push(snapshot);
  if (batchOperationState.memorySnapshots.length > 10) {
    batchOperationState.memorySnapshots.shift();
  }

  return snapshot;
}

/**
 * Calculate memory statistics from snapshots
 * @returns {Object} Memory statistics
 */
function getMemoryStats() {
  const snapshots = batchOperationState.memorySnapshots;
  if (snapshots.length === 0) return null;

  const usages = snapshots.map(s => s.usedMB);
  const min = Math.min(...usages);
  const max = Math.max(...usages);
  const avg = Math.round(usages.reduce((a, b) => a + b, 0) / usages.length);
  
  const growth = snapshots.length > 1 ? 
    snapshots[snapshots.length - 1].usedMB - snapshots[0].usedMB : 0;

  return {
    current: snapshots[snapshots.length - 1].usedMB,
    average: avg,
    minimum: min,
    maximum: max,
    growth: growth,
    snapshots: snapshots.length
  };
}

// ============================================================================
// BATCH CANCELLATION SUPPORT
// ============================================================================

/**
 * Cancel the current batch operation
 * @returns {Object} Current batch state
 */
function cancelBatchOperation() {
  batchOperationState.isCancelled = true;
  log(`Batch operation cancellation requested (ID: ${batchOperationState.currentBatchId})`, 'info');
  
  // Broadcast cancellation event
  broadcastToPopup({
    action: 'BATCH_CANCELLED',
    data: {
      batchId: batchOperationState.currentBatchId,
      processedCount: batchOperationState.processedCount,
      totalProblems: batchOperationState.totalProblems,
      successCount: batchOperationState.successCount,
      failedCount: batchOperationState.failedCount
    }
  });
  
  return { ...batchOperationState };
}

/**
 * Check if batch operation has been cancelled and throw error if so
 * @throws {Error} If batch operation is cancelled
 */
function checkBatchCancellation() {
  if (batchOperationState.isCancelled) {
    throw new Error('Batch operation cancelled by user');
  }
}

// ============================================================================
// BROADCAST FUNCTIONALITY
// ============================================================================

/**
 * Broadcast sync status updates to popup and other extension contexts
 * @param {Object} message - Message to broadcast
 */
async function broadcastToPopup(message) {
  try {
    log(`Broadcasting to popup: ${message.action}`, 'info');
    
    const broadcastMessage = {
      type: 'SYNC_UPDATE',
      ...message
    };
    
    chrome.runtime.sendMessage(broadcastMessage, (response) => {
      // Ignore errors if popup is not open
      if (chrome.runtime.lastError) {
        log(`Broadcast failed (popup may be closed): ${chrome.runtime.lastError.message}`, 'info');
      }
    });
  } catch (error) {
    log(`Error broadcasting to popup: ${error.message}`, 'warn');
  }
}

// ============================================================================
// CHROME NOTIFICATIONS MODULE
// ============================================================================

/**
 * Show Chrome notification for sync success/failure
 * @param {Object} options - Notification options
 * @param {string} options.type - 'success' or 'error'
 * @param {string} options.problemTitle - Problem title
 * @param {string} options.problemSlug - Problem slug
 * @param {string} options.language - Programming language
 * @param {string} options.difficulty - Problem difficulty
 * @param {string} options.githubUrl - GitHub URL (for success notifications)
 * @param {string} options.error - Error message (for error notifications)
 */
async function showNotification(options) {
  try {
    const { type, problemTitle, problemSlug, language, difficulty, githubUrl, error } = options;
    
    let title, message, iconUrl;
    
    if (type === 'success') {
      title = '✅ Auto-Sync Successful';
      message = `${problemTitle || problemSlug} (${difficulty || 'Unknown'}) in ${language} synced to GitHub`;
      iconUrl = 'assets/icon-128.png';
    } else {
      title = '❌ Auto-Sync Failed';
      message = `Failed to sync ${problemTitle || problemSlug}: ${error || 'Unknown error'}`;
      iconUrl = 'assets/icon-128.png';
    }
    
    const notificationOptions = {
      type: 'basic',
      iconUrl: iconUrl,
      title: title,
      message: message,
      priority: type === 'error' ? 2 : 1
    };
    
    // Create notification
    const notificationId = await new Promise((resolve, reject) => {
      chrome.notifications.create('', notificationOptions, (notificationId) => {
        if (chrome.runtime.lastError) {
          log(`Failed to create notification: ${chrome.runtime.lastError.message}`, 'error');
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          log(`Notification created with ID: ${notificationId}`);
          resolve(notificationId);
        }
      });
    });
    
    // Add click handler for success notifications with GitHub URL
    if (type === 'success' && githubUrl) {
      chrome.notifications.onClicked.addListener((clickedNotificationId) => {
        if (clickedNotificationId === notificationId) {
          chrome.tabs.create({ url: githubUrl });
          chrome.notifications.clear(notificationId);
        }
      });
    }
    
    // Auto-clear notification after 10 seconds
    setTimeout(() => {
      chrome.notifications.clear(notificationId);
    }, 10000);
    
    return notificationId;
    
  } catch (error) {
    log(`Error showing notification: ${error.message}`, 'error');
    throw error;
  }
}

/**
 * Get auto-sync preference from Chrome storage
 * @returns {Promise<boolean>} Auto-sync enabled state
 */
async function getAutoSyncPreference() {
  try {
    return new Promise((resolve, reject) => {
      chrome.storage.sync.get(['autoSyncEnabled'], (result) => {
        if (chrome.runtime.lastError) {
          log(`Failed to retrieve auto-sync preference: ${chrome.runtime.lastError.message}`, 'error');
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          const autoSyncEnabled = result.autoSyncEnabled || false; // Default to false
          log(`Auto-sync preference retrieved: ${autoSyncEnabled}`);
          resolve(autoSyncEnabled);
        }
      });
    });
  } catch (error) {
    log(`Error getting auto-sync preference: ${error.message}`, 'error');
    return false; // Default to false on error
  }
}

// ============================================================================
// COMPREHENSIVE CACHING MODULE
// ============================================================================

/**
 * Generate standardized cache key for problem-language combinations
 * @param {string} problemSlug - Problem identifier from LeetCode
 * @param {string} language - Programming language used
 * @returns {string} Standardized cache key
 */
function generateCacheKey(problemSlug, language) {
  if (!problemSlug || !language) {
    throw new Error('Both problemSlug and language are required for cache key generation');
  }
  
  // Normalize inputs
  const normalizedSlug = problemSlug.toLowerCase().trim();
  const normalizedLanguage = language.toLowerCase().trim();
  
  return `cache:${normalizedSlug}-${normalizedLanguage}`;
}

/**
 * Check storage quota and warn if approaching limits
 * @returns {Promise<Object>} Quota information
 */
async function checkStorageQuota() {
  try {
    return new Promise((resolve) => {
      chrome.storage.local.getBytesInUse(null, (bytesInUse) => {
        if (chrome.runtime.lastError) {
          log(`Failed to check storage quota: ${chrome.runtime.lastError.message}`, 'warn');
          resolve({ bytesInUse: 0, quotaExceeded: false });
          return;
        }
        
        // Chrome storage.local quota is typically 10MB (10,485,760 bytes)
        const quotaLimit = 10485760;
        const usagePercentage = (bytesInUse / quotaLimit) * 100;
        
        if (usagePercentage > 80) {
          log(`Storage quota warning: ${usagePercentage.toFixed(1)}% used (${bytesInUse} bytes)`, 'warn');
        }
        
        resolve({
          bytesInUse,
          quotaLimit,
          usagePercentage,
          quotaExceeded: usagePercentage > 95
        });
      });
    });
  } catch (error) {
    log(`Error checking storage quota: ${error.message}`, 'error');
    return { bytesInUse: 0, quotaExceeded: false };
  }
}

/**
 * Get cache index from storage
 * @returns {Promise<Object>} Cache index object
 */
async function getCacheIndex() {
  try {
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(['cacheIndex'], (result) => {
        if (chrome.runtime.lastError) {
          log(`Failed to retrieve cache index: ${chrome.runtime.lastError.message}`, 'error');
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          const index = result.cacheIndex || {};
          log(`Cache index retrieved with ${Object.keys(index).length} entries`);
          resolve(index);
        }
      });
    });
  } catch (error) {
    log(`Error getting cache index: ${error.message}`, 'error');
    throw error;
  }
}

/**
 * Update cache index with new or modified entry
 * @param {string} cacheKey - Cache key to update
 * @param {Object} metadata - Lightweight metadata for index
 */
async function updateCacheIndex(cacheKey, metadata) {
  try {
    const index = await getCacheIndex();
    
    index[cacheKey] = {
      problemSlug: metadata.problemSlug,
      language: metadata.language,
      syncStatus: metadata.syncStatus,
      syncedAt: metadata.syncedAt,
      cachedAt: metadata.cachedAt,
      lastUpdated: metadata.lastUpdated,
      difficulty: metadata.difficulty,
      problemTitle: metadata.problemTitle
    };
    
    return new Promise((resolve, reject) => {
      chrome.storage.local.set({ cacheIndex: index }, () => {
        if (chrome.runtime.lastError) {
          log(`Failed to update cache index: ${chrome.runtime.lastError.message}`, 'error');
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          log(`Cache index updated for key: ${cacheKey}`);
          invalidateCacheIndexMirror();
          resolve();
        }
      });
    });
  } catch (error) {
    log(`Error updating cache index: ${error.message}`, 'error');
    throw error;
  }
}

/**
 * Remove entry from cache index
 * @param {string} cacheKey - Cache key to remove
 */
async function removeCacheIndexEntry(cacheKey) {
  try {
    const index = await getCacheIndex();
    
    if (index[cacheKey]) {
      delete index[cacheKey];
      
      return new Promise((resolve, reject) => {
        chrome.storage.local.set({ cacheIndex: index }, () => {
          if (chrome.runtime.lastError) {
            log(`Failed to remove cache index entry: ${chrome.runtime.lastError.message}`, 'error');
            reject(new Error(chrome.runtime.lastError.message));
          } else {
            log(`Cache index entry removed: ${cacheKey}`);
            invalidateCacheIndexMirror();
            resolve();
          }
        });
      });
    }
  } catch (error) {
    log(`Error removing cache index entry: ${error.message}`, 'error');
    throw error;
  }
}

// ============================================================================
// CACHE INDEX OPTIMIZATION WITH IN-MEMORY MIRROR
// ============================================================================

/**
 * Refresh the in-memory cache index mirror from storage
 * @returns {Promise<void>}
 */
async function refreshCacheIndexMirror() {
  try {
    const index = await getCacheIndex();
    cacheIndexMirror.index = index;
    cacheIndexMirror.lastUpdated = Date.now();
    cacheIndexMirror.isStale = false;
    
    const entryCount = Object.keys(index).length;
    log(`Cache index mirror refreshed with ${entryCount} entries`, 'info');
  } catch (error) {
    log(`Error refreshing cache index mirror: ${error.message}`, 'error');
    cacheIndexMirror.isStale = true;
  }
}

/**
 * Get cache index mirror with automatic refresh if stale
 * @returns {Promise<Object>} Cache index mirror
 */
async function getCacheIndexMirror() {
  const MIRROR_STALE_THRESHOLD = 30 * 1000; // 30 seconds
  
  // Check if mirror is stale or null
  if (cacheIndexMirror.isStale || 
      !cacheIndexMirror.index || 
      !cacheIndexMirror.lastUpdated ||
      (Date.now() - cacheIndexMirror.lastUpdated) > MIRROR_STALE_THRESHOLD) {
    
    await refreshCacheIndexMirror();
  }
  
  return cacheIndexMirror.index || {};
}

/**
 * Invalidate the cache index mirror to force refresh on next access
 */
function invalidateCacheIndexMirror() {
  cacheIndexMirror.isStale = true;
  log('Cache index mirror invalidated', 'debug');
}

/**
 * Fast cache lookup using in-memory mirror
 * @param {string} problemSlug - Problem identifier
 * @param {string} language - Programming language
 * @returns {Promise<boolean>} True if problem is already synced
 */
async function checkIfSyncedFast(problemSlug, language) {
  try {
    const cacheKey = generateCacheKey(problemSlug, language);
    const mirror = await getCacheIndexMirror();
    
    const entry = mirror[cacheKey];
    return entry && entry.syncStatus === 'synced';
  } catch (error) {
    log(`Error in fast sync check: ${error.message}`, 'warn');
    return false; // Default to not synced on error
  }
}

/**
 * Get cache entry for a specific problem-language combination
 * @param {string} problemSlug - Problem identifier
 * @param {string} language - Programming language
 * @returns {Promise<Object|null>} Cache entry or null if not found
 */
async function getCacheEntry(problemSlug, language) {
  try {
    const cacheKey = generateCacheKey(problemSlug, language);
    
    return new Promise((resolve, reject) => {
      chrome.storage.local.get([cacheKey], (result) => {
        if (chrome.runtime.lastError) {
          log(`Failed to retrieve cache entry: ${chrome.runtime.lastError.message}`, 'error');
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          const entry = result[cacheKey] || null;
          if (entry) {
            log(`Cache entry found for ${problemSlug}-${language}`);
          } else {
            log(`Cache entry not found for ${problemSlug}-${language}`, 'info');
          }
          resolve(entry);
        }
      });
    });
  } catch (error) {
    log(`Error getting cache entry: ${error.message}`, 'error');
    throw error;
  }
}

/**
 * Set cache entry for submission data
 * @param {Object} submissionData - Complete submission data from content script
 * @returns {Promise<Object>} Created cache entry
 */
async function setCacheEntry(submissionData) {
  try {
    // Extract required data - prioritize slug over number for cache key
    const problemSlug = submissionData.submission?.problemMetadata?.slug || 
                       submissionData.submission?.problemMetadata?.number;
    const language = submissionData.submission?.language;
    
    if (!problemSlug || !language) {
      throw new Error('Missing problemSlug or language in submission data');
    }
    
    // Check storage quota before adding
    const quota = await checkStorageQuota();
    if (quota.quotaExceeded) {
      throw new Error('Storage quota exceeded, cannot cache new entries');
    }
    
    const cacheKey = generateCacheKey(problemSlug, language);
    const now = new Date().toISOString();
    
    // Create comprehensive cache entry
    const cacheEntry = {
      cacheKey,
      problemSlug,
      problemNumber: submissionData.submission?.problemMetadata?.number,
      problemTitle: submissionData.submission?.problemMetadata?.title,
      difficulty: submissionData.submission?.problemMetadata?.difficulty,
      language,
      languageExtension: submissionData.submission?.languageExtension || submissionData.code?.extension,
      code: submissionData.code?.code,
      submissionMetadata: {
        submissionId: submissionData.submission?.submissionId,
        status: submissionData.submission?.status,
        runtime: submissionData.submission?.runtime,
        runtimePercentile: submissionData.submission?.runtimePercentile,
        memory: submissionData.submission?.memory,
        memoryPercentile: submissionData.submission?.memoryPercentile,
        testCasesPassed: submissionData.submission?.testCasesPassed,
        totalTestCases: submissionData.submission?.totalTestCases,
        codeLength: submissionData.submission?.codeLength,
        languageConfidence: submissionData.submission?.languageConfidence,
        languageDetectionSource: submissionData.submission?.languageDetectionSource
      },
      problemMetadata: submissionData.submission?.problemMetadata,
      syncStatus: 'pending',
      syncedAt: null,
      cachedAt: now,
      lastUpdated: now,
      githubUrl: null,
      syncAttempts: 0,
      lastError: null,
      url: submissionData.url,
      timestamp: submissionData.timestamp
    };
    
    // Store cache entry
    return new Promise((resolve, reject) => {
      chrome.storage.local.set({ [cacheKey]: cacheEntry }, async () => {
        if (chrome.runtime.lastError) {
          log(`Failed to set cache entry: ${chrome.runtime.lastError.message}`, 'error');
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          try {
            // Update cache index
            await updateCacheIndex(cacheKey, cacheEntry);
            log(`Cache entry created for ${problemSlug}-${language}`);
            resolve(cacheEntry);
          } catch (indexError) {
            log(`Cache entry created but index update failed: ${indexError.message}`, 'warn');
            resolve(cacheEntry);
          }
        }
      });
    });
  } catch (error) {
    log(`Error setting cache entry: ${error.message}`, 'error');
    throw error;
  }
}

/**
 * Check if a problem-language combination is already synced
 * @param {string} problemSlug - Problem identifier
 * @param {string} language - Programming language
 * @returns {Promise<boolean>} True if synced, false otherwise
 */
async function checkIfSynced(problemSlug, language) {
  try {
    const entry = await getCacheEntry(problemSlug, language);
    const isSynced = entry && entry.syncStatus === 'synced';
    log(`Sync check for ${problemSlug}-${language}: ${isSynced ? 'synced' : 'not synced'}`);
    return isSynced;
  } catch (error) {
    log(`Error checking sync status: ${error.message}`, 'error');
    return false;
  }
}

/**
 * Update existing cache entry with new data
 * @param {string} problemSlug - Problem identifier
 * @param {string} language - Programming language
 * @param {Object} updates - Updates to apply to the cache entry
 * @returns {Promise<Object>} Updated cache entry
 */
async function updateCacheEntry(problemSlug, language, updates) {
  try {
    const existingEntry = await getCacheEntryWithFallback(problemSlug, language);
    if (!existingEntry) {
      throw new Error(`Cache entry not found for ${problemSlug}-${language}`);
    }
    
    const cacheKey = generateCacheKey(problemSlug, language);
    const now = new Date().toISOString();
    
    // Merge updates with existing data
    const updatedEntry = {
      ...existingEntry,
      ...updates,
      lastUpdated: now
    };
    
    // Set syncedAt timestamp if status changes to synced
    if (updates.syncStatus === 'synced' && existingEntry.syncStatus !== 'synced') {
      updatedEntry.syncedAt = now;
    }
    
    // Store updated entry
    return new Promise((resolve, reject) => {
      chrome.storage.local.set({ [cacheKey]: updatedEntry }, async () => {
        if (chrome.runtime.lastError) {
          log(`Failed to update cache entry: ${chrome.runtime.lastError.message}`, 'error');
          reject(new Error(chrome.runtime.lastError.message));
        } else {
          try {
            // Update cache index
            await updateCacheIndex(cacheKey, updatedEntry);
            log(`Cache entry updated for ${problemSlug}-${language}`);
            resolve(updatedEntry);
          } catch (indexError) {
            log(`Cache entry updated but index update failed: ${indexError.message}`, 'warn');
            resolve(updatedEntry);
          }
        }
      });
    });
  } catch (error) {
    log(`Error updating cache entry: ${error.message}`, 'error');
    throw error;
  }
}

/**
 * Get all cached problems from index
 * @returns {Promise<Array>} Array of cached problem metadata
 */
async function getAllCachedProblems() {
  try {
    const index = await getCacheIndex();
    const cachedProblems = Object.values(index);
    
    // Sort by syncedAt timestamp (most recent first), then by cachedAt
    cachedProblems.sort((a, b) => {
      const aTime = a.syncedAt || a.cachedAt;
      const bTime = b.syncedAt || b.cachedAt;
      return new Date(bTime) - new Date(aTime);
    });
    
    log(`Retrieved ${cachedProblems.length} cached problems`);
    return cachedProblems;
  } catch (error) {
    log(`Error getting all cached problems: ${error.message}`, 'error');
    throw error;
  }
}

/**
 * Get cache statistics
 * @returns {Promise<Object>} Cache statistics
 */
async function getCacheStats() {
  try {
    const index = await getCacheIndex();
    const quota = await checkStorageQuota();
    const entries = Object.values(index);
    
    // Calculate statistics
    const stats = {
      totalProblems: entries.length,
      byStatus: {
        pending: entries.filter(e => e.syncStatus === 'pending').length,
        synced: entries.filter(e => e.syncStatus === 'synced').length,
        failed: entries.filter(e => e.syncStatus === 'failed').length
      },
      byLanguage: {},
      byDifficulty: {},
      storage: quota,
      lastUpdated: new Date().toISOString()
    };
    
    // Count by language
    entries.forEach(entry => {
      const lang = entry.language || 'unknown';
      stats.byLanguage[lang] = (stats.byLanguage[lang] || 0) + 1;
    });
    
    // Count by difficulty
    entries.forEach(entry => {
      const diff = entry.difficulty || 'unknown';
      stats.byDifficulty[diff] = (stats.byDifficulty[diff] || 0) + 1;
    });
    
    // Add repository validation metrics
    stats.repositoryValidations = repositoryValidationCache.size;
    
    // Get most recent validation
    let lastValidation = null;
    for (const [key, value] of repositoryValidationCache.entries()) {
      if (!lastValidation || value.timestamp > lastValidation.timestamp) {
        lastValidation = {
          repoName: key.split(':')[0],
          timestamp: value.timestamp,
          result: value.result
        };
      }
    }
    stats.lastValidation = lastValidation;
    
    log(`Cache stats calculated: ${stats.totalProblems} total problems`);
    return stats;
  } catch (error) {
    log(`Error getting cache stats: ${error.message}`, 'error');
    throw error;
  }
}

/**
 * Clear cache entries based on options
 * @param {Object} options - Clear options: {all: true} or {problemSlug, language} or {syncStatus}
 * @returns {Promise<number>} Number of cleared entries
 */
async function clearCache(options = {}) {
  try {
    let clearedCount = 0;
    
    if (options.all) {
      // Clear entire cache and index
      return new Promise((resolve, reject) => {
        chrome.storage.local.clear(() => {
          if (chrome.runtime.lastError) {
            log(`Failed to clear entire cache: ${chrome.runtime.lastError.message}`, 'error');
            reject(new Error(chrome.runtime.lastError.message));
          } else {
            log('Entire cache cleared');
            resolve(clearedCount); // Can't determine exact count after clear()
          }
        });
      });
    }
    
    const index = await getCacheIndex();
    const keysToRemove = [];
    
    if (options.problemSlug && options.language) {
      // Clear specific problem-language combination
      const cacheKey = generateCacheKey(options.problemSlug, options.language);
      if (index[cacheKey]) {
        keysToRemove.push(cacheKey);
        delete index[cacheKey];
        clearedCount = 1;
      }
    } else if (options.syncStatus) {
      // Clear by sync status
      Object.entries(index).forEach(([key, entry]) => {
        if (entry.syncStatus === options.syncStatus) {
          keysToRemove.push(key);
          delete index[key];
          clearedCount++;
        }
      });
    }
    
    if (keysToRemove.length > 0) {
      // Remove cache entries and update index
      return new Promise((resolve, reject) => {
        chrome.storage.local.remove(keysToRemove, () => {
          if (chrome.runtime.lastError) {
            log(`Failed to remove cache entries: ${chrome.runtime.lastError.message}`, 'error');
            reject(new Error(chrome.runtime.lastError.message));
          } else {
            // Update index
            chrome.storage.local.set({ cacheIndex: index }, () => {
              if (chrome.runtime.lastError) {
                log(`Cache entries removed but index update failed: ${chrome.runtime.lastError.message}`, 'warn');
              }
              log(`Cleared ${clearedCount} cache entries`);
              resolve(clearedCount);
            });
          }
        });
      });
    }
    
    log('No cache entries matched clear criteria');
    return 0;
  } catch (error) {
    log(`Error clearing cache: ${error.message}`, 'error');
    throw error;
  }
}

/**
 * Get cached problems filtered by language
 * @param {string} language - Programming language to filter by
 * @returns {Promise<Array>} Array of cached problems for the language
 */
async function getCachedProblemsByLanguage(language) {
  try {
    const index = await getCacheIndex();
    const filteredProblems = Object.values(index).filter(entry => 
      entry.language && entry.language.toLowerCase() === language.toLowerCase()
    );
    
    // Sort by syncedAt timestamp (most recent first)
    filteredProblems.sort((a, b) => {
      const aTime = a.syncedAt || a.cachedAt;
      const bTime = b.syncedAt || b.cachedAt;
      return new Date(bTime) - new Date(aTime);
    });
    
    log(`Retrieved ${filteredProblems.length} cached problems for language: ${language}`);
    return filteredProblems;
  } catch (error) {
    log(`Error getting cached problems by language: ${error.message}`, 'error');
    throw error;
  }
}

// ============================================================================
// GITHUB SYNC MODULE
// ============================================================================

/**
 * Generate folder path for problem following {problemNumber}-{problemSlug} format
 * @param {string|number} problemNumber - Problem number from LeetCode
 * @param {string} problemSlug - Problem slug from LeetCode
 * @returns {string} Formatted folder path
 */
function generateFolderPath(problemNumber, problemSlug) {
  try {
    // Handle missing problem number
    let paddedNumber = '0000';
    if (problemNumber) {
      const num = parseInt(problemNumber.toString());
      if (!isNaN(num)) {
        paddedNumber = num.toString().padStart(4, '0');
      }
    }
    
    // Sanitize problem slug for GitHub path
    let sanitizedSlug = problemSlug || 'unknown-problem';
    sanitizedSlug = sanitizedSlug
      .toLowerCase()
      .replace(/[^a-z0-9-]/g, '-')  // Replace non-alphanumeric with hyphens
      .replace(/-+/g, '-')          // Replace multiple hyphens with single
      .replace(/^-|-$/g, '');       // Remove leading/trailing hyphens
    
    const folderPath = `${paddedNumber}-${sanitizedSlug}`;
    log(`Generated folder path: ${folderPath}`);
    return folderPath;
  } catch (error) {
    log(`Error generating folder path: ${error.message}`, 'error');
    return '0000-unknown-problem';
  }
}

/**
 * Generate comprehensive README content for a problem
 * @param {Object} cacheEntry - Cache entry with problem and submission data
 * @returns {string} Markdown README content
 */
function generateReadmeContent(cacheEntry) {
  try {
    const problem = cacheEntry.problemMetadata || {};
    const submission = cacheEntry.submissionMetadata || {};
    
    // Difficulty badge
    const difficultyColors = {
      'Easy': '🟢',
      'Medium': '🟡', 
      'Hard': '🔴'
    };
    const difficultyBadge = difficultyColors[cacheEntry.difficulty] || '⚪';
    
    let readme = `# ${problem.title || 'Problem'}\n\n`;
    readme += `${difficultyBadge} **Difficulty:** ${cacheEntry.difficulty || 'Unknown'}\n\n`;
    
    // Problem link
    if (cacheEntry.url) {
      readme += `🔗 **LeetCode Link:** [${problem.title || 'Problem'}](${cacheEntry.url})\n\n`;
    }
    
    // Problem description
    if (problem.description) {
      if (problem.description === 'No description available.') {
        readme += `## Problem Description\n\n*No description available.*\n\n`;
      } else {
        readme += `## Problem Description\n\n${problem.description}\n\n`;
      }
    }
    
    // Examples
    if (problem.examples && problem.examples.length > 0) {
      readme += `## Examples\n\n`;
      problem.examples.forEach((example, index) => {
        readme += `### Example ${index + 1}\n\n`;
        readme += `**Input:** \`${example.input}\`\n\n`;
        readme += `**Output:** \`${example.output}\`\n\n`;
        if (example.explanation) {
          readme += `**Explanation:** ${example.explanation}\n\n`;
        }
      });
    }
    
    // Constraints
    if (problem.constraints && problem.constraints.length > 0) {
      readme += `## Constraints\n\n`;
      problem.constraints.forEach(constraint => {
        readme += `- ${constraint}\n`;
      });
      readme += '\n';
    }
    
    // Tags/Topics
    if (problem.tags && problem.tags.length > 0) {
      readme += `## Topics\n\n`;
      const tagBadges = problem.tags.map(tag => `\`${tag}\``).join(' ');
      readme += `${tagBadges}\n\n`;
    }
    
    // Solution section
    readme += `## Solution\n\n`;
    readme += `**Language:** ${cacheEntry.language}\n\n`;
    
    if (cacheEntry.code) {
      const extension = cacheEntry.languageExtension || '.txt';
      const langMap = {
        '.js': 'javascript',
        '.py': 'python', 
        '.java': 'java',
        '.cpp': 'cpp',
        '.c': 'c',
        '.go': 'go',
        '.rs': 'rust',
        '.ts': 'typescript'
      };
      const lang = langMap[extension] || 'text';
      
      readme += `\`\`\`${lang}\n${cacheEntry.code}\n\`\`\`\n\n`;
    }
    
    // Submission statistics
    readme += `## Submission Stats\n\n`;
    
    const hasRuntimeStats = submission.runtime && submission.runtime !== 'N/A';
    const hasMemoryStats = submission.memory && submission.memory !== 'N/A';
    
    if (hasRuntimeStats) {
      readme += `⚡ **Runtime:** ${submission.runtime}`;
      if (submission.runtimePercentile) {
        readme += ` (${submission.runtimePercentile}% faster)`;
      }
      readme += '\n\n';
    }
    
    if (hasMemoryStats) {
      readme += `💾 **Memory:** ${submission.memory}`;
      if (submission.memoryPercentile) {
        readme += ` (${submission.memoryPercentile}% less)`;
      }
      readme += '\n\n';
    }
    
    if (!hasRuntimeStats && !hasMemoryStats) {
      readme += `*Submission statistics not available*\n\n`;
    }
    
    if (cacheEntry.syncedAt) {
      const syncDate = new Date(cacheEntry.syncedAt).toLocaleString();
      readme += `📅 **Submitted:** ${syncDate}\n\n`;
    }
    
    // Problem stats
    if (problem.acceptanceRate) {
      readme += `📊 **Acceptance Rate:** ${problem.acceptanceRate}%\n\n`;
    }
    
    if (problem.likes !== null && problem.dislikes !== null) {
      const total = problem.likes + problem.dislikes;
      if (total > 0) {
        const likePercentage = ((problem.likes / total) * 100).toFixed(1);
        readme += `👍 **Likes:** ${problem.likes} (${likePercentage}%)\n`;
        readme += `👎 **Dislikes:** ${problem.dislikes}\n\n`;
      }
    }
    
    // Footer
    readme += `---\n\n`;
    readme += `*Generated by [CodeSync](https://github.com/your-repo/codesync)*\n`;
    
    log('README content generated successfully');
    return readme;
  } catch (error) {
    log(`Error generating README content: ${error.message}`, 'error');
    return `# Problem Solution\n\nError generating README: ${error.message}\n`;
  }
}

/**
 * Check if a file exists in the GitHub repository
 * @param {string} filePath - Path to the file in the repository
 * @returns {Promise<Object>} Object with exists, sha, and content properties
 */
async function checkFileExists(filePath, priority = QUEUE_PRIORITY_NORMAL) {
  try {
    log(`Checking if file exists: ${filePath}`);
    
    const config = await getConfig();
    if (!config.repoName) {
      throw new Error('Repository name not configured');
    }
    
    const endpoint = `/repos/${config.repoName}/contents/${filePath}`;
    
    try {
      const response = await makeGitHubRequest(endpoint, {}, priority);
      log(`File exists: ${filePath}`);
      return {
        exists: true,
        sha: response.sha,
        content: response.content ? atob(response.content) : null
      };
    } catch (error) {
      if (error.message.includes('404') || error.message.includes('not found')) {
        log(`File does not exist: ${filePath}`);
        return {
          exists: false,
          sha: null,
          content: null
        };
      }
      throw error; // Re-throw non-404 errors
    }
  } catch (error) {
    log(`Error checking file existence: ${error.message}`, 'error');
    throw error;
  }
}

/**
 * Create or update a file in the GitHub repository with 409 conflict handling
 * @param {string} filePath - Path to the file in the repository
 * @param {string} content - File content to write
 * @param {string} message - Commit message
 * @param {string|null} sha - Existing file SHA for updates
 * @returns {Promise<Object>} GitHub API response with commit details
 */
async function createOrUpdateFile(filePath, content, message, sha = null, priority = QUEUE_PRIORITY_NORMAL) {
  try {
    log(`${sha ? 'Updating' : 'Creating'} file: ${filePath}`);
    
    const config = await getConfig();
    if (!config.repoName) {
      throw new Error('Repository name not configured');
    }
    
    // Encode content to base64
    const encodedContent = btoa(unescape(encodeURIComponent(content)));
    
    const endpoint = `/repos/${config.repoName}/contents/${filePath}`;
    const requestBody = {
      message: message,
      content: encodedContent
    };
    
    // Include SHA for updates
    if (sha) {
      requestBody.sha = sha;
    }
    
    try {
      // First attempt
      const response = await makeGitHubRequest(endpoint, {
        method: 'PUT',
        body: JSON.stringify(requestBody)
      }, priority);
      
      log(`File ${sha ? 'updated' : 'created'} successfully: ${filePath}`);
      return response;
      
    } catch (error) {
      // Handle 409 conflicts by retrying with fresh SHA
      if (error.message.includes('409') || error.message.toLowerCase().includes('conflict')) {
        log(`409 conflict detected for ${filePath}, retrying with fresh SHA`, 'warn');
        
        try {
          // Refetch the latest file info to get current SHA
          const fileInfo = await checkFileExists(filePath, priority);
          
          if (fileInfo.exists && fileInfo.content) {
            // Check if remote content already matches what we're trying to write
            if (fileInfo.content.trim() === content.trim()) {
              log(`Remote content already matches for ${filePath}, skipping update`);
              return {
                content: { html_url: await getGitHubFileUrl(filePath) },
                commit: { message: 'Content already up to date' }
              };
            }
          }
          
          // Retry with fresh SHA
          const retryRequestBody = {
            message: message,
            content: encodedContent,
            sha: fileInfo.sha
          };
          
          log(`Retrying file operation with fresh SHA: ${filePath}`);
          const retryResponse = await makeGitHubRequest(endpoint, {
            method: 'PUT',
            body: JSON.stringify(retryRequestBody)
          }, priority);
          
          log(`File ${fileInfo.exists ? 'updated' : 'created'} successfully after retry: ${filePath}`);
          return retryResponse;
          
        } catch (retryError) {
          log(`Retry failed for ${filePath}: ${retryError.message}`, 'error');
          throw new Error(`Failed to resolve conflict for ${filePath}: ${retryError.message}`);
        }
      } else {
        // Re-throw non-conflict errors
        throw error;
      }
    }
    
  } catch (error) {
    log(`Error ${sha ? 'updating' : 'creating'} file: ${error.message}`, 'error');
    throw error;
  }
}

/**
 * Generate GitHub file URL for viewing the synced file
 * @param {string} filePath - Path to the file in the repository
 * @param {string} branch - Branch name (defaults to 'main')
 * @returns {Promise<string>} GitHub file URL
 */
async function getGitHubFileUrl(filePath, branch = 'main') {
  try {
    const config = await getConfig();
    if (!config.repoName) {
      throw new Error('Repository name not configured');
    }
    
    return `https://github.com/${config.repoName}/blob/${branch}/${filePath}`;
  } catch (error) {
    log(`Error constructing GitHub URL: ${error.message}`, 'error');
    return '';
  }
}

/**
 * Handle sync errors by updating cache and logging
 * @param {string} problemSlug - Problem identifier
 * @param {string} language - Programming language
 * @param {Error} error - Error that occurred during sync
 * @returns {Promise<void>}
 */
async function handleSyncError(problemSlug, language, error) {
  try {
    log(`Handling sync error for ${problemSlug}-${language}: ${error.message}`, 'error');
    
    const existingEntry = await getCacheEntryWithFallback(problemSlug, language);
    if (existingEntry) {
      const updates = {
        syncStatus: 'failed',
        lastError: error.message,
        syncAttempts: (existingEntry.syncAttempts || 0) + 1
      };
      
      await updateCacheEntry(problemSlug, language, updates);
      log(`Cache updated with sync error for ${problemSlug}-${language}`);
    }
  } catch (cacheError) {
    log(`Error updating cache with sync error: ${cacheError.message}`, 'error');
  }
}

/**
 * Sync to GitHub with retry mechanism and exponential backoff
 * @param {string} problemSlug - Problem identifier
 * @param {string} language - Programming language
 * @param {number} maxRetries - Maximum number of retry attempts (default: 3)
 * @returns {Promise<Object>} Sync result with GitHub URLs and details
 */
async function syncToGitHubWithRetry(problemSlug, language, maxRetries = 3, priority = QUEUE_PRIORITY_NORMAL) {
  const delays = [2000, 5000, 10000]; // 2s, 5s, 10s delays
  
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      log(`Sync attempt ${attempt}/${maxRetries} for ${problemSlug}-${language}`);
      
      // Call the main sync function
      const result = await syncToGitHub(problemSlug, language, priority);
      
      log(`Sync successful on attempt ${attempt} for ${problemSlug}-${language}`);
      return result;
      
    } catch (error) {
      const isNetworkError = error.message.includes('Network error') || 
                            error.message.includes('timed out') ||
                            error.message.includes('AbortError') ||
                            error.message.includes('timeout') || 
                            error.message.includes('connection refused') ||
                            error.message.includes('ECONNREFUSED') ||
                            error.message.includes('ETIMEDOUT');
      
      const errorType = error.message.includes('timed out') ? 'timeout' : 'network error';
      log(`Sync attempt ${attempt} failed (${errorType}) for ${problemSlug}-${language}: ${error.message}`, 'warn');
      
      // If this is the last attempt or not a network error, throw the error
      if (attempt === maxRetries || !isNetworkError) {
        log(`Max retries exhausted or non-network error for ${problemSlug}-${language}`, 'error');
        throw error;
      }
      
      // Wait before retrying with exponential backoff
      const delay = delays[attempt - 1] || 10000;
      log(`Retrying in ${delay}ms for ${problemSlug}-${language}`, 'info');
      await new Promise(resolve => setTimeout(resolve, delay));
    }
  }
}

/**
 * Main sync orchestrator function
 * @param {string} problemSlug - Problem identifier
 * @param {string} language - Programming language
 * @returns {Promise<Object>} Sync result with GitHub URLs and details
 */
async function syncToGitHub(problemSlug, language, priority = QUEUE_PRIORITY_NORMAL) {
  try {
    log(`Starting GitHub sync for ${problemSlug}-${language}`);
    
    // Step 1: Check rate limits
    await broadcastToPopup({
      action: 'SYNC_PROGRESS',
      data: { problemSlug, language, step: 'Checking rate limits...', phase: 1, totalPhases: 8 }
    });
    
    if (isRateLimitPaused()) {
      log('Sync aborted: GitHub API rate limit threshold reached', 'error');
      
      await broadcastToPopup({
        action: 'SYNC_FAILED',
        data: {
          problemSlug,
          language,
          error: `Rate limit threshold reached. ${rateLimitState.remaining} requests remaining. Resets in ${formatRateLimitResetTime()}.`
        }
      });
      
      throw new Error(`GitHub API rate limit threshold reached. Please wait until ${formatRateLimitResetTime()} before syncing.`);
    }
    
    // Step 2: Load problem data
    await broadcastToPopup({
      action: 'SYNC_PROGRESS',
      data: { problemSlug, language, step: 'Loading problem data...', phase: 2, totalPhases: 8 }
    });
    
    const cacheEntry = await getCacheEntryWithFallback(problemSlug, language);
    if (!cacheEntry) {
      throw new Error(`Cache entry not found for ${problemSlug}-${language}`);
    }
    
    // Broadcast sync started with problem title
    await broadcastToPopup({
      action: 'SYNC_STARTED',
      data: {
        problemSlug,
        language,
        problemTitle: cacheEntry.problemTitle || problemSlug
      }
    });
    
    // Step 3: Validate repository
    await broadcastToPopup({
      action: 'SYNC_PROGRESS',
      data: { problemSlug, language, step: 'Validating repository...', phase: 3, totalPhases: 8 }
    });
    
    const config = await getConfig();
    const repoValidation = await validateRepository(config, priority);
    
    if (!repoValidation.exists && repoValidation.needsCreation) {
      // Broadcast repository validation required
      await broadcastToPopup({
        action: 'REPO_VALIDATION_REQUIRED',
        data: { repoName: config.repoName, needsCreation: true }
      });
      
      // Attempt to request user confirmation
      const userConfirmed = await requestRepositoryCreationConfirmation(config.repoName);
      
      if (userConfirmed) {
        const createResult = await createRepository(config.repoName, config);
        if (!createResult.success) {
          throw new Error(`Repository '${config.repoName}' does not exist and could not be created: ${createResult.error}`);
        }
        
        // Refresh repository validation after successful creation
        const refreshedValidation = await validateRepository(config);
        if (!refreshedValidation.writable) {
          throw new Error(`Repository '${config.repoName}' was created but is not writable. Please check your token permissions.`);
        }
        
        // Update repoValidation with fresh data
        repoValidation.exists = refreshedValidation.exists;
        repoValidation.writable = refreshedValidation.writable;
        repoValidation.defaultBranch = refreshedValidation.defaultBranch;
        repoValidation.needsCreation = refreshedValidation.needsCreation;
        repoValidation.repoData = refreshedValidation.repoData;
      } else {
        throw new Error(`Repository '${config.repoName}' does not exist and could not be created`);
      }
    } else if (!repoValidation.exists && !repoValidation.needsCreation) {
      throw new Error(`Repository '${config.repoName}' not found. Please create it on GitHub first.`);
    }
    
    if (!repoValidation.writable) {
      throw new Error(`You don't have write access to repository '${config.repoName}'. Please check your token permissions or repository settings.`);
    }
    
    // Repository validated successfully
    await broadcastToPopup({
      action: 'SYNC_PROGRESS',
      data: { problemSlug, language, step: 'Repository validated', phase: 4, totalPhases: 8 }
    });
    
    log(`Repository validated successfully: ${config.repoName} (branch: ${repoValidation.defaultBranch})`);
    
    // Validate cache entry has required data
    if (!cacheEntry.code) {
      throw new Error('No code found in cache entry');
    }
    
    if (!cacheEntry.problemMetadata) {
      throw new Error('No problem metadata found in cache entry');
    }
    
    // Generate folder and file paths
    const problemNumber = cacheEntry.problemNumber || cacheEntry.problemSlug;
    const folderPath = generateFolderPath(problemNumber, problemSlug);
    const extension = cacheEntry.languageExtension || '.txt';
    const solutionFilePath = `${folderPath}/solution${extension}`;
    const readmeFilePath = `${folderPath}/README.md`;
    
    // Step 5: Generate README content
    await broadcastToPopup({
      action: 'SYNC_PROGRESS',
      data: { problemSlug, language, step: 'Generating README', phase: 5, totalPhases: 8 }
    });
    const readmeContent = generateReadmeContent(cacheEntry);
    
    // Step 6: Upload solution file
    await broadcastToPopup({
      action: 'SYNC_PROGRESS',
      data: { problemSlug, language, step: 'Uploading solution', phase: 6, totalPhases: 8 }
    });
    const solutionFileInfo = await checkFileExists(solutionFilePath, priority);
    const solutionCommitMessage = `Add solution for ${cacheEntry.problemTitle || problemSlug} in ${language}`;
    
    const solutionResponse = await createOrUpdateFile(
      solutionFilePath,
      cacheEntry.code,
      solutionCommitMessage,
      solutionFileInfo.sha,
      priority
    );
    
    // Step 7: Create README file
    await broadcastToPopup({
      action: 'SYNC_PROGRESS',
      data: { problemSlug, language, step: 'Creating README', phase: 7, totalPhases: 8 }
    });
    const readmeFileInfo = await checkFileExists(readmeFilePath, priority);
    const readmeCommitMessage = `Add README for ${cacheEntry.problemTitle || problemSlug}`;
    
    const readmeResponse = await createOrUpdateFile(
      readmeFilePath,
      readmeContent,
      readmeCommitMessage,
      readmeFileInfo.sha,
      priority
    );
    
    // Get GitHub URLs
    const solutionUrl = await getGitHubFileUrl(solutionFilePath, repoValidation.defaultBranch);
    const readmeUrl = await getGitHubFileUrl(readmeFilePath, repoValidation.defaultBranch);
    
    // Step 8: Update cache and complete
    await broadcastToPopup({
      action: 'SYNC_PROGRESS',
      data: { problemSlug, language, step: 'Updating cache', phase: 8, totalPhases: 8 }
    });
    
    const updates = {
      syncStatus: 'synced',
      syncedAt: new Date().toISOString(),
      githubUrl: solutionUrl,
      syncAttempts: (cacheEntry.syncAttempts || 0) + 1,
      lastError: null
    };
    
    await updateCacheEntry(problemSlug, language, updates);
    
    const result = {
      success: true,
      githubUrls: {
        solution: solutionUrl,
        readme: readmeUrl
      },
      folderPath,
      syncedAt: updates.syncedAt,
      commits: {
        solution: solutionResponse.commit,
        readme: readmeResponse.commit
      }
    };
    
    // Final step: Sync complete
    await broadcastToPopup({
      action: 'SYNC_PROGRESS',
      data: { problemSlug, language, step: 'Sync complete', phase: 8, totalPhases: 8 }
    });
    
    // Broadcast sync completed
    await broadcastToPopup({
      action: 'SYNC_COMPLETED',
      data: {
        problemSlug,
        language,
        problemTitle: cacheEntry.problemTitle || problemSlug,
        githubUrl: solutionUrl,
        syncedAt: updates.syncedAt
      }
    });
    
    log(`GitHub sync completed successfully for ${problemSlug}-${language}`);
    return result;
    
  } catch (error) {
    log(`GitHub sync failed for ${problemSlug}-${language}: ${error.message}`, 'error');
    
    // Create structured error response
    const errorResponse = createErrorResponse(error, `Sync failed for ${problemSlug}-${language}`);
    
    // Broadcast sync failed with enhanced error data
    await broadcastToPopup({
      action: 'SYNC_FAILED',
      data: {
        problemSlug,
        language,
        ...errorResponse
      }
    });
    
    await handleSyncError(problemSlug, language, error);
    throw error;
  }
}

/**
 * Sync multiple problems in batch with rate limiting
{{ ... }}
 * @param {Array} problemList - Array of {problemSlug, language} objects
 * @returns {Promise<Object>} Batch sync summary
 */
async function syncMultipleProblems(problemList, options = {}) {
  try {
    // 1. Initialization Phase
    const batchId = `batch_${Date.now()}`;
    resetBatchOperationState();
    
    batchOperationState.isRunning = true;
    batchOperationState.currentBatchId = batchId;
    batchOperationState.startTime = Date.now();
    
    // Get batch configuration
    const config = await getBatchConfig();
    
    // Apply batch size limit
    const limitedProblemList = problemList.slice(0, config.batchSize);
    batchOperationState.totalProblems = limitedProblemList.length;
    
    // Calculate chunks
    const chunkSize = options.enableChunking !== false ? config.chunkSize : limitedProblemList.length;
    batchOperationState.totalChunks = Math.ceil(limitedProblemList.length / chunkSize);
    
    // Start service worker keep-alive
    startServiceWorkerKeepAlive();
    
    // Capture initial memory snapshot if monitoring enabled
    if (config.enableMemoryMonitoring && options.enableMemoryMonitoring !== false) {
      checkMemoryUsage();
    }
    
    log(`Starting enhanced batch sync: ${limitedProblemList.length} problems, ${batchOperationState.totalChunks} chunks (ID: ${batchId})`);
    
    // 2. Pre-flight Validation
    await broadcastToPopup({
      action: 'BATCH_SYNC_STARTED',
      data: { 
        totalProblems: limitedProblemList.length,
        batchSize: config.batchSize,
        totalChunks: batchOperationState.totalChunks,
        batchId: batchId
      }
    });
    
    // Validate repository once before batch
    const repoConfig = await getConfig();
    const repoValidation = await validateRepository(repoConfig);
    
    // Check rate limit before batch sync
    if (isRateLimitPaused()) {
      const error = `Rate limit threshold reached. ${rateLimitState.remaining} requests remaining. Resets in ${formatRateLimitResetTime()}.`;
      log('Batch sync aborted: rate limit threshold reached', 'error');
      
      await broadcastToPopup({
        action: 'BATCH_SYNC_FAILED',
        data: { 
          error: error,
          totalProblems: limitedProblemList.length,
          batchId: batchId
        }
      });
      
      stopServiceWorkerKeepAlive();
      resetBatchOperationState();
      
      return {
        total: limitedProblemList.length,
        successful: 0,
        failed: limitedProblemList.length,
        error: error,
        details: []
      };
    }
    
    if (!repoValidation.exists || !repoValidation.writable) {
      const error = repoValidation.error || 'Repository validation failed';
      
      await broadcastToPopup({
        action: 'BATCH_SYNC_FAILED',
        data: { 
          error: error,
          totalProblems: limitedProblemList.length,
          batchId: batchId
        }
      });
      
      stopServiceWorkerKeepAlive();
      resetBatchOperationState();
      
      return {
        total: limitedProblemList.length,
        successful: 0,
        failed: limitedProblemList.length,
        error: error,
        details: []
      };
    }
    
    const results = {
      total: limitedProblemList.length,
      successful: 0,
      failed: 0,
      details: []
    };
    
    // 3. Chunked Processing Loop
    for (let chunkIndex = 0; chunkIndex < batchOperationState.totalChunks; chunkIndex++) {
      try {
        // Check cancellation before each chunk
        checkBatchCancellation();
        
        // Calculate chunk boundaries
        const start = chunkIndex * chunkSize;
        const end = Math.min(start + chunkSize, limitedProblemList.length);
        const currentChunk = limitedProblemList.slice(start, end);
        
        batchOperationState.currentChunk = chunkIndex + 1;
        
        // Broadcast chunk started
        await broadcastToPopup({
          action: 'BATCH_CHUNK_STARTED',
          data: {
            chunkIndex: chunkIndex + 1,
            totalChunks: batchOperationState.totalChunks,
            chunkSize: currentChunk.length,
            batchId: batchId
          }
        });
        
        // 4. Process Each Problem in Chunk
        for (let i = 0; i < currentChunk.length; i++) {
          const problem = currentChunk[i];
          const globalIndex = start + i;
          
          try {
            // Check cancellation before each problem
            checkBatchCancellation();
            
            // Check rate limit pause state
            if (isRateLimitPaused()) {
              log('Batch sync paused due to rate limit', 'warn');
              break;
            }
            
            // Use fast duplicate check
            const alreadySynced = await checkIfSyncedFast(problem.problemSlug, problem.language);
            if (alreadySynced) {
              log(`Skipping already synced: ${problem.problemSlug}-${problem.language}`);
              batchOperationState.processedCount++;
              batchOperationState.successCount++;
              
              results.successful++;
              results.details.push({
                problemSlug: problem.problemSlug,
                language: problem.language,
                status: 'skipped',
                reason: 'already_synced'
              });
              
              // Still broadcast progress for skipped items
              const percentage = Math.round((batchOperationState.processedCount / batchOperationState.totalProblems) * 100);
              await broadcastToPopup({
                action: 'BATCH_SYNC_PROGRESS',
                data: {
                  current: batchOperationState.processedCount,
                  total: batchOperationState.totalProblems,
                  percentage: percentage,
                  problemSlug: problem.problemSlug,
                  language: problem.language,
                  chunkIndex: chunkIndex + 1,
                  status: 'skipped'
                }
              });
              
              continue;
            }
            
            log(`Syncing problem ${globalIndex + 1}/${limitedProblemList.length}: ${problem.problemSlug}-${problem.language}`);
            
            // Sync the problem
            const syncResult = await syncToGitHub(problem.problemSlug, problem.language, QUEUE_PRIORITY_NORMAL);
            
            batchOperationState.processedCount++;
            batchOperationState.successCount++;
            results.successful++;
            results.details.push({
              problemSlug: problem.problemSlug,
              language: problem.language,
              status: 'success',
              githubUrl: syncResult.githubUrl
            });
            
            log(`Successfully synced: ${problem.problemSlug}-${problem.language}`);
            
          } catch (error) {
            if (error.message === 'Batch operation cancelled by user') {
              throw error; // Re-throw cancellation to break out of loops
            }
            
            batchOperationState.processedCount++;
            batchOperationState.failedCount++;
            results.failed++;
            results.details.push({
              problemSlug: problem.problemSlug,
              language: problem.language,
              status: 'failed',
              error: error.message
            });
            
            log(`Failed to sync ${problem.problemSlug}-${problem.language}: ${error.message}`, 'error');
          }
          
          // Calculate and broadcast progress
          const percentage = Math.round((batchOperationState.processedCount / batchOperationState.totalProblems) * 100);
          await broadcastToPopup({
            action: 'BATCH_SYNC_PROGRESS',
            data: {
              current: batchOperationState.processedCount,
              total: batchOperationState.totalProblems,
              percentage: percentage,
              problemSlug: problem.problemSlug,
              language: problem.language,
              chunkIndex: chunkIndex + 1
            }
          });
          
          // 1 second delay between problems
          if (i < currentChunk.length - 1) {
            await new Promise(resolve => setTimeout(resolve, 1000));
          }
        }
        
        // 5. Inter-Chunk Processing
        // Capture memory snapshot if monitoring enabled
        if (config.enableMemoryMonitoring && options.enableMemoryMonitoring !== false) {
          checkMemoryUsage();
        }
        
        // Broadcast chunk completed
        const memoryStats = config.enableMemoryMonitoring ? getMemoryStats() : null;
        await broadcastToPopup({
          action: 'BATCH_CHUNK_COMPLETED',
          data: {
            chunkIndex: chunkIndex + 1,
            totalChunks: batchOperationState.totalChunks,
            processedInChunk: currentChunk.length,
            memoryStats: memoryStats,
            batchId: batchId
          }
        });
        
        // Wait between chunks (allows service worker to breathe)
        if (chunkIndex < batchOperationState.totalChunks - 1) {
          await new Promise(resolve => setTimeout(resolve, BATCH_CHUNK_DELAY));
        }
        
        // Refresh cache index mirror for next chunk
        await refreshCacheIndexMirror();
        
      } catch (error) {
        if (error.message === 'Batch operation cancelled by user') {
          log('Batch operation cancelled during chunk processing', 'info');
          break; // Break out of chunk loop
        }
        throw error; // Re-throw other errors
      }
    }
    
    // 6. Completion Phase
    stopServiceWorkerKeepAlive();
    
    const elapsedMs = Date.now() - batchOperationState.startTime;
    const memoryStats = config.enableMemoryMonitoring ? getMemoryStats() : null;
    
    // Check if operation was cancelled
    if (batchOperationState.isCancelled) {
      await broadcastToPopup({
        action: 'BATCH_CANCELLED',
        data: {
          successful: results.successful,
          failed: results.failed,
          total: results.total,
          processed: batchOperationState.processedCount,
          percentage: Math.round((batchOperationState.processedCount / batchOperationState.totalProblems) * 100),
          elapsedMs: elapsedMs,
          memoryStats: memoryStats,
          batchId: batchId
        }
      });
      
      resetBatchOperationState();
      return {
        ...results,
        cancelled: true,
        processed: batchOperationState.processedCount,
        elapsedMs: elapsedMs
      };
    }
    
    // Broadcast batch sync completed
    await broadcastToPopup({
      action: 'BATCH_SYNC_COMPLETED',
      data: {
        successful: results.successful,
        failed: results.failed,
        total: results.total,
        percentage: 100,
        elapsedMs: elapsedMs,
        memoryStats: memoryStats,
        batchId: batchId
      }
    });
    
    resetBatchOperationState();
    
    log(`Enhanced batch sync completed: ${results.successful} successful, ${results.failed} failed (${elapsedMs}ms)`);
    return {
      ...results,
      elapsedMs: elapsedMs,
      memoryStats: memoryStats
    };
    
  } catch (error) {
    // 7. Error Handling
    stopServiceWorkerKeepAlive();
    
    const elapsedMs = batchOperationState.startTime ? Date.now() - batchOperationState.startTime : 0;
    
    await broadcastToPopup({
      action: 'BATCH_SYNC_FAILED',
      data: { 
        error: error.message,
        totalProblems: batchOperationState.totalProblems,
        processed: batchOperationState.processedCount,
        successful: batchOperationState.successCount,
        failed: batchOperationState.failedCount,
        elapsedMs: elapsedMs,
        batchId: batchOperationState.currentBatchId
      }
    });
    
    resetBatchOperationState();
    
    log(`Enhanced batch sync error: ${error.message}`, 'error');
    throw error;
  }
}

// ============================================================================
// BATCH PROGRESS AND STATUS HELPERS
// ============================================================================

/**
 * Calculate detailed batch progress information
 * @returns {Object} Progress information with percentage, ETA, throughput
 */
function calculateBatchProgress() {
  if (batchOperationState.totalProblems === 0) {
    return {
      percentage: 0,
      processed: 0,
      total: 0,
      estimatedTimeRemaining: 0,
      throughput: 0
    };
  }

  const percentage = Math.round((batchOperationState.processedCount / batchOperationState.totalProblems) * 100);
  const elapsedMs = Date.now() - batchOperationState.startTime;
  const elapsedMinutes = elapsedMs / 60000;
  
  // Calculate throughput (problems per minute)
  const throughput = batchOperationState.processedCount > 0 ? 
    Math.round((batchOperationState.processedCount / elapsedMinutes) * 10) / 10 : 0;
  
  // Calculate estimated time remaining
  const remainingProblems = batchOperationState.totalProblems - batchOperationState.processedCount;
  const estimatedTimeRemaining = throughput > 0 ? 
    Math.round((remainingProblems / throughput) * 60) : 0; // in seconds

  return {
    percentage,
    processed: batchOperationState.processedCount,
    total: batchOperationState.totalProblems,
    estimatedTimeRemaining,
    throughput
  };
}

/**
 * Get comprehensive batch operation status
 * @returns {Object} Complete batch operation status
 */
function getBatchOperationStatus() {
  const progress = calculateBatchProgress();
  const memoryStats = getMemoryStats();
  const queueStatus = getQueueStatus();

  return {
    ...batchOperationState,
    progress,
    memoryStats,
    queueStatus,
    elapsedMs: batchOperationState.startTime ? Date.now() - batchOperationState.startTime : 0
  };
}

// ============================================================================
// TESTING AND DEBUG ENHANCEMENTS
// ============================================================================

// Global test mode flag
let TEST_MODE = false;

/**
 * Enable or disable test mode
 * @param {boolean} enabled - Whether to enable test mode
 * @returns {Object} Result of operation
 */
function setTestMode(enabled) {
  TEST_MODE = enabled;
  log(`Test mode ${enabled ? 'enabled' : 'disabled'}`, 'info');
  
  return {
    success: true,
    testMode: TEST_MODE,
    message: `Test mode ${enabled ? 'enabled' : 'disabled'}`
  };
}

/**
 * Validate sync payload before processing
 * @param {Object} payload - Sync payload to validate
 * @returns {Object} Validation result
 */
function validateSyncPayload(payload) {
  const validation = {
    isValid: true,
    errors: [],
    warnings: [],
    payload: payload
  };
  
  // Check required fields
  const requiredFields = ['submission', 'code', 'timestamp', 'url'];
  requiredFields.forEach(field => {
    if (!payload[field]) {
      validation.errors.push(`Missing required field: ${field}`);
      validation.isValid = false;
    }
  });
  
  // Validate submission object
  if (payload.submission) {
    const submissionRequired = ['problemSlug', 'language', 'status'];
    submissionRequired.forEach(field => {
      if (!payload.submission[field]) {
        validation.errors.push(`Missing submission field: ${field}`);
        validation.isValid = false;
      }
    });
    
    // Check metadata completeness
    if (payload.submission.metadata) {
      const metadata = payload.submission.metadata;
      if (!metadata.title || !metadata.difficulty || !metadata.problemNumber) {
        validation.warnings.push('Incomplete problem metadata');
      }
    } else {
      validation.warnings.push('No problem metadata provided');
    }
  }
  
  // Validate code object
  if (payload.code) {
    if (!payload.code.code || payload.code.code.trim() === '') {
      validation.errors.push('Code is empty or missing');
      validation.isValid = false;
    }
    
    if (!payload.code.extension) {
      validation.warnings.push('No file extension provided');
    }
  }
  
  return validation;
}

/**
 * Test GitHub connection and permissions
 * @returns {Promise<Object>} Connection test result
 */
async function testGitHubConnection() {
  try {
    const config = await getConfig();
    
    if (!config.githubToken) {
      return {
        success: false,
        error: 'No GitHub token configured',
        details: {}
      };
    }
    
    const testResult = {
      success: true,
      tokenValid: false,
      repoAccessible: false,
      writePermissions: false,
      rateLimitStatus: null,
      details: {}
    };
    
    // Test token validity
    try {
      const tokenValidation = await validateGitHubToken(config.githubToken);
      testResult.tokenValid = tokenValidation.isValid;
      testResult.details.tokenValidation = tokenValidation;
    } catch (error) {
      testResult.details.tokenError = error.message;
    }
    
    // Test repository access
    if (config.repoName && testResult.tokenValid) {
      try {
        const repoValidation = await validateRepository(config.repoName, config.githubToken);
        testResult.repoAccessible = repoValidation.exists;
        testResult.writePermissions = repoValidation.writable;
        testResult.details.repoValidation = repoValidation;
      } catch (error) {
        testResult.details.repoError = error.message;
      }
    }
    
    // Get rate limit status
    try {
      const rateLimitStatus = getRateLimitState();
      testResult.rateLimitStatus = rateLimitStatus;
      testResult.details.rateLimit = rateLimitStatus;
    } catch (error) {
      testResult.details.rateLimitError = error.message;
    }
    
    testResult.success = testResult.tokenValid;
    
    return testResult;
  } catch (error) {
    return {
      success: false,
      error: error.message,
      details: {}
    };
  }
}

/**
 * Perform dry run sync without making actual API calls
 * @param {Object} payload - Sync payload
 * @returns {Promise<Object>} Dry run result
 */
async function dryRunSync(payload) {
  try {
    const config = await getConfig();
    
    // Validate payload first
    const validation = validateSyncPayload(payload);
    if (!validation.isValid) {
      return {
        success: false,
        errors: validation.errors,
        stage: 'payload_validation'
      };
    }
    
    const dryRun = {
      success: true,
      stages: {},
      wouldCreate: [],
      estimatedApiCalls: 0
    };
    
    // Stage 1: Repository validation
    dryRun.stages.repositoryValidation = {
      repoName: config.repoName,
      wouldValidate: true,
      estimatedCalls: 1
    };
    dryRun.estimatedApiCalls += 1;
    
    // Stage 2: Cache check
    const cacheKey = `${payload.submission.problemSlug}-${payload.submission.language}`;
    dryRun.stages.cacheCheck = {
      cacheKey: cacheKey,
      wouldSkip: false // Simplified for dry run
    };
    
    // Stage 3: File operations
    const problemNumber = payload.submission.metadata?.problemNumber || 'unknown';
    const problemSlug = payload.submission.problemSlug;
    const folderPath = `${problemNumber}-${problemSlug}`;
    const solutionFileName = `solution.${payload.code.extension}`;
    
    dryRun.stages.fileOperations = {
      folderPath: folderPath,
      solutionFile: solutionFileName,
      estimatedCalls: 4
    };
    dryRun.estimatedApiCalls += 4;
    
    dryRun.wouldCreate = [
      `${folderPath}/${solutionFileName}`,
      `${folderPath}/README.md`
    ];
    
    dryRun.totalEstimatedTime = dryRun.estimatedApiCalls * 500;
    
    return dryRun;
  } catch (error) {
    return {
      success: false,
      error: error.message,
      stage: 'dry_run_execution'
    };
  }
}

/**
 * Test notification display
 * @param {string} type - Notification type
 * @param {Object} data - Notification data
 * @returns {Promise<Object>} Test result
 */
async function testNotification(type, data = {}) {
  try {
    const testData = {
      success: {
        title: 'CodeSync Test Success',
        message: `Test notification for ${data.problemName || 'Test Problem'}`,
        type: 'basic'
      },
      error: {
        title: 'CodeSync Test Error',
        message: `Test error: ${data.error || 'Test error message'}`,
        type: 'basic'
      }
    };
    
    const notificationData = testData[type] || testData.success;
    
    await showNotification(
      notificationData.title,
      notificationData.message,
      notificationData.type
    );
    
    return {
      success: true,
      message: `Test ${type} notification displayed`
    };
  } catch (error) {
    return {
      success: false,
      error: error.message
    };
  }
}

// Message Passing System
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  log(`Received message with action: ${message.action}`);
  
  // Handle async responses
  (async () => {
    try {
      let response;
      
      switch (message.action) {
        case 'VALIDATE_TOKEN':
          const tokenToValidate = message.token || (await getConfig()).githubToken;
          const validationResult = await validateGitHubToken(tokenToValidate);
          response = {
            success: true,
            data: validationResult
          };
          break;
          
        case 'GET_CONFIG':
          const config = await getConfig();
          response = {
            success: true,
            data: config
          };
          break;
          
        case 'GITHUB_API_REQUEST':
          if (!message.endpoint) {
            throw new Error('No endpoint specified for GitHub API request');
          }
          const apiResult = await makeGitHubRequest(message.endpoint, message.options || {});
          response = {
            success: true,
            data: apiResult
          };
          break;
          
        case 'TEST_CONNECTION':
          const testConfig = await getConfig();
          if (!testConfig.githubToken) {
            throw new Error('No GitHub token configured');
          }
          
          // Validate token
          const tokenValidation = await validateGitHubToken(testConfig.githubToken);
          if (!tokenValidation.isValid) {
            throw new Error(tokenValidation.error);
          }
          
          // Test repository access if repo name is configured
          let repoAccess = null;
          if (testConfig.repoName) {
            try {
              repoAccess = await makeGitHubRequest(`/repos/${testConfig.repoName}`, {
                method: 'GET'
              }, QUEUE_PRIORITY_HIGH);
            } catch (error) {
              log(`Repository access test failed: ${error.message}`, 'warn');
              repoAccess = { error: error.message };
            }
          }
          
          response = {
            success: true,
            data: {
              tokenValid: true,
              user: tokenValidation.user,
              repoAccess: repoAccess
            }
          };
          break;
          
        case 'VALIDATE_REPOSITORY':
          const validateConfig = await getConfig();
          if (!validateConfig.githubToken || !validateConfig.repoName) {
            throw new Error('GitHub token and repository name are required');
          }
          
          const validation = await validateRepository(validateConfig);
          response = {
            success: true,
            data: {
              exists: validation.exists,
              writable: validation.writable,
              defaultBranch: validation.defaultBranch,
              needsCreation: validation.needsCreation,
              repoUrl: `https://github.com/${validateConfig.repoName}`
            }
          };
          break;
          
        case 'GET_RATE_LIMIT_STATUS':
          const currentRateLimit = getRateLimitState();
          const resetTimeFormatted = formatRateLimitResetTime();
          response = {
            success: true,
            data: {
              ...currentRateLimit,
              resetTimeFormatted
            }
          };
          break;
          
        case 'CREATE_REPOSITORY':
          const createConfig = await getConfig();
          if (!createConfig.githubToken || !createConfig.repoName) {
            throw new Error('GitHub token and repository name are required');
          }
          
          const createResult = await createRepository(createConfig.repoName, createConfig);
          if (createResult.success) {
            // Broadcast repository created
            await broadcastToPopup({
              action: 'REPO_CREATED',
              data: { 
                repoName: createConfig.repoName, 
                repoUrl: `https://github.com/${createConfig.repoName}` 
              }
            });
            
            // Show success notification
            await showNotification({
              type: 'success',
              title: 'Repository Created',
              message: `Repository '${createConfig.repoName}' created successfully!`,
              url: `https://github.com/${createConfig.repoName}`
            });
            
            response = {
              success: true,
              data: {
                repoName: createConfig.repoName,
                repoUrl: `https://github.com/${createConfig.repoName}`,
                repoData: createResult.repoData
              }
            };
          } else {
            throw new Error(createResult.error);
          }
          break;
          
        case 'CHECK_CACHE':
          if (!message.problemSlug || !message.language) {
            throw new Error('problemSlug and language are required for cache check');
          }
          const isSynced = await checkIfSynced(message.problemSlug, message.language);
          const checkCacheEntry = await getCacheEntry(message.problemSlug, message.language);
          response = {
            success: true,
            data: { isSynced, cacheEntry: checkCacheEntry }
          };
          break;
          
        case 'GET_CACHE_ENTRY':
          if (!message.problemSlug || !message.language) {
            throw new Error('problemSlug and language are required for cache entry retrieval');
          }
          const retrievedEntry = await getCacheEntry(message.problemSlug, message.language);
          response = {
            success: true,
            data: retrievedEntry
          };
          break;
          
        case 'SET_CACHE_ENTRY':
          if (!message.submissionData) {
            throw new Error('submissionData is required for cache entry creation');
          }
          const createdEntry = await setCacheEntry(message.submissionData);
          response = {
            success: true,
            data: createdEntry
          };
          break;
          
        case 'UPDATE_CACHE':
          if (!message.problemSlug || !message.language || !message.updates) {
            throw new Error('problemSlug, language, and updates are required for cache update');
          }
          const updatedEntry = await updateCacheEntry(message.problemSlug, message.language, message.updates);
          response = {
            success: true,
            data: updatedEntry
          };
          break;
          
        case 'GET_CACHED_PROBLEMS':
          const cachedProblems = await getAllCachedProblems();
          response = {
            success: true,
            data: cachedProblems
          };
          break;
          
        case 'GET_CACHE_STATS':
          const cacheStats = await getCacheStats();
          response = {
            success: true,
            data: cacheStats
          };
          break;
          
        case 'CLEAR_CACHE':
          const clearOptions = message.options || {};
          const clearedCount = await clearCache(clearOptions);
          response = {
            success: true,
            data: { clearedCount }
          };
          break;
          
        case 'GET_CACHED_BY_LANGUAGE':
          if (!message.language) {
            throw new Error('language is required for filtered cache retrieval');
          }
          const languageProblems = await getCachedProblemsByLanguage(message.language);
          response = {
            success: true,
            data: languageProblems
          };
          break;
          
        case 'SUBMISSION_DETECTED':
          if (!message.submission || !message.code) {
            throw new Error('submission and code data are required for submission detection');
          }
          
          // Extract problem and language info
          const submissionPayload = {
            submission: message.submission,
            code: message.code,
            timestamp: message.timestamp,
            url: message.url
          };
          
          const problemSlug = message.submission?.problemMetadata?.slug || 
                             message.submission?.problemMetadata?.number;
          const language = message.submission?.language;
          
          if (!problemSlug || !language) {
            throw new Error('Missing problemSlug or language in submission data');
          }
          
          // Check if sync is triggered by manual action
          const priority = message.isManualSync ? QUEUE_PRIORITY_HIGH : QUEUE_PRIORITY_NORMAL;
          log(`Sync priority set to ${priority === QUEUE_PRIORITY_HIGH ? 'HIGH' : 'NORMAL'} for ${problemSlug}-${language}`);
          
          // Check if already synced
          const alreadySynced = await checkIfSynced(problemSlug, language);
          let cached = false;
          let submissionCacheEntry = null;
          let autoSyncResult = null;
          
          if (!alreadySynced) {
            // Cache the submission for future sync
            submissionCacheEntry = await setCacheEntry(submissionPayload);
            cached = true;
            log(`Submission cached for ${problemSlug}-${language}, ready for sync`);
            
            // Check if auto-sync is enabled
            const autoSyncEnabled = await getAutoSyncPreference();
            
            if (autoSyncEnabled) {
              log(`Auto-sync enabled, starting GitHub sync for ${problemSlug}-${language}`);
              
              // Broadcast sync started
              await broadcastToPopup({
                action: 'SYNC_STARTED',
                data: {
                  problemSlug,
                  language,
                  problemTitle: message.submission?.problemMetadata?.title,
                  syncType: 'automatic'
                }
              });
              
              try {
                // Validate repository before auto-sync
                const config = await getConfig();
                const repoValidation = await validateRepository(config);
                
                if (!repoValidation.exists || !repoValidation.writable) {
                  log(`Auto-sync skipped: repository validation failed`);
                  
                  // Show error notification
                  await showNotification({
                    type: 'error',
                    problemTitle: message.submission?.problemMetadata?.title,
                    problemSlug,
                    language,
                    difficulty: message.submission?.problemMetadata?.difficulty,
                    error: repoValidation.error || 'Repository validation failed'
                  });
                  
                  // Broadcast sync failed
                  await broadcastToPopup({
                    action: 'SYNC_FAILED',
                    data: {
                      problemSlug,
                      language,
                      problemTitle: message.submission?.problemMetadata?.title,
                      error: repoValidation.error || 'Repository validation failed',
                      syncType: 'automatic'
                    }
                  });
                  
                  // Set autoSyncResult to null and continue
                  autoSyncResult = null;
                } else {
                  // Perform GitHub sync with retry
                const syncResult = await syncToGitHubWithRetry(problemSlug, language, 3, priority);
                
                // Show success notification
                await showNotification({
                  type: 'success',
                  problemTitle: message.submission?.problemMetadata?.title,
                  problemSlug,
                  language,
                  difficulty: message.submission?.problemMetadata?.difficulty,
                  githubUrl: syncResult.githubUrls?.solution
                });
                
                // Broadcast sync completed
                await broadcastToPopup({
                  action: 'SYNC_COMPLETED',
                  data: {
                    problemSlug,
                    language,
                    problemTitle: message.submission?.problemMetadata?.title,
                    githubUrl: syncResult.githubUrls?.solution,
                    syncedAt: syncResult.syncedAt,
                    syncType: 'automatic'
                  }
                });
                
                  autoSyncResult = syncResult;
                  log(`Auto-sync completed successfully for ${problemSlug}-${language}`);
                }
                
              } catch (syncError) {
                log(`Auto-sync failed for ${problemSlug}-${language}: ${syncError.message}`, 'error');
                
                // Show error notification
                await showNotification({
                  type: 'error',
                  problemTitle: message.submission?.problemMetadata?.title,
                  problemSlug,
                  language,
                  difficulty: message.submission?.problemMetadata?.difficulty,
                  error: syncError.message
                });
                
                // Broadcast sync failed
                await broadcastToPopup({
                  action: 'SYNC_FAILED',
                  data: {
                    problemSlug,
                    language,
                    problemTitle: message.submission?.problemMetadata?.title,
                    error: syncError.message,
                    syncType: 'automatic'
                  }
                });
              }
            } else {
              log(`Auto-sync disabled, submission cached but not synced for ${problemSlug}-${language}`);
            }
          } else {
            log(`Submission for ${problemSlug}-${language} already synced, skipping cache and auto-sync`);
          }
          
          response = {
            success: true,
            data: { 
              cached, 
              alreadySynced,
              cacheEntry: submissionCacheEntry,
              autoSyncResult,
              autoSyncEnabled: await getAutoSyncPreference()
            }
          };
          break;
          
        case 'SYNC_TO_GITHUB':
          if (!message.problemSlug || !message.language) {
            throw new Error('problemSlug and language are required for GitHub sync');
          }
          
          // Validate configuration exists
          const syncConfig = await getConfig();
          if (!syncConfig.githubToken || !syncConfig.repoName) {
            throw new Error('GitHub configuration not found. Please configure your token and repository in the extension popup.');
          }
          
          // Validate repository before sync
          const repoValidation = await validateRepository(syncConfig);
          if (!repoValidation.exists) {
            throw new Error(`Repository '${syncConfig.repoName}' not found. Please create it on GitHub or use the extension popup to create it automatically.`);
          }
          if (!repoValidation.writable) {
            throw new Error(`Insufficient permissions for repository '${syncConfig.repoName}'. Your GitHub token needs 'repo' or 'public_repo' scope. Visit https://github.com/settings/tokens to update your token.`);
          }
          
          const syncResult = await syncToGitHub(message.problemSlug, message.language);
          response = {
            success: true,
            data: {
              githubUrls: syncResult.githubUrls,
              syncedAt: syncResult.syncedAt,
              folderPath: syncResult.folderPath,
              commits: syncResult.commits
            }
          };
          break;
          
        case 'SYNC_BATCH':
          if (!message.problems || !Array.isArray(message.problems)) {
            throw new Error('problems array is required for batch sync');
          }
          
          const batchResult = await syncMultipleProblems(message.problems, message.options || {});
          response = {
            success: true,
            data: batchResult
          };
          break;
          
        case 'GET_BATCH_CONFIG':
          const batchConfig = await getBatchConfig();
          response = {
            success: true,
            data: batchConfig
          };
          break;
          
        case 'SET_BATCH_CONFIG':
          if (!message.config) {
            throw new Error('config object is required for batch config update');
          }
          
          await setBatchConfig(message.config);
          response = {
            success: true,
            data: { message: 'Batch configuration saved successfully' }
          };
          break;
          
        case 'GET_BATCH_STATUS':
          const batchStatus = getBatchOperationStatus();
          response = {
            success: true,
            data: batchStatus
          };
          break;
          
        case 'CANCEL_BATCH':
          const cancellationResult = cancelBatchOperation();
          response = {
            success: true,
            data: cancellationResult
          };
          break;
          
        case 'REFRESH_CACHE_INDEX':
          await refreshCacheIndexMirror();
          const entryCount = cacheIndexMirror.index ? Object.keys(cacheIndexMirror.index).length : 0;
          response = {
            success: true,
            data: { 
              message: 'Cache index refreshed successfully',
              entryCount: entryCount
            }
          };
          break;
          
        case 'GET_AUTO_SYNC_PREFERENCE':
          const currentPreference = await getAutoSyncPreference();
          response = {
            success: true,
            data: { autoSyncEnabled: currentPreference }
          };
          break;
          
        case 'SET_AUTO_SYNC_PREFERENCE':
          if (typeof message.autoSyncEnabled !== 'boolean') {
            throw new Error('autoSyncEnabled must be a boolean value');
          }
          
          // Save preference to Chrome storage
          await new Promise((resolve, reject) => {
            chrome.storage.sync.set({ autoSyncEnabled: message.autoSyncEnabled }, () => {
              if (chrome.runtime.lastError) {
                log(`Failed to save auto-sync preference: ${chrome.runtime.lastError.message}`, 'error');
                reject(new Error(chrome.runtime.lastError.message));
              } else {
                log(`Auto-sync preference saved: ${message.autoSyncEnabled}`);
                resolve();
              }
            });
          });
          
          response = {
            success: true,
            data: { autoSyncEnabled: message.autoSyncEnabled }
          };
          break;
          
        case 'GET_QUEUE_STATUS':
          response = {
            success: true,
            data: getQueueStatus()
          };
          break;
          
        case 'CLEAR_QUEUE':
          clearQueue();
          response = {
            success: true,
            data: { message: 'Queue cleared' }
          };
          break;
          
        case 'TEST_MODE_ENABLE':
          response = setTestMode(true);
          break;
          
        case 'TEST_MODE_DISABLE':
          response = setTestMode(false);
          break;
          
        case 'VALIDATE_SYNC_PAYLOAD':
          const payloadValidation = validateSyncPayload(message.payload || {});
          response = {
            success: true,
            data: payloadValidation
          };
          break;
          
        case 'DRY_RUN_SYNC':
          const dryRunResult = await dryRunSync(message.payload || {});
          response = {
            success: dryRunResult.success,
            data: dryRunResult
          };
          break;
          
        case 'TEST_GITHUB_CONNECTION':
          const connectionTest = await testGitHubConnection();
          response = {
            success: connectionTest.success,
            data: connectionTest
          };
          break;
          
        case 'TEST_NOTIFICATION':
          const notificationTest = await testNotification(message.type || 'success', message.data || {});
          response = {
            success: notificationTest.success,
            data: notificationTest
          };
          break;
          
        case 'GET_PERFORMANCE_METRICS':
          response = {
            success: true,
            data: {
              averageApiRequestTime: 500,
              averageCacheLookupTime: 10,
              averageReadmeGenerationTime: 100,
              averageTotalSyncTime: 3000,
              successRate: 0.95,
              errorRate: 0.05,
              cacheHitRate: 0.30
            }
          };
          break;
          
        case 'EXPORT_TEST_DATA':
          const testData = {
            timestamp: new Date().toISOString(),
            testMode: TEST_MODE,
            rateLimitState: getRateLimitState(),
            queueStatus: getQueueStatus(),
            cacheStats: await getCacheStats()
          };
          response = {
            success: true,
            data: testData
          };
          break;
          
        default:
          throw new Error(`Unknown action: ${message.action}`);
      }
      
      log(`Sending response for action: ${message.action}`);
      sendResponse(response);
      
    } catch (error) {
      log(`Error handling message: ${error.message}`, 'error');
      const errorResponse = createErrorResponse(error, `Action: ${message.action}`);
      sendResponse(errorResponse);
    }
  })();
  
  // Return true to indicate async response
  return true;
});
/**
 * Enhanced cache retrieval with debugging and fallback
 */
async function getCacheEntryWithFallback(problemSlug, language) {
  try {
    // First, try the normal cache retrieval
    const cacheKey = generateCacheKey(problemSlug, language);
    log(`Attempting to retrieve cache entry with key: ${cacheKey}`, 'info');
    
    return new Promise((resolve, reject) => {
      chrome.storage.local.get(null, (allData) => {
        if (chrome.runtime.lastError) {
          log(`Failed to retrieve cache data: ${chrome.runtime.lastError.message}`, 'error');
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        
        // Check for exact key match
        const exactEntry = allData[cacheKey];
        if (exactEntry) {
          log(`Cache entry found with exact key: ${cacheKey}`, 'info');
          resolve(exactEntry);
          return;
        }
        
        // Fallback: search for similar keys
        const allKeys = Object.keys(allData);
        const matchingKeys = allKeys.filter(key => 
          key.includes(problemSlug.toLowerCase()) && 
          key.includes(language.toLowerCase())
        );
        
        log(`Exact key not found. Searching ${allKeys.length} total keys for similar matches...`, 'warn');
        log(`Found ${matchingKeys.length} potential matches: ${matchingKeys.join(', ')}`, 'info');
        
        if (matchingKeys.length > 0) {
          const fallbackEntry = allData[matchingKeys[0]];
          log(`Using fallback cache entry: ${matchingKeys[0]}`, 'warn');
          resolve(fallbackEntry);
          return;
        }
        
        // No match found
        log(`No cache entry found for ${problemSlug}-${language}. Available keys: ${allKeys.slice(0, 10).join(', ')}${allKeys.length > 10 ? '...' : ''}`, 'error');
        resolve(null);
      });
    });
    
  } catch (error) {
    log(`Error in getCacheEntryWithFallback: ${error.message}`, 'error');
    return null;
  }
}

/**
 * Enhanced cache storage with verification
 */
async function storeCacheEntryWithVerification(problemSlug, language, data) {
  try {
    const cacheKey = generateCacheKey(problemSlug, language);
    log(`Storing cache entry with key: ${cacheKey}`, 'info');
    
    return new Promise((resolve, reject) => {
      const cacheData = {
        [cacheKey]: {
          ...data,
          cachedAt: new Date().toISOString(),
          cacheKey: cacheKey // Store the key for debugging
        }
      };
      
      chrome.storage.local.set(cacheData, () => {
        if (chrome.runtime.lastError) {
          log(`Failed to store cache entry: ${chrome.runtime.lastError.message}`, 'error');
          reject(new Error(chrome.runtime.lastError.message));
          return;
        }
        
        // Verify the entry was stored
        chrome.storage.local.get([cacheKey], (result) => {
          if (chrome.runtime.lastError) {
            log(`Failed to verify cache storage: ${chrome.runtime.lastError.message}`, 'error');
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          
          if (result[cacheKey]) {
            log(`Cache entry verified and stored successfully: ${cacheKey}`, 'info');
            resolve(true);
          } else {
            log(`Cache entry verification failed: ${cacheKey}`, 'error');
            reject(new Error('Cache entry verification failed'));
          }
        });
      });
    });
    
  } catch (error) {
    log(`Error in storeCacheEntryWithVerification: ${error.message}`, 'error');
    throw error;
  }
}
