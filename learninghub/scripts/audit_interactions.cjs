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
  });

  const page = await context.newPage();
  const errors = [];
  page.on('console', msg => {
    if (msg.type() === 'error') errors.push({ url: page.url(), text: msg.text() });
  });
  page.on('pageerror', err => errors.push({ url: page.url(), pageError: err.message }));

  console.log('--- 1. Testing Homepage Interactions ---');
  await page.goto('http://localhost:3000/', { waitUntil: 'networkidle' });
  const homeTitle = await page.title();
  const ctaButtons = await page.$$eval('a, button', els => els.map(e => ({ text: e.innerText.trim(), href: e.href || null })).filter(e => e.text.length > 0));
  console.log('Homepage title:', homeTitle);
  console.log('Homepage button/link count:', ctaButtons.length);

  console.log('--- 2. Testing Problem Solver / Coding Workspace ---');
  await page.goto('http://localhost:3000/problems', { waitUntil: 'networkidle' });
  const problemLinks = await page.$$eval('a[href*="/problems/"]', els => els.map(e => e.href));
  console.log('Found problem links:', problemLinks.length);
  if (problemLinks.length > 0) {
    console.log('Navigating to problem detail:', problemLinks[0]);
    await page.goto(problemLinks[0], { waitUntil: 'networkidle' });
    const runBtn = await page.$('button:has-text("Run")');
    console.log('Run Code button exists:', !!runBtn);
    const submitBtn = await page.$('button:has-text("Submit")');
    console.log('Submit button exists:', !!submitBtn);
    const editor = await page.$('.monaco-editor, textarea, [contenteditable="true"]');
    console.log('Editor or code container mounted:', !!editor);
  }

  console.log('--- 3. Testing CBT Test Engine (/tests-a) ---');
  await page.goto('http://localhost:3000/tests-a', { waitUntil: 'networkidle' });
  const testHeadings = await page.$$eval('h1, h2, h3', els => els.map(e => e.innerText.trim()).filter(Boolean));
  console.log('CBT Headings:', testHeadings.slice(0, 5));
  const testButtons = await page.$$eval('button', els => els.map(e => e.innerText.trim()).filter(Boolean));
  console.log('Test buttons found:', testButtons.slice(0, 8));

  console.log('--- 4. Testing AI Tutor (/ai-tutor) ---');
  await page.goto('http://localhost:3000/ai-tutor', { waitUntil: 'networkidle' });
  const chatInput = await page.$('textarea, input[type="text"]');
  console.log('AI Tutor input exists:', !!chatInput);
  if (chatInput) {
    await chatInput.fill('Hello, test prompt for AI tutor');
    const sendBtn = await page.$('button[type="submit"], button:has-text("Send"), button[aria-label*="Send"]');
    console.log('Send message button exists:', !!sendBtn);
  }

  console.log('--- 5. Testing Courses (/courses) ---');
  await page.goto('http://localhost:3000/courses', { waitUntil: 'networkidle' });
  const courseCards = await page.$$eval('h3, h4', els => els.map(e => e.innerText.trim()).filter(Boolean));
  console.log('Courses count:', courseCards.length);

  console.log('--- 6. Testing Revision & Flashcards (/revision) ---');
  await page.goto('http://localhost:3000/revision', { waitUntil: 'networkidle' });
  const revisionButtons = await page.$$eval('button', els => els.map(e => e.innerText.trim()).filter(Boolean));
  console.log('Revision action buttons:', revisionButtons.slice(0, 6));

  console.log('--- 7. Testing Pricing (/pricing) ---');
  await page.goto('http://localhost:3000/pricing', { waitUntil: 'networkidle' });
  const pricingCards = await page.$$eval('button', els => els.map(e => e.innerText.trim()).filter(t => t.length > 0));
  console.log('Pricing buttons:', pricingCards.slice(0, 6));

  console.log('--- 8. Testing Auth page (/auth) ---');
  await page.goto('http://localhost:3000/auth', { waitUntil: 'networkidle' });
  const authInputs = await page.$$eval('input', els => els.map(e => ({ type: e.type, name: e.name || e.id || e.placeholder })));
  console.log('Auth inputs:', authInputs);

  console.log('--- 9. Testing Settings (/settings) ---');
  await page.goto('http://localhost:3000/settings', { waitUntil: 'networkidle' });
  const settingHeadings = await page.$$eval('h1, h2, h3', els => els.map(e => e.innerText.trim()).filter(Boolean));
  console.log('Settings headers:', settingHeadings.slice(0, 5));

  console.log('================ AUDIT SUMMARY ================');
  console.log('Console/Page Errors captured:', errors.length);
  if (errors.length > 0) {
    console.log(JSON.stringify(errors, null, 2));
  } else {
    console.log('PERFECT: ZERO console or page errors across all evaluated workflows!');
  }

  await browser.close();
})().catch(err => {
  console.error('Fatal in test:', err);
  process.exit(1);
});
