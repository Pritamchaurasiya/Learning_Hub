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

  // Log in
  await page.goto('http://localhost:3000/auth', { waitUntil: 'networkidle' });
  const btn = await page.waitForSelector('button:has-text("Instant Student")');
  await btn.click();
  await page.waitForURL(url => !url.pathname.endsWith('/auth'), { timeout: 10000 });

  await page.goto('http://localhost:3000/problems', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);

  const debugInfo = await page.evaluate(async () => {
    // Intercept network call result by making fetch directly
    const apiRes = await fetch('/api/v1/problems').then(r => r.json());
    return {
      apiResDataIsArray: Array.isArray(apiRes.data),
      apiResDataLength: apiRes.data ? apiRes.data.length : null,
      firstProblemDifficulty: apiRes.data && apiRes.data[0] ? apiRes.data[0].difficulty : null,
      firstProblemTags: apiRes.data && apiRes.data[0] ? apiRes.data[0].tags : null,
    };
  });

  console.log('Browser Evaluation Info:', debugInfo);
  await browser.close();
})().catch(err => {
  console.error('Err:', err);
  process.exit(1);
});
