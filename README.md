# 🔄 CodeSync - Competitive Programming Solution Sync Extension

A Chrome extension that automatically syncs your LeetCode solutions to GitHub, helping you maintain a comprehensive record of your competitive programming journey.

## ✨ Features

- **🔗 GitHub Integration**: Seamlessly connects with GitHub using personal access tokens
- **📝 LeetCode Content Script**: Automatically detects and extracts solution code from LeetCode
- **🔒 Secure Storage**: Safely stores configuration in Chrome's local storage
- **⚡ Background Processing**: Uses service worker for efficient GitHub API calls
- **🎨 Modern UI**: Clean popup interface for easy configuration

## 🚀 Installation Instructions

### Prerequisites
Before installing the extension, you must generate the required icon files:

1. **Generate Icons** (Required):
   - Open `generate-icons.html` in Chrome browser
   - Click "Generate Icons" button
   - Move the three downloaded PNG files to the `assets/` folder

### Chrome Extension Installation

1. Open Chrome and navigate to `chrome://extensions/`
2. Enable **Developer mode** (toggle in top-right corner)
3. Click **"Load unpacked"**
4. Select the CodeSync project folder
5. The extension should appear in your extensions list
6. Pin the extension to your toolbar for easy access

## 🎨 Icon Generation Guide

The extension requires three icon files that must be generated before first use:

### Using the Built-in Generator (Recommended)

1. Open `/Users/ritishsanala/Desktop/CrosSync/generate-icons.html` in Chrome
2. Click the "Generate Icons" button
3. Three files will download automatically:
   - `icon-16.png` (16×16 pixels) - Toolbar icon
   - `icon-48.png` (48×48 pixels) - Extension management page
   - `icon-128.png` (128×128 pixels) - Chrome Web Store listing
4. Move all three files to the `assets/` folder

### Alternative Methods

- **SVG Conversion**: Create SVG and convert using ImageMagick:
  ```bash
  convert -background none icon.svg -resize 16x16 icon-16.png
  convert -background none icon.svg -resize 48x48 icon-48.png
  convert -background none icon.svg -resize 128x128 icon-128.png
  ```

- **Online Tools**: 
  - [Favicon Generator](https://www.favicon-generator.org/)
  - [Real Favicon Generator](https://realfavicongenerator.net/)

- **Graphic Software**: Create in Photoshop, GIMP, or Figma and export as PNG

### Design Specifications
- **Background**: Purple-to-violet gradient (`#667eea` to `#764ba2`)
- **Text**: White "CS" monogram, bold Arial font
- **Style**: Rounded corners, modern appearance
- **Format**: PNG with alpha transparency

## ⚙️ Configuration

### GitHub Personal Access Token Setup

1. Go to [GitHub Settings > Developer settings > Personal access tokens](https://github.com/settings/tokens)
2. Click "Generate new token (classic)"
3. Select the following scopes:
   - `repo` (Full control of private repositories)
   - `public_repo` (Access public repositories)
4. Copy the generated token
5. Open the CodeSync extension popup
6. Paste the token in the "GitHub Token" field
7. Enter your repository name in format: `username/repository-name`
8. Click "Save Configuration"

### Repository Requirements

- Repository must exist on GitHub
- You must have write access to the repository
- Repository name format: `username/repository-name` (e.g., `john-doe/leetcode-solutions`)

## 📁 Project Structure

```
CrosSync/
├── manifest.json          # Extension configuration and permissions
├── popup/                 # User interface components
│   ├── popup.html         # Configuration UI layout
│   ├── popup.css          # Styling for popup interface
│   └── popup.js           # Popup functionality and storage
├── background/            # Service worker components
│   └── background.js      # GitHub API integration and message handling
├── content/               # Content script components
│   └── content.js         # LeetCode page integration and solution extraction
├── assets/                # Extension icons
│   ├── icon-16.png        # 16×16 toolbar icon
│   ├── icon-48.png        # 48×48 extension page icon
│   ├── icon-128.png       # 128×128 store listing icon
│   └── ICON_REQUIREMENTS.md  # Icon specifications
├── generate-icons.html    # Icon generation tool
└── README.md             # This documentation file
```

## 🛠️ Development

### Technology Stack
- **Frontend**: Vanilla JavaScript, HTML5, CSS3
- **APIs**: Chrome Extension APIs, GitHub REST API
- **Architecture**: Manifest V3 with service worker
- **Storage**: Chrome local storage API
- **No external dependencies**: Pure web technologies

### Message Passing Architecture
The extension uses Chrome's message passing system:
- **Content Script** ↔ **Background Script**: Solution data transfer
- **Popup** ↔ **Background Script**: Configuration and status updates
- **Background Script** ↔ **GitHub API**: Repository synchronization

## 🔐 Permissions Explained

The extension requests the following permissions in `manifest.json`:

- **`activeTab`**: Access the currently active tab to inject content scripts
- **`storage`**: Save configuration (GitHub token, repository) locally
- **`scripting`**: Inject content scripts into LeetCode pages
- **Host Permissions**: 
  - `https://leetcode.com/*` - Access LeetCode pages
  - `https://api.github.com/*` - Make GitHub API requests

## 🔧 Troubleshooting

### Common Issues

**Extension won't load:**
- Ensure all three icon files exist in the `assets/` folder
- Check that `manifest.json` is valid JSON
- Verify Developer mode is enabled in Chrome

**GitHub sync not working:**
- Verify your personal access token has correct permissions
- Check that the repository name format is correct: `username/repo-name`
- Ensure the repository exists and you have write access

**Content script not detecting solutions:**
- Make sure you're on a LeetCode problem page
- Check that the solution code is visible in the editor
- Try refreshing the page and running the extension again

### Debug Console Logs

To check for errors:
1. Right-click the extension icon → "Inspect popup" (for popup errors)
2. Go to `chrome://extensions/` → Click "service worker" link (for background errors)
3. Open DevTools on LeetCode page → Console tab (for content script errors)

### Verifying GitHub Token

Test your token manually:
```bash
curl -H "Authorization: token YOUR_TOKEN" https://api.github.com/user
```

## 📄 License

This project is open source. Feel free to modify and distribute according to your needs.

## 🤝 Contributing

Contributions are welcome! Please feel free to submit issues, feature requests, or pull requests.

### Development Setup
1. Clone the repository
2. Generate icons using `generate-icons.html`
3. Load the extension in Chrome Developer mode
4. Make your changes and test thoroughly
5. Submit a pull request with a clear description

---

**Happy Coding! 🚀**

*Made with ❤️ for competitive programmers who want to keep their solutions organized.*
# CrosSync
# CrosSync
# CrosSync
