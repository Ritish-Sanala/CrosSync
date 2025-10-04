// CodeSync Content Script
// Injected into LeetCode pages to extract problem and solution information


// Content script initialization
console.log("CodeSync: Content script loaded on", window.location.href);

// ============================================================================
// CENTRALIZED LOGGING SYSTEM
// ============================================================================

/**
 * Centralized logging function with severity levels and timestamps
 * @param {string} message - The message to log
 * @param {string} level - Log level: 'info', 'warn', 'error'
 */
function log(message, level = 'info') {
    const timestamp = new Date().toISOString();
    const prefix = '[CodeSync Content]';
    const logMessage = `${prefix} ${timestamp} - ${message}`;
    
    switch (level) {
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

// Enhanced Error Message Constants
const EXTRACTION_ERROR_MESSAGES = {
  NO_PROBLEM_DETECTED: "Could not detect a LeetCode problem on this page. Please navigate to a problem page.",
  EXTRACTION_FAILED: "Failed to extract problem data. The page structure may have changed.",
  NO_CODE_FOUND: "No solution code found. Please submit a solution first.",
  NO_SUBMISSION_DETECTED: "No successful submission detected. Please submit and accept a solution first.",
  INVALID_PAGE_TYPE: "This page type is not supported. Please navigate to a problem or submission page.",
  METADATA_INCOMPLETE: "Problem metadata is incomplete. Some information may be missing from the README.",
  LANGUAGE_DETECTION_FAILED: "Could not detect programming language. Please try again."
};

// ============================================================================
// MESSAGE PASSING HELPER FUNCTIONS
// ============================================================================

/**
 * Send message to background script with error handling
 * @param {string} action - The action to perform
 * @param {Object} data - Data to send with the message
 * @returns {Promise} Promise that resolves with the response
 */
function sendMessageToBackground(action, data = {}) {
    return new Promise((resolve, reject) => {
        log(`Sending message to background: ${action}`, 'info');
        
        try {
            chrome.runtime.sendMessage({ action, ...data }, (response) => {
                if (chrome.runtime.lastError) {
                    const error = `Message sending failed: ${chrome.runtime.lastError.message}`;
                    log(error, 'error');
                    reject(new Error(error));
                    return;
                }
                
                log(`Received response for ${action}: ${JSON.stringify(response)}`, 'info');
                resolve(response);
            });
        } catch (error) {
            const errorMsg = `Failed to send message: ${error.message}`;
            log(errorMsg, 'error');
            reject(error);
        }
    });
}

// ============================================================================
// LEETCODE PAGE DETECTION
// ============================================================================

/**
 * Detect the current LeetCode page type based on URL and DOM
 * @returns {string} Page type: 'problem', 'submissions', 'problemset', 'unknown'
 */
function detectPageType() {
    const url = window.location.href;
    const pathname = window.location.pathname;
    
    log(`Detecting page type for URL: ${url}`, 'info');
    
    // Check URL patterns
    // Updated to handle trailing segments like /description/, /solutions/, etc.
    const problemMatch = pathname.match(/\/problems\/([^\/]+)(?:\/([^\/\?]+))?/);
    if (problemMatch) {
        const [, problemSlug, segment] = problemMatch;
        // Allow no segment or specific known segments
        if (!segment || ['description', 'solutions', 'discuss', 'submissions', 'editorial'].includes(segment)) {
            log('Detected page type: problem', 'info');
            return 'problem';
        }
    }
    
    if (pathname.includes('/submissions/')) {
        log('Detected page type: submissions', 'info');
        return 'submissions';
    }
    
    if (pathname.includes('/problemset/')) {
        log('Detected page type: problemset', 'info');
        return 'problemset';
    }
    
    log('Detected page type: unknown', 'warn');
    return 'unknown';
}

// ============================================================================
// PROBLEM METADATA EXTRACTION
// ============================================================================

/**
 * Extract problem metadata from the DOM
 * @returns {Object|null} Problem metadata or null if not on a problem page
 */
function extractProblemMetadata() {
    log('Attempting to extract problem metadata', 'info');
    
    try {
        const metadata = {
            title: null,
            difficulty: null,
            number: null,
            description: null,
            descriptionHtml: null,
            tags: [],
            acceptanceRate: null,
            likes: null,
            dislikes: null,
            likeRatio: null,
            examples: [],
            constraints: [],
            url: window.location.href,
            extractionStatus: {}
        };
        
        // Extract problem title using fallback selectors
        const titleSelectors = [
            'h1[data-cy="question-title"]',
            '.css-v3d350', // Common LeetCode title class
            'h1',
            '[class*="title"]',
            '.question-title',
            '[data-cy="question-title"]'
        ];
        
        metadata.title = extractWithFallbacks(titleSelectors, 'text', null, (text) => text && text.length > 0);
        if (metadata.title) {
            log(`Extracted title: ${metadata.title}`, 'info');
            metadata.extractionStatus.title = true;
        } else {
            metadata.title = 'Untitled Problem';
            log('Could not extract problem title, using fallback', 'warn');
            metadata.extractionStatus.title = false;
        }
        
        // Extract problem difficulty using fallback selectors
        const difficultySelectors = [
            '[diff="Easy"]',
            '[diff="Medium"]', 
            '[diff="Hard"]',
            '.difficulty-easy',
            '.difficulty-medium',
            '.difficulty-hard',
            '[class*="difficulty"]',
            '[data-cy="difficulty"]',
            '.text-difficulty'
        ];
        
        const difficultyText = extractWithFallbacks(difficultySelectors, 'text', null, (text) => {
            return text && ['Easy', 'Medium', 'Hard'].includes(text.trim());
        });
        
        if (difficultyText) {
            metadata.difficulty = difficultyText.trim();
            log(`Extracted difficulty: ${metadata.difficulty}`, 'info');
            metadata.extractionStatus.difficulty = true;
        } else {
            metadata.difficulty = 'Unknown';
            metadata.extractionStatus.difficulty = false;
        }
        
        // Extract problem number from URL
        const urlMatch = window.location.pathname.match(/\/problems\/([^\/]+)/);
        if (urlMatch) {
            metadata.number = urlMatch[1];
            log(`Extracted problem slug: ${metadata.number}`, 'info');
        } else {
            metadata.number = 'unknown-problem';
        }
        
        // Extract full problem description without truncation
        const descriptionSelectors = [
            '[class*="elfjS"]',
            '[data-track-load="description_content"]',
            '.question-content__JfgR',
            '[class*="_16yfq"]',
            '[class*="content__u3I1"]',
            '.question-content',
            '.content'
        ];
        
        try {
            const descriptionHtml = extractWithFallbacks(descriptionSelectors, 'html', null, (html) => html && html.length > 10);
            if (descriptionHtml) {
                metadata.descriptionHtml = descriptionHtml;
                metadata.description = cleanHtmlContent(descriptionHtml, true); // Convert to markdown
                log('Extracted full problem description', 'info');
                metadata.extractionStatus.description = true;
            } else {
                metadata.description = 'No description available.';
                metadata.extractionStatus.description = false;
            }
        } catch (error) {
            log(`Error extracting description: ${error.message}`, 'warn');
            metadata.extractionStatus.description = false;
        }
        
        // Extract tags using enhanced selectors
        try {
            const tagSelectors = [
                '.topic-tag',
                '[class*="tag"]',
                '.label',
                '[data-cy="topic-tag"]',
                '.tag-item'
            ];
            
            const tagElements = extractWithFallbacks(tagSelectors, 'all');
            if (tagElements && tagElements.length > 0) {
                tagElements.forEach(tag => {
                    const tagText = tag.textContent.trim();
                    if (tagText && !metadata.tags.includes(tagText)) {
                        metadata.tags.push(tagText);
                    }
                });
                log(`Extracted tags: ${metadata.tags.join(', ')}`, 'info');
                metadata.extractionStatus.tags = true;
            } else {
                metadata.extractionStatus.tags = false;
            }
        } catch (error) {
            log(`Error extracting tags: ${error.message}`, 'warn');
            metadata.extractionStatus.tags = false;
        }
        
        // Extract acceptance rate
        try {
            const acceptanceSelectors = [
                '[class*="acceptance"]',
                '.text-difficulty',
                '[data-cy="question-acceptance"]',
                '.question-info .acceptance-rate',
                '[class*="accepted-rate"]'
            ];
            
            const acceptanceText = extractWithFallbacks(acceptanceSelectors, 'text', null, (text) => {
                return text && text.includes('%');
            });
            
            if (acceptanceText) {
                const percentMatch = acceptanceText.match(/([0-9.]+)%/);
                if (percentMatch) {
                    metadata.acceptanceRate = parseFloat(percentMatch[1]);
                    log(`Extracted acceptance rate: ${metadata.acceptanceRate}%`, 'info');
                    metadata.extractionStatus.acceptanceRate = true;
                } else {
                    metadata.extractionStatus.acceptanceRate = false;
                }
            } else {
                metadata.extractionStatus.acceptanceRate = false;
            }
        } catch (error) {
            log(`Error extracting acceptance rate: ${error.message}`, 'warn');
            metadata.extractionStatus.acceptanceRate = false;
        }
        
        // Extract like/dislike ratios
        try {
            const likeSelectors = [
                'button[data-cy="like-button"]',
                '.like-button',
                '[class*="like"]',
                '[aria-label*="like" i]'
            ];
            
            const dislikeSelectors = [
                'button[data-cy="dislike-button"]',
                '.dislike-button',
                '[class*="dislike"]',
                '[aria-label*="dislike" i]'
            ];
            
            const likeText = extractWithFallbacks(likeSelectors, 'text');
            const dislikeText = extractWithFallbacks(dislikeSelectors, 'text');
            
            // Helper function to parse formatted numbers (e.g., "27.9K", "1,234")
            const parseFormattedNumber = (text) => {
                if (!text) return null;
                
                // Remove commas and extract number with optional K/M suffix
                const match = text.replace(/,/g, '').match(/([0-9.]+)([KM]?)/i);
                if (!match) return null;
                
                let number = parseFloat(match[1]);
                const suffix = match[2].toUpperCase();
                
                if (suffix === 'K') {
                    number *= 1000;
                } else if (suffix === 'M') {
                    number *= 1000000;
                }
                
                return Math.round(number);
            };
            
            if (likeText) {
                metadata.likes = parseFormattedNumber(likeText);
            }
            
            if (dislikeText) {
                metadata.dislikes = parseFormattedNumber(dislikeText);
            }
            
            if (metadata.likes !== null && metadata.dislikes !== null && (metadata.likes + metadata.dislikes) > 0) {
                metadata.likeRatio = metadata.likes / (metadata.likes + metadata.dislikes);
                log(`Extracted likes: ${metadata.likes}, dislikes: ${metadata.dislikes}, ratio: ${metadata.likeRatio.toFixed(2)}`, 'info');
                metadata.extractionStatus.likes = true;
            } else {
                metadata.extractionStatus.likes = false;
            }
        } catch (error) {
            log(`Error extracting like/dislike data: ${error.message}`, 'warn');
            metadata.extractionStatus.likes = false;
        }
        
        // Extract problem examples
        try {
            const exampleSelectors = [
                '[class*="example"]',
                '.example',
                'pre.example',
                '[data-track-load="example"]',
                '.example-block'
            ];
            
            const exampleElements = extractWithFallbacks(exampleSelectors, 'all');
            if (exampleElements && exampleElements.length > 0) {
                const maxExamples = Math.min(5, exampleElements.length); // Limit to 5 examples
                
                for (let i = 0; i < maxExamples; i++) {
                    const exampleElement = exampleElements[i];
                    const exampleText = exampleElement.textContent || '';
                    
                    // Parse example with regex
                    const exampleMatch = exampleText.match(/Input:\s*(.+?)\s*Output:\s*(.+?)(?:\s*Explanation:\s*(.+?))?/s);
                    if (exampleMatch) {
                        const example = {
                            input: exampleMatch[1].trim(),
                            output: exampleMatch[2].trim(),
                            explanation: exampleMatch[3] ? exampleMatch[3].trim() : null
                        };
                        metadata.examples.push(example);
                    }
                }
                
                if (metadata.examples.length > 0) {
                    log(`Extracted ${metadata.examples.length} examples`, 'info');
                    metadata.extractionStatus.examples = true;
                } else {
                    metadata.extractionStatus.examples = false;
                }
            } else {
                metadata.extractionStatus.examples = false;
            }
        } catch (error) {
            log(`Error extracting examples: ${error.message}`, 'warn');
            metadata.extractionStatus.examples = false;
        }
        
        // Extract constraints
        try {
            const constraintSelectors = [
                '[class*="constraint"]',
                '.constraints',
                'ul.constraints',
                '[data-cy="constraints"]',
                '.constraint-list'
            ];
            
            const constraintElements = extractWithFallbacks(constraintSelectors, 'all');
            if (constraintElements && constraintElements.length > 0) {
                constraintElements.forEach(element => {
                    const listItems = element.querySelectorAll('li');
                    if (listItems.length > 0) {
                        listItems.forEach(item => {
                            const constraintText = cleanHtmlContent(item.innerHTML);
                            if (constraintText && !metadata.constraints.includes(constraintText)) {
                                metadata.constraints.push(constraintText);
                            }
                        });
                    } else {
                        // Handle paragraph format
                        const constraintText = cleanHtmlContent(element.innerHTML);
                        if (constraintText && !metadata.constraints.includes(constraintText)) {
                            metadata.constraints.push(constraintText);
                        }
                    }
                });
                
                if (metadata.constraints.length > 0) {
                    log(`Extracted ${metadata.constraints.length} constraints`, 'info');
                    metadata.extractionStatus.constraints = true;
                } else {
                    metadata.extractionStatus.constraints = false;
                }
            } else {
                metadata.extractionStatus.constraints = false;
            }
        } catch (error) {
            log(`Error extracting constraints: ${error.message}`, 'warn');
            metadata.extractionStatus.constraints = false;
        }
        
        // Return metadata if we have at least a title OR problem number
        if (metadata.title || metadata.number) {
            log(`Successfully extracted problem metadata (title: ${!!metadata.title}, number: ${!!metadata.number})`, 'info');
            return metadata;
        } else {
            log('No problem title found, likely not on a problem page', 'warn');
            return null;
        }
        
    } catch (error) {
        log(`Error extracting problem metadata: ${error.message}`, 'error');
        return null;
    }
}

// ============================================================================
// SOLUTION CODE EXTRACTION
// ============================================================================

/**
 * Extract solution code from various editor types
 * @returns {Object} Object with code, language, and success status
 */
function extractSolutionCode() {
    log('Attempting to extract solution code', 'info');
    
    const result = {
        code: null,
        language: null,
        extension: '.txt',
        confidence: 'low',
        detectionSource: 'none',
        success: false
    };
    
    try {
        let rawCode = null;
        let extractionSource = null;
        
        // Try Monaco Editor first
        if (window.monaco && window.monaco.editor) {
            log('Attempting Monaco Editor extraction', 'info');
            const models = window.monaco.editor.getModels();
            if (models && models.length > 0) {
                rawCode = models[0].getValue();
                extractionSource = 'monaco';
                log('Extracted code from Monaco Editor', 'info');
            }
        }
        
        // Try CodeMirror editor if Monaco failed
        if (!rawCode) {
            const codeMirrorElement = document.querySelector('.CodeMirror');
            if (codeMirrorElement && codeMirrorElement.CodeMirror) {
                log('Attempting CodeMirror extraction', 'info');
                rawCode = codeMirrorElement.CodeMirror.getValue();
                extractionSource = 'codemirror';
                log('Extracted code from CodeMirror', 'info');
            }
        }
        
        // Try textarea fallback if previous methods failed
        if (!rawCode) {
            const textareas = document.querySelectorAll('textarea');
            for (const textarea of textareas) {
                if (textarea.value && textarea.value.trim().length > 10) {
                    log('Extracted code from textarea fallback', 'info');
                    rawCode = textarea.value;
                    extractionSource = 'textarea';
                    break;
                }
            }
        }
        
        // Try common code editor selectors as final fallback
        if (!rawCode) {
            const codeSelectors = [
                '.monaco-editor .view-lines',
                '.CodeMirror-code',
                '[class*="editor"] pre',
                '[class*="code"] pre'
            ];
            
            for (const selector of codeSelectors) {
                const codeElement = document.querySelector(selector);
                if (codeElement && codeElement.textContent.trim()) {
                    log(`Extracted code from selector: ${selector}`, 'info');
                    rawCode = codeElement.textContent.trim();
                    extractionSource = 'selector';
                    break;
                }
            }
        }
        
        // If we have code, process it with comprehensive language detection
        if (rawCode && rawCode.trim()) {
            // Detect language comprehensively, passing rawCode to prevent recursion
            const languageDetection = detectLanguageComprehensive(rawCode);
            
            // Clean code artifacts based on detected language
            const cleanedCode = cleanCodeArtifacts(rawCode, languageDetection.language);
            
            // Validate cleaned code is not empty
            if (cleanedCode && cleanedCode.trim()) {
                // Validate extracted code quality
                const codeText = cleanedCode.trim();
                
                // Minimum length check
                if (codeText.length < 20) {
                    log(`Extracted code is too short (${codeText.length} chars), may be invalid`, 'warn');
                    result.confidence = 'low';
                    result.validationWarning = 'Code too short';
                }
                
                // Template/placeholder detection
                const templatePatterns = [
                    '// @lc code=start',
                    '// @lc code=end',
                    'Your code here',
                    'TODO'
                ];
                const hasOnlyTemplate = templatePatterns.some(pattern => codeText.includes(pattern)) &&
                                      codeText.replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, '').trim().length < 50;
                
                if (hasOnlyTemplate) {
                    log('Code appears to be template/placeholder', 'warn');
                    result.validationWarning = 'Possible template code';
                }
                
                // Language-specific syntax validation
                const languageKeywords = {
                    'JavaScript': ['function', 'const', 'let', 'var', '=>', 'class'],
                    'Python': ['def', 'class', 'import', 'return', 'if', 'for'],
                    'Java': ['class', 'public', 'private', 'void', 'return'],
                    'C++': ['#include', 'class', 'int', 'void', 'return', '::'],
                    'C': ['#include', 'int', 'void', 'return', 'printf', 'scanf'],
                    'Go': ['package', 'func', 'import', 'var'],
                    'Rust': ['fn', 'let', 'mut', 'impl', 'struct'],
                    'TypeScript': ['interface', 'type', 'function', 'const', 'let']
                };
                
                const keywords = languageKeywords[languageDetection.language] || [];
                const hasLanguageKeywords = keywords.some(keyword => codeText.includes(keyword));
                
                if (!hasLanguageKeywords && keywords.length > 0) {
                    log(`No ${languageDetection.language} syntax markers found in code`, 'warn');
                    result.validationWarning = 'Syntax validation failed';
                }
                
                result.code = cleanedCode;
                result.language = languageDetection.language;
                result.extension = languageDetection.extension;
                result.confidence = languageDetection.confidence;
                result.detectionSource = languageDetection.source;
                
                // Only set success = true if code passes minimum length check
                if (codeText.length >= 20) {
                    result.success = true;
                }
                
                log(`Successfully extracted and processed code: ${extractionSource} -> ${languageDetection.language} (${languageDetection.confidence} confidence)`, 'info');
                
                // Warn if language detection confidence is low
                if (languageDetection.confidence === 'low') {
                    log('Warning: Language detection confidence is low, consider manual verification', 'warn');
                }
                
                return result;
            } else {
                log('Code became empty after cleaning artifacts', 'warn');
            }
        }
        
        log('No code found in any editor', 'warn');
        return result;
        
    } catch (error) {
        log(`Error extracting solution code: ${error.message}`, 'error');
        return result;
    }
}

// ============================================================================
// LANGUAGE DETECTION AND FILE EXTENSION MAPPING
// ============================================================================

/**
 * Normalize language names from various sources
 * @param {string} rawLanguage - Raw language name from various sources
 * @returns {string|null} Normalized language name or null if unrecognized
 */
function normalizeLanguageName(rawLanguage) {
    if (!rawLanguage || typeof rawLanguage !== 'string') {
        return null;
    }
    
    const normalized = rawLanguage.toLowerCase().trim();
    
    // Language normalization mapping
    const languageMap = {
        // JavaScript variations
        'javascript': 'JavaScript',
        'js': 'JavaScript',
        'node': 'JavaScript',
        'nodejs': 'JavaScript',
        
        // Python variations
        'python': 'Python',
        'python3': 'Python',
        'py': 'Python',
        'py3': 'Python',
        
        // Java variations
        'java': 'Java',
        
        // C++ variations
        'c++': 'C++',
        'cpp': 'C++',
        'cxx': 'C++',
        'cc': 'C++',
        
        // C variations
        'c': 'C',
        
        // Go variations
        'go': 'Go',
        'golang': 'Go',
        
        // Rust variations
        'rust': 'Rust',
        'rs': 'Rust',
        
        // TypeScript variations
        'typescript': 'TypeScript',
        'ts': 'TypeScript',
        
        // Kotlin variations
        'kotlin': 'Kotlin',
        'kt': 'Kotlin',
        
        // Swift variations
        'swift': 'Swift',
        
        // Ruby variations
        'ruby': 'Ruby',
        'rb': 'Ruby',
        
        // PHP variations
        'php': 'PHP',
        
        // C# variations
        'c#': 'C#',
        'csharp': 'C#',
        'cs': 'C#'
    };
    
    const result = languageMap[normalized];
    if (result) {
        log(`Normalized language "${rawLanguage}" to "${result}"`, 'info');
        return result;
    }
    
    log(`Unrecognized language: "${rawLanguage}"`, 'warn');
    return null;
}

/**
 * Map normalized language names to file extensions
 * @param {string} language - Normalized language name
 * @returns {string} File extension including the dot
 */
function getFileExtension(language) {
    if (!language) {
        return '.txt';
    }
    
    const extensionMap = {
        'JavaScript': '.js',
        'Python': '.py',
        'Java': '.java',
        'C++': '.cpp',
        'C': '.c',
        'Go': '.go',
        'Rust': '.rs',
        'TypeScript': '.ts',
        'Kotlin': '.kt',
        'Swift': '.swift',
        'Ruby': '.rb',
        'PHP': '.php',
        'C#': '.cs'
    };
    
    return extensionMap[language] || '.txt';
}

/**
 * Detect language from code syntax patterns using regex
 * @param {string} code - Source code to analyze
 * @returns {string|null} Detected language or null
 */
function detectLanguageFromSyntax(code) {
    if (!code || typeof code !== 'string') {
        return null;
    }
    
    const patterns = {
        'Python': [
            /def\s+\w+\s*\(/,
            /import\s+\w+/,
            /from\s+\w+\s+import/,
            /class\s+\w+.*:/,
            /if\s+__name__\s*==\s*['""]__main__['""]:/,
            /^\s{4,}/m // Indentation-based
        ],
        'JavaScript': [
            /function\s+\w+\s*\(/,
            /const\s+\w+\s*=/,
            /let\s+\w+\s*=/,
            /var\s+\w+\s*=/,
            /=>\s*{?/,
            /console\.log\s*\(/,
            /document\./,
            /window\./
        ],
        'TypeScript': [
            /interface\s+\w+/,
            /type\s+\w+\s*=/,
            /:\s*(string|number|boolean)/,
            /function\s+\w+\s*\([^)]*:\s*\w+/,
            /class\s+\w+\s+implements/
        ],
        'Java': [
            /public\s+class\s+\w+/,
            /public\s+static\s+void\s+main/,
            /System\.out\.println/,
            /import\s+java\./,
            /package\s+[\w.]+;/,
            /@Override/
        ],
        'C++': [
            /#include\s*<iostream>/,
            /std::/,
            /cout\s*<</,
            /cin\s*>>/,
            /namespace\s+\w+/,
            /using\s+namespace\s+std/
        ],
        'C': [
            /#include\s*<stdio\.h>/,
            /printf\s*\(/,
            /scanf\s*\(/,
            /int\s+main\s*\(/,
            /#include\s*<stdlib\.h>/
        ],
        'Go': [
            /package\s+main/,
            /func\s+\w+\s*\(/,
            /import\s*\(/,
            /:=/,
            /fmt\.Print/,
            /go\s+func/
        ],
        'Rust': [
            /fn\s+main\s*\(/,
            /let\s+mut\s+\w+/,
            /println!\s*\(/,
            /impl\s+\w+/,
            /trait\s+\w+/,
            /use\s+std::/
        ]
    };
    
    const scores = {};
    
    // Score each language based on pattern matches
    for (const [language, languagePatterns] of Object.entries(patterns)) {
        scores[language] = 0;
        
        for (const pattern of languagePatterns) {
            if (pattern.test(code)) {
                scores[language]++;
            }
        }
    }
    
    // Find the language with the highest score
    let maxScore = 0;
    let detectedLanguage = null;
    
    for (const [language, score] of Object.entries(scores)) {
        if (score > maxScore) {
            maxScore = score;
            detectedLanguage = language;
        }
    }
    
    if (maxScore > 0) {
        log(`Detected language from syntax: ${detectedLanguage} (score: ${maxScore})`, 'info');
        return detectedLanguage;
    }
    
    return null;
}

/**
 * Comprehensive language detection with multiple strategies
 * @param {string} rawCode - Optional raw code for syntax analysis (prevents recursion)
 * @returns {Object} Detection result with language, extension, confidence, and source
 */
function detectLanguageComprehensive(rawCode = null) {
    log('Starting comprehensive language detection', 'info');
    
    const result = {
        language: null,
        extension: '.txt',
        confidence: 'low',
        source: 'none'
    };
    
    // Strategy 1: Monaco Editor API
    try {
        if (window.monaco && window.monaco.editor) {
            const models = window.monaco.editor.getModels();
            if (models && models.length > 0) {
                const languageId = models[0].getLanguageId();
                if (languageId) {
                    const normalized = normalizeLanguageName(languageId);
                    if (normalized) {
                        result.language = normalized;
                        result.extension = getFileExtension(normalized);
                        result.confidence = 'high';
                        result.source = 'monaco';
                        log(`Language detected via Monaco Editor: ${normalized}`, 'info');
                        return result;
                    }
                }
            }
        }
    } catch (error) {
        log(`Monaco Editor detection failed: ${error.message}`, 'warn');
    }
    
    // Strategy 2: UI selectors with multiple fallbacks
    const uiSelectors = [
        '[data-cy="lang-select"]',
        '.language-selector',
        'button[id*="lang"]',
        'div[class*="language"] button',
        '[class*="language-picker"]',
        '.lang-select'
    ];
    
    for (const selector of uiSelectors) {
        try {
            const element = document.querySelector(selector);
            if (element && element.textContent.trim()) {
                const rawLanguage = element.textContent.trim();
                const normalized = normalizeLanguageName(rawLanguage);
                if (normalized) {
                    result.language = normalized;
                    result.extension = getFileExtension(normalized);
                    result.confidence = 'high';
                    result.source = 'ui-selector';
                    log(`Language detected via UI selector "${selector}": ${normalized}`, 'info');
                    return result;
                }
            }
        } catch (error) {
            log(`UI selector "${selector}" detection failed: ${error.message}`, 'warn');
        }
    }
    
    // Strategy 3: CodeMirror mode detection
    try {
        const codeMirrorElements = document.querySelectorAll('.CodeMirror');
        if (codeMirrorElements.length > 0) {
            const cm = codeMirrorElements[0].CodeMirror;
            if (cm && cm.getMode) {
                const mode = cm.getMode();
                if (mode && mode.name) {
                    const normalized = normalizeLanguageName(mode.name);
                    if (normalized) {
                        result.language = normalized;
                        result.extension = getFileExtension(normalized);
                        result.confidence = 'medium';
                        result.source = 'codemirror';
                        log(`Language detected via CodeMirror: ${normalized}`, 'info');
                        return result;
                    }
                }
            }
        }
    } catch (error) {
        log(`CodeMirror detection failed: ${error.message}`, 'warn');
    }
    
    // Strategy 4: URL parameters or page context
    try {
        const urlParams = new URLSearchParams(window.location.search);
        const langParam = urlParams.get('lang') || urlParams.get('language');
        if (langParam) {
            const normalized = normalizeLanguageName(langParam);
            if (normalized) {
                result.language = normalized;
                result.extension = getFileExtension(normalized);
                result.confidence = 'medium';
                result.source = 'url-param';
                log(`Language detected via URL parameter: ${normalized}`, 'info');
                return result;
            }
        }
    } catch (error) {
        log(`URL parameter detection failed: ${error.message}`, 'warn');
    }
    
    // Strategy 5: Syntax-based detection using provided raw code
    try {
        if (rawCode && typeof rawCode === 'string' && rawCode.trim()) {
            const detectedLang = detectLanguageFromSyntax(rawCode);
            if (detectedLang) {
                result.language = detectedLang;
                result.extension = getFileExtension(detectedLang);
                result.confidence = 'low';
                result.source = 'syntax-analysis';
                log(`Language detected via syntax analysis: ${detectedLang}`, 'info');
                return result;
            }
        } else {
            log('No raw code provided for syntax-based detection, skipping Strategy 5', 'info');
        }
    } catch (error) {
        log(`Syntax-based detection failed: ${error.message}`, 'warn');
    }
    
    log('All language detection strategies failed', 'warn');
    return result;
}

/**
 * Clean code artifacts and format properly
 * @param {string} code - Raw code with potential artifacts
 * @param {string} language - Programming language for language-specific cleaning
 * @returns {string} Cleaned code
 */
function cleanCodeArtifacts(code, language) {
    if (!code || typeof code !== 'string') {
        return '';
    }
    
    let cleaned = code;
    
    try {
        // Remove line numbers (various patterns)
        cleaned = cleaned.replace(/^\d+\s+/gm, ''); // "1 code"
        cleaned = cleaned.replace(/^\s*\d+\|\s*/gm, ''); // "  1| code"
        cleaned = cleaned.replace(/<span[^>]*class="[^"]*line-number[^"]*"[^>]*>\d+<\/span>/gi, '');
        
        // Remove HTML tags and entities
        cleaned = cleaned.replace(/<[^>]+>/g, '');
        cleaned = cleaned.replace(/&lt;/g, '<');
        cleaned = cleaned.replace(/&gt;/g, '>');
        cleaned = cleaned.replace(/&amp;/g, '&');
        cleaned = cleaned.replace(/&nbsp;/g, ' ');
        cleaned = cleaned.replace(/&quot;/g, '"');
        cleaned = cleaned.replace(/&#39;/g, "'");
        
        // Remove zero-width characters and invisible Unicode
        cleaned = cleaned.replace(/[\u200B-\u200D\uFEFF]/g, '');
        
        // Language-specific cleaning
        if (language === 'Python') {
            // Preserve Python indentation strictly
            // Remove trailing whitespace but preserve leading whitespace
            cleaned = cleaned.split('\n').map(line => line.trimEnd()).join('\n');
        } else if (['Java', 'C++', 'C', 'JavaScript', 'TypeScript'].includes(language)) {
            // Preserve braces and semicolons, normalize spacing
            cleaned = cleaned.split('\n').map(line => line.trimEnd()).join('\n');
        } else if (language === 'Go') {
            // Preserve Go formatting
            cleaned = cleaned.split('\n').map(line => line.trimEnd()).join('\n');
        } else {
            // General cleaning for other languages
            cleaned = cleaned.split('\n').map(line => line.trimEnd()).join('\n');
        }
        
        // Ensure code ends with single newline
        cleaned = cleaned.replace(/\n+$/, '\n');
        if (!cleaned.endsWith('\n') && cleaned.length > 0) {
            cleaned += '\n';
        }
        
        // Remove excessive blank lines (more than 2 consecutive)
        cleaned = cleaned.replace(/\n{3,}/g, '\n\n');
        
        log(`Cleaned code artifacts for ${language || 'unknown'} language`, 'info');
        return cleaned;
        
    } catch (error) {
        log(`Error cleaning code artifacts: ${error.message}`, 'error');
        return code; // Return original if cleaning fails
    }
}

// ============================================================================
// HTML CLEANING AND MARKDOWN CONVERSION UTILITIES
// ============================================================================

/**
 * Clean HTML content and convert to markdown-friendly format
 * @param {string} html - Raw HTML content
 * @param {boolean} convertToMarkdown - Whether to convert to markdown
 * @returns {string} Cleaned content
 */
function cleanHtmlContent(html, convertToMarkdown = false) {
    if (!html || typeof html !== 'string') {
        return '';
    }
    
    try {
        let cleaned = html;
        
        // Remove style and script tags with their contents
        cleaned = cleaned.replace(/<style[^>]*>[\s\S]*?<\/style>/gi, '');
        cleaned = cleaned.replace(/<script[^>]*>[\s\S]*?<\/script>/gi, '');
        
        // Remove HTML comments
        cleaned = cleaned.replace(/<!--[\s\S]*?-->/g, '');
        
        // Remove line numbers from code blocks
        cleaned = cleaned.replace(/<span[^>]*class="[^"]*line-number[^"]*"[^>]*>\d+<\/span>/gi, '');
        
        if (convertToMarkdown) {
            // Convert to markdown format
            // Convert strong/b tags to **text**
            cleaned = cleaned.replace(/<(strong|b)(?:[^>]*)>(.*?)<\/\1>/gi, '**$2**');
            
            // Convert em/i tags to *text*
            cleaned = cleaned.replace(/<(em|i)(?:[^>]*)>(.*?)<\/\1>/gi, '*$2*');
            
            // Convert inline code tags to backticks
            cleaned = cleaned.replace(/<code(?:[^>]*)>(.*?)<\/code>/gi, '`$1`');
            
            // Convert pre+code blocks to triple backticks
            cleaned = cleaned.replace(/<pre(?:[^>]*)><code(?:[^>]*)>([\s\S]*?)<\/code><\/pre>/gi, '```\n$1\n```');
            cleaned = cleaned.replace(/<pre(?:[^>]*)>([\s\S]*?)<\/pre>/gi, '```\n$1\n```');
            
            // Convert unordered lists
            cleaned = cleaned.replace(/<ul(?:[^>]*)>([\s\S]*?)<\/ul>/gi, (match, content) => {
                return content.replace(/<li(?:[^>]*)>(.*?)<\/li>/gi, '- $1\n');
            });
            
            // Convert ordered lists
            cleaned = cleaned.replace(/<ol(?:[^>]*)>([\s\S]*?)<\/ol>/gi, (match, content) => {
                let counter = 1;
                return content.replace(/<li(?:[^>]*)>(.*?)<\/li>/gi, (match, item) => `${counter++}. ${item}\n`);
            });
            
            // Convert paragraphs
            cleaned = cleaned.replace(/<p(?:[^>]*)>(.*?)<\/p>/gi, '$1\n\n');
            
            // Convert line breaks
            cleaned = cleaned.replace(/<br\s*\/?>/gi, '\n');
        }
        
        // Remove remaining HTML tags
        cleaned = cleaned.replace(/<[^>]+>/g, '');
        
        // Convert HTML entities
        cleaned = cleaned.replace(/&lt;/g, '<');
        cleaned = cleaned.replace(/&gt;/g, '>');
        cleaned = cleaned.replace(/&amp;/g, '&');
        cleaned = cleaned.replace(/&nbsp;/g, ' ');
        cleaned = cleaned.replace(/&quot;/g, '"');
        cleaned = cleaned.replace(/&#39;/g, "'");
        
        // Clean up excessive whitespace
        cleaned = cleaned.replace(/\n\s*\n\s*\n/g, '\n\n'); // Multiple newlines to double
        cleaned = cleaned.replace(/[ \t]+/g, ' '); // Multiple spaces to single
        cleaned = cleaned.trim();
        
        return cleaned;
        
    } catch (error) {
        log(`Error cleaning HTML content: ${error.message}`, 'error');
        return html; // Return original if cleaning fails
    }
}

/**
 * Extract content using multiple selector fallbacks
 * @param {Array<string>} selectors - Array of CSS selectors to try
 * @param {string} mode - Extraction mode: 'text', 'html', 'attribute', 'count', 'all'
 * @param {string} attributeName - Attribute name for 'attribute' mode
 * @param {Function} validator - Optional validation function
 * @returns {any} Extracted value or null
 */
function extractWithFallbacks(selectors, mode = 'text', attributeName = null, validator = null) {
    if (!Array.isArray(selectors) || selectors.length === 0) {
        return null;
    }
    
    for (const selector of selectors) {
        try {
            const elements = document.querySelectorAll(selector);
            
            if (elements.length === 0) {
                continue;
            }
            
            let result = null;
            
            switch (mode) {
                case 'text':
                    result = elements[0].textContent?.trim() || null;
                    break;
                case 'html':
                    result = elements[0].innerHTML || null;
                    break;
                case 'attribute':
                    if (attributeName) {
                        result = elements[0].getAttribute(attributeName);
                    }
                    break;
                case 'count':
                    result = elements.length;
                    break;
                case 'all':
                    result = Array.from(elements);
                    break;
                default:
                    result = elements[0].textContent?.trim() || null;
            }
            
            // Apply validation if provided
            if (validator && typeof validator === 'function') {
                if (!validator(result)) {
                    continue;
                }
            }
            
            // Log successful extraction for debugging
            if (result !== null && result !== undefined) {
                log(`Successfully extracted using selector: ${selector}`, 'info');
                return result;
            }
            
        } catch (error) {
            log(`Error with selector "${selector}": ${error.message}`, 'warn');
            continue;
        }
    }
    
    log(`All selectors failed: ${selectors.join(', ')}`, 'warn');
    return null;
}

// ============================================================================
// DOM OBSERVER SETUP
// ============================================================================

let domObserver = null;
let observerTimeout = null;

// ============================================================================
// SUBMISSION DETECTION STATE MANAGEMENT
// ============================================================================

// Submission state tracking variables
let submissionInProgress = false;
let lastSubmissionId = null;
let submissionRetryCount = 0;
let submissionRetryTimeout = null;
let submissionModalObserver = null;

// Retry configuration constants
const MAX_SUBMISSION_RETRIES = 3;
const RETRY_DELAYS = [2000, 4000, 8000]; // 2s, 4s, 8s
const MODAL_DEBOUNCE_DELAY = 500;

/**
 * Setup DOM observer to watch for SPA navigation and dynamic content
 */
function setupDOMObserver() {
    log('Setting up DOM observer for SPA navigation', 'info');
    
    // Disconnect existing observer
    if (domObserver) {
        domObserver.disconnect();
    }
    
    domObserver = new MutationObserver((mutations) => {
        // Debounce observer callbacks
        if (observerTimeout) {
            clearTimeout(observerTimeout);
        }
        
        observerTimeout = setTimeout(() => {
            let significantChange = false;
            
            mutations.forEach((mutation) => {
                // Check for significant DOM changes
                if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
                    for (const node of mutation.addedNodes) {
                        if (node.nodeType === Node.ELEMENT_NODE) {
                            // Check if it's a significant content change
                            if (node.classList && (
                                node.classList.contains('content') ||
                                node.classList.contains('question') ||
                                node.tagName === 'MAIN'
                            )) {
                                significantChange = true;
                                break;
                            }
                        }
                    }
                }
            });
            
            if (significantChange) {
                log('Significant DOM change detected, re-analyzing page', 'info');
                
                // Clean up submission observers on page navigation
                cleanupSubmissionObservers();
                
                // Re-run page detection after a short delay
                setTimeout(() => {
                    const pageType = detectPageType();
                    if (pageType === 'problem') {
                        extractProblemMetadata();
                        // Re-setup submission detection for new page
                        setupSubmissionModalObserver();
                        setupSubmitButtonListener();
                    }
                }, 1000);
            }
        }, 500); // 500ms debounce
    });
    
    // Start observing
    domObserver.observe(document.body, {
        childList: true,
        subtree: true,
        attributes: false
    });
    
    log('DOM observer setup complete', 'info');
}

// ============================================================================
// NETWORK-BASED SUBMISSION DETECTION
// ============================================================================

/**
 * Setup network interceptor to capture submission API requests
 */
function setupNetworkInterceptor() {
    log('Setting up network interceptor for submission detection', 'info');
    
    try {
        // Store original XMLHttpRequest methods
        const originalXHROpen = XMLHttpRequest.prototype.open;
        const originalXHRSend = XMLHttpRequest.prototype.send;
        
        // Override XMLHttpRequest.open to capture request details
        XMLHttpRequest.prototype.open = function(method, url, ...args) {
            this._method = method;
            this._url = url;
            return originalXHROpen.apply(this, [method, url, ...args]);
        };
        
        // Override XMLHttpRequest.send to capture responses
        XMLHttpRequest.prototype.send = function(data) {
            const xhr = this;
            
            // Check if this is a submission check request
            if (xhr._url && xhr._url.includes('/submissions/detail/') && xhr._url.includes('/check/')) {
                log(`Intercepted submission check request: ${xhr._url}`, 'info');
                
                // Add response handler
                const originalOnReadyStateChange = xhr.onreadystatechange;
                xhr.onreadystatechange = function() {
                    if (originalOnReadyStateChange) {
                        originalOnReadyStateChange.apply(this, arguments);
                    }
                    
                    if (xhr.readyState === 4 && xhr.status === 200) {
                        try {
                            const response = JSON.parse(xhr.responseText);
                            log(`Submission check response: ${JSON.stringify(response)}`, 'info');
                            
                            if (response.status_msg === 'Accepted') {
                                log('Accepted submission detected via network!', 'info');
                                const submissionData = extractSubmissionMetadata('network', response);
                                handleSuccessfulSubmission(submissionData);
                            }
                        } catch (error) {
                            log(`Error parsing submission response: ${error.message}`, 'error');
                        }
                    }
                };
            }
            
            return originalXHRSend.apply(this, arguments);
        };
        
        // Store original fetch function
        const originalFetch = window.fetch;
        
        // Override fetch to capture submission requests
        window.fetch = function(url, options = {}) {
            const urlString = typeof url === 'string' ? url : url.toString();
            
            if (urlString.includes('/submissions/detail/') && urlString.includes('/check/')) {
                log(`Intercepted fetch submission check request: ${urlString}`, 'info');
                
                return originalFetch.apply(this, arguments)
                    .then(response => {
                        if (response.ok) {
                            // Clone response to avoid consuming it
                            const clonedResponse = response.clone();
                            clonedResponse.json()
                                .then(data => {
                                    log(`Fetch submission check response: ${JSON.stringify(data)}`, 'info');
                                    
                                    if (data.status_msg === 'Accepted') {
                                        log('Accepted submission detected via fetch!', 'info');
                                        const submissionData = extractSubmissionMetadata('network', data);
                                        handleSuccessfulSubmission(submissionData);
                                    }
                                })
                                .catch(error => {
                                    log(`Error parsing fetch submission response: ${error.message}`, 'error');
                                });
                        }
                        return response;
                    });
            }
            
            return originalFetch.apply(this, arguments);
        };
        
        log('Network interceptor setup complete', 'info');
        
    } catch (error) {
        log(`Error setting up network interceptor: ${error.message}`, 'error');
    }
}

// ============================================================================
// DOM-BASED SUBMISSION DETECTION
// ============================================================================

/**
 * Setup submission modal observer to watch for Ant Design modals
 */
function setupSubmissionModalObserver() {
    log('Setting up submission modal observer', 'info');
    
    try {
        // Disconnect existing observer
        if (submissionModalObserver) {
            submissionModalObserver.disconnect();
        }
        
        let modalDebounceTimeout = null;
        
        submissionModalObserver = new MutationObserver((mutations) => {
            mutations.forEach((mutation) => {
                if (mutation.type === 'childList' && mutation.addedNodes.length > 0) {
                    for (const node of mutation.addedNodes) {
                        if (node.nodeType === Node.ELEMENT_NODE) {
                            // Check for Ant Design modal
                            if (node.classList && node.classList.contains('ant-modal-root')) {
                                // Debounce modal processing
                                if (modalDebounceTimeout) {
                                    clearTimeout(modalDebounceTimeout);
                                }
                                
                                modalDebounceTimeout = setTimeout(() => {
                                    processSubmissionModal(node);
                                }, MODAL_DEBOUNCE_DELAY);
                            }
                            
                            // Also check if modal was added as child
                            const modal = node.querySelector && node.querySelector('.ant-modal-root');
                            if (modal) {
                                if (modalDebounceTimeout) {
                                    clearTimeout(modalDebounceTimeout);
                                }
                                
                                modalDebounceTimeout = setTimeout(() => {
                                    processSubmissionModal(modal);
                                }, MODAL_DEBOUNCE_DELAY);
                            }
                        }
                    }
                }
            });
        });
        
        // Start observing
        submissionModalObserver.observe(document.body, {
            childList: true,
            subtree: true
        });
        
        log('Submission modal observer setup complete', 'info');
        
    } catch (error) {
        log(`Error setting up submission modal observer: ${error.message}`, 'error');
    }
}

/**
 * Process submission modal to check for accepted status
 * @param {Element} modalRoot - The modal root element
 */
function processSubmissionModal(modalRoot) {
    try {
        log('Processing submission modal for accepted status', 'info');
        
        const modal = modalRoot.querySelector('.ant-modal');
        if (!modal) {
            log('No .ant-modal found in modal root', 'warn');
            return;
        }
        
        // Check modal title
        const title = modal.querySelector('.ant-modal-title');
        if (title && !title.textContent.includes('Submission Result')) {
            log('Modal is not a submission result modal', 'info');
            return;
        }
        
        // Check modal body for "Accepted" status
        const body = modal.querySelector('.ant-modal-body');
        if (!body) {
            log('No modal body found', 'warn');
            return;
        }
        
        const bodyText = body.textContent || '';
        const hasAcceptedText = bodyText.includes('Accepted');
        const hasSuccessBadge = body.querySelector('.ant-badge-status-success');
        
        if (hasAcceptedText || hasSuccessBadge) {
            log('Accepted submission detected via DOM modal!', 'info');
            
            // Extract metadata from modal
            const submissionData = extractSubmissionMetadata('dom', { modalElement: modal });
            handleSuccessfulSubmission(submissionData);
        } else {
            log('Modal does not contain accepted status', 'info');
        }
        
    } catch (error) {
        log(`Error processing submission modal: ${error.message}`, 'error');
    }
}

// ============================================================================
// SUBMISSION METADATA EXTRACTION
// ============================================================================

/**
 * Extract and normalize submission metadata from network or DOM sources
 * @param {string} source - 'network' or 'dom'
 * @param {Object} data - Raw data from source
 * @returns {Object} Normalized submission metadata
 */
function extractSubmissionMetadata(source, data) {
    log(`Extracting submission metadata from ${source}`, 'info');
    
    const metadata = {
        submissionId: null,
        status: 'Accepted',
        runtime: null,
        runtimePercentile: null,
        memory: null,
        memoryPercentile: null,
        language: null,
        languageExtension: null,
        languageDetectionSource: null,
        languageConfidence: null,
        testCasesPassed: null,
        totalTestCases: null,
        codeLength: null,
        timestamp: Date.now(),
        problemMetadata: null,
        source: source,
        statsExtracted: false
    };
    
    try {
        if (source === 'network') {
            // Extract basic submission info
            metadata.submissionId = data.submission_id || data.id;
            
            // Enhanced language extraction and normalization
            const rawLanguage = data.lang || data.language;
            if (rawLanguage) {
                const normalizedLanguage = normalizeLanguageName(rawLanguage);
                if (normalizedLanguage) {
                    metadata.language = normalizedLanguage;
                    metadata.languageExtension = getFileExtension(normalizedLanguage);
                    metadata.languageDetectionSource = 'network-data';
                    metadata.languageConfidence = 'high';
                    log(`Language normalized from network data: "${rawLanguage}" -> "${normalizedLanguage}"`, 'info');
                } else {
                    metadata.language = rawLanguage; // Keep original if normalization fails
                    metadata.languageExtension = '.txt';
                    metadata.languageDetectionSource = 'network-data';
                    metadata.languageConfidence = 'medium';
                }
            }
            
            // Extract submission ID from URL if available
            if (!metadata.submissionId && data.url) {
                const idMatch = data.url.match(/\/submissions\/detail\/(\d+)/);
                if (idMatch) {
                    metadata.submissionId = idMatch[1];
                }
            }
            
            // Enhanced runtime extraction with multiple fallbacks
            const runtimeSources = [
                data.runtime,
                data.status_runtime,
                data.run_time,
                data.elapsed_time
            ];
            
            for (const runtime of runtimeSources) {
                if (runtime !== null && runtime !== undefined) {
                    // Normalize runtime format
                    if (typeof runtime === 'number') {
                        metadata.runtime = runtime + ' ms';
                    } else if (typeof runtime === 'string') {
                        metadata.runtime = runtime.includes('ms') || runtime.includes('s') ? runtime : runtime + ' ms';
                    }
                    break;
                }
            }
            
            // Extract runtime percentile
            metadata.runtimePercentile = data.runtime_percentile || data.faster_than;
            if (metadata.runtimePercentile && typeof metadata.runtimePercentile === 'string') {
                const percentMatch = metadata.runtimePercentile.match(/([0-9.]+)/);
                if (percentMatch) {
                    metadata.runtimePercentile = parseFloat(percentMatch[1]);
                }
            }
            
            // Enhanced memory extraction with multiple fallbacks
            const memorySources = [
                data.memory,
                data.status_memory,
                data.mem_usage
            ];
            
            for (const memory of memorySources) {
                if (memory !== null && memory !== undefined) {
                    // Normalize memory format
                    if (typeof memory === 'number') {
                        metadata.memory = memory + ' MB';
                    } else if (typeof memory === 'string') {
                        metadata.memory = memory.includes('MB') || memory.includes('KB') ? memory : memory + ' MB';
                    }
                    break;
                }
            }
            
            // Extract memory percentile
            metadata.memoryPercentile = data.memory_percentile || data.less_memory_than;
            if (metadata.memoryPercentile && typeof metadata.memoryPercentile === 'string') {
                const percentMatch = metadata.memoryPercentile.match(/([0-9.]+)/);
                if (percentMatch) {
                    metadata.memoryPercentile = parseFloat(percentMatch[1]);
                }
            }
            
            // Extract test case information
            metadata.testCasesPassed = data.total_correct;
            metadata.totalTestCases = data.total_testcases;
            
            // Extract code length if available
            metadata.codeLength = data.code_length;
            
            // Validate extracted values
            if (metadata.runtime || metadata.memory || metadata.runtimePercentile || metadata.memoryPercentile) {
                metadata.statsExtracted = true;
            }
            
        } else if (source === 'dom') {
            // Enhanced DOM extraction from modal
            const modal = data.modalElement;
            if (modal) {
                const bodyText = modal.textContent || '';
                
                // Enhanced runtime extraction with multiple selector strategies
                const runtimeSelectors = [
                    '.runtime-value',
                    '[data-cy="runtime"]',
                    '[class*="runtime"]',
                    '.ant-modal-body .text-success',
                    '.result-runtime'
                ];
                
                let runtimeExtracted = false;
                
                // Try selector-based extraction first
                for (const selector of runtimeSelectors) {
                    const runtimeElement = modal.querySelector(selector);
                    if (runtimeElement) {
                        const runtimeText = runtimeElement.textContent.trim();
                        const runtimeMatch = runtimeText.match(/([0-9.]+)\s*(ms|s)/i);
                        if (runtimeMatch) {
                            metadata.runtime = runtimeMatch[1] + ' ' + runtimeMatch[2].toLowerCase();
                            runtimeExtracted = true;
                            break;
                        }
                    }
                }
                
                // Fallback to regex patterns on full text
                if (!runtimeExtracted) {
                    const runtimePatterns = [
                        /Runtime[:\s]*([0-9.]+)\s*(ms|s)/i,
                        /([0-9.]+)\s*(ms|s).*?runtime/i,
                        /Beats\s*([0-9.]+)%.*?runtime/i
                    ];
                    
                    for (const pattern of runtimePatterns) {
                        const match = bodyText.match(pattern);
                        if (match) {
                            if (pattern.source.includes('Beats')) {
                                metadata.runtimePercentile = parseFloat(match[1]);
                            } else {
                                metadata.runtime = match[1] + ' ' + match[2].toLowerCase();
                            }
                            runtimeExtracted = true;
                            break;
                        }
                    }
                }
                
                // Enhanced memory extraction with multiple selector strategies
                const memorySelectors = [
                    '.memory-value',
                    '[data-cy="memory"]',
                    '[class*="memory"]',
                    '.ant-modal-body .text-info',
                    '.result-memory'
                ];
                
                let memoryExtracted = false;
                
                // Try selector-based extraction first
                for (const selector of memorySelectors) {
                    const memoryElement = modal.querySelector(selector);
                    if (memoryElement) {
                        const memoryText = memoryElement.textContent.trim();
                        const memoryMatch = memoryText.match(/([0-9.]+)\s*(MB|KB)/i);
                        if (memoryMatch) {
                            metadata.memory = memoryMatch[1] + ' ' + memoryMatch[2].toUpperCase();
                            memoryExtracted = true;
                            break;
                        }
                    }
                }
                
                // Fallback to regex patterns on full text
                if (!memoryExtracted) {
                    const memoryPatterns = [
                        /Memory[:\s]*([0-9.]+)\s*(MB|KB)/i,
                        /([0-9.]+)\s*(MB|KB).*?memory/i,
                        /Beats\s*([0-9.]+)%.*?memory/i
                    ];
                    
                    for (const pattern of memoryPatterns) {
                        const match = bodyText.match(pattern);
                        if (match) {
                            if (pattern.source.includes('Beats')) {
                                metadata.memoryPercentile = parseFloat(match[1]);
                            } else {
                                metadata.memory = match[1] + ' ' + match[2].toUpperCase();
                            }
                            memoryExtracted = true;
                            break;
                        }
                    }
                }
                
                // Enhanced language extraction from page context
                const langSelectors = [
                    '[data-cy="lang-select"]',
                    '.language-selector',
                    '[class*="language"]',
                    'button[id*="lang"]',
                    '.lang-select'
                ];
                
                let rawLanguage = null;
                for (const selector of langSelectors) {
                    const langElement = document.querySelector(selector);
                    if (langElement && langElement.textContent.trim()) {
                        rawLanguage = langElement.textContent.trim();
                        break;
                    }
                }
                
                if (rawLanguage) {
                    const normalizedLanguage = normalizeLanguageName(rawLanguage);
                    if (normalizedLanguage) {
                        metadata.language = normalizedLanguage;
                        metadata.languageExtension = getFileExtension(normalizedLanguage);
                        metadata.languageDetectionSource = 'dom-selector';
                        metadata.languageConfidence = 'high';
                        log(`Language normalized from DOM: "${rawLanguage}" -> "${normalizedLanguage}"`, 'info');
                    } else {
                        metadata.language = rawLanguage; // Keep original if normalization fails
                        metadata.languageExtension = '.txt';
                        metadata.languageDetectionSource = 'dom-selector';
                        metadata.languageConfidence = 'medium';
                    }
                }
                
                // Validate extracted values and set stats flag
                if (metadata.runtime || metadata.memory || metadata.runtimePercentile || metadata.memoryPercentile) {
                    metadata.statsExtracted = true;
                    
                    // Validate numeric values
                    if (metadata.runtime) {
                        const runtimeNum = parseFloat(metadata.runtime);
                        if (isNaN(runtimeNum) || runtimeNum <= 0) {
                            log('Invalid runtime value detected, clearing', 'warn');
                            metadata.runtime = null;
                        }
                    }
                    
                    if (metadata.memory) {
                        const memoryNum = parseFloat(metadata.memory);
                        if (isNaN(memoryNum) || memoryNum <= 0) {
                            log('Invalid memory value detected, clearing', 'warn');
                            metadata.memory = null;
                        }
                    }
                }
            }
        }
        
        // Fallback language detection if no language was detected from network or DOM
        if (!metadata.language) {
            log('No language detected from network or DOM, using comprehensive fallback detection', 'info');
            const languageDetection = detectLanguageComprehensive(null);
            
            if (languageDetection.language) {
                metadata.language = languageDetection.language;
                metadata.languageExtension = languageDetection.extension;
                metadata.languageDetectionSource = languageDetection.source;
                metadata.languageConfidence = languageDetection.confidence;
                log(`Fallback language detection successful: ${languageDetection.language} (${languageDetection.confidence} confidence)`, 'info');
            } else {
                log('All language detection methods failed', 'warn');
                metadata.languageExtension = '.txt';
                metadata.languageDetectionSource = 'none';
                metadata.languageConfidence = 'none';
            }
        }
        
        // Add fallback values for missing submission statistics
        if (!metadata.runtime) {
            metadata.runtime = 'N/A';
        }
        
        if (!metadata.memory) {
            metadata.memory = 'N/A';
        }
        
        if (!metadata.language) {
            metadata.language = 'Unknown';
            metadata.languageExtension = '.txt';
            log('Could not detect language, using fallback values', 'warn');
        }
        
        // Update statsExtracted flag logic to check if values are NOT 'N/A'
        metadata.statsExtracted = (metadata.runtime && metadata.runtime !== 'N/A') || 
                                 (metadata.memory && metadata.memory !== 'N/A') ||
                                 metadata.runtimePercentile || metadata.memoryPercentile;
        
        // Extract problem metadata
        metadata.problemMetadata = extractProblemMetadata();
        
        log(`Extracted submission metadata: ${JSON.stringify(metadata)}`, 'info');
        return metadata;
        
    } catch (error) {
        log(`Error extracting submission metadata: ${error.message}`, 'error');
        return metadata;
    }
}

// ============================================================================
// AUTOMATIC SYNC TRIGGER
// ============================================================================

/**
 * Handle successful submission detection and trigger sync
 * @param {Object} submissionData - Normalized submission metadata
 */
function handleSuccessfulSubmission(submissionData) {
    try {
        log('Handling successful submission detection', 'info');
        
        // Prevent duplicate processing
        if (!submissionInProgress) {
            log('No submission in progress, ignoring duplicate detection', 'warn');
            return;
        }
        
        // Only check for duplicate submission ID if both values are truthy
        if (submissionData.submissionId && lastSubmissionId && lastSubmissionId === submissionData.submissionId) {
            log('Duplicate submission ID detected, ignoring', 'warn');
            return;
        }
        
        // For submissions without IDs, create a stable alternative key based on timestamp and problem
        if (!submissionData.submissionId) {
            const problemSlug = submissionData.problemMetadata?.number || 'unknown';
            const alternativeKey = `${problemSlug}-${submissionData.timestamp}`;
            
            // Check if we processed a submission for this problem very recently (within 5 seconds)
            if (lastSubmissionId && lastSubmissionId.startsWith(`${problemSlug}-`)) {
                const lastTimestamp = parseInt(lastSubmissionId.split('-').pop());
                if (submissionData.timestamp - lastTimestamp < 5000) {
                    log('Duplicate submission detected via alternative key (same problem within 5s), ignoring', 'warn');
                    return;
                }
            }
            
            // Use alternative key for tracking
            submissionData.submissionId = alternativeKey;
        }
        
        // Extract solution code
        const solutionCode = extractSolutionCode();
        
        // Create complete payload
        const payload = {
            submission: submissionData,
            code: solutionCode,
            timestamp: Date.now(),
            url: window.location.href,
            syncType: 'automatic'
        };
        
        log(`Sending submission data to background: ${JSON.stringify(payload)}`, 'info');
        
        // Send to background script
        sendMessageToBackground('SUBMISSION_DETECTED', payload)
            .then(response => {
                log('Submission data sent successfully', 'info');
            })
            .catch(error => {
                log(`Failed to send submission data: ${error.message}`, 'error');
            });
        
        // Update state
        submissionInProgress = false;
        lastSubmissionId = submissionData.submissionId;
        submissionRetryCount = 0;
        
        // Clear retry timeout
        if (submissionRetryTimeout) {
            clearTimeout(submissionRetryTimeout);
            submissionRetryTimeout = null;
        }
        
        log('Submission processing complete', 'info');
        
    } catch (error) {
        log(`Error handling successful submission: ${error.message}`, 'error');
    }
}

// ============================================================================
// RETRY LOGIC WITH EXPONENTIAL BACKOFF
// ============================================================================

/**
 * Retry submission detection with exponential backoff
 * @param {string} submissionId - Optional submission ID to check
 */
function retrySubmissionDetection(submissionId = null) {
    try {
        if (submissionRetryCount >= MAX_SUBMISSION_RETRIES) {
            log('Max submission retries reached, giving up', 'warn');
            resetSubmissionState();
            return;
        }
        
        submissionRetryCount++;
        const delay = RETRY_DELAYS[submissionRetryCount - 1];
        
        log(`Retrying submission detection (attempt ${submissionRetryCount}/${MAX_SUBMISSION_RETRIES}) in ${delay}ms`, 'info');
        
        submissionRetryTimeout = setTimeout(() => {
            // Check if modal appeared while waiting
            const modal = document.querySelector('.ant-modal-root .ant-modal');
            if (modal) {
                processSubmissionModal(modal.closest('.ant-modal-root'));
                return;
            }
            
            // If still no detection and retries remain, try again
            if (submissionRetryCount < MAX_SUBMISSION_RETRIES) {
                retrySubmissionDetection(submissionId);
            } else {
                log('All retry attempts exhausted', 'warn');
                resetSubmissionState();
            }
        }, delay);
        
    } catch (error) {
        log(`Error in retry submission detection: ${error.message}`, 'error');
        resetSubmissionState();
    }
}

// ============================================================================
// SUBMISSION BUTTON CLICK DETECTION
// ============================================================================

/**
 * Setup submit button listener to detect submission attempts
 */
function setupSubmitButtonListener() {
    log('Setting up submit button listener', 'info');
    
    try {
        // Function to add listener to submit button
        const addSubmitListener = () => {
            const submitButton = document.querySelector('button[data-cy="submit-code-btn"]');
            if (submitButton && !submitButton._codesyncListener) {
                submitButton.addEventListener('click', () => {
                    log('Submit button clicked, starting submission tracking', 'info');
                    
                    // Reset and start tracking
                    submissionInProgress = true;
                    submissionRetryCount = 0;
                    lastSubmissionId = null;
                    
                    // Clear any existing timeout
                    if (submissionRetryTimeout) {
                        clearTimeout(submissionRetryTimeout);
                    }
                    
                    // Start retry timer
                    submissionRetryTimeout = setTimeout(() => {
                        retrySubmissionDetection();
                    }, RETRY_DELAYS[0]);
                });
                
                // Mark button as having listener
                submitButton._codesyncListener = true;
                log('Submit button listener added', 'info');
            }
        };
        
        // Add listener immediately if button exists
        addSubmitListener();
        
        // Also watch for button to appear (SPA navigation)
        const buttonObserver = new MutationObserver(() => {
            addSubmitListener();
        });
        
        buttonObserver.observe(document.body, {
            childList: true,
            subtree: true
        });
        
        log('Submit button listener setup complete', 'info');
        
    } catch (error) {
        log(`Error setting up submit button listener: ${error.message}`, 'error');
    }
}

// ============================================================================
// CLEANUP AND STATE RESET
// ============================================================================

/**
 * Reset all submission tracking state
 */
function resetSubmissionState() {
    log('Resetting submission state', 'info');
    
    submissionInProgress = false;
    lastSubmissionId = null;
    submissionRetryCount = 0;
    
    if (submissionRetryTimeout) {
        clearTimeout(submissionRetryTimeout);
        submissionRetryTimeout = null;
    }
}

/**
 * Clean up submission observers and timeouts
 */
function cleanupSubmissionObservers() {
    log('Cleaning up submission observers', 'info');
    
    if (submissionModalObserver) {
        submissionModalObserver.disconnect();
        submissionModalObserver = null;
    }
    
    resetSubmissionState();
}

// ============================================================================
// INITIALIZATION AND ERROR HANDLING
// ============================================================================

/**
 * Initialize the content script
 */
function initialize() {
    try {
        log(`Script loaded on: ${window.location.href}`, 'info');
        
        // Detect initial page type
        const pageType = detectPageType();
        
        // Setup DOM observer for SPA navigation
        setupDOMObserver();
        
        // Setup submission detection system
        setupNetworkInterceptor();
        setupSubmissionModalObserver();
        setupSubmitButtonListener();
        
        // If on a problem page, extract initial metadata
        if (pageType === 'problem') {
            setTimeout(() => {
                extractProblemMetadata();
            }, 1000); // Wait for page to fully load
        }
        
        // Add global error handler
        window.addEventListener('error', (event) => {
            log(`Global error: ${event.error.message}`, 'error');
        });
        
        // Add unhandled promise rejection handler
        window.addEventListener('unhandledrejection', (event) => {
            log(`Unhandled promise rejection: ${event.reason}`, 'error');
        });
        
        log('Content script initialization complete', 'info');
        log('Submission detection system initialized', 'info');
        
    } catch (error) {
        log(`Initialization error: ${error.message}`, 'error');
    }
}

// ============================================================================
// TESTING AND DEBUG HELPERS
// ============================================================================

// Global test mode flag
let TEST_MODE = false;

/**
 * Enable test mode with verbose logging and additional debugging
 */
function enableTestMode() {
    TEST_MODE = true;
    log('Test mode enabled - verbose logging activated', 'info');
    
    // Emit test event
    document.dispatchEvent(new CustomEvent('codesync:test-mode-enabled', {
        detail: { timestamp: Date.now() }
    }));
    
    return { success: true, message: 'Test mode enabled' };
}

/**
 * Get all page information for debugging
 * @returns {Object} Complete page information
 */
function getPageInfo() {
    const pageType = detectPageType();
    const metadata = pageType === 'problem' ? extractProblemMetadata() : null;
    const code = pageType === 'problem' ? extractSolutionCode() : null;
    
    return {
        pageType,
        metadata,
        code,
        url: window.location.href,
        timestamp: new Date().toISOString(),
        submissionState: {
            submissionInProgress,
            lastSubmissionId,
            submissionRetryCount
        }
    };
}

/**
 * Test connection to background script
 * @returns {Promise} Promise that resolves with test result
 */
async function testConnection() {
    try {
        log('Testing connection to background script', 'info');
        const response = await sendMessageToBackground('GET_CONFIG');
        log('Connection test successful', 'info');
        return { success: true, response };
    } catch (error) {
        log(`Connection test failed: ${error.message}`, 'error');
        return { success: false, error: error.message };
    }
}

/**
 * Test submission detection manually for debugging
 * @returns {Object} Test result
 */
function testSubmissionDetection() {
    try {
        log('Testing submission detection manually', 'info');
        
        // Create mock submission data
        const mockSubmissionData = {
            submissionId: 'test-' + Date.now(),
            status: 'Accepted',
            runtime: '100 ms',
            memory: '15.2 MB',
            language: 'JavaScript',
            timestamp: Date.now(),
            problemMetadata: extractProblemMetadata(),
            source: 'manual-test'
        };
        
        // Test the submission handler
        submissionInProgress = true; // Set this to allow processing
        handleSuccessfulSubmission(mockSubmissionData);
        
        return {
            success: true,
            message: 'Test submission detection triggered',
            data: mockSubmissionData
        };
        
    } catch (error) {
        log(`Error in test submission detection: ${error.message}`, 'error');
        return {
            success: false,
            error: error.message
        };
    }
}

/**
 * Simulate submission for testing
 * @param {string} problemSlug - Problem identifier
 * @param {string} language - Programming language
 * @param {string} code - Solution code
 * @returns {Object} Simulation result
 */
function simulateSubmission(problemSlug, language, code) {
    try {
        const mockSubmissionData = {
            submissionId: `test-${problemSlug}-${Date.now()}`,
            status: 'Accepted',
            runtime: Math.floor(Math.random() * 100) + 50,
            memory: (Math.random() * 20 + 40).toFixed(1),
            language: language,
            timestamp: Date.now(),
            problemMetadata: extractProblemMetadata(),
            code: code || 'function testSolution() { return "test"; }',
            source: 'manual-simulation'
        };
        
        // Emit simulation event
        document.dispatchEvent(new CustomEvent('codesync:submission-simulated', {
            detail: mockSubmissionData
        }));
        
        // Trigger submission handling
        submissionInProgress = true;
        handleSuccessfulSubmission(mockSubmissionData);
        
        return {
            success: true,
            message: 'Submission simulation completed',
            data: mockSubmissionData
        };
    } catch (error) {
        return {
            success: false,
            error: error.message,
            message: 'Submission simulation failed'
        };
    }
}

/**
 * Get last extracted metadata for testing
 * @returns {Object} Last extracted metadata
 */
function getLastExtractedMetadata() {
    return extractProblemMetadata();
}

/**
 * Get last extracted code for testing
 * @returns {Object} Last extracted code
 */
function getLastExtractedCode() {
    return extractSolutionCode();
}

/**
 * Validate current page for testing
 * @returns {Object} Validation result
 */
function validateCurrentPage() {
    const pageType = detectPageType();
    const validation = {
        pageType: pageType,
        isValidProblemPage: pageType === 'problem',
        metadata: null,
        code: null,
        errors: [],
        warnings: []
    };
    
    if (pageType === 'problem') {
        try {
            validation.metadata = extractProblemMetadata();
            if (!validation.metadata) {
                validation.errors.push('Metadata extraction failed');
            }
        } catch (error) {
            validation.errors.push(`Metadata extraction error: ${error.message}`);
        }
        
        try {
            validation.code = extractSolutionCode();
            if (!validation.code.success) {
                validation.warnings.push('Code extraction failed - may be normal if no code written');
            }
        } catch (error) {
            validation.warnings.push(`Code extraction error: ${error.message}`);
        }
    } else {
        validation.warnings.push('Not on a LeetCode problem page');
    }
    
    return validation;
}

/**
 * Test network interception for debugging
 * @returns {Object} Test result
 */
function testNetworkInterception() {
    const result = {
        xhrIntercepted: false,
        fetchIntercepted: false,
        message: 'Network interception test completed'
    };
    
    // Test XMLHttpRequest interception
    try {
        const originalXHR = window.XMLHttpRequest;
        result.xhrIntercepted = originalXHR.toString().includes('CodeSync') || 
                               originalXHR !== XMLHttpRequest;
    } catch (error) {
        result.xhrError = error.message;
    }
    
    // Test fetch interception
    try {
        const originalFetch = window.fetch;
        result.fetchIntercepted = originalFetch.toString().includes('CodeSync') ||
                                 originalFetch !== fetch;
    } catch (error) {
        result.fetchError = error.message;
    }
    
    return result;
}

/**
 * Test DOM observer setup
 * @returns {Object} Observer test result
 */
function testDOMObserver() {
    const result = {
        observerActive: false,
        observerCount: 0,
        message: 'DOM observer test completed'
    };
    
    // Check if observers are set up (this is a simplified check)
    try {
        // Create a test element to trigger observer
        const testElement = document.createElement('div');
        testElement.className = 'ant-modal-content test-observer';
        testElement.style.display = 'none';
        document.body.appendChild(testElement);
        
        // Remove after short delay
        setTimeout(() => {
            if (testElement.parentNode) {
                testElement.parentNode.removeChild(testElement);
            }
        }, 100);
        
        result.observerActive = true;
        result.message = 'Observer test element created and removed';
    } catch (error) {
        result.error = error.message;
    }
    
    return result;
}

/**
 * Get current submission state for debugging
 * @returns {Object} Submission state
 */
function getSubmissionState() {
    return {
        submissionInProgress,
        lastSubmissionId,
        submissionRetryCount,
        isTracking: submissionInProgress,
        timestamp: Date.now()
    };
}

/**
 * Validate extracted metadata structure
 * @param {Object} metadata - Metadata to validate
 * @returns {Object} Validation result
 */
function validateExtractedMetadata(metadata) {
    const requiredFields = ['title', 'difficulty', 'number', 'slug'];
    const optionalFields = ['description', 'examples', 'constraints', 'tags', 'acceptanceRate'];
    
    const validation = {
        isValid: true,
        errors: [],
        warnings: [],
        fieldCoverage: 0,
        metadata: metadata
    };
    
    if (!metadata) {
        validation.isValid = false;
        validation.errors.push('Metadata extraction failed or returned null');
        return validation;
    }
    
    const data = metadata;
    
    // Check required fields
    requiredFields.forEach(field => {
        if (!data[field] || data[field] === '') {
            validation.errors.push(`Missing required field: ${field}`);
            validation.isValid = false;
        }
    });
    
    // Check optional fields
    let presentOptionalFields = 0;
    optionalFields.forEach(field => {
        if (data[field] && data[field] !== '') {
            presentOptionalFields++;
        } else {
            validation.warnings.push(`Missing optional field: ${field}`);
        }
    });
    
    validation.fieldCoverage = (requiredFields.length + presentOptionalFields) / 
                              (requiredFields.length + optionalFields.length);
    
    return validation;
}

/**
 * Validate extracted code structure
 * @param {Object} code - Code to validate
 * @param {string} language - Expected language
 * @returns {Object} Validation result
 */
function validateExtractedCode(code, language) {
    const validation = {
        isValid: true,
        errors: [],
        warnings: [],
        cleanlinessScore: 1.0,
        code: code
    };
    
    if (!code || !code.success) {
        validation.isValid = false;
        validation.errors.push('Code extraction failed or returned unsuccessful result');
        return validation;
    }
    
    const codeText = code.code || code.data?.code || '';
    
    if (!codeText || codeText.trim() === '') {
        validation.errors.push('Code is empty or whitespace only');
        validation.isValid = false;
        return validation;
    }
    
    // Check for artifacts
    if (codeText.includes('<') && codeText.includes('>')) {
        validation.warnings.push('Code may contain HTML artifacts');
        validation.cleanlinessScore -= 0.2;
    }
    
    // Check for line numbers
    const lineNumberPattern = /^\s*\d+\s*[:|\.]\s*/gm;
    if (lineNumberPattern.test(codeText)) {
        validation.warnings.push('Code contains line numbers');
        validation.cleanlinessScore -= 0.3;
    }
    
    // Language-specific validation
    if (language) {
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
        
        if (languagePatterns[language] && !languagePatterns[language].test(codeText)) {
            validation.warnings.push(`Code doesn't match expected ${language} patterns`);
            validation.cleanlinessScore -= 0.2;
        }
    }
    
    validation.cleanlinessScore = Math.max(0, validation.cleanlinessScore);
    
    return validation;
}

/**
 * Run full test on current page
 * @returns {Object} Complete test result
 */
function runFullTest() {
    const testResult = {
        timestamp: new Date().toISOString(),
        pageValidation: validateCurrentPage(),
        networkTest: testNetworkInterception(),
        observerTest: testDOMObserver(),
        submissionState: getSubmissionState(),
        connectionTest: null
    };
    
    // Test connection to background
    testConnection().then(result => {
        testResult.connectionTest = result;
    }).catch(error => {
        testResult.connectionTest = { success: false, error: error.message };
    });
    
    return testResult;
}

/**
 * Export all test data as JSON
 * @returns {string} JSON string of test data
 */
function exportTestData() {
    const testData = {
        timestamp: new Date().toISOString(),
        url: window.location.href,
        pageInfo: getPageInfo(),
        validation: validateCurrentPage(),
        submissionState: getSubmissionState(),
        testMode: TEST_MODE
    };
    
    return JSON.stringify(testData, null, 2);
}

/**
 * Clear all tracking state for fresh test
 */
function clearState() {
    submissionInProgress = false;
    lastSubmissionId = null;
    submissionRetryCount = 0;
    
    log('All tracking state cleared for fresh test', 'info');
    
    return { success: true, message: 'State cleared successfully' };
}

// Enhanced debug object with all test utilities
window.CodeSyncDebug = {
    // Test mode control
    enableTestMode,
    
    // Core functionality testing
    simulateSubmission,
    getLastExtractedMetadata,
    getLastExtractedCode,
    validateCurrentPage,
    testNetworkInterception,
    testDOMObserver,
    getSubmissionState,
    
    // Validation functions
    validateExtractedMetadata,
    validateExtractedCode,
    
    // Comprehensive testing
    runFullTest,
    exportTestData,
    clearState,
    
    // Original functions for backward compatibility
    log,
    detectPageType,
    extractProblemMetadata,
    extractSolutionCode,
    getPageInfo,
    testConnection,
    sendMessageToBackground,
    handleSuccessfulSubmission,
    resetSubmissionState,
    testSubmissionDetection,
    extractSubmissionMetadata,
    processSubmissionModal,
    cleanHtmlContent,
    extractWithFallbacks,
    normalizeLanguageName,
    getFileExtension,
    detectLanguageFromSyntax,
    detectLanguageComprehensive,
    cleanCodeArtifacts
};

// Maintain backward compatibility
window.CodeSync = window.CodeSyncDebug;

// ============================================================================
// MESSAGE LISTENER FOR MANUAL SYNC
// ============================================================================

/**
 * Handle manual sync message from popup
 * @param {Object} sendResponse - Response callback function
 */
async function handleManualSync(sendResponse) {
    try {
        log('Manual sync triggered from popup', 'info');
        
        // Check if current page is a LeetCode problem page
        const pageType = detectPageType();
        if (pageType !== 'problem') {
            log('Not on a LeetCode problem page', 'warn');
            sendResponse({ 
                success: false, 
                error: EXTRACTION_ERROR_MESSAGES.NO_PROBLEM_DETECTED,
                errorCode: 'NO_PROBLEM_DETECTED',
                suggestion: 'Navigate to a LeetCode problem page (e.g., leetcode.com/problems/two-sum)'
            });
            return;
        }
        
        // Extract problem metadata
        log('Extracting problem metadata for manual sync', 'info');
        const metadata = extractProblemMetadata();
        
        if (!metadata) {
            log('Could not extract problem metadata', 'error');
            sendResponse({ 
                success: false, 
                error: EXTRACTION_ERROR_MESSAGES.EXTRACTION_FAILED,
                errorCode: 'EXTRACTION_FAILED',
                suggestion: 'Try refreshing the page and syncing again'
            });
            return;
        }
        
        // Extract solution code
        log('Extracting solution code for manual sync', 'info');
        const codeResult = extractSolutionCode();
        
        if (!codeResult || !codeResult.success || !codeResult.code) {
            const errorCode = !codeResult?.code ? 'NO_CODE_FOUND' : 'EXTRACTION_FAILED';
            const error = !codeResult?.code ? EXTRACTION_ERROR_MESSAGES.NO_CODE_FOUND : EXTRACTION_ERROR_MESSAGES.EXTRACTION_FAILED;
            const suggestion = !codeResult?.code ? 'Submit a solution first, then try syncing again' : 'Try refreshing the page and syncing again';
            log(error, 'error');
            sendResponse({ 
                success: false, 
                error,
                errorCode,
                suggestion
            });
            return;
        }
        
        // Validate extracted data
        if (!metadata.slug && !metadata.number) {
            log('Problem metadata missing required fields', 'error');
            sendResponse({ 
                success: false, 
                error: EXTRACTION_ERROR_MESSAGES.METADATA_INCOMPLETE,
                errorCode: 'METADATA_INCOMPLETE',
                suggestion: 'Some problem details could not be extracted. The README may be incomplete.'
            });
            return;
        }
        
        if (!codeResult.language) {
            log('Could not detect programming language', 'error');
            sendResponse({ 
                success: false, 
                error: EXTRACTION_ERROR_MESSAGES.LANGUAGE_DETECTION_FAILED,
                errorCode: 'LANGUAGE_DETECTION_FAILED',
                suggestion: 'Please try again or check if the code editor is visible'
            });
            return;
        }
        
        // Compose submission payload similar to automatic sync
        const submissionPayload = {
            submission: {
                problemMetadata: metadata,
                language: codeResult.language,
                languageExtension: codeResult.extension,
                languageDetectionSource: codeResult.detectionSource,
                languageConfidence: codeResult.confidence,
                status: 'Accepted',
                submissionId: `manual-${Date.now()}`,
                // Include other available metadata
                runtime: null,
                runtimePercentile: null,
                memory: null,
                memoryPercentile: null,
                testCasesPassed: null,
                totalTestCases: null,
                codeLength: codeResult.code ? codeResult.code.length : null
            },
            code: {
                code: codeResult.code,
                language: codeResult.language,
                extension: codeResult.extension
            },
            timestamp: new Date().toISOString(),
            url: window.location.href
        };
        
        log(`Manual sync payload prepared for ${metadata.slug || metadata.number}-${codeResult.language}`, 'info');
        
        // Send to background script for GitHub sync
        try {
            const syncResponse = await sendMessageToBackground('SYNC_TO_GITHUB', {
                problemSlug: metadata.slug || metadata.number,
                language: codeResult.language,
                submissionData: submissionPayload
            });
            
            if (syncResponse.success) {
                const responseData = {
                    problemTitle: metadata.title || `Problem ${metadata.slug || metadata.number}`,
                    problemSlug: metadata.slug || metadata.number,
                    language: codeResult.language,
                    githubUrl: syncResponse.data.githubUrls?.solution || null,
                    folderPath: syncResponse.data.folderPath || null
                };
                
                log(`Manual sync completed successfully: ${responseData.problemTitle}`, 'info');
                sendResponse({ success: true, data: responseData });
            } else {
                const error = `Sync to GitHub failed: ${syncResponse.error || 'Unknown error'}`;
                log(error, 'error');
                sendResponse({ success: false, error });
            }
        } catch (syncError) {
            const error = `Sync to GitHub failed: ${syncError.message}`;
            log(error, 'error');
            sendResponse({ success: false, error });
        }
        
    } catch (error) {
        const errorMessage = `Manual sync error: ${error.message}`;
        log(errorMessage, 'error');
        sendResponse({ success: false, error: errorMessage });
    }
}

/**
 * Handle GET_CURRENT_PROBLEM message from popup
 * @param {Object} sendResponse - Response callback function
 */
async function handleGetCurrentProblem(sendResponse) {
    try {
        log('Get current problem data requested from popup', 'info');
        
        // Check if current page is a LeetCode problem page
        const pageType = detectPageType();
        if (pageType !== 'problem') {
            sendResponse({ success: false, error: 'Not on a LeetCode problem page' });
            return;
        }
        
        // Extract problem metadata and code
        const metadata = extractProblemMetadata();
        const codeResult = extractSolutionCode();
        
        const responseData = {
            metadata: metadata,
            code: codeResult,
            pageType: pageType,
            url: window.location.href
        };
        
        log('Current problem data extracted successfully', 'info');
        sendResponse({ success: true, data: responseData });
        
    } catch (error) {
        const errorMessage = `Get current problem error: ${error.message}`;
        log(errorMessage, 'error');
        sendResponse({ success: false, error: errorMessage });
    }
}

/**
 * Message listener for popup communications
 */
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    log(`Received message from popup: ${message.action}`, 'info');
    
    switch (message.action) {
        case 'MANUAL_SYNC':
            handleManualSync(sendResponse);
            return true; // Indicates async response

        case 'GET_CURRENT_PROBLEM':
            handleGetCurrentProblem(sendResponse);
            return true; // Indicates async response

        case 'PING':
            sendResponse({ success: true, message: 'Content script is ready' });
            return false; // Synchronous response
            
            
        default:
            log(`Unknown message action: ${message.action}`, 'warn');
            sendResponse({ success: false, error: `Unknown action: ${message.action}` });
            return false;
    }
});


// ============================================================================
// SCRIPT INITIALIZATION
// ============================================================================

// Initialize when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', initialize);
} else {
    // DOM is already loaded
    initialize();
}

// Ensure content script is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', function() {
        log('Content script initialized after DOM loaded', 'info');
    });
} else {
    log('Content script initialized (DOM already ready)', 'info');
}

// Also log when the page is fully loaded
if (document.readyState !== 'complete') {
    window.addEventListener('load', function() {
        log('Page fully loaded, content script ready', 'info');
    });
}
