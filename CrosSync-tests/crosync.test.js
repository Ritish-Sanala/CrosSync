const { test, expect } = require('@playwright/test');

test.describe('CodeSync Extension Tests', () => {
  let browser;
  let page;

  test.beforeAll(async () => {
    // Path to your extension
    const pathToExtension = '/Users/ritishsanala/Desktop/CrosSync';
    
    // Launch browser with extension
    browser = await test.chromium.launchPersistentContext('', {
      headless: false, // Set to true for CI/CD
      args: [
        `--disable-extensions-except=${pathToExtension}`,
        `--load-extension=${pathToExtension}`
      ]
    });
    
    // Get the first page
    const pages = browser.pages();
    page = pages[0];
  });

  test.afterAll(async () => {
    await browser.close();
  });

  test('should load extension', async () => {
    console.log('Test started!');
    await page.goto('chrome://extensions/');
    console.log('Navigated to extensions page');
    await page.waitForTimeout(2000); // Wait 2 seconds
    console.log('Test completed!');
  });
});