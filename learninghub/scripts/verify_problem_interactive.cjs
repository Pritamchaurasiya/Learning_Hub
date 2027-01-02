const { chromium } = require('../node_modules/playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });

  await context.addInitScript(() => {
    localStorage.setItem('lh_country_code', 'IN');
    localStorage.setItem('lh_country_name', 'India');
    localStorage.setItem('lh_country_consent', 'true');
    localStorage.setItem('lh_country_dismissed', 'true');
    localStorage.setItem('lh_location_permission_requested', 'true');
  });

  const page = await context.newPage();

  console.log('1. Logging in as Instant Student...');
  await page.goto('http://localhost:3000/auth', { waitUntil: 'networkidle' });
  const btn = await page.waitForSelector('button:has-text("Instant Student")');
  await btn.click();
  await page.waitForURL(url => !url.pathname.endsWith('/auth'), { timeout: 10000 });

  console.log('2. Navigating to /problems...');
  await page.goto('http://localhost:3000/problems', { waitUntil: 'networkidle' });

  // Get table rows
  await page.waitForSelector('tbody tr', { timeout: 10000 });
  const rows = await page.$$('tbody tr');
  console.log('Problem table rows count:', rows.length);

  const problemTitles = await page.$$eval('tbody tr td:nth-child(2) span', els => els.map(e => e.innerText.trim()).filter(Boolean));
  console.log('Problem titles:', problemTitles);

  if (rows.length > 0) {
    console.log('3. Clicking first problem row to open workspace...');
    await rows[0].click();
    await page.waitForURL(url => url.pathname.includes('/problem/'), { timeout: 10000 });
    console.log('Opened problem URL:', page.url());

    await page.waitForTimeout(1500);

    const problemHeading = await page.$eval('h1, h2', el => el.innerText.trim());
    console.log('Problem heading:', problemHeading);

    const runBtn = await page.$('button:has-text("Run")');
    console.log('Run button exists:', !!runBtn);

    const submitBtn = await page.$('button:has-text("Submit")');
    console.log('Submit button exists:', !!submitBtn);

    const editorMounted = await page.$('.cm-editor, .monaco-editor, textarea');
    console.log('Code Editor component mounted:', !!editorMounted);

    if (runBtn) {
      console.log('4. Clicking Run Code button...');
      await runBtn.click();
      await page.waitForTimeout(2000);
      const testResults = await page.$$eval('[class*="test"], [class*="result"], [role*="tabpanel"]', els => els.map(e => e.innerText.trim()).filter(Boolean));
      console.log('Execution result elements captured:', testResults.slice(0, 3));
    }
  }

  await browser.close();
  console.log('Interactive problem solving test completed successfully!');
})().catch(err => {
  console.error('Fatal in test:', err);
  process.exit(1);
});
