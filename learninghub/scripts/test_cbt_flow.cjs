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

  console.log('2. Navigating to CBT Tests (/tests-a)...');
  await page.goto('http://localhost:3000/tests-a', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);

  const testTitle = await page.title();
  console.log('CBT Page Title:', testTitle);

  const testButtons = await page.$$eval('button, a', els => 
    els.map(e => e.innerText.trim()).filter(t => t.length > 0 && (t.includes('Start') || t.includes('Mock') || t.includes('Take') || t.includes('Attempt') || t.includes('Practice') || t.includes('Test')))
  );
  console.log('Found CBT action buttons:', testButtons);

  // Check exam cards / tabs
  const examTabs = await page.$$eval('[role="tab"], button[class*="rounded"]', els => els.map(e => e.innerText.trim()).filter(t => t.includes('JEE') || t.includes('NEET') || t.includes('GATE') || t.includes('All')));
  console.log('Exam tabs available:', examTabs.slice(0, 5));

  await browser.close();
  console.log('CBT flow verification complete!');
})().catch(err => {
  console.error('Fatal in test:', err);
  process.exit(1);
});
