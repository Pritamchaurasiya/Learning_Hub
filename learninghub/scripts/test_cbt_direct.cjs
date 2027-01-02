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

  console.log('1. Authenticating as Student...');
  await page.goto('http://localhost:3000/auth', { waitUntil: 'networkidle' });
  const authBtn = await page.waitForSelector('button:has-text("Instant Student")');
  await authBtn.click();
  await page.waitForURL(url => !url.pathname.endsWith('/auth'), { timeout: 10000 });

  console.log('2. Opening CBT Test directly (/tests-a/67056394-c862-49e5-94c6-0d69db9d0c9d)...');
  await page.goto('http://localhost:3000/tests-a/67056394-c862-49e5-94c6-0d69db9d0c9d', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);

  console.log('Test session URL:', page.url());
  const testTitle = await page.title();
  console.log('Page Title:', testTitle);

  const headings = await page.$$eval('h1, h2, h3, h4', els => els.map(e => e.innerText.trim()).filter(Boolean));
  console.log('Headings in test view:', headings.slice(0, 6));

  const questions = await page.$$eval('[class*="question"], [class*="option"], button', els => els.map(e => e.innerText.trim()).filter(t => t.length > 0 && t.length < 80));
  console.log('Question/Option/Action buttons:', questions.slice(0, 10));

  await browser.close();
  console.log('Direct test attempt verification complete!');
})().catch(err => {
  console.error('Err:', err);
  process.exit(1);
});
