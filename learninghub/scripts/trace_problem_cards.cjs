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

  page.on('response', async res => {
    if (res.url().includes('/problems')) {
      console.log(`[HTTP ${res.status()}] ${res.url()}`);
      try {
        const body = await res.json();
        console.log('Response body:', JSON.stringify(body).slice(0, 300));
      } catch (e) {
        console.log('Could not parse response body:', e.message);
      }
    }
  });

  await page.goto('http://localhost:3000/auth', { waitUntil: 'networkidle' });
  const btn = await page.waitForSelector('button:has-text("Instant Student")');
  await btn.click();
  await page.waitForURL(url => !url.pathname.endsWith('/auth'), { timeout: 10000 });

  console.log('Navigating to /problems...');
  await page.goto('http://localhost:3000/problems', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);

  // Check card elements
  const cards = await page.$$eval('[class*="group hover:border-primary"]', els => els.length);
  console.log('Problem cards on page count:', cards);

  const cardTitles = await page.$$eval('h3', els => els.map(e => e.innerText.trim()).filter(Boolean));
  console.log('All h3 headings on page:', cardTitles);

  await browser.close();
})().catch(err => {
  console.error(err);
  process.exit(1);
});
