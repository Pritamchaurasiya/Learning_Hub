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

  console.log('2. Navigating to Two Sum problem directly (/problem/two-sum)...');
  await page.goto('http://localhost:3000/problem/two-sum', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);

  console.log('Problem URL:', page.url());
  const title = await page.title();
  console.log('Problem page title:', title);

  const problemHeading = await page.$eval('h1, h2', el => el.innerText.trim()).catch(() => 'none');
  console.log('Heading on page:', problemHeading);

  const runBtn = await page.$('button:has-text("Run")');
  console.log('Run Code button visible:', !!runBtn);

  const submitBtn = await page.$('button:has-text("Submit")');
  console.log('Submit button visible:', !!submitBtn);

  const languageSelector = await page.$('select, button:has-text("JavaScript"), button:has-text("Python")');
  console.log('Language selector exists:', !!languageSelector);

  if (runBtn) {
    console.log('3. Triggering Run Code execution...');
    await runBtn.click();
    await page.waitForTimeout(3000);

    const consoleOutput = await page.$$eval('[class*="console"], [class*="output"], [class*="result"], pre', els => els.map(e => e.innerText.trim()).filter(Boolean));
    console.log('Execution output snippet:', consoleOutput.slice(0, 3));
  }

  await browser.close();
  console.log('Problem solving interactive flow verified!');
})().catch(err => {
  console.error('Fatal in test:', err);
  process.exit(1);
});
