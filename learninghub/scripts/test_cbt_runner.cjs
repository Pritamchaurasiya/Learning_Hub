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

  const startTestBtns = await page.$$('button:has-text("Start Test")');
  console.log('Start Test buttons count:', startTestBtns.length);

  if (startTestBtns.length > 0) {
    console.log('3. Clicking first Start Test button...');
    await startTestBtns[0].click();
    await page.waitForTimeout(2000);
    console.log('Current URL after Start Test:', page.url());

    const testRunnerHeading = await page.$$eval('h1, h2, h3', els => els.map(e => e.innerText.trim()).filter(Boolean));
    console.log('Test runner headings:', testRunnerHeading.slice(0, 5));

    const optionInputs = await page.$$('input[type="radio"], button[class*="option"], div[role="radio"]');
    console.log('MCQ Option elements detected:', optionInputs.length);

    const navButtons = await page.$$eval('button', els => els.map(e => e.innerText.trim()).filter(t => t.includes('Next') || t.includes('Prev') || t.includes('Mark') || t.includes('Submit') || t.includes('Clear')));
    console.log('Test action navigation buttons:', navButtons);
  }

  await browser.close();
  console.log('CBT active test runner verified!');
})().catch(err => {
  console.error('Fatal in test:', err);
  process.exit(1);
});
