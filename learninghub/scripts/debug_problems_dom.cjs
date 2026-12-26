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
  const consoleLogs = [];
  page.on('console', msg => consoleLogs.push(`[${msg.type()}] ${msg.text()}`));

  await page.goto('http://localhost:3000/auth', { waitUntil: 'networkidle' });
  const btn = await page.waitForSelector('button:has-text("Instant Student")');
  await btn.click();
  await page.waitForURL(url => !url.pathname.endsWith('/auth'), { timeout: 10000 });

  await page.goto('http://localhost:3000/problems', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);

  const mainText = await page.evaluate(() => {
    const main = document.querySelector('main') || document.body;
    return main.innerText;
  });
  console.log('--- Page text on /problems ---');
  console.log(mainText.slice(0, 1000));

  console.log('--- Console logs on /problems ---');
  console.log(consoleLogs.filter(l => l.includes('error') || l.includes('warn') || l.includes('Problem')).slice(0, 10));

  await browser.close();
})().catch(err => {
  console.error('Error:', err);
  process.exit(1);
});
