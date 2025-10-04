# Icon Requirements for CodeSync Extension

This directory should contain three PNG icon files for the Chrome extension:

## Required Files

### icon-16.png
- **Dimensions**: 16×16 pixels
- **Format**: PNG with alpha transparency
- **Usage**: Chrome toolbar and browser favicon
- **Referenced in**: `manifest.json` lines 32 and 38

### icon-48.png
- **Dimensions**: 48×48 pixels
- **Format**: PNG with alpha transparency
- **Usage**: Chrome extension management page
- **Referenced in**: `manifest.json` lines 33 and 39

### icon-128.png
- **Dimensions**: 128×128 pixels
- **Format**: PNG with alpha transparency
- **Usage**: Chrome Web Store listing and installation dialog
- **Referenced in**: `manifest.json` lines 34 and 40

## Design Specifications

All icons should follow the same design pattern:
- **Background**: Purple-to-violet gradient (`#667eea` to `#764ba2`)
- **Main Element**: White "CS" monogram (CodeSync) centered
- **Font**: Bold Arial at 50% of canvas size
- **Corners**: Rounded corners (radius proportional to size)
- **Accent**: Small sync arrow symbols for larger sizes (48px+)

## Generation Instructions

1. Open `/Users/ritishsanala/Desktop/CrosSync/generate-icons.html` in Chrome browser
2. Click "Generate Icons" button
3. Three PNG files will automatically download
4. Move the downloaded files to this `assets/` directory
5. The extension will be ready to load in Chrome

## Alternative Methods

- **SVG Conversion**: Create SVG and convert with ImageMagick
- **Online Tools**: Use favicon-generator.org or realfavicongenerator.net
- **Graphic Software**: Create in Photoshop, GIMP, or Figma
- **Pre-made Icons**: Download from Flaticon, Icons8 (check licenses)

## Verification

After adding the icons:
1. Navigate to `chrome://extensions/`
2. Enable Developer mode
3. Click "Load unpacked" and select the project folder
4. The extension should load without errors
5. Check that icons appear correctly in toolbar and extension page
