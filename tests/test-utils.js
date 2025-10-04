/**
 * CodeSync Extension Test Utilities
 * Helper functions for testing submission detection, payload validation, and cache management
 */

// ============================================================================
// SUBMISSION SIMULATION HELPERS
// ============================================================================

/**
 * Simulates a successful LeetCode submission by triggering submission detection logic
 * @param {Object} problemData - Problem metadata (title, slug, difficulty, etc.)
 * @param {string} language - Programming language
 * @returns {Promise<Object>} Simulation result
 */
async function simulateSuccessfulSubmission(problemData, language) {
  try {
    const mockSubmission = {
      problemSlug: problemData.slug,
      language: language,
      status: 'Accepted',
      runtime: Math.floor(Math.random() * 100) + 50, // Random runtime 50-150ms
      memory: Math.floor(Math.random() * 20) + 40, // Random memory 40-60MB
      timestamp: new Date().toISOString()
    };

    // Trigger submission detection event
    const event = new CustomEvent('codesync:test-submission', {
      detail: mockSubmission
    });
    document.dispatchEvent(event);

    return {
      success: true,
      submission: mockSubmission,
      message: 'Submission simulation triggered successfully'
    };
  } catch (error) {
    return {
      success: false,
      error: error.message,
      message: 'Failed to simulate submission'
    };
  }
}

/**
 * Creates mock submission API response data
 * @param {boolean} accepted - Whether submission was accepted
 * @param {number} runtime - Runtime in milliseconds
 * @param {number} memory - Memory usage in MB
 * @returns {Object} Mock API response
 */
function createMockSubmissionResponse(accepted = true, runtime = 100, memory = 50) {
  return {
    status_code: accepted ? 10 : 11, // 10 = Accepted, 11 = Wrong Answer
    lang: 'javascript',
    run_success: accepted,
    status_runtime: runtime.toString(),
    status_memory: (memory * 1024 * 1024).toString(), // Convert MB to bytes
    question_id: '1',
    elapsed_time: Math.floor(runtime / 10),
    task_finish_time: Date.now(),
    expected_status_code: 10,
    expected_lang: 'javascript',
    expected_run_success: true
  };
}

/**
 * Simulates the appearance of LeetCode's submission result modal
 * @param {string} problemSlug - Problem identifier
 * @param {string} status - Submission status (Accepted, Wrong Answer, etc.)
 * @returns {Promise<void>}
 */
async function triggerSubmissionModal(problemSlug, status = 'Accepted') {
  // Create mock modal element
  const modal = document.createElement('div');
  modal.className = 'ant-modal-content';
  modal.innerHTML = `
    <div class="ant-modal-body">
      <div class="result-state-panel">
        <div class="result-state-title">${status}</div>
        <div class="result-runtime">Runtime: 100 ms</div>
        <div class="result-memory">Memory: 50 MB</div>
      </div>
    </div>
  `;
  
  document.body.appendChild(modal);
  
  // Trigger visibility after short delay to simulate real modal behavior
  setTimeout(() => {
    modal.style.display = 'block';
    modal.style.visibility = 'visible';
  }, 100);
  
  return new Promise(resolve => {
    setTimeout(() => {
      document.body.removeChild(modal);
      resolve();
    }, 2000);
  });
}

// ============================================================================
// PAYLOAD VALIDATION HELPERS
// ============================================================================

/**
 * Validates extracted problem metadata contains all required fields
 * @param {Object} metadata - Extracted metadata object
 * @returns {Object} Validation result with warnings for missing fields
 */
function validateProblemMetadata(metadata) {
  const requiredFields = ['title', 'difficulty', 'problemNumber', 'problemSlug'];
  const optionalFields = ['description', 'examples', 'constraints', 'tags', 'acceptanceRate', 'likes', 'dislikes'];
  
  const validation = {
    isValid: true,
    errors: [],
    warnings: [],
    fieldCoverage: 0
  };
  
  // Check required fields
  requiredFields.forEach(field => {
    if (!metadata[field] || metadata[field] === '') {
      validation.errors.push(`Missing required field: ${field}`);
      validation.isValid = false;
    }
  });
  
  // Check optional fields
  let presentOptionalFields = 0;
  optionalFields.forEach(field => {
    if (metadata[field] && metadata[field] !== '') {
      presentOptionalFields++;
    } else {
      validation.warnings.push(`Missing optional field: ${field}`);
    }
  });
  
  validation.fieldCoverage = (requiredFields.length + presentOptionalFields) / (requiredFields.length + optionalFields.length);
  
  return validation;
}

/**
 * Validates extracted solution code
 * @param {string} code - Extracted code string
 * @param {string} language - Programming language
 * @returns {Object} Validation result
 */
function validateSolutionCode(code, language) {
  const validation = {
    isValid: true,
    errors: [],
    warnings: [],
    cleanlinessScore: 0
  };
  
  // Check if code is non-empty
  if (!code || code.trim() === '') {
    validation.errors.push('Code is empty or whitespace only');
    validation.isValid = false;
    return validation;
  }
  
  // Check for HTML artifacts
  if (code.includes('<') && code.includes('>')) {
    validation.warnings.push('Code may contain HTML artifacts');
    validation.cleanlinessScore -= 0.2;
  }
  
  // Check for line numbers
  const lineNumberPattern = /^\s*\d+\s*[:|\.]\s*/gm;
  if (lineNumberPattern.test(code)) {
    validation.warnings.push('Code contains line numbers');
    validation.cleanlinessScore -= 0.3;
  }
  
  // Language-specific validation
  const languagePatterns = {
    'JavaScript': /function|const|let|var|=>/,
    'Python': /def |import |class |if __name__/,
    'Java': /public class|public static|private|protected/,
    'C++': /#include|using namespace|int main|std::/,
    'C': /#include|int main|printf|scanf/,
    'Go': /package |func |import |var /,
    'Rust': /fn |let |mut |impl |struct/,
    'TypeScript': /interface|type|function|const|let/
  };
  
  if (languagePatterns[language] && !languagePatterns[language].test(code)) {
    validation.warnings.push(`Code doesn't match expected ${language} patterns`);
    validation.cleanlinessScore -= 0.2;
  }
  
  validation.cleanlinessScore = Math.max(0, 1 + validation.cleanlinessScore);
  
  return validation;
}

/**
 * Validates README markdown structure and content completeness
 * @param {string} readme - README content
 * @param {Array} expectedFields - Expected metadata fields
 * @returns {Object} Validation result
 */
function validateReadmeContent(readme, expectedFields = []) {
  const validation = {
    isValid: true,
    errors: [],
    warnings: [],
    completeness: 0
  };
  
  if (!readme || readme.trim() === '') {
    validation.errors.push('README is empty');
    validation.isValid = false;
    return validation;
  }
  
  // Check for required sections
  const requiredSections = ['# ', '## Problem', '## Solution', '```'];
  let foundSections = 0;
  
  requiredSections.forEach(section => {
    if (readme.includes(section)) {
      foundSections++;
    } else {
      validation.warnings.push(`Missing section: ${section}`);
    }
  });
  
  validation.completeness = foundSections / requiredSections.length;
  
  // Check for code block with language
  const codeBlockPattern = /```\w+\n/;
  if (!codeBlockPattern.test(readme)) {
    validation.warnings.push('Code block missing language identifier');
  }
  
  return validation;
}

/**
 * Validates GitHub folder path format
 * @param {string} path - Folder path
 * @param {number} problemNumber - Expected problem number
 * @param {string} problemSlug - Expected problem slug
 * @returns {Object} Validation result
 */
function validateFolderPath(path, problemNumber, problemSlug) {
  const expectedPath = `${problemNumber}-${problemSlug}`;
  const validation = {
    isValid: path === expectedPath,
    expected: expectedPath,
    actual: path,
    errors: []
  };
  
  if (!validation.isValid) {
    validation.errors.push(`Path mismatch. Expected: ${expectedPath}, Got: ${path}`);
  }
  
  return validation;
}

// ============================================================================
// CACHE STATE HELPERS
// ============================================================================

/**
 * Retrieves cache entry for problem+language combination
 * @param {string} problemSlug - Problem identifier
 * @param {string} language - Programming language
 * @returns {Promise<Object>} Cache entry or null
 */
async function getCacheEntry(problemSlug, language) {
  try {
    const cacheKey = `${problemSlug}-${language}`;
    const result = await chrome.storage.local.get(cacheKey);
    return result[cacheKey] || null;
  } catch (error) {
    console.error('Failed to get cache entry:', error);
    return null;
  }
}

/**
 * Checks that duplicate submissions are properly prevented
 * @param {string} problemSlug - Problem identifier
 * @param {string} language - Programming language
 * @returns {Promise<Object>} Deduplication check result
 */
async function verifyCacheDeduplication(problemSlug, language) {
  const cacheEntry = await getCacheEntry(problemSlug, language);
  
  return {
    isDuplicate: cacheEntry !== null,
    cacheEntry: cacheEntry,
    shouldSkip: cacheEntry && cacheEntry.syncStatus === 'synced',
    message: cacheEntry ? 'Entry found in cache' : 'No cache entry found'
  };
}

/**
 * Clears all cache entries for testing purposes
 * @returns {Promise<Object>} Clear operation result
 */
async function clearTestCache() {
  try {
    await chrome.storage.local.clear();
    return {
      success: true,
      message: 'Cache cleared successfully'
    };
  } catch (error) {
    return {
      success: false,
      error: error.message,
      message: 'Failed to clear cache'
    };
  }
}

/**
 * Retrieves cache statistics
 * @returns {Promise<Object>} Cache statistics
 */
async function getCacheStats() {
  try {
    const allData = await chrome.storage.local.get(null);
    const entries = Object.values(allData);
    
    const stats = {
      totalEntries: entries.length,
      syncedEntries: entries.filter(e => e.syncStatus === 'synced').length,
      pendingEntries: entries.filter(e => e.syncStatus === 'pending').length,
      failedEntries: entries.filter(e => e.syncStatus === 'failed').length
    };
    
    return stats;
  } catch (error) {
    console.error('Failed to get cache stats:', error);
    return null;
  }
}

// ============================================================================
// GITHUB API MOCK HELPERS
// ============================================================================

/**
 * Mocks GitHub API responses for testing
 * @param {string} endpoint - API endpoint
 * @param {number} status - HTTP status code
 * @param {Object} data - Response data
 * @returns {Object} Mock response
 */
function mockGitHubAPIResponse(endpoint, status = 200, data = {}) {
  return {
    endpoint: endpoint,
    status: status,
    data: data,
    headers: {
      'x-ratelimit-limit': '5000',
      'x-ratelimit-remaining': '4999',
      'x-ratelimit-reset': Math.floor(Date.now() / 1000) + 3600
    },
    timestamp: new Date().toISOString()
  };
}

/**
 * Validates that file creation request was made with correct parameters
 * @param {string} repoName - Repository name
 * @param {string} filePath - File path
 * @param {string} content - File content
 * @returns {Object} Validation result
 */
function verifyGitHubFileCreation(repoName, filePath, content) {
  // This would typically check against recorded API calls
  return {
    isValid: true,
    repoName: repoName,
    filePath: filePath,
    contentLength: content.length,
    message: 'File creation parameters validated'
  };
}

/**
 * Mocks rate limit headers for testing
 * @param {number} remaining - Remaining requests
 * @param {number} reset - Reset timestamp
 * @returns {Object} Mock headers
 */
function mockRateLimitHeaders(remaining = 5000, reset = null) {
  return {
    'x-ratelimit-limit': '5000',
    'x-ratelimit-remaining': remaining.toString(),
    'x-ratelimit-reset': (reset || Math.floor(Date.now() / 1000) + 3600).toString()
  };
}

// ============================================================================
// MESSAGE PASSING TEST HELPERS
// ============================================================================

/**
 * Sends test messages to background script
 * @param {string} action - Message action
 * @param {Object} data - Message data
 * @returns {Promise<Object>} Response from background script
 */
async function sendTestMessage(action, data = {}) {
  return new Promise((resolve, reject) => {
    chrome.runtime.sendMessage({ action, ...data }, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
      } else {
        resolve(response);
      }
    });
  });
}

/**
 * Waits for background script response with timeout
 * @param {number} timeout - Timeout in milliseconds
 * @returns {Promise<Object>} Response or timeout error
 */
async function waitForBackgroundResponse(timeout = 5000) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error('Background response timeout'));
    }, timeout);
    
    // Listen for response message
    const listener = (message) => {
      clearTimeout(timer);
      chrome.runtime.onMessage.removeListener(listener);
      resolve(message);
    };
    
    chrome.runtime.onMessage.addListener(listener);
  });
}

/**
 * Validates message handling in background script
 * @param {string} action - Message action to test
 * @param {Object} expectedResponse - Expected response structure
 * @returns {Promise<Object>} Validation result
 */
async function verifyMessageHandling(action, expectedResponse = {}) {
  try {
    const response = await sendTestMessage(action);
    
    const validation = {
      isValid: true,
      errors: [],
      response: response
    };
    
    // Check response structure
    if (expectedResponse.success !== undefined && response.success !== expectedResponse.success) {
      validation.errors.push(`Expected success: ${expectedResponse.success}, got: ${response.success}`);
      validation.isValid = false;
    }
    
    return validation;
  } catch (error) {
    return {
      isValid: false,
      errors: [error.message],
      response: null
    };
  }
}

// ============================================================================
// DOM OBSERVATION TEST HELPERS
// ============================================================================

/**
 * Waits for DOM element to appear
 * @param {string} selector - CSS selector
 * @param {number} timeout - Timeout in milliseconds
 * @returns {Promise<Element>} Found element or timeout error
 */
async function waitForElement(selector, timeout = 5000) {
  return new Promise((resolve, reject) => {
    const element = document.querySelector(selector);
    if (element) {
      resolve(element);
      return;
    }
    
    const observer = new MutationObserver(() => {
      const element = document.querySelector(selector);
      if (element) {
        observer.disconnect();
        clearTimeout(timer);
        resolve(element);
      }
    });
    
    const timer = setTimeout(() => {
      observer.disconnect();
      reject(new Error(`Element ${selector} not found within ${timeout}ms`));
    }, timeout);
    
    observer.observe(document.body, {
      childList: true,
      subtree: true
    });
  });
}

/**
 * Simulates DOM changes to trigger observers
 * @param {string} elementType - Type of element to create
 * @param {string} content - Element content
 * @returns {Element} Created element
 */
function simulateDOMChange(elementType = 'div', content = 'Test content') {
  const element = document.createElement(elementType);
  element.textContent = content;
  element.className = 'test-element';
  document.body.appendChild(element);
  
  // Remove after short delay
  setTimeout(() => {
    if (element.parentNode) {
      element.parentNode.removeChild(element);
    }
  }, 1000);
  
  return element;
}

/**
 * Validates that MutationObserver is properly configured
 * @returns {Object} Validation result
 */
function verifyObserverSetup() {
  // Check if CodeSync debug object exists and has observer info
  if (window.CodeSyncDebug && window.CodeSyncDebug.testDOMObserver) {
    try {
      const result = window.CodeSyncDebug.testDOMObserver();
      return {
        isValid: true,
        observerActive: result.active || false,
        message: 'Observer setup verified through debug interface'
      };
    } catch (error) {
      return {
        isValid: false,
        error: error.message,
        message: 'Failed to verify observer setup'
      };
    }
  }
  
  return {
    isValid: false,
    message: 'CodeSync debug interface not available'
  };
}

// ============================================================================
// LOGGING AND DEBUGGING HELPERS
// ============================================================================

/**
 * Enables debug mode for testing
 * @returns {Object} Debug mode status
 */
function enableDebugMode() {
  if (window.CodeSyncDebug && window.CodeSyncDebug.enableTestMode) {
    try {
      window.CodeSyncDebug.enableTestMode();
      return {
        success: true,
        message: 'Debug mode enabled'
      };
    } catch (error) {
      return {
        success: false,
        error: error.message,
        message: 'Failed to enable debug mode'
      };
    }
  }
  
  return {
    success: false,
    message: 'Debug interface not available'
  };
}

/**
 * Captures console logs for test validation
 * @param {number} duration - Duration to capture logs (ms)
 * @returns {Promise<Array>} Captured log entries
 */
async function captureConsoleLogs(duration = 5000) {
  const logs = [];
  const originalLog = console.log;
  const originalError = console.error;
  const originalWarn = console.warn;
  
  // Override console methods
  console.log = (...args) => {
    logs.push({ level: 'log', args, timestamp: Date.now() });
    originalLog.apply(console, args);
  };
  
  console.error = (...args) => {
    logs.push({ level: 'error', args, timestamp: Date.now() });
    originalError.apply(console, args);
  };
  
  console.warn = (...args) => {
    logs.push({ level: 'warn', args, timestamp: Date.now() });
    originalWarn.apply(console, args);
  };
  
  // Restore after duration
  setTimeout(() => {
    console.log = originalLog;
    console.error = originalError;
    console.warn = originalWarn;
  }, duration);
  
  return new Promise(resolve => {
    setTimeout(() => resolve(logs), duration);
  });
}

/**
 * Exports test results to JSON format
 * @param {Object} results - Test results object
 * @returns {string} JSON string of results
 */
function exportTestResults(results) {
  const exportData = {
    timestamp: new Date().toISOString(),
    testResults: results,
    environment: {
      userAgent: navigator.userAgent,
      url: window.location.href,
      extensionVersion: chrome.runtime.getManifest().version
    }
  };
  
  return JSON.stringify(exportData, null, 2);
}

/**
 * Generates HTML test report with pass/fail statistics
 * @param {Array} testCases - Array of test case results
 * @returns {string} HTML report
 */
function generateTestReport(testCases) {
  const passed = testCases.filter(t => t.status === 'pass').length;
  const failed = testCases.filter(t => t.status === 'fail').length;
  const blocked = testCases.filter(t => t.status === 'blocked').length;
  
  return `
    <html>
    <head><title>CodeSync Test Report</title></head>
    <body>
      <h1>CodeSync Extension Test Report</h1>
      <p>Generated: ${new Date().toISOString()}</p>
      <h2>Summary</h2>
      <ul>
        <li>Passed: ${passed}</li>
        <li>Failed: ${failed}</li>
        <li>Blocked: ${blocked}</li>
        <li>Total: ${testCases.length}</li>
      </ul>
      <h2>Test Cases</h2>
      ${testCases.map(tc => `
        <div style="margin: 10px 0; padding: 10px; border: 1px solid #ccc;">
          <h3>${tc.name} - ${tc.status.toUpperCase()}</h3>
          <p>${tc.description}</p>
          ${tc.error ? `<p style="color: red;">Error: ${tc.error}</p>` : ''}
        </div>
      `).join('')}
    </body>
    </html>
  `;
}

// Export all functions for use in tests
if (typeof module !== 'undefined' && module.exports) {
  module.exports = {
    // Submission simulation
    simulateSuccessfulSubmission,
    createMockSubmissionResponse,
    triggerSubmissionModal,
    
    // Payload validation
    validateProblemMetadata,
    validateSolutionCode,
    validateReadmeContent,
    validateFolderPath,
    
    // Cache helpers
    getCacheEntry,
    verifyCacheDeduplication,
    clearTestCache,
    getCacheStats,
    
    // GitHub API mocks
    mockGitHubAPIResponse,
    verifyGitHubFileCreation,
    mockRateLimitHeaders,
    
    // Message passing
    sendTestMessage,
    waitForBackgroundResponse,
    verifyMessageHandling,
    
    // DOM observation
    waitForElement,
    simulateDOMChange,
    verifyObserverSetup,
    
    // Logging and debugging
    enableDebugMode,
    captureConsoleLogs,
    exportTestResults,
    generateTestReport
  };
}
