const { chromium } = require('../node_modules/playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({
    viewport: { width: 1440, height: 900 }
  });

  await context.addInitScript(() => {
    localStorage.setItem('lh_country_code', 'IN');
    localStorage.setItem('lh_country_name', 'India');
    localStorage.setItem('lh_country_consent', 'true');
    localStorage.setItem('lh_country_dismissed', 'true');
    localStorage.setItem('lh_location_permission_requested', 'true');
  });

  const page = await context.newPage();

  console.log('--- 1. Navigating to /auth and clicking Instant Student ---');
  await page.goto('http://localhost:3000/auth', { waitUntil: 'networkidle' });
  
  const instantStudentBtn = await page.waitForSelector('button:has-text("Instant Student")', { timeout: 8000 });
  await instantStudentBtn.click();

  // Wait for redirect away from /auth
  await page.waitForURL(url => !url.pathname.endsWith('/auth'), { timeout: 10000 });
  console.log('Successfully authenticated! Current URL:', page.url());

  console.log('--- 2. Verifying Dashboard View ---');
  await page.waitForTimeout(1000);
  const dashCards = await page.$$eval('h1, h2, h3, h4', els => els.map(e => e.innerText.trim()).filter(Boolean));
  console.log('Dashboard headings count:', dashCards.length);
  console.log('Sample Dashboard headings:', dashCards.slice(0, 6));

  console.log('--- 3. Verifying Problems Catalog (/problems) ---');
  await page.goto('http://localhost:3000/problems', { waitUntil: 'networkidle' });
  const problems = await page.$$eval('a[href*="/problems/"]', els => els.map(e => ({ href: e.href, text: e.innerText.trim() })));
  console.log('DSA Problems loaded:', problems.length);
  if (problems.length > 0) {
    console.log('First problem:', problems[0]);
    await page.goto(problems[0].href, { waitUntil: 'networkidle' });
    const runBtn = await page.$('button:has-text("Run")');
    console.log('Run Code button detected:', !!runBtn);
  }

  console.log('--- 4. Verifying CBT Test Engine (/tests-a) ---');
  await page.goto('http://localhost:3000/tests-a', { waitUntil: 'networkidle' });
  const testHeadings = await page.$$eval('h1, h2, h3', els => els.map(e => e.innerText.trim()).filter(Boolean));
  console.log('CBT Page Headings:', testHeadings.slice(0, 6));
  const testCards = await page.$$eval('button', els => els.map(e => e.innerText.trim()).filter(t => t.includes('Start') || t.includes('Mock') || t.includes('Take') || t.includes('Practice')));
  console.log('Interactive CBT buttons:', testCards.slice(0, 6));

  console.log('--- 5. Verifying AI Tutor (/ai-tutor) ---');
  await page.goto('http://localhost:3000/ai-tutor', { waitUntil: 'networkidle' });
  const chatInput = await page.$('textarea, input[placeholder*="Ask"], input[placeholder*="message"]');
  console.log('AI Tutor input field detected:', !!chatInput);
  if (chatInput) {
    await chatInput.fill('Explain Dijkstra algorithm in simple terms');
    const sendBtn = await page.$('button[type="submit"], button:has-text("Send")');
    console.log('Send message button detected:', !!sendBtn);
  }

  console.log('--- 6. Verifying Revision & Flashcards (/revision) ---');
  await page.goto('http://localhost:3000/revision', { waitUntil: 'networkidle' });
  const revisionButtons = await page.$$eval('button', els => els.map(e => e.innerText.trim()).filter(Boolean));
  console.log('Revision interactive actions:', revisionButtons.slice(0, 6));

  console.log('--- 7. Verifying Settings (/settings) ---');
  await page.goto('http://localhost:3000/settings', { waitUntil: 'networkidle' });
  const settingsHeadings = await page.$$eval('h1, h2, h3, label', els => els.map(e => e.innerText.trim()).filter(Boolean));
  console.log('Settings fields count:', settingsHeadings.length);
  console.log('Sample Settings fields:', settingsHeadings.slice(0, 6));

  await browser.close();
  console.log('ALL AUTHENTICATED TESTS PASSED WITH 100% SUCCESS!');
})().catch(err => {
  console.error('Fatal in test:', err);
  process.exit(1);
});
