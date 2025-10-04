# CodeSync Extension Testing Guide

## Overview

This comprehensive testing guide provides step-by-step instructions for testing the CodeSync Chrome extension's automatic sync workflow, multi-language support, cache deduplication, and all other functionality.

---

## 1. Testing Environment Setup

### Prerequisites

Before beginning testing, ensure you have:

- **Chrome Browser**: Latest version recommended (Chrome 88+)
- **LeetCode Account**: Active account with submission privileges
- **GitHub Account**: Personal account with repository creation permissions
- **GitHub Personal Access Token**: Token with `repo` or `public_repo` scope
- **Stable Internet Connection**: Required for API calls and submissions

### Extension Installation Steps

1. **Download Extension Files**
   - Clone or download the CodeSync extension repository
   - Ensure all files are present: `manifest.json`, `background/`, `content/`, `popup/`

2. **Load Extension in Chrome**
   - Open Chrome and navigate to `chrome://extensions/`
   - Enable "Developer mode" toggle in top-right corner
   - Click "Load unpacked" button
   - Select the CodeSync extension directory
   - Verify extension appears in extensions list with no errors

3. **Verify Extension Installation**
   - Check that CodeSync icon appears in Chrome toolbar
   - Click extension icon to open popup
   - Verify popup opens without JavaScript errors
   - Check browser console for any extension loading errors

### Configuration Steps

1. **Set GitHub Token**
   - Open CodeSync popup
   - Navigate to configuration section
   - Enter your GitHub personal access token
   - Click "Validate Token" or save configuration
   - Verify token shows "Valid" status

2. **Set Repository Name**
   - In popup configuration section
   - Enter repository name in format: `username/repository-name`
   - Example: `johndoe/leetcode-solutions`
   - Verify repository validation shows "Accessible" or "Will be created"

3. **Enable Auto-Sync**
   - Locate auto-sync toggle in popup
   - Enable the toggle switch
   - Verify toggle shows "Enabled" status
   - Confirm preference persists after closing/reopening popup

### Verify Extension Permissions

1. **Check Required Permissions**
   - Go to `chrome://extensions/`
   - Click "Details" on CodeSync extension
   - Verify permissions include:
     - Read and change data on leetcode.com
     - Display notifications
     - Store unlimited amount of client-side data

2. **Enable Notifications**
   - Ensure Chrome notifications are enabled for the extension
   - Test notification permissions if prompted
   - Verify notifications can be displayed

---

## 2. Running End-to-End Tests

### Step-by-Step Automatic Sync Testing

Follow these steps to test the complete automatic sync workflow:

#### Step 1: Navigate to LeetCode Problem
1. Open Chrome with CodeSync extension installed
2. Navigate to https://leetcode.com/problems/two-sum/
3. Ensure you're logged into your LeetCode account
4. Verify the problem page loads completely

#### Step 2: Write and Submit Solution
1. Select your preferred programming language (e.g., JavaScript)
2. Write a working solution in the code editor:
   ```javascript
   var twoSum = function(nums, target) {
       const map = new Map();
       for (let i = 0; i < nums.length; i++) {
           const complement = target - nums[i];
           if (map.has(complement)) {
               return [map.get(complement), i];
           }
           map.set(nums[i], i);
       }
       return [];
   };
   ```
3. Click "Submit" button
4. Wait for submission to complete

#### Step 3: Monitor Submission Detection
1. Open browser console (F12 → Console tab)
2. Look for CodeSync logs during submission:
   - `"Submission detected via network interception"` or
   - `"Submission detected via DOM observation"`
3. Verify detection occurs within 5 seconds of submission
4. Check for any error messages in console

#### Step 4: Wait for "Accepted" Status
1. Wait for LeetCode to show submission result
2. Verify green checkmark and "Accepted" status appears
3. Note runtime and memory statistics if shown
4. Ensure submission modal is fully visible

#### Step 5: Verify Chrome Notification
1. Watch for Chrome notification to appear (usually top-right corner)
2. Notification should show:
   - Problem name: "Two Sum"
   - Programming language: "JavaScript"
   - Success message
   - Clickable GitHub URL
3. Verify notification appears within 10 seconds of acceptance

#### Step 6: Check GitHub Repository
1. Click GitHub URL in notification OR navigate manually to your repository
2. Verify new folder created: `1-two-sum/`
3. Check folder contains:
   - Solution file: `solution.js`
   - README file: `README.md`
4. Verify file contents match your submitted code

#### Step 7: Validate README Content
1. Open `README.md` in GitHub
2. Verify README contains:
   - Problem title and difficulty badge
   - Problem description
   - Examples with input/output
   - Constraints
   - Tags/topics
   - Solution code block with syntax highlighting
   - Runtime and memory statistics
   - Submission timestamp

#### Step 8: Check Popup Cache Statistics
1. Open CodeSync popup
2. Verify cache statistics updated:
   - Total entries: 1
   - Synced entries: 1
   - Recent syncs list shows new entry
3. Check that entry shows correct problem name and language

---

## 3. Testing Multi-Language Support

### Language Testing Procedure

For each supported language, follow this procedure:

#### Supported Languages to Test
- JavaScript
- Python
- Java
- C++
- C
- Go
- Rust
- TypeScript

#### Testing Steps for Each Language

1. **Select Language**
   - Navigate to a LeetCode problem (use "Two Sum" for consistency)
   - Select the target language from dropdown
   - Verify language selector shows correct selection

2. **Write Language-Specific Solution**
   - Write a solution using language-specific syntax
   - Include language-specific features (e.g., list comprehensions in Python)
   - Ensure solution compiles and runs correctly

3. **Submit and Verify Detection**
   - Submit solution and wait for acceptance
   - Check console for language detection logs
   - Verify detected language matches selection

4. **Validate File Creation**
   - Check GitHub repository for new file
   - Verify correct file extension:
     - JavaScript: `.js`
     - Python: `.py`
     - Java: `.java`
     - C++: `.cpp`
     - C: `.c`
     - Go: `.go`
     - Rust: `.rs`
     - TypeScript: `.ts`

5. **Check Code Quality**
   - Verify code in GitHub matches submitted code exactly
   - Check that no line numbers or artifacts are present
   - Confirm language-specific syntax is preserved
   - Verify proper indentation and formatting

### Sample Solutions for Testing

#### JavaScript
```javascript
var twoSum = function(nums, target) {
    const map = new Map();
    for (let i = 0; i < nums.length; i++) {
        const complement = target - nums[i];
        if (map.has(complement)) {
            return [map.get(complement), i];
        }
        map.set(nums[i], i);
    }
    return [];
};
```

#### Python
```python
class Solution:
    def twoSum(self, nums: List[int], target: int) -> List[int]:
        num_map = {}
        for i, num in enumerate(nums):
            complement = target - num
            if complement in num_map:
                return [num_map[complement], i]
            num_map[num] = i
        return []
```

#### Java
```java
class Solution {
    public int[] twoSum(int[] nums, int target) {
        Map<Integer, Integer> map = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            int complement = target - nums[i];
            if (map.containsKey(complement)) {
                return new int[]{map.get(complement), i};
            }
            map.put(nums[i], i);
        }
        return new int[]{};
    }
}
```

---

## 4. Testing Cache Deduplication

### Duplicate Prevention Testing

1. **First Submission**
   - Submit solution for "Two Sum" in JavaScript
   - Wait for successful sync completion
   - Note cache statistics: Total = 1, Synced = 1

2. **Duplicate Submission Test**
   - Submit the same "Two Sum" problem in JavaScript again
   - Monitor console for cache check logs
   - Verify message: "Entry found in cache, skipping sync"
   - Confirm no new GitHub commit is created
   - Check cache statistics remain: Total = 1, Synced = 1

3. **Different Language Test**
   - Submit same "Two Sum" problem in Python
   - Verify this submission syncs successfully (not skipped)
   - Check cache statistics: Total = 2, Synced = 2
   - Confirm separate file created in GitHub: `solution.py`

### Cache Key Validation

1. **Inspect Cache Keys**
   - Open Chrome DevTools
   - Go to Application tab → Storage → Local Storage
   - Find extension storage entries
   - Verify cache keys follow format: `problemSlug-language`
   - Example: `two-sum-JavaScript`, `two-sum-Python`

2. **Cache Persistence Test**
   - Sync several problems
   - Close Chrome browser completely
   - Reopen Chrome and extension
   - Verify cache data persists
   - Test that duplicate prevention still works

---

## 5. Testing Manual Sync

### Manual Sync Button Testing

1. **Navigate to Problem Page**
   - Go to any LeetCode problem page
   - Ensure you have a solution written (don't submit yet)

2. **Use Manual Sync**
   - Open CodeSync popup
   - Click "Manual Sync" button
   - Verify button shows loading state
   - Wait for sync completion

3. **Verify Manual Sync Results**
   - Check that sync completes successfully
   - Verify GitHub repository updated
   - Confirm notification shows success
   - Check that manual sync works even with auto-sync disabled

### Manual Sync Error Handling

1. **Test with Invalid Configuration**
   - Set invalid GitHub token
   - Attempt manual sync
   - Verify appropriate error message shown
   - Check that error notification appears

2. **Test on Non-Problem Page**
   - Navigate to LeetCode homepage or problems list
   - Attempt manual sync
   - Verify error message: "Not on a LeetCode problem page"

---

## 6. Testing Rate Limiting and Queue

### Rate Limit Monitoring

1. **Check Rate Limit Display**
   - Open CodeSync popup
   - Verify rate limit information shows:
     - Current API requests remaining
     - Rate limit reset time
     - Rate limit status (Active/Warning/Critical)

2. **Monitor Rate Limit Updates**
   - Perform several sync operations
   - Watch rate limit counter decrease
   - Verify reset time updates correctly

### Queue Status Testing

1. **Check Queue Display**
   - Open popup during sync operations
   - Verify queue status shows:
     - Pending requests count
     - High priority requests count
     - Queue status (Active/Processing/Idle/Paused)

2. **Test Priority Queue**
   - Trigger automatic sync (submit solution)
   - Immediately trigger manual sync
   - Verify manual sync (high priority) processes first
   - Check queue status updates in real-time

### Rate Limit Threshold Testing

**Note**: This test should be done carefully to avoid hitting actual rate limits.

1. **Simulate Low Rate Limit**
   - Use test mode if available
   - Monitor behavior when rate limit approaches threshold
   - Verify queue pauses when threshold reached
   - Check that appropriate warnings appear

---

## 6.5 Testing Network Timeout and Instability

### Simulating Slow Networks

**Using Chrome DevTools Network Throttling:**

1. **Enable Throttling:**
   - Open Chrome DevTools (F12)
   - Go to Network tab
   - Click throttling dropdown (default: 'No throttling')
   - Select 'Slow 3G' for slow network simulation
   - Select 'Offline' for complete network failure

2. **Custom Throttling Profiles:**
   - Click 'Add...' in throttling dropdown
   - Create custom profile:
     - Name: 'Very Slow'
     - Download: 50 Kbps
     - Upload: 20 Kbps
     - Latency: 2000 ms
   - Use this for extreme timeout testing

3. **Test Timeout Behavior:**
   - Enable 'Slow 3G' throttling
   - Submit LeetCode solution
   - Monitor console for timeout messages
   - Verify extension retries automatically
   - Check that sync eventually succeeds or fails gracefully after 3 attempts

4. **Test Intermittent Network:**
   - Start sync operation
   - Toggle between 'Slow 3G' and 'Offline' during sync
   - Verify retry mechanism handles intermittent failures
   - Check that queue pauses and resumes appropriately

### Verifying Timeout Configuration

1. **Check Timeout Duration:**
   - Open background script console (chrome://extensions → CodeSync → Inspect views: background page)
   - Look for timeout configuration: should be 30 seconds
   - Verify timeout errors are logged with clear messages

2. **Test Timeout Retry Logic:**
   - Enable very slow network (custom profile)
   - Trigger sync
   - Count retry attempts in console (should be 3 total)
   - Verify delays between retries: 2s, 5s, 10s
   - Check final error message is user-friendly

### Testing Fallback Behavior

1. **Simulate Missing Metadata:**
   - Open LeetCode problem page
   - Open DevTools Console
   - Hide elements to simulate missing data:
     ```javascript
     // Hide title
     document.querySelector('h1').style.display = 'none';
     
     // Hide difficulty
     document.querySelector('[diff]').style.display = 'none';
     
     // Hide description
     document.querySelector('[class*="content"]').style.display = 'none';
     ```
   - Trigger manual sync
   - Verify sync succeeds with fallback values
   - Check README uses 'Untitled Problem', 'Unknown' difficulty, etc.

2. **Test Code Validation:**
   - Clear code editor completely
   - Attempt sync → should fail with 'Code too short' error
   - Write minimal code (< 20 chars) → should warn but may proceed
   - Leave only template code → should warn about placeholder
   - Write valid solution → should succeed with no warnings

### Error Message Validation

1. **Test Each Error Scenario:**
   - **Timeout:** Enable slow network, verify message mentions network timeout and automatic retry
   - **Network failure:** Go offline, verify message mentions checking internet connection
   - **Invalid token:** Use bad token, verify message mentions checking token and permissions
   - **Rate limit:** Approach rate limit, verify message shows reset time
   - **Repository access:** Use token without write access, verify message mentions permissions

2. **Verify Error Message Quality:**
   - Each error should be user-friendly (no technical jargon)
   - Each error should suggest actionable fix
   - Each error should appear in both console and notification
   - Errors should not expose sensitive information (tokens, etc.)

### Performance Under Network Stress

1. **Batch Sync with Slow Network:**
   - Cache 10+ problems
   - Enable 'Slow 3G' throttling
   - Trigger batch sync
   - Monitor:
     - Total time to complete (should be < 5 minutes)
     - Memory usage (should stay < 100MB)
     - Queue status updates (should be real-time)
     - No browser freezing or unresponsiveness

2. **Concurrent Requests:**
   - Open multiple LeetCode tabs
   - Submit solutions simultaneously
   - Verify queue handles all requests
   - Check that high-priority (manual) syncs process first
   - Ensure no race conditions or duplicate syncs

### Debugging Network Issues

**Common Issues and Solutions:**

1. **Sync hangs indefinitely:**
   - Check if timeout is working (should abort after 30s)
   - Verify AbortController is properly connected
   - Check console for timeout error messages

2. **Retries not working:**
   - Verify timeout errors are classified as network errors
   - Check retry counter in logs (should show attempt 1/3, 2/3, 3/3)
   - Verify exponential backoff delays (2s, 5s, 10s)

3. **Fallback values not appearing:**
   - Check if metadata extraction is returning null vs fallback values
   - Verify README generation handles fallback values correctly
   - Check console for fallback warnings

4. **Code validation false positives:**
   - Review validation warnings in console
   - Check if language detection is correct
   - Verify code length and syntax markers

**Test Report Template:**

For network testing, document:
- Network condition used (throttling profile)
- Timeout occurrences and retry behavior
- Final sync outcome (success/failure)
- Error messages displayed
- Time to complete
- Any unexpected behavior

This ensures comprehensive testing of network resilience and edge case handling.

---

## 7. Debugging Failed Tests

### Console Log Analysis

1. **Enable Verbose Logging**
   - Open browser console
   - Look for CodeSync debug messages
   - Enable test mode if available: `CodeSyncDebug.enableTestMode()`

2. **Common Log Messages to Look For**
   - `"Submission detected via network interception"`
   - `"Submission detected via DOM observation"`
   - `"Problem metadata extracted successfully"`
   - `"Solution code extracted"`
   - `"Cache check completed"`
   - `"Sync to GitHub initiated"`
   - `"Sync completed successfully"`

### Chrome DevTools Debugging

1. **Network Tab Analysis**
   - Open DevTools → Network tab
   - Filter by "leetcode.com" and "api.github.com"
   - Monitor API calls during submission and sync
   - Check for failed requests or error responses

2. **Application Tab Inspection**
   - Go to DevTools → Application tab
   - Check Local Storage for extension data
   - Verify cache entries are created correctly
   - Check for storage quota issues

3. **Console Error Investigation**
   - Look for JavaScript errors in console
   - Check for extension-related error messages
   - Verify no CORS or permission errors

### Extension-Specific Debugging

1. **Extension Background Page**
   - Go to `chrome://extensions/`
   - Click "Details" on CodeSync extension
   - Click "Inspect views: background page"
   - Check background script console for errors

2. **Content Script Debugging**
   - On LeetCode page, open DevTools
   - Check console for content script messages
   - Verify MutationObserver is working
   - Test submission detection manually

### Common Issues and Solutions

#### Submission Not Detected
- **Symptoms**: No console logs, no sync triggered
- **Debugging Steps**:
  1. Check if on correct LeetCode problem page
  2. Verify submission actually completed with "Accepted" status
  3. Check MutationObserver setup in console
  4. Test network interception manually
- **Solutions**:
  - Refresh page and try again
  - Check for LeetCode UI changes
  - Verify extension permissions

#### Metadata Extraction Fails
- **Symptoms**: Sync fails with "metadata extraction error"
- **Debugging Steps**:
  1. Run `CodeSyncDebug.validateCurrentPage()` in console
  2. Check DOM selectors match current LeetCode layout
  3. Verify problem page fully loaded
- **Solutions**:
  - Update DOM selectors if LeetCode changed
  - Wait for page to fully load before submission

#### GitHub Sync Fails
- **Symptoms**: Error notification, no files created in GitHub
- **Debugging Steps**:
  1. Verify GitHub token is valid and has correct permissions
  2. Check repository exists and is accessible
  3. Monitor GitHub API responses in Network tab
  4. Check rate limit status
- **Solutions**:
  - Regenerate GitHub token with correct scopes
  - Create repository manually if auto-creation fails
  - Wait for rate limit reset if exceeded

#### Cache Not Working
- **Symptoms**: Duplicate syncs, incorrect statistics
- **Debugging Steps**:
  1. Check Chrome storage in DevTools
  2. Verify cache key format
  3. Check storage quota usage
- **Solutions**:
  - Clear extension storage and restart
  - Check for storage permission issues

---

## 8. Performance Testing

### Sync Performance Measurement

1. **Time Sync Operations**
   - Record timestamp when submission is accepted
   - Record timestamp when sync completes (notification appears)
   - Calculate total sync time
   - **Target**: < 10 seconds for typical problem

2. **Batch Sync Testing**
   - Submit solutions for 5-10 problems in sequence
   - Measure total time for all syncs
   - Monitor memory usage during batch operations
   - **Target**: < 2 minutes for 10 problems

### Memory Usage Monitoring

1. **Extension Memory Usage**
   - Go to `chrome://extensions/`
   - Click "Details" on CodeSync extension
   - Monitor memory usage during operations
   - **Target**: < 100MB during normal use

2. **Cache Performance Testing**
   - Build cache with 50+ entries
   - Test cache lookup performance
   - Verify no performance degradation
   - **Target**: Cache operations < 100ms

---

## 9. Continuous Testing Recommendations

### Regular Testing Schedule

1. **After Each Code Change**
   - Run basic end-to-end test
   - Test affected functionality specifically
   - Verify no regressions introduced

2. **Weekly Comprehensive Testing**
   - Test all supported languages
   - Verify cache deduplication
   - Check GitHub integration
   - Test error handling scenarios

3. **Before Major Releases**
   - Run complete test suite
   - Test on different Chrome versions if possible
   - Verify cross-platform compatibility
   - Performance testing with large datasets

### Test Data Management

1. **Use Consistent Test Problems**
   - Use same set of problems for regression testing
   - Document which problems used for each test
   - Maintain test problem list with expected results

2. **Separate Test Repository**
   - Use dedicated GitHub repository for testing
   - Clean up test data between major test runs
   - Document test repository structure

3. **Test Environment Isolation**
   - Use separate Chrome profile for testing
   - Clear extension data between test runs
   - Maintain clean test environment

### Automated Testing Integration

1. **Test Utilities Usage**
   - Use provided test utilities for consistent testing
   - Implement automated test scripts where possible
   - Generate test reports for documentation

2. **Continuous Integration**
   - Set up automated testing pipeline if possible
   - Run regression tests on code changes
   - Monitor test results and failure trends

---

## 10. Reporting Test Results

### Test Documentation

1. **Test Execution Records**
   - Document date and time of testing
   - Record Chrome version and OS
   - Note any environmental factors
   - Track test pass/fail rates

2. **Bug Reporting Format**
   - **Title**: Clear, descriptive bug title
   - **Steps to Reproduce**: Detailed step-by-step instructions
   - **Expected Result**: What should happen
   - **Actual Result**: What actually happened
   - **Environment**: Chrome version, OS, extension version
   - **Screenshots/Logs**: Include relevant visual evidence
   - **Severity**: Critical/High/Medium/Low

3. **Performance Metrics**
   - Record timing measurements
   - Document memory usage statistics
   - Track performance trends over time
   - Note any performance regressions

### Test Report Generation

1. **Use Test Utilities**
   - Generate HTML reports using `generateTestReport()`
   - Export test data using `exportTestResults()`
   - Include screenshots and logs in reports

2. **Summary Reports**
   - Overall pass/fail statistics
   - Critical issues requiring immediate attention
   - Minor issues for future improvement
   - Performance benchmarks and trends

### Feedback and Improvement

1. **Test Process Improvement**
   - Document lessons learned from testing
   - Suggest improvements to test procedures
   - Update test cases based on findings
   - Enhance test coverage for weak areas

2. **Extension Enhancement Suggestions**
   - Propose new features based on testing experience
   - Suggest usability improvements
   - Recommend performance optimizations
   - Document edge cases discovered during testing

---

## Conclusion

This testing guide provides comprehensive coverage of the CodeSync extension's functionality. Regular execution of these tests ensures the extension maintains high quality and reliability for users. Always document test results and report issues promptly to maintain the extension's effectiveness.

For additional support or questions about testing procedures, refer to the test utilities documentation and regression test suite.
