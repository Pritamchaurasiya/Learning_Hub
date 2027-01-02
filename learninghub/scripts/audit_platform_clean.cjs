const { chromium } = require('../node_modules/playwright');
const fs = require('fs');
const path = require('path');

(async () => {
  const browser = await chromium.launch({ 
    headless: true,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-dev-shm-usage']
  });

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
  const consoleErrors = [];
  const networkFailures = [];

  page.on('console', msg => {
    if (msg.type() === 'error') {
      consoleErrors.push({ url: page.url(), text: msg.text() });
    }
  });

  page.on('requestfailed', req => {
    // Ignore harmless favicon or analytics drops
    if (!req.url().includes('favicon') && !req.url().includes('stats')) {
      networkFailures.push({ url: req.url(), failure: req.failure() ? req.failure().errorText : 'failed' });
    }
  });

  const report = {
    authFlow: null,
    dashboard: null,
    problems: null,
    testsA: null,
    aiTutor: null,
    courses: null,
    revision: null,
    settings: null,
    responsiveMetrics: {},
    consoleErrors: [],
    networkFailures: []
  };

  console.log('=== Step 1: Performing 1-Click Instant Demo Authentication ===');
  await page.goto('http://localhost:3000/auth', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);

  const instantBtn = await page.waitForSelector('button:has-text("Instant Student")', { timeout: 8000 });
  await instantBtn.click();
  await page.waitForTimeout(1500);

  const postAuthUrl = page.url();
  console.log('Authentication result URL:', postAuthUrl);
  report.authFlow = {
    success: !postAuthUrl.includes('/auth'),
    finalUrl: postAuthUrl
  };

  console.log('=== Step 2: Testing Dashboard UI & Components ===');
  await page.goto('http://localhost:3000/dashboard', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);
  const dashHeadings = await page.$$eval('h1, h2, h3', els => els.map(e => e.innerText.trim()).filter(Boolean));
  const dashButtons = await page.$$eval('button', els => els.map(e => e.innerText.trim()).filter(Boolean));
  report.dashboard = {
    title: await page.title(),
    headings: dashHeadings.slice(0, 8),
    buttonsCount: dashButtons.length,
    sampleButtons: dashButtons.slice(0, 10)
  };
  console.log('Dashboard active with buttons:', dashButtons.length);

  console.log('=== Step 3: Testing Problems & Coding Workspace ===');
  await page.goto('http://localhost:3000/problems', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);
  const problemLinks = await page.$$eval('a[href*="/problems/"]', els => els.map(e => ({ href: e.href, title: e.innerText.trim() })));
  const problemButtons = await page.$$eval('button', els => els.map(e => e.innerText.trim()).filter(Boolean));
  report.problems = {
    catalogItems: problemLinks.length,
    sampleProblems: problemLinks.slice(0, 5),
    actionButtons: problemButtons.slice(0, 8)
  };
  console.log('Problems catalog items:', problemLinks.length);

  console.log('=== Step 4: Testing CBT Tests Engine (/tests-a) ===');
  await page.goto('http://localhost:3000/tests-a', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);
  const testHeadings = await page.$$eval('h1, h2, h3', els => els.map(e => e.innerText.trim()).filter(Boolean));
  const testButtons = await page.$$eval('button', els => els.map(e => e.innerText.trim()).filter(Boolean));
  report.testsA = {
    headings: testHeadings.slice(0, 5),
    actionButtonsCount: testButtons.length,
    sampleActions: testButtons.slice(0, 8)
  };
  console.log('CBT action buttons:', testButtons.length);

  console.log('=== Step 5: Testing AI Tutor (/ai-tutor) ===');
  await page.goto('http://localhost:3000/ai-tutor', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);
  const chatInput = await page.$('textarea, input[placeholder*="Ask"], input[placeholder*="question"]');
  const sendBtn = await page.$('button[type="submit"], button:has-text("Send"), button[aria-label*="Send"]');
  report.aiTutor = {
    hasInput: !!chatInput,
    hasSendButton: !!sendBtn,
    pageTitle: await page.title()
  };
  console.log('AI Tutor ready: input =', !!chatInput, ', send =', !!sendBtn);

  console.log('=== Step 6: Testing Courses Catalog (/courses) ===');
  await page.goto('http://localhost:3000/courses', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);
  const courseCards = await page.$$eval('h2, h3, h4', els => els.map(e => e.innerText.trim()).filter(Boolean));
  report.courses = {
    courseHeadings: courseCards.slice(0, 8),
    count: courseCards.length
  };
  console.log('Courses count:', courseCards.length);

  console.log('=== Step 7: Testing Smart Revision (/revision) ===');
  await page.goto('http://localhost:3000/revision', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);
  const revisionButtons = await page.$$eval('button', els => els.map(e => e.innerText.trim()).filter(Boolean));
  report.revision = {
    buttonsCount: revisionButtons.length,
    sampleButtons: revisionButtons.slice(0, 8)
  };
  console.log('Revision buttons:', revisionButtons.length);

  console.log('=== Step 8: Testing Settings & Preferences (/settings) ===');
  await page.goto('http://localhost:3000/settings', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(1000);
  const settingsLabels = await page.$$eval('label, h2, h3', els => els.map(e => e.innerText.trim()).filter(Boolean));
  report.settings = {
    sections: settingsLabels.slice(0, 10)
  };
  console.log('Settings sections:', settingsLabels.length);

  console.log('=== Step 9: Multi-Viewport Responsiveness & Overflow Audits ===');
  const viewports = [
    { name: 'Desktop (1440x900)', width: 1440, height: 900 },
    { name: 'Tablet Portrait (768x1024)', width: 768, height: 1024 },
    { name: 'Mobile (375x667)', width: 375, height: 667 }
  ];

  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(500);

    const metrics = await page.evaluate(() => {
      const doc = document.documentElement;
      return {
        clientWidth: doc.clientWidth,
        scrollWidth: doc.scrollWidth,
        overflowDelta: doc.scrollWidth - doc.clientWidth,
        hasHorizontalOverflow: doc.scrollWidth > doc.clientWidth + 1
      };
    });

    report.responsiveMetrics[vp.name] = metrics;
    console.log(`Viewport [${vp.name}]: clientWidth=${metrics.clientWidth}, scrollWidth=${metrics.scrollWidth}, hasOverflow=${metrics.hasHorizontalOverflow}`);
  }

  report.consoleErrors = consoleErrors;
  report.networkFailures = networkFailures;

  const outPath = path.join(__dirname, 'clean_platform_audit_results.json');
  fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
  console.log('Comprehensive platform audit completed successfully! Output:', outPath);

  await browser.close();
})().catch(err => {
  console.error('Audit fatal error:', err);
  process.exit(1);
});
