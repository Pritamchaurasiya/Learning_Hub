const { chromium } = require('../node_modules/playwright');
const fs = require('fs');
const path = require('path');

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
  const results = {
    auth: null,
    dashboard: null,
    problems: null,
    problemDetail: null,
    testsA: null,
    aiTutor: null,
    courses: null,
    revision: null,
    settings: null,
    contest: null,
    library: null,
    responsiveChecks: {},
    errors: []
  };

  page.on('console', msg => {
    if (msg.type() === 'error') {
      results.errors.push({ url: page.url(), text: msg.text() });
    }
  });
  page.on('pageerror', err => {
    results.errors.push({ url: page.url(), pageError: err.message });
  });

  console.log('[1/10] Authenticating via Instant Student Demo Login...');
  await page.goto('http://localhost:3000/auth', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(500);

  const instantBtn = await page.waitForSelector('button:has-text("Instant Student")', { timeout: 5000 });
  await instantBtn.click();
  await page.waitForTimeout(1200);

  const currentUrl = page.url();
  console.log('Post-auth URL:', currentUrl);
  results.auth = { success: !currentUrl.includes('/auth'), url: currentUrl };

  console.log('[2/10] Verifying Dashboard / Logged-in Home...');
  await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);
  const homeButtons = await page.$$eval('button, a', els => 
    els.map(e => e.innerText.trim()).filter(t => t.length > 0 && t.length < 50)
  );
  results.dashboard = {
    title: await page.title(),
    interactiveElementCount: homeButtons.length,
    sampleButtons: homeButtons.slice(0, 10)
  };
  console.log('Dashboard interactive elements:', homeButtons.length);

  console.log('[3/10] Verifying Problem Workspace (/problems)...');
  await page.goto('http://localhost:3000/problems', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const problemItems = await page.$$eval('a[href*="/problems/"]', els => els.map(e => ({ href: e.href, text: e.innerText.trim() })));
  const problemFilters = await page.$$eval('button', els => els.map(e => e.innerText.trim()).filter(Boolean));
  results.problems = {
    itemsCount: problemItems.length,
    filtersCount: problemFilters.length,
    sampleProblems: problemItems.slice(0, 5)
  };
  console.log('Problems found:', problemItems.length);

  if (problemItems.length > 0) {
    console.log('Testing specific problem detail:', problemItems[0].href);
    await page.goto(problemItems[0].href, { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(1000);
    const runBtn = await page.$('button:has-text("Run")');
    const submitBtn = await page.$('button:has-text("Submit")');
    results.problemDetail = {
      title: await page.title(),
      hasRunButton: !!runBtn,
      hasSubmitButton: !!submitBtn
    };
    console.log('Problem Detail Buttons: Run =', !!runBtn, ', Submit =', !!submitBtn);
  }

  console.log('[4/10] Verifying CBT Tests Engine (/tests-a)...');
  await page.goto('http://localhost:3000/tests-a', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const testHeadings = await page.$$eval('h1, h2, h3', els => els.map(e => e.innerText.trim()).filter(Boolean));
  const testActions = await page.$$eval('button, a', els => 
    els.map(e => e.innerText.trim()).filter(t => t.includes('Start') || t.includes('Mock') || t.includes('Take') || t.includes('Test'))
  );
  results.testsA = {
    headings: testHeadings.slice(0, 5),
    actionButtons: testActions.slice(0, 10)
  };
  console.log('CBT action buttons:', testActions.length);

  console.log('[5/10] Verifying AI Tutor (/ai-tutor)...');
  await page.goto('http://localhost:3000/ai-tutor', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const chatInput = await page.$('textarea, input[placeholder*="Ask"], input[placeholder*="question"]');
  const sendButton = await page.$('button:has-text("Send"), button[aria-label*="Send"], button[type="submit"]');
  results.aiTutor = {
    hasChatInput: !!chatInput,
    hasSendButton: !!sendButton
  };
  console.log('AI Tutor input ready:', !!chatInput);

  console.log('[6/10] Verifying Courses Catalog (/courses)...');
  await page.goto('http://localhost:3000/courses', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const courseCards = await page.$$eval('h2, h3, h4', els => els.map(e => e.innerText.trim()).filter(Boolean));
  results.courses = {
    courseCount: courseCards.length,
    sampleCourses: courseCards.slice(0, 6)
  };
  console.log('Courses identified:', courseCards.length);

  console.log('[7/10] Verifying Smart Revision & Flashcards (/revision)...');
  await page.goto('http://localhost:3000/revision', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const revisionButtons = await page.$$eval('button', els => els.map(e => e.innerText.trim()).filter(Boolean));
  results.revision = {
    buttonCount: revisionButtons.length,
    sampleButtons: revisionButtons.slice(0, 6)
  };
  console.log('Revision buttons found:', revisionButtons.length);

  console.log('[8/10] Verifying Settings & Preferences (/settings)...');
  await page.goto('http://localhost:3000/settings', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(800);
  const settingsHeadings = await page.$$eval('h1, h2, h3, label', els => els.map(e => e.innerText.trim()).filter(Boolean));
  results.settings = {
    sectionCount: settingsHeadings.length,
    sampleSections: settingsHeadings.slice(0, 8)
  };
  console.log('Settings sections found:', settingsHeadings.length);

  console.log('[9/10] Verifying Contests (/contest) & Library (/library)...');
  await page.goto('http://localhost:3000/contest', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);
  results.contest = {
    title: await page.title(),
    buttons: (await page.$$eval('button', els => els.map(e => e.innerText.trim()).filter(Boolean))).slice(0, 5)
  };

  await page.goto('http://localhost:3000/library', { waitUntil: 'domcontentloaded' });
  await page.waitForTimeout(600);
  results.library = {
    title: await page.title(),
    headings: (await page.$$eval('h1, h2, h3', els => els.map(e => e.innerText.trim()).filter(Boolean))).slice(0, 5)
  };

  console.log('[10/10] Performing Multi-Viewport Responsiveness Checks...');
  const viewports = [
    { name: 'Desktop_1440', width: 1440, height: 900 },
    { name: 'Tablet_768', width: 768, height: 1024 },
    { name: 'Mobile_375', width: 375, height: 667 }
  ];

  for (const vp of viewports) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    await page.goto('http://localhost:3000/', { waitUntil: 'domcontentloaded' });
    await page.waitForTimeout(400);

    const overflowInfo = await page.evaluate(() => {
      const docEl = document.documentElement;
      return {
        clientWidth: docEl.clientWidth,
        scrollWidth: docEl.scrollWidth,
        hasHorizontalOverflow: docEl.scrollWidth > docEl.clientWidth + 2
      };
    });

    results.responsiveChecks[vp.name] = overflowInfo;
    console.log(`Viewport ${vp.name}: scrollWidth=${overflowInfo.scrollWidth}, clientWidth=${overflowInfo.clientWidth}, overflow=${overflowInfo.hasHorizontalOverflow}`);
  }

  const outputPath = path.join(__dirname, 'full_interactive_audit_results.json');
  fs.writeFileSync(outputPath, JSON.stringify(results, null, 2));
  console.log('Audit complete! Results saved to:', outputPath);

  await browser.close();
})().catch(err => {
  console.error('Fatal in test:', err);
  process.exit(1);
});
