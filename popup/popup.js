// CodeSync Popup JavaScript
// Handles GitHub configuration with Chrome storage API integration

// DOM element references
const githubTokenInput = document.getElementById('github-token');
const repoNameInput = document.getElementById('repo-name');
const saveBtn = document.getElementById('save-btn');
const statusMessage = document.getElementById('status-message');

// New UI element references
const syncCurrentBtn = document.getElementById('sync-current-btn');
const clearCacheBtn = document.getElementById('clear-cache-btn');
const syncStatusContainer = document.getElementById('sync-status-container');
const syncStatusText = document.getElementById('sync-status-text');
const syncProgress = document.getElementById('sync-progress');
const statTotal = document.getElementById('stat-total');
const statSynced = document.getElementById('stat-synced');
const statPending = document.getElementById('stat-pending');
const statFailed = document.getElementById('stat-failed');
const statStorage = document.getElementById('stat-storage');
const statRateLimit = document.getElementById('stat-rate-limit');
const statRateReset = document.getElementById('stat-rate-reset');
const statQueuePending = document.getElementById('stat-queue-pending');
const statQueueHigh = document.getElementById('stat-queue-high');
const statQueueStatus = document.getElementById('stat-queue-status');
const refreshSyncsBtn = document.getElementById('refresh-syncs-btn');
const emptySyncsMessage = document.getElementById('empty-syncs-message');
const syncsList = document.getElementById('syncs-list');
const autoSyncToggle = document.getElementById('auto-sync-toggle');
const autoSyncIndicator = document.getElementById('auto-sync-indicator');
const autoSyncText = document.getElementById('auto-sync-text');
const testRepoBtn = document.getElementById('test-repo-btn');
const repoStatusContainer = document.getElementById('repo-status-container');
const repoStatusIcon = document.getElementById('repo-status-icon');
const repoStatusText = document.getElementById('repo-status-text');
const createRepoBtn = document.getElementById('create-repo-btn');
const statRepoName = document.getElementById('stat-repo-name');
const statRepoStatus = document.getElementById('stat-repo-status');

// Batch configuration DOM references
const batchSizeInput = document.getElementById('batch-size-input');
const enableChunkingCheckbox = document.getElementById('enable-chunking-checkbox');
const chunkSizeInput = document.getElementById('chunk-size-input');
const enableMemoryMonitoringCheckbox = document.getElementById('enable-memory-monitoring-checkbox');
const saveBatchConfigBtn = document.getElementById('save-batch-config-btn');
const batchProgressBar = document.getElementById('batch-progress-bar');
const batchProgressPercentage = document.getElementById('batch-progress-percentage');
const batchDetailsContainer = document.getElementById('batch-details-container');
const batchCurrentTotal = document.getElementById('batch-current-total');
const batchChunkProgress = document.getElementById('batch-chunk-progress');
const batchTimeRemaining = document.getElementById('batch-time-remaining');
const batchThroughput = document.getElementById('batch-throughput');
const cancelBatchBtn = document.getElementById('cancel-batch-btn');
const memoryStatsContainer = document.getElementById('memory-stats-container');
const memoryCurrent = document.getElementById('memory-current');
const memoryGrowth = document.getElementById('memory-growth');
const memoryWarningMessage = document.getElementById('memory-warning-message');
const statBatchSize = document.getElementById('stat-batch-size');
const statBatchStatus = document.getElementById('stat-batch-status');

// Error message templates for repository issues
const REPO_ERROR_MESSAGES = {
  NOT_FOUND: 'Repository not found. Please verify the name or create it.',
  NO_WRITE_ACCESS: 'You don\'t have write access. Check token permissions.',
  INVALID_TOKEN: 'GitHub token is invalid or expired. Please update it.',
  INVALID_FORMAT: 'Repository name must be in format: username/repository',
  CREATION_FAILED: 'Failed to create repository. Please try again or create it manually.',
  SCOPE_INSUFFICIENT: 'Token lacks required scope. Please add \'repo\' or \'public_repo\' scope.'
};

/**
 * Send message to background script with Promise wrapper
 * @param {string} action - Action type to send
 * @param {Object} data - Data payload (optional)
 * @returns {Promise<Object>} Response from background script
 */
async function sendMessageToBackground(action, data = {}) {
  return new Promise((resolve, reject) => {
    const message = { action, ...data };
    
    chrome.runtime.sendMessage(message, (response) => {
      if (chrome.runtime.lastError) {
        reject(new Error(chrome.runtime.lastError.message));
        return;
      }
      
      if (!response) {
        reject(new Error('No response received from background script'));
        return;
      }
      
      if (response.success === false) {
        reject(new Error(response.error || 'Background script returned error'));
        return;
      }
      
      resolve(response);
    });
  });
}

// Load saved configuration on popup open
document.addEventListener('DOMContentLoaded', async function() {
  try {
    chrome.storage.sync.get(['githubToken', 'repoName'], function(result) {
      if (chrome.runtime.lastError) {
        console.error('CodeSync:', chrome.runtime.lastError);
        return;
      }
      
      // Populate input fields with saved values if they exist
      if (result.githubToken) {
        githubTokenInput.value = result.githubToken;
      }
      if (result.repoName) {
        repoNameInput.value = result.repoName;
      }
    });
    
    // Load auto-sync preference
    await loadAutoSyncPreference();
    
    // Load batch configuration
    await loadBatchConfig();
    
    // Load cache data and sync status
    await refreshData();
    
    // Fetch initial rate limit status
    fetchRateLimitStatus().then(rateLimitStatus => {
      if (rateLimitStatus) {
        displayRateLimitStatus(rateLimitStatus);
      }
    });
    
    // Fetch initial queue status
    fetchQueueStatus().then(queueStatus => {
      if (queueStatus) {
        displayQueueStatus(queueStatus);
      }
    });
  } catch (error) {
    console.error('CodeSync:', error);
  }
});

// Form validation function
function validateForm() {
  const token = githubTokenInput.value.trim();
  const repoName = repoNameInput.value.trim();
  
  if (!token) {
    return {
      isValid: false,
      errorMessage: 'GitHub Personal Access Token is required'
    };
  }
  
  if (!repoName) {
    return {
      isValid: false,
      errorMessage: 'Repository name is required'
    };
  }
  
  // Validate repository name format (username/repo)
  const repoRegex = /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/;
  if (!repoRegex.test(repoName)) {
    return {
      isValid: false,
      errorMessage: 'Repository name must be in format: username/repository'
    };
  }
  
  return {
    isValid: true,
    errorMessage: null
  };
}

// Enhanced status message display function
function showStatus(message, type, suggestion = null, helpUrl = null) {
  statusMessage.textContent = message;
  statusMessage.className = `status-message ${type}`;
  
  // Clean up any existing suggestion/help elements
  const existingSuggestion = statusMessage.querySelector('.status-message-suggestion');
  const existingHelpLink = statusMessage.querySelector('.status-message-help-link');
  if (existingSuggestion) existingSuggestion.remove();
  if (existingHelpLink) existingHelpLink.remove();
  
  // Add suggestion if provided
  if (suggestion) {
    const suggestionElement = document.createElement('div');
    suggestionElement.className = 'status-message-suggestion';
    suggestionElement.textContent = suggestion;
    statusMessage.appendChild(suggestionElement);
  }
  
  // Add help link if provided
  if (helpUrl) {
    const helpLink = document.createElement('a');
    helpLink.className = 'status-message-help-link';
    helpLink.href = helpUrl;
    helpLink.target = '_blank';
    helpLink.textContent = 'Learn more →';
    statusMessage.appendChild(helpLink);
  }
  
  // Auto-hide message (5 seconds for errors, 3 seconds for others)
  const hideTimeout = type === 'error' ? 5000 : 3000;
  setTimeout(() => {
    statusMessage.classList.add('hidden');
    // Clean up added elements
    const suggestion = statusMessage.querySelector('.status-message-suggestion');
    const helpLink = statusMessage.querySelector('.status-message-help-link');
    if (suggestion) suggestion.remove();
    if (helpLink) helpLink.remove();
  }, hideTimeout);
}

/**
 * Show enhanced error with structured error data
 */
function showEnhancedError(errorData) {
  if (!errorData) return;
  
  // Display main error message
  statusMessage.textContent = errorData.message || errorData.error || 'An error occurred';
  statusMessage.className = 'status-message error';
  
  // Create suggestion element if suggestion exists
  if (errorData.suggestion) {
    const suggestionElement = document.createElement('div');
    suggestionElement.className = 'status-message-suggestion';
    suggestionElement.textContent = errorData.suggestion;
    statusMessage.appendChild(suggestionElement);
  }
  
  // Create help link if helpUrl exists
  if (errorData.helpUrl) {
    const helpLink = document.createElement('a');
    helpLink.className = 'status-message-help-link';
    helpLink.href = errorData.helpUrl;
    helpLink.target = '_blank';
    helpLink.textContent = 'Learn more →';
    statusMessage.appendChild(helpLink);
  }
  
  // Auto-hide after 5 seconds for errors (longer than success messages)
  setTimeout(() => {
    statusMessage.classList.add('hidden');
    // Clean up added elements
    const suggestion = statusMessage.querySelector('.status-message-suggestion');
    const helpLink = statusMessage.querySelector('.status-message-help-link');
    if (suggestion) suggestion.remove();
    if (helpLink) helpLink.remove();
  }, 5000);
}

/**
 * Show actionable error with individual parameters
 */
function showActionableError(message, suggestion = null, helpUrl = null) {
  const errorData = {
    message: message,
    suggestion: suggestion,
    helpUrl: helpUrl
  };
  showEnhancedError(errorData);
}

/**
 * Show batch progress with progress bar and details
 */
function showBatchProgress(progressData) {
  // Show batch details container
  batchDetailsContainer.classList.remove('hidden');
  
  // Update progress bar
  batchProgressBar.style.width = `${progressData.percentage}%`;
  batchProgressPercentage.textContent = `${progressData.percentage}%`;
  
  // Update progress text
  batchCurrentTotal.textContent = `Processing ${progressData.current} of ${progressData.total} problems`;
  
  // Update chunk info if available
  if (progressData.chunkIndex) {
    batchChunkProgress.textContent = `Chunk ${progressData.chunkIndex} of ${progressData.totalChunks || 'N/A'}`;
  }
  
  // Update time estimate if available
  if (progressData.estimatedTimeRemaining) {
    const minutes = Math.ceil(progressData.estimatedTimeRemaining / 60);
    batchTimeRemaining.textContent = `Est. time remaining: ${minutes} minutes`;
  }
  
  // Update throughput if available
  if (progressData.throughput) {
    batchThroughput.textContent = `Speed: ${progressData.throughput} problems/min`;
  }
  
  // Show cancel button
  cancelBatchBtn.classList.remove('hidden');
  
  // Apply appropriate CSS class to progress bar
  if (progressData.percentage === 100) {
    batchProgressBar.classList.add('complete');
  } else if (progressData.status === 'cancelled') {
    batchProgressBar.classList.add('cancelled');
  }
}

/**
 * Hide batch progress display
 */
function hideBatchProgress() {
  batchDetailsContainer.classList.add('hidden');
  batchProgressBar.style.width = '0%';
  batchProgressPercentage.textContent = '0%';
  cancelBatchBtn.classList.add('hidden');
  
  // Reset progress bar classes
  batchProgressBar.classList.remove('complete', 'cancelled');
  
  // Clear text fields
  batchCurrentTotal.textContent = 'Processing 0 of 0 problems';
  batchChunkProgress.textContent = 'Chunk 0 of 0';
  batchTimeRemaining.textContent = 'Est. time remaining: 0 minutes';
  batchThroughput.textContent = 'Speed: 0 problems/min';
}

/**
 * Update batch progress with smooth animation
 */
function updateBatchProgress(progressData) {
  // Smoothly animate progress bar width change
  batchProgressBar.style.width = `${progressData.percentage}%`;
  batchProgressPercentage.textContent = `${progressData.percentage}%`;
  
  // Update all progress text fields
  batchCurrentTotal.textContent = `Processing ${progressData.current} of ${progressData.total} problems`;
  
  if (progressData.chunkIndex) {
    batchChunkProgress.textContent = `Chunk ${progressData.chunkIndex} of ${progressData.totalChunks || 'N/A'}`;
  }
  
  if (progressData.estimatedTimeRemaining) {
    const minutes = Math.ceil(progressData.estimatedTimeRemaining / 60);
    batchTimeRemaining.textContent = `Est. time remaining: ${minutes} minutes`;
  }
  
  if (progressData.throughput) {
    batchThroughput.textContent = `Speed: ${progressData.throughput} problems/min`;
  }
  
  // Apply completion or cancellation classes
  if (progressData.percentage === 100) {
    batchProgressBar.classList.add('complete');
  } else if (progressData.status === 'cancelled') {
    batchProgressBar.classList.add('cancelled');
  }
}

/**
 * Show memory statistics display
 */
function showMemoryStats(memoryData) {
  if (!memoryData) return;
  
  // Show memory stats container
  memoryStatsContainer.classList.remove('hidden');
  
  // Update current memory usage
  memoryCurrent.textContent = `Memory: ${memoryData.current} MB`;
  
  // Calculate and display memory growth
  const growth = memoryData.growth || 0;
  memoryGrowth.textContent = `Growth: ${growth >= 0 ? '+' : ''}${growth} MB`;
  
  // Apply CSS class based on growth rate
  memoryGrowth.classList.remove('normal', 'warning', 'critical');
  if (growth < 10) {
    memoryGrowth.classList.add('normal');
  } else if (growth < 30) {
    memoryGrowth.classList.add('warning');
  } else {
    memoryGrowth.classList.add('critical');
  }
  
  // Show memory warning if threshold exceeded
  if (memoryData.current > 50) { // 50MB threshold
    memoryWarningMessage.classList.remove('hidden');
  } else {
    memoryWarningMessage.classList.add('hidden');
  }
}

/**
 * Hide memory statistics display
 */
function hideMemoryStats() {
  memoryStatsContainer.classList.add('hidden');
  memoryWarningMessage.classList.add('hidden');
  
  // Reset memory text fields
  memoryCurrent.textContent = 'Memory: 0 MB';
  memoryGrowth.textContent = 'Growth: +0 MB';
  memoryGrowth.classList.remove('warning', 'critical');
  memoryGrowth.classList.add('normal');
}

/**
 * Loading State Manager - Centralized loading state management
 */
const LoadingStateManager = {
  // Store original button text for restoration
  originalButtonTexts: new Map(),
  
  /**
   * Set button to loading state
   */
  setButtonLoading(buttonElement, loadingText) {
    if (!buttonElement) return;
    
    // Store original text if not already stored
    if (!this.originalButtonTexts.has(buttonElement)) {
      this.originalButtonTexts.set(buttonElement, buttonElement.textContent);
    }
    
    // Apply loading state
    buttonElement.disabled = true;
    buttonElement.classList.add('loading');
    buttonElement.textContent = loadingText;
  },
  
  /**
   * Reset button from loading state
   */
  resetButton(buttonElement) {
    if (!buttonElement) return;
    
    // Restore original text
    const originalText = this.originalButtonTexts.get(buttonElement);
    if (originalText) {
      buttonElement.textContent = originalText;
      this.originalButtonTexts.delete(buttonElement);
    }
    
    // Remove loading state
    buttonElement.disabled = false;
    buttonElement.classList.remove('loading');
  },
  
  /**
   * Show detailed progress with phase information
   */
  showDetailedProgress(phase, totalPhases, message) {
    // Update sync status text with phase info
    if (syncStatusText) {
      syncStatusText.textContent = `Step ${phase}/${totalPhases}: ${message}`;
    }
    
    // Show sync status container
    if (syncStatusContainer) {
      syncStatusContainer.classList.remove('hidden');
      syncStatusContainer.classList.add('syncing');
    }
    
    // Update progress bar if available
    if (batchProgressBar && phase && totalPhases) {
      const percentage = Math.round((phase / totalPhases) * 100);
      batchProgressBar.style.width = `${percentage}%`;
      if (batchProgressPercentage) {
        batchProgressPercentage.textContent = `${percentage}%`;
      }
    }
  },
  
  /**
   * Hide detailed progress indicator
   */
  hideDetailedProgress() {
    if (syncStatusContainer) {
      syncStatusContainer.classList.add('hidden');
      syncStatusContainer.classList.remove('syncing');
    }
    
    if (syncStatusText) {
      syncStatusText.textContent = 'Ready';
    }
    
    // Reset progress bar
    if (batchProgressBar) {
      batchProgressBar.style.width = '0%';
    }
    if (batchProgressPercentage) {
      batchProgressPercentage.textContent = '0%';
    }
  }
};

// Save configuration function
saveBtn.addEventListener('click', function() {
  const tokenValue = githubTokenInput.value.trim();
  const repoValue = repoNameInput.value.trim();
  
  // Validate form inputs
  const validation = validateForm();
  if (!validation.isValid) {
    showActionableError(
      validation.errorMessage,
      'Please check your input and try again.',
      validation.errorMessage.includes('token') ? 'https://github.com/settings/tokens' : null
    );
    return;
  }
  
  // Use Loading State Manager
  LoadingStateManager.setButtonLoading(saveBtn, 'Saving...');
  LoadingStateManager.showDetailedProgress(1, 4, 'Validating inputs...');
  
  try {
    // Show progress: Saving to storage
    LoadingStateManager.showDetailedProgress(2, 4, 'Saving to storage...');
    
    chrome.storage.sync.set({
      githubToken: tokenValue,
      repoName: repoValue
    }, async function() {
      try {
        if (chrome.runtime.lastError) {
          console.error('CodeSync:', chrome.runtime.lastError);
          showActionableError(
            'Failed to save configuration',
            'Please check your browser permissions and try again.',
            'https://support.google.com/chrome/answer/114662'
          );
        } else {
          // Show progress: Validating token
          LoadingStateManager.showDetailedProgress(3, 4, 'Validating token...');
          
          // Show progress: Checking repository
          LoadingStateManager.showDetailedProgress(4, 4, 'Checking repository...');
          
          showStatus('Configuration saved successfully!', 'success');
          triggerSuccessAnimation('Configuration saved!');
          
          // Validate repository after successful save
          await validateRepositoryStatus();
        }
      } catch (error) {
        console.error('CodeSync:', error);
        showActionableError(
          'Configuration validation failed',
          'Your settings were saved but repository validation failed. Please check your token and repository name.',
          'https://github.com/settings/tokens'
        );
      } finally {
        // Reset button and hide progress
        LoadingStateManager.resetButton(saveBtn);
        LoadingStateManager.hideDetailedProgress();
      }
    });
  } catch (error) {
    console.error('CodeSync:', error);
    showActionableError(
      'Failed to save configuration',
      'Please try again. If the problem persists, check your browser permissions.',
      'https://support.google.com/chrome/answer/114662'
    );
    
    // Reset button and hide progress
    LoadingStateManager.resetButton(saveBtn);
    LoadingStateManager.hideDetailedProgress();
  }
});

// Clear status message when user starts typing
githubTokenInput.addEventListener('input', function() {
  if (!statusMessage.classList.contains('hidden')) {
    statusMessage.classList.add('hidden');
  }
});

repoNameInput.addEventListener('input', function() {
  if (!statusMessage.classList.contains('hidden')) {
    statusMessage.classList.add('hidden');
  }
});

// ============================================================================
// DATA FETCHING FUNCTIONS
// ============================================================================

/**
 * Fetch cache statistics from background script
 */
async function fetchCacheStats() {
  try {
    const response = await chrome.runtime.sendMessage({ action: 'GET_CACHE_STATS' });
    if (response && response.success) {
      return response.data;
    } else {
      throw new Error(response?.error || 'Failed to fetch cache stats');
    }
  } catch (error) {
    console.error('CodeSync:', 'Error fetching cache stats:', error);
    throw error;
  }
}

/**
 * Fetch rate limit status from background script
 */
async function fetchRateLimitStatus() {
  try {
    const response = await sendMessageToBackground('GET_RATE_LIMIT_STATUS');
    
    if (response.success) {
      return response.data;
    } else {
      throw new Error(response.error || 'Failed to fetch rate limit status');
    }
  } catch (error) {
    console.error('CodeSync:', 'Error fetching rate limit status:', error);
    return null;
  }
}

/**
 * Fetch queue status from background script
 */
async function fetchQueueStatus() {
  try {
    const response = await sendMessageToBackground('GET_QUEUE_STATUS');
    
    if (response.success) {
      return response.data;
    } else {
      throw new Error(response.error || 'Failed to fetch queue status');
    }
  } catch (error) {
    console.error('CodeSync:', 'Error fetching queue status:', error);
    return null;
  }
}

/**
 * Fetch cached problems from background script
 */
async function fetchCachedProblems() {
  try {
    const response = await chrome.runtime.sendMessage({ action: 'GET_CACHED_PROBLEMS' });
    if (response && response.success) {
      return response.data;
    } else {
      throw new Error(response?.error || 'Failed to fetch cached problems');
    }
  } catch (error) {
    console.error('CodeSync:', 'Error fetching cached problems:', error);
    throw error;
  }
}

/**
 * Load batch configuration from background script
 */
async function loadBatchConfig() {
  try {
    const response = await sendMessageToBackground('GET_BATCH_CONFIG');
    if (response && response.success) {
      const config = response.data;
      
      // Populate form fields
      batchSizeInput.value = config.batchSize;
      enableChunkingCheckbox.checked = config.enableChunking;
      chunkSizeInput.value = config.chunkSize;
      chunkSizeInput.disabled = !config.enableChunking;
      enableMemoryMonitoringCheckbox.checked = config.enableMemoryMonitoring;
      
      // Update statistics display
      statBatchSize.textContent = config.batchSize;
      
      console.log('CodeSync:', 'Batch configuration loaded:', config);
    } else {
      throw new Error(response?.error || 'Failed to load batch configuration');
    }
  } catch (error) {
    console.error('CodeSync:', 'Error loading batch config:', error);
    // Set default values on error
    batchSizeInput.value = 10;
    enableChunkingCheckbox.checked = true;
    chunkSizeInput.value = 5;
    chunkSizeInput.disabled = false;
    enableMemoryMonitoringCheckbox.checked = true;
    statBatchSize.textContent = '10';
  }
}

/**
 * Save batch configuration to background script
 */
async function handleSaveBatchConfig() {
  try {
    // Validate batch size
    const batchSize = parseInt(batchSizeInput.value);
    if (isNaN(batchSize) || batchSize < 1 || batchSize > 50) {
      showStatus('Batch size must be between 1 and 50', 'error');
      return;
    }
    
    // Validate chunk size
    const chunkSize = parseInt(chunkSizeInput.value);
    if (isNaN(chunkSize) || chunkSize < 1 || chunkSize > batchSize) {
      showStatus(`Chunk size must be between 1 and ${batchSize}`, 'error');
      return;
    }
    
    // Create config object
    const config = {
      batchSize: batchSize,
      chunkSize: chunkSize,
      enableChunking: enableChunkingCheckbox.checked,
      enableMemoryMonitoring: enableMemoryMonitoringCheckbox.checked
    };
    
    // Save to background
    const response = await sendMessageToBackground('SET_BATCH_CONFIG', { config });
    if (response && response.success) {
      showStatus('Batch settings saved successfully', 'success');
      statBatchSize.textContent = batchSize;
      
      // Refresh batch status display
      await fetchBatchStatus();
    } else {
      throw new Error(response?.error || 'Failed to save batch configuration');
    }
  } catch (error) {
    console.error('CodeSync:', 'Error saving batch config:', error);
    showStatus(`Error saving batch settings: ${error.message}`, 'error');
  }
}

/**
 * Fetch current batch operation status
 */
async function fetchBatchStatus() {
  try {
    const response = await sendMessageToBackground('GET_BATCH_STATUS');
    if (response && response.success) {
      const status = response.data;
      
      // Update batch status display
      if (status.isRunning) {
        statBatchStatus.textContent = 'Running';
        statBatchStatus.className = 'stat-value batch-status-running';
      } else if (status.isCancelled) {
        statBatchStatus.textContent = 'Cancelled';
        statBatchStatus.className = 'stat-value batch-status-cancelled';
      } else {
        statBatchStatus.textContent = 'Idle';
        statBatchStatus.className = 'stat-value batch-status-idle';
      }
      
      return status;
    } else {
      throw new Error(response?.error || 'Failed to fetch batch status');
    }
  } catch (error) {
    console.error('CodeSync:', 'Error fetching batch status:', error);
    return null;
  }
}

/**
 * Get current active tab ID
 */
async function getCurrentTabId() {
  try {
    const tabs = await chrome.tabs.query({ active: true, currentWindow: true });
    return tabs[0]?.id;
  } catch (error) {
    console.error('CodeSync:', 'Error getting current tab:', error);
    throw error;
  }
}

// ============================================================================
// DISPLAY/RENDER FUNCTIONS
// ============================================================================

/**
 * Display cache statistics in the UI
 */
function displayCacheStats(stats) {
  try {
    statTotal.textContent = stats.totalEntries || 0;
    statSynced.textContent = stats.syncedEntries || 0;
    statPending.textContent = stats.pendingEntries || 0;
    statFailed.textContent = stats.failedEntries || 0;
    
    // Calculate storage usage percentage
    const usagePercent = stats.storageUsage ? 
      Math.round((stats.storageUsage.used / stats.storageUsage.total) * 100) : 0;
    statStorage.textContent = `${usagePercent}%`;
    
    console.log('CodeSync:', 'Cache stats displayed:', stats);
  } catch (error) {
    console.error('CodeSync:', 'Error displaying cache stats:', error);
  }
}

/**
 * Display recent syncs in the UI
 */
function displayRecentSyncs(problems) {
  try {
    // Filter and sort synced problems
    const syncedProblems = problems
      .filter(problem => problem.syncStatus === 'synced')
      .sort((a, b) => new Date(b.syncedAt) - new Date(a.syncedAt))
      .slice(0, 10); // Show only last 10 syncs
    
    // Clear existing list
    syncsList.innerHTML = '';
    
    if (syncedProblems.length === 0) {
      emptySyncsMessage.classList.remove('hidden');
      syncsList.classList.add('hidden');
    } else {
      emptySyncsMessage.classList.add('hidden');
      syncsList.classList.remove('hidden');
      
      // Create list items
      syncedProblems.forEach(problem => {
        const listItem = createSyncListItem(problem);
        syncsList.appendChild(listItem);
      });
    }
    
    console.log('CodeSync:', `Displayed ${syncedProblems.length} recent syncs`);
  } catch (error) {
    console.error('CodeSync:', 'Error displaying recent syncs:', error);
  }
}

/**
 * Create a sync list item element
 */
function createSyncListItem(problem) {
  const item = document.createElement('div');
  item.className = 'sync-item fade-in';
  
  const title = problem.problemTitle || problem.problemSlug || 'Unknown Problem';
  const number = problem.problemNumber ? `#${problem.problemNumber}` : '';
  const language = problem.language || 'Unknown';
  const difficulty = problem.difficulty || 'Unknown';
  const timestamp = formatTimestamp(problem.syncedAt);
  const difficultyClass = formatDifficulty(difficulty);
  
  item.innerHTML = `
    <div class="sync-item-header">
      <div class="sync-item-title">${number} ${title}</div>
      ${problem.githubUrl ? `<a href="${problem.githubUrl}" target="_blank" class="github-link">🔗</a>` : ''}
    </div>
    <div class="sync-item-meta">
      <span class="badge badge-language">${language}</span>
      <span class="badge badge-difficulty ${difficultyClass}">${difficulty}</span>
      <span class="sync-item-timestamp">${timestamp}</span>
    </div>
  `;
  
  // Add click handler to open GitHub link
  if (problem.githubUrl) {
    item.addEventListener('click', () => {
      chrome.tabs.create({ url: problem.githubUrl });
    });
  }
  
  return item;
}

/**
 * Format timestamp to relative time
 */
function formatTimestamp(isoString) {
  try {
    const date = new Date(isoString);
    const now = new Date();
    const diffMs = now - date;
    const diffMins = Math.floor(diffMs / (1000 * 60));
    const diffHours = Math.floor(diffMs / (1000 * 60 * 60));
    const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
    
    if (diffMins < 1) return 'Just now';
    if (diffMins < 60) return `${diffMins}m ago`;
    if (diffHours < 24) return `${diffHours}h ago`;
    if (diffDays < 7) return `${diffDays}d ago`;
    
    return date.toLocaleDateString();
  } catch (error) {
    return 'Unknown';
  }
}

/**
 * Format difficulty for CSS class
 */
function formatDifficulty(difficulty) {
  return difficulty.toLowerCase();
}

// ============================================================================
// SYNC STATUS MANAGEMENT
// ============================================================================


// ============================================================================
// MANUAL SYNC FUNCTIONALITY
// ============================================================================

/**
 * Handle manual sync button click
 */
async function handleManualSync() {
  try {
    // Use Loading State Manager
    LoadingStateManager.setButtonLoading(syncCurrentBtn, 'Syncing...');
    
    // Get current tab first
    const tabId = await getCurrentTabId();
    if (!tabId) {
      throw new Error('Could not get current tab');
    }

    LoadingStateManager.showDetailedProgress(1, 8, 'Checking current problem...');

    // Check if we're on a valid LeetCode problem page
    const isValidPage = await isValidLeetCodePage(tabId);
    if (!isValidPage) {
      throw new Error('Not on a LeetCode problem page. Please navigate to a problem page (e.g., leetcode.com/problems/two-sum/) and try again.');
    }
    
    // Send manual sync message to content script
    LoadingStateManager.showDetailedProgress(2, 8, 'Extracting problem data...');
    const response = await sendMessageToContentScript(tabId, { action: 'MANUAL_SYNC' });
    
    if (response && response.success) {
      showSyncStatus(`Successfully synced: ${response.data.problemTitle}`, 'success');
      triggerSuccessAnimation(`Problem "${response.data.problemTitle}" synced to GitHub!`);
      
      // Refresh data to show updated stats
      await refreshData();
    } else {
      // Handle structured error from content script
      if (response?.errorCode) {
        showEnhancedError(response);
      } else {
        showActionableError(
          response?.error || 'Manual sync failed',
          'Please try refreshing the page and syncing again.',
          'https://github.com/ritishsanala/CrosSync/blob/main/README.md#troubleshooting'
        );
      }
      throw new Error(response?.error || 'Manual sync failed');
    }
    
  } catch (error) {
    console.error('CodeSync:', 'Manual sync error:', error);
    
    // Only show error if not already shown above
    if (!error.message.includes('Not on a LeetCode page')) {
      showActionableError(
        'Sync operation failed',
        'Please check your internet connection and try again.',
        'https://github.com/ritishsanala/CrosSync/blob/main/README.md#troubleshooting'
      );
    }
  } finally {
    // Reset button and hide progress
    LoadingStateManager.resetButton(syncCurrentBtn);
    LoadingStateManager.hideDetailedProgress();
    hideSyncStatus();
  }
}

// ============================================================================
// CLEAR CACHE FUNCTIONALITY
// ============================================================================

/**
 * Handle clear cache button click
 */
async function handleClearCache() {
  try {
    // Show confirmation dialog
    const confirmed = confirm('Are you sure you want to clear all cached data? This cannot be undone.');
    if (!confirmed) {
      return;
    }
    
    // Use Loading State Manager
    LoadingStateManager.setButtonLoading(clearCacheBtn, 'Clearing...');
    LoadingStateManager.showDetailedProgress(1, 2, 'Clearing cache entries...');
    
    // Send clear cache message to background script
    const response = await chrome.runtime.sendMessage({ action: 'CLEAR_CACHE' });
    
    if (response && response.success) {
      const clearedCount = response.data.clearedCount || 0;
      
      LoadingStateManager.showDetailedProgress(2, 2, 'Updating statistics...');
      
      showSyncStatus('Cache cleared successfully', 'success');
      triggerSuccessAnimation(`Cleared ${clearedCount} cached entries`);
      
      // Refresh data to show empty state
      await refreshData();
    } else {
      throw new Error(response?.error || 'Failed to clear cache');
    }
    
  } catch (error) {
    console.error('CodeSync:', 'Clear cache error:', error);
    showActionableError(
      'Failed to clear cache',
      'Please try again. If the problem persists, restart the browser.',
      'https://github.com/ritishsanala/CrosSync/blob/main/README.md#troubleshooting'
    );
  } finally {
    // Reset button and hide progress
    LoadingStateManager.resetButton(clearCacheBtn);
    LoadingStateManager.hideDetailedProgress();
    hideSyncStatus();
  }
}

/**
 * Handle cancel batch button click
 */
async function handleCancelBatch() {
  try {
    // Show confirmation dialog
    const confirmed = confirm('Are you sure you want to cancel the batch operation? This will stop processing remaining problems.');
    if (!confirmed) {
      return;
    }
    
    // Disable cancel button and show cancelling state
    cancelBatchBtn.disabled = true;
    cancelBatchBtn.textContent = 'Cancelling...';
    
    // Send cancel batch message to background script
    const response = await sendMessageToBackground('CANCEL_BATCH');
    
    if (response && response.success) {
      showStatus('Batch operation cancelled', 'info');
      
      // Update progress bar with cancelled state
      batchProgressBar.classList.add('cancelled');
      
      // Hide batch progress after 2 seconds
      setTimeout(() => {
        hideBatchProgress();
        hideMemoryStats();
      }, 2000);
      
      // Refresh data to show partial results
      await refreshData();
    } else {
      throw new Error(response?.error || 'Failed to cancel batch operation');
    }
    
  } catch (error) {
    console.error('CodeSync:', 'Cancel batch error:', error);
    showStatus(`Error cancelling batch: ${error.message}`, 'error');
    
    // Re-enable cancel button
    cancelBatchBtn.disabled = false;
    cancelBatchBtn.textContent = 'Cancel Batch';
  }
}

// ============================================================================
// REFRESH FUNCTIONALITY
// ============================================================================

/**
 * Refresh all data (cache stats and recent syncs)
 */
async function refreshData() {
  try {
    // Show loading state on refresh button
    refreshSyncsBtn.classList.add('loading');
    
    // Fetch data in parallel
    const [stats, problems, batchStatus] = await Promise.all([
      fetchCacheStats(),
      fetchCachedProblems(),
      fetchBatchStatus()
    ]);
    
    // Update displays
    displayCacheStats(stats);
    displayRecentSyncs(problems);
    
    // Update batch status if available
    if (batchStatus) {
      // Update batch status display based on current state
      if (batchStatus.isRunning) {
        statBatchStatus.textContent = 'Running';
        statBatchStatus.className = 'stat-value batch-status-running';
      } else {
        statBatchStatus.textContent = 'Idle';
        statBatchStatus.className = 'stat-value batch-status-idle';
      }
    }
    
    console.log('CodeSync:', 'Data refreshed successfully');
  } catch (error) {
    console.error('CodeSync:', 'Error refreshing data:', error);
    // Show default/empty state on error
    displayCacheStats({});
    displayRecentSyncs([]);
  } finally {
    // Remove loading state
    refreshSyncsBtn.classList.remove('loading');
  }
}

/**
 * Load auto-sync preference from Chrome storage
 */
async function loadAutoSyncPreference() {
  try {
    const response = await sendMessageToBackground('GET_AUTO_SYNC_PREFERENCE');
    if (response && response.success) {
      const autoSyncEnabled = response.data.autoSyncEnabled;
      autoSyncToggle.checked = autoSyncEnabled;
      updateAutoSyncStatus(autoSyncEnabled);
    } else {
      console.error('CodeSync:', 'Failed to load auto-sync preference:', response?.error);
      // Default to disabled
      autoSyncToggle.checked = false;
      updateAutoSyncStatus(false);
    }
  } catch (error) {
    console.error('CodeSync:', 'Error loading auto-sync preference:', error);
    // Default to disabled
    autoSyncToggle.checked = false;
    updateAutoSyncStatus(false);
  }
}

/**
 * Update auto-sync status display
 * @param {boolean} enabled - Auto-sync enabled state
 */
function updateAutoSyncStatus(enabled) {
  if (enabled) {
    autoSyncIndicator.className = 'status-indicator enabled';
    autoSyncText.className = 'status-text enabled';
    autoSyncText.textContent = 'Enabled';
  } else {
    autoSyncIndicator.className = 'status-indicator disabled';
    autoSyncText.className = 'status-text disabled';
    autoSyncText.textContent = 'Disabled';
  }
}

/**
 * Handle auto-sync toggle change
 */
async function handleAutoSyncToggle() {
  const enabled = autoSyncToggle.checked;
  
  try {
    // Show loading state
    autoSyncToggle.disabled = true;
    
    // Save preference to background script
    const response = await sendMessageToBackground('SET_AUTO_SYNC_PREFERENCE', {
      autoSyncEnabled: enabled
    });
    
    if (response && response.success) {
      updateAutoSyncStatus(enabled);
      showSuccess(`Auto-sync ${enabled ? 'enabled' : 'disabled'} successfully`);
    } else {
      throw new Error(response?.error || 'Failed to save auto-sync preference');
    }
    
  } catch (error) {
    console.error('CodeSync:', 'Error saving auto-sync preference:', error);
    // Revert toggle state on error
    autoSyncToggle.checked = !enabled;
    updateAutoSyncStatus(!enabled);
    showError(`Failed to ${enabled ? 'enable' : 'disable'} auto-sync: ${error.message}`);
  } finally {
    // Re-enable toggle
    autoSyncToggle.disabled = false;
  }
}

// ============================================================================
// HELPER FUNCTIONS
// ============================================================================


/**
 * Validate repository and show status to user
 */
async function validateRepositoryStatus() {
  try {
    showStatus('Validating repository...', 'info');
    
    const response = await sendMessageToBackground('VALIDATE_REPOSITORY');
    
    if (response && response.success) {
      const data = response.data;
      
      // Show repository status indicator
      repoStatusContainer.classList.remove('hidden');
      
      if (data.exists && data.writable) {
        showStatus(`Repository validated successfully! Default branch: ${data.defaultBranch}`, 'success');
        showRepositoryStatus('success', `Repository validated (${data.defaultBranch})`, false);
      } else if (data.exists && !data.writable) {
        showStatus('Repository exists but you don\'t have write access. Please check your token permissions.', 'error');
        showRepositoryStatus('error', 'Access denied - check token permissions', false);
      } else if (data.needsCreation) {
        showStatus('Repository doesn\'t exist. Would you like to create it?', 'warning');
        showRepositoryStatus('warning', 'Repository needs creation', true);
      }
    } else {
      showStatus('Repository validation failed. Please check your configuration.', 'error');
      showRepositoryStatus('error', 'Validation failed', false);
    }
  } catch (error) {
    console.error('CodeSync:', 'Repository validation error:', error);
    showStatus(`Repository validation failed: ${error.message}`, 'error');
    showRepositoryStatus('error', 'Validation failed', false);
  }
}

/**
 * Show repository status indicator
 * @param {string} type - Status type: 'success', 'warning', 'error'
 * @param {string} message - Status message
 * @param {boolean} showCreateButton - Whether to show create repository button
 */
function showRepositoryStatus(type, message, showCreateButton = false) {
  // Update container classes
  repoStatusContainer.className = `repo-status ${type}`;
  
  // Update icon
  repoStatusIcon.textContent = type === 'success' ? '✓' : type === 'warning' ? '⚠' : '✗';
  
  // Update text
  repoStatusText.textContent = message;
  
  // Show/hide create button
  if (showCreateButton) {
    createRepoBtn.classList.remove('hidden');
  } else {
    createRepoBtn.classList.add('hidden');
  }
}

/**
 * Handle user-initiated repository creation from popup
 */
async function handleRepositoryCreation() {
  const confirmed = confirm('Are you sure you want to create this repository on GitHub?');
  
  if (!confirmed) {
    return;
  }
  
  try {
    showStatus('Creating repository...', 'info');
    
    const response = await sendMessageToBackground('CREATE_REPOSITORY');
    
    if (response && response.success) {
      showStatus('Repository created successfully! You can now sync your solutions.', 'success');
      // Refresh data to update UI
      await refreshData();
    } else {
      throw new Error(response?.error || 'Repository creation failed');
    }
  } catch (error) {
    console.error('CodeSync:', 'Repository creation error:', error);
    let errorMessage = `Failed to create repository: ${error.message}`;
    
    if (error.message.includes('scope') || error.message.includes('permission')) {
      errorMessage += ' Please ensure your token has "repo" or "public_repo" scope. Update your token at: https://github.com/settings/tokens';
    }
    
    showStatus(errorMessage, 'error');
  }
}

// ============================================================================
// EVENT LISTENERS
// ============================================================================

// Manual sync button
syncCurrentBtn.addEventListener('click', handleManualSync);

// Auto-sync toggle
autoSyncToggle.addEventListener("change", handleAutoSyncToggle);

// Test repository button
testRepoBtn.addEventListener("click", async () => {
  testRepoBtn.disabled = true;
  testRepoBtn.classList.add("loading");
  testRepoBtn.textContent = "Testing...";
  
  try {
    await validateRepositoryStatus();
  } finally {
    testRepoBtn.disabled = false;
    testRepoBtn.classList.remove("loading");
    testRepoBtn.textContent = "Test Repository Access";
  }
});

// Create repository button
createRepoBtn.addEventListener("click", handleRepositoryCreation);

// Batch configuration event listeners
if (saveBatchConfigBtn) {
  saveBatchConfigBtn.addEventListener("click", handleSaveBatchConfig);
}

if (enableChunkingCheckbox) {
  enableChunkingCheckbox.addEventListener("change", function() {
    if (chunkSizeInput) {
      chunkSizeInput.disabled = !enableChunkingCheckbox.checked;
      chunkSizeInput.style.opacity = enableChunkingCheckbox.checked ? "1" : "0.5";
    }
  });
}

if (cancelBatchBtn) {
  cancelBatchBtn.addEventListener("click", handleCancelBatch);
}

// Input validation for batch size
if (batchSizeInput && saveBatchConfigBtn) {
  batchSizeInput.addEventListener("input", function() {
    const value = parseInt(batchSizeInput.value);
    if (isNaN(value) || value < 1 || value > 50) {
      batchSizeInput.style.borderColor = "#ef4444";
      saveBatchConfigBtn.disabled = true;
    } else {
      batchSizeInput.style.borderColor = "#d1d5db";
      const chunkValue = parseInt(chunkSizeInput?.value || "0");
      if (!isNaN(chunkValue) && chunkValue >= 1 && chunkValue <= value) {
        saveBatchConfigBtn.disabled = false;
      }
    }
  });
}

// Input validation for chunk size
if (chunkSizeInput && saveBatchConfigBtn) {
  chunkSizeInput.addEventListener("input", function() {
    const batchValue = parseInt(batchSizeInput?.value || "0");
    const chunkValue = parseInt(chunkSizeInput.value);
    if (isNaN(chunkValue) || chunkValue < 1 || chunkValue > batchValue) {
      chunkSizeInput.style.borderColor = "#ef4444";
      saveBatchConfigBtn.disabled = true;
    } else {
      chunkSizeInput.style.borderColor = "#d1d5db";
      if (!isNaN(batchValue) && batchValue >= 1 && batchValue <= 50) {
        saveBatchConfigBtn.disabled = false;
      }
    }
  });
}

// Clear cache button
clearCacheBtn.addEventListener('click', handleClearCache);

// Refresh button
refreshSyncsBtn.addEventListener('click', refreshData);

// Message listener for real-time updates from background script
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  console.log('CodeSync:', 'Popup received message:', message);
  
  if (message.type === 'SYNC_UPDATE') {
    switch (message.action) {
      case 'SYNC_STARTED':
        showSyncStatus(`Syncing ${message.data.problemTitle || 'problem'}...`, 'syncing');
        break;
        
      case 'SYNC_PROGRESS':
        // Extract phase and totalPhases from message.data if available
        const { step, phase, totalPhases } = message.data;
        if (phase && totalPhases) {
          LoadingStateManager.showDetailedProgress(phase, totalPhases, step);
        } else {
          updateSyncProgress(step || 'Processing...');
        }
        break;
        
      case 'SYNC_COMPLETED':
        showSyncStatus(`Synced: ${message.data.problemTitle}`, 'success');
        triggerSuccessAnimation(`Successfully synced ${message.data.problemTitle}`);
        LoadingStateManager.hideDetailedProgress();
        refreshData(); // Refresh to show updated data
        hideSyncStatus();
        break;
        
      case 'SYNC_FAILED':
        // Check if message.data contains structured error
        if (message.data.errorCode && message.data.suggestion) {
          showEnhancedError(message.data);
        } else {
          showSyncStatus(message.data.error || 'Sync failed', 'error');
        }
        LoadingStateManager.hideDetailedProgress();
        hideSyncStatus();
        break;
        
      case 'BATCH_SYNC_STARTED':
        showSyncStatus(`Batch syncing ${message.data.totalProblems} problems...`, 'syncing');
        showBatchProgress({
          current: 0,
          total: message.data.totalProblems,
          percentage: 0,
          totalChunks: message.data.totalChunks
        });
        // Show memory stats if monitoring enabled
        if (message.data.enableMemoryMonitoring !== false) {
          memoryStatsContainer.classList.remove('hidden');
        }
        break;
        
      case 'BATCH_SYNC_PROGRESS':
        updateSyncProgress(`Syncing ${message.data.current}/${message.data.total}: ${message.data.problemSlug}`);
        updateBatchProgress(message.data);
        // Update memory stats if available
        if (message.data.memoryStats) {
          showMemoryStats(message.data.memoryStats);
        }
        break;
        
      case 'BATCH_SYNC_COMPLETED':
        showSyncStatus(`Batch sync completed: ${message.data.successful} successful, ${message.data.failed} failed`, 'success');
        updateBatchProgress({
          current: message.data.total,
          total: message.data.total,
          percentage: 100
        });
        // Show completion message with statistics
        if (message.data.memoryStats) {
          showMemoryStats(message.data.memoryStats);
        }
        // Hide batch progress after 3 seconds
        setTimeout(() => {
          hideBatchProgress();
          hideMemoryStats();
        }, 3000);
        refreshData();
        hideSyncStatus();
        break;
        
      case 'BATCH_CHUNK_STARTED':
        // Update chunk progress display
        if (batchChunkProgress) {
          batchChunkProgress.textContent = `Chunk ${message.data.chunkIndex} of ${message.data.totalChunks}`;
        }
        console.log('CodeSync:', `Chunk ${message.data.chunkIndex} started`);
        break;
        
      case 'BATCH_CHUNK_COMPLETED':
        // Update chunk progress display
        if (batchChunkProgress) {
          batchChunkProgress.textContent = `Chunk ${message.data.chunkIndex} of ${message.data.totalChunks} completed`;
        }
        // Update memory stats if available
        if (message.data.memoryStats) {
          showMemoryStats(message.data.memoryStats);
        }
        console.log('CodeSync:', `Chunk ${message.data.chunkIndex} completed`);
        break;
        
      case 'BATCH_CANCELLED':
        showStatus('Batch operation cancelled', 'info');
        updateBatchProgress({
          current: message.data.processed,
          total: message.data.total,
          percentage: message.data.percentage,
          status: 'cancelled'
        });
        // Hide batch progress after delay
        setTimeout(() => {
          hideBatchProgress();
          hideMemoryStats();
        }, 2000);
        refreshData();
        break;
        
      case 'BATCH_CONFIG_UPDATED':
        // Reload batch configuration
        loadBatchConfig();
        showStatus('Batch configuration updated', 'success');
        break;
        
      case 'MEMORY_WARNING':
        // Show memory warning message
        showMemoryStats({
          current: message.data.currentUsage,
          growth: message.data.currentUsage - 30 // Approximate growth for display
        });
        memoryWarningMessage.classList.remove('hidden');
        console.log('CodeSync:', 'Memory warning:', message.data);
        break;
    }
  }
});

/**


/**
 * Display rate limit information in the UI
 * @param {Object} rateLimitData - Rate limit data from background script
 */
function displayRateLimitStatus(rateLimitData) {
  if (!rateLimitData) {
    statRateLimit.textContent = '-';
    statRateReset.textContent = '-';
    return;
  }
  
  const { remaining, limit, resetTimeFormatted, isPaused } = rateLimitData;
  
  // Display remaining requests with color coding
  statRateLimit.textContent = `${remaining}/${limit}`;
  
  // Apply color classes based on threshold
  statRateLimit.className = 'stat-value';
  if (isPaused || remaining < 100) {
    statRateLimit.classList.add('rate-limit-critical');
  } else if (remaining < 500) {
    statRateLimit.classList.add('rate-limit-warning');
  } else {
    statRateLimit.classList.add('rate-limit-normal');
  }
  
  // Display reset time
  statRateReset.textContent = resetTimeFormatted || '-';
  
  // If paused, show warning indicator
  if (isPaused) {
    statRateReset.classList.add('rate-limit-paused');
  } else {
    statRateReset.classList.remove('rate-limit-paused');
  }
}

/**
 * Display queue status information in the UI
 * @param {Object} queueStatus - Queue status data from background script
 */
function displayQueueStatus(queueStatus) {
  if (!queueStatus) {
    statQueuePending.textContent = '0';
    statQueueHigh.textContent = '0';
    statQueueStatus.textContent = 'Idle';
    statQueueStatus.className = 'stat-value queue-status-indicator status-idle';
    return;
  }
  
  const { totalPending, highPriorityCount, isPaused, isProcessing } = queueStatus;
  
  // Update pending requests count
  statQueuePending.textContent = totalPending || 0;
  
  // Update high priority count
  statQueueHigh.textContent = highPriorityCount || 0;
  
  // Update queue status with appropriate styling
  statQueueStatus.className = 'stat-value queue-status-indicator';
  
  if (isPaused) {
    statQueueStatus.textContent = 'Paused';
    statQueueStatus.classList.add('status-paused');
  } else if (isProcessing) {
    statQueueStatus.textContent = 'Processing';
    statQueueStatus.classList.add('status-processing');
  } else if (totalPending > 0) {
    statQueueStatus.textContent = 'Active';
    statQueueStatus.classList.add('status-active');
  } else {
    statQueueStatus.textContent = 'Idle';
    statQueueStatus.classList.add('status-idle');
  }
  
  console.log('CodeSync:', 'Queue status displayed:', queueStatus);
}

/**
 * Trigger success animation with message
 * @param {string} message - Success message to display
 * @param {number} duration - Animation duration in milliseconds (default: 2000)
 */
function triggerSuccessAnimation(message, duration = 2000) {
  // Create success animation container if it doesn't exist
  let container = document.querySelector('.success-animation-container');
  if (!container) {
    container = document.createElement('div');
    container.className = 'success-animation-container';
    document.body.appendChild(container);
  }
  
  // Create success notification element
  const notification = document.createElement('div');
  notification.className = 'success-notification';
  notification.innerHTML = `
    <div class="success-icon">✓</div>
    <div class="success-message">${message}</div>
  `;
  
  // Add to container
  container.appendChild(notification);
  
  // Trigger slide-in animation
  setTimeout(() => {
    notification.classList.add('show');
  }, 10);
  
  // Auto-remove after duration
  setTimeout(() => {
    notification.classList.add('fade-out');
    setTimeout(() => {
      if (notification.parentNode) {
        notification.parentNode.removeChild(notification);
      }
      
      // Clean up container if empty
      if (container.children.length === 0 && container.parentNode) {
        container.parentNode.removeChild(container);
      }
    }, 300);
  }, duration);
}

/**
 * Show sync status with message and type
 * @param {string} message - Status message
 * @param {string} type - Status type (success, error, syncing, warning)
 */
function showSyncStatus(message, type) {
  const syncStatusContainer = document.querySelector('.sync-status-container');
  const syncStatusText = document.querySelector('.sync-status-text');
  const syncProgress = document.querySelector('.sync-progress');
  
  if (syncStatusText) {
    syncStatusText.textContent = message;
  }
  
  if (syncStatusContainer) {
    syncStatusContainer.className = `sync-status-container ${type}`;
    syncStatusContainer.classList.remove('hidden');
  }
  
  if (syncProgress) {
    if (type === 'syncing') {
      syncProgress.classList.remove('hidden');
    } else {
      syncProgress.classList.add('hidden');
    }
  }
}

/**
 * Hide sync status after delay
 * @param {number} delay - Delay in milliseconds (default: 3000)
 */
function hideSyncStatus(delay = 3000) {
  setTimeout(() => {
    const syncStatusContainer = document.querySelector('.sync-status-container');
    const syncProgress = document.querySelector('.sync-progress');
    
    if (syncStatusContainer) {
      syncStatusContainer.classList.add('hidden');
    }
    
    if (syncProgress) {
      syncProgress.classList.add('hidden');
    }
  }, delay);
}

/**
 * Update sync progress message
 * @param {string} message - Progress message
 */
function updateSyncProgress(message) {
  const syncStatusText = document.querySelector('.sync-status-text');
  if (syncStatusText) {
    syncStatusText.textContent = message;
  }
}

/**
 * Safe DOM element access with error handling
 * @param {string} id - Element ID
 * @returns {HTMLElement|null} Element or null if not found
 */
function safeGetElement(id) {
  try {
    return document.getElementById(id);
  } catch (error) {
    console.warn('CodeSync:', `Element with ID '${id}' not found:`, error);
    return null;
  }
}

/**
 * Safe event listener addition with error handling
 * @param {HTMLElement} element - DOM element
 * @param {string} event - Event type
 * @param {Function} handler - Event handler
 */
function safeAddEventListener(element, event, handler) {
  if (element && typeof handler === 'function') {
    try {
      element.addEventListener(event, handler);
    } catch (error) {
      console.warn('CodeSync:', `Failed to add ${event} listener:`, error);
    }
  }
}
/**
 * Send message to content script with retry logic and better error handling
 * @param {number} tabId - Tab ID
 * @param {Object} message - Message to send
 * @param {number} maxRetries - Maximum retry attempts
 * @returns {Promise<Object>} Response from content script
 */
async function sendMessageToContentScript(tabId, message, maxRetries = 3) {
  for (let attempt = 1; attempt <= maxRetries; attempt++) {
    try {
      // Add a small delay before each attempt (except the first)
      if (attempt > 1) {
        await new Promise(resolve => setTimeout(resolve, 500 * attempt));
      }
      
      const response = await chrome.tabs.sendMessage(tabId, message);
      
      // Check if we got a valid response
      if (response !== undefined) {
        return response;
      }
      
      // If response is undefined, treat as no response
      throw new Error('No response from content script');
      
    } catch (error) {
      console.warn(`CodeSync: Message attempt ${attempt}/${maxRetries} failed:`, error.message);
      
      if (attempt === maxRetries) {
        // On final attempt, provide specific error messages
        if (error.message.includes('Could not establish connection')) {
          throw new Error('Content script not loaded. Please refresh the page and try again.');
        } else if (error.message.includes('No response')) {
          throw new Error('Content script not responding. Please ensure you\'re on a LeetCode problem page.');
        } else {
          throw new Error(`Communication failed: ${error.message}`);
        }
      }
    }
  }
}

/**
 * Check if current tab is on a valid LeetCode problem page
 * @param {number} tabId - Tab ID to check
 * @returns {Promise<boolean>} True if on valid LeetCode problem page
 */
async function isValidLeetCodePage(tabId) {
  try {
    const tab = await chrome.tabs.get(tabId);
    const url = tab.url;
    
    // Check if it's a LeetCode domain
    if (!url.includes('leetcode.com')) {
      return false;
    }
    
    // Check if it's a problem page (not profile, contest, etc.)
    const problemPagePattern = /leetcode\.com\/problems\/[^\/]+\/?(?:description|solutions|discuss|submissions|editorial)?\/?$/;
    return problemPagePattern.test(url);
    
  } catch (error) {
    console.warn('CodeSync: Error checking page validity:', error);
    return false;
  }
}

/**
 * Check if content script is loaded and responsive
 * @param {number} tabId - Tab ID to check
 * @returns {Promise<boolean>} True if content script is responsive
 */
async function isContentScriptReady(tabId) {
  try {
    const response = await sendMessageToContentScript(tabId, { action: 'PING' }, 1);
    return response && response.success;
  } catch (error) {
    return false;
  }
}

/**
 * Clear problematic cache entries and retry sync
 */
async function clearCacheAndRetrySync() {
  try {
    console.log('CodeSync: Clearing cache and retrying sync...');
    
    // Clear the cache
    const response = await chrome.runtime.sendMessage({ action: 'CLEAR_CACHE' });
    
    if (response && response.success) {
      console.log('CodeSync: Cache cleared, retrying sync in 1 second...');
      
      // Wait a moment then retry
      setTimeout(() => {
        handleManualSync();
      }, 1000);
    } else {
      throw new Error('Failed to clear cache');
    }
    
  } catch (error) {
    console.error('CodeSync: Error in clearCacheAndRetrySync:', error);
    showActionableError(
      'Cache issue detected',
      'Please try clearing the cache manually and sync again.',
      'https://github.com/ritishsanala/CrosSync/blob/main/README.md#troubleshooting'
    );
  }
}
