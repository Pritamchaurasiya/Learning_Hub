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

  await page.goto('http://localhost:3000/auth', { waitUntil: 'networkidle' });
  const btn = await page.waitForSelector('button:has-text("Instant Student")');
  await btn.click();
  await page.waitForURL(url => !url.pathname.endsWith('/auth'), { timeout: 10000 });

  await page.goto('http://localhost:3000/problems', { waitUntil: 'networkidle' });
  await page.waitForTimeout(2000);

  const testFilter = await page.evaluate(async () => {
    const raw = await fetch('/api/v1/problems').then(r => r.json());
    const problems = raw.data;
    
    // Simulate filter
    const selectedDifficulty = 'ALL';
    const selectedStatus = 'ALL';
    const selectedTopic = 'ALL';
    const selectedTrack = 'all';
    const onlyBookmarked = false;
    const searchQuery = '';

    const results = problems.map(problem => {
      // Tags check
      const tagsCheck = !searchQuery;
      // Difficulty check
      const diffCheck = selectedDifficulty === 'ALL' || (problem.difficulty || '').toUpperCase() === selectedDifficulty;
      // Status check
      const statusCheck = selectedStatus === 'ALL';
      // Topic check
      const topicCheck = selectedTopic === 'ALL';
      // Track check
      const trackCheck = selectedTrack === 'all';
      // Bookmark check
      const bookCheck = !onlyBookmarked;

      return {
        id: problem.id,
        title: problem.title,
        difficulty: problem.difficulty,
        passed: tagsCheck && diffCheck && statusCheck && topicCheck && trackCheck && bookCheck
      };
    });

    return results;
  });

  console.log('Filter simulation results:', testFilter);
  await browser.close();
})().catch(err => {
  console.error(err);
  process.exit(1);
});
