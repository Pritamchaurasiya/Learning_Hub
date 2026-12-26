const { chromium } = require('../node_modules/playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  
  await context.addInitScript(() => {
    localStorage.setItem('lh_location_permission_requested', 'true');
    localStorage.setItem('lh_country_code', 'IN');
    localStorage.setItem('lh_country_consent', 'true');
  });

  const page = await context.newPage();

  console.log('1. Navigating to /auth...');
  await page.goto('http://localhost:3000/auth', { waitUntil: 'networkidle' });

  const btn = await page.waitForSelector('button:has-text("Instant Student")');
  console.log('2. Clicking Instant Student...');
  await btn.click();

  await page.waitForURL(url => !url.pathname.endsWith('/auth'), { timeout: 10000 });
  console.log('3. Redirected to:', page.url());

  const storage = await page.evaluate(() => localStorage.getItem('learninghub-storage'));
  console.log('4. Stored auth snapshot:', storage ? storage.slice(0, 200) : null);

  console.log('5. Navigating to /problems...');
  await page.goto('http://localhost:3000/problems', { waitUntil: 'networkidle' });
  console.log('6. Current URL after navigating to /problems:', page.url());

  const tableRows = await page.$$eval('tbody tr', els => els.map(e => e.innerText.trim()).filter(Boolean));
  console.log('7. Problems table row count:', tableRows.length);
  if (tableRows.length > 0) {
    console.log('First problem row text:', tableRows[0]);
  }

  await browser.close();
  console.log('Done!');
})().catch(err => {
  console.error('Test error:', err);
  process.exit(1);
});
