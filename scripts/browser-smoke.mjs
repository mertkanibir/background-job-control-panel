import assert from 'node:assert/strict';
import { mkdtemp, rm, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { createApp } from '../server/index.mjs';
import { recordWalkthrough } from './record-walkthrough.mjs';

const dir = await mkdtemp(join(tmpdir(), 'relay-browser-'));
const app = createApp({ database: join(dir, 'queue.sqlite') });
await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
let browser;
async function poll(check, timeout = 25_000) {
  const started = Date.now();
  while (Date.now() - started < timeout) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  throw new Error('Browser flow timed out waiting for verified state.');
}
const apiUrl = `http://127.0.0.1:${app.server.address().port}`;
const snapshot = async () => (await fetch(apiUrl + '/api/snapshot')).json();
try {
  browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errors = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.goto(apiUrl);
  await page.getByRole('heading', { name: 'Job queue', exact: true }).waitFor();
  const initialView = await page.locator('.view-content').elementHandle();
  await page.locator('.connection').filter({ hasText: 'Live updates' }).waitFor();
  await page.getByRole('heading', { name: 'Start your first job' }).waitFor();
  await page
    .locator('.processor-list')
    .getByRole('button', { name: /CSV summary/ })
    .click();
  assert.match(await page.getByLabel('CSV payload').inputValue(), /product,region,revenue/);
  await page.keyboard.press('Escape');
  assert.equal((await snapshot()).metrics.total, 0, 'Previewing a processor must not enqueue work');
  await page.keyboard.press('?');
  await page.getByRole('heading', { name: 'Keyboard shortcuts' }).waitFor();
  await page.keyboard.press('Escape');
  await page.keyboard.press('n');
  await page.getByRole('dialog').getByLabel('Job name').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.metric-help').click();
  await page.getByRole('dialog').getByText('Other jobs', { exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await page.getByLabel('Worker concurrency').selectOption('8');
  await poll(async () => (await page.locator('.capacity-slot').count()) === 8);
  await page.setViewportSize({ width: 320, height: 800 });
  assert.ok(
    await page.locator('.topology').evaluate((node) => {
      const rect = node.getBoundingClientRect();
      return [...node.querySelectorAll('.capacity-slot')].every((slot) => {
        const box = slot.getBoundingClientRect();
        return (
          box.top >= rect.top && box.bottom <= rect.bottom && slot.scrollWidth <= slot.clientWidth
        );
      });
    }),
    'All eight worker slots must fit the narrow diagram',
  );
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.getByLabel('Worker concurrency').selectOption('3');
  await poll(async () => (await page.locator('.capacity-slot').count()) === 3);
  await page.getByRole('button', { name: 'Run demo batch', exact: true }).click();
  await page.waitForFunction(() => document.querySelectorAll('.job-table tbody tr').length === 6);
  await poll(async () => {
    const data = await snapshot();
    return data.counts.completed === 5 && data.counts.dead === 1;
  });
  await poll(async () => (await page.locator('.job-table .status-completed').count()) === 5);
  assert.equal(
    await page.evaluate(
      (element) => element === document.querySelector('.view-content'),
      initialView,
    ),
    true,
    'Live snapshots must not remount the view intro',
  );
  assert.equal(
    await page
      .locator('.view-content')
      .evaluate((element) =>
        element.getAnimations().every((animation) => animation.playState === 'finished'),
      ),
    true,
    'View intro must not restart on SSE updates',
  );
  await page.locator('.device.sink').click();
  assert.equal(
    await page.locator('.job-table tbody tr').count(),
    5,
    'Result disk filters completed work',
  );
  await page.locator('.device.source').click();
  await page.getByRole('heading', { name: 'No matching jobs', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Clear filters' }).click();
  assert.equal(await page.locator('.job-table tbody tr').count(), 6);
  const byName = page.locator('.job-table th').first();
  await byName.getByRole('button').click();
  assert.equal(await byName.getAttribute('aria-sort'), 'ascending');
  assert.match(await page.locator('.job-select').first().innerText(), /Build fingerprint/);
  await byName.getByRole('button').click();
  assert.match(await page.locator('.job-select').first().innerText(), /Scheduled report/);
  await page.keyboard.press('/');
  assert.equal(
    await page
      .getByRole('textbox', { name: 'Search jobs' })
      .evaluate((element) => element === document.activeElement),
    true,
    'Slash focuses queue search',
  );
  await page.getByRole('textbox', { name: 'Search jobs' }).fill('CSV summary');
  assert.equal(
    await page.locator('.job-select').count(),
    2,
    'Search accepts displayed processor names',
  );
  await page.getByRole('textbox', { name: 'Search jobs' }).fill('no-such-execution-record');
  await page.getByRole('heading', { name: 'No matching jobs', exact: true }).waitFor();
  await page.getByRole('textbox', { name: 'Search jobs' }).fill('');
  await page.getByRole('textbox', { name: 'Search jobs' }).blur();
  const release = page.getByRole('button', { name: 'Inspect Release notes · word frequency' });
  await release.click();
  await page.locator('.inspector .status-completed').waitFor();
  await page.keyboard.press('Escape');
  await page.locator('.inspector').waitFor({ state: 'detached' });
  await poll(() => release.evaluate((el) => el === document.activeElement));
  await page
    .getByRole('button', { name: 'Inspect Retry demonstration · succeeds on attempt 3' })
    .click();
  await page
    .getByRole('heading', { name: 'Retry demonstration · succeeds on attempt 3', exact: true })
    .waitFor();
  await page.locator('.inspector .status-completed').waitFor();
  await page.getByRole('tab', { name: /output/i }).focus();
  await page.keyboard.press('ArrowRight');
  await page.locator('#tab-input[aria-selected=true]').waitFor();
  await page.keyboard.press('End');
  await page.locator('#tab-timeline[aria-selected=true]').waitFor();
  await page.getByText('Retry in 2000 ms:', { exact: false }).waitFor();
  const delayedDetail = async (route) => {
    await new Promise((resolve) => setTimeout(resolve, 350));
    await route.continue();
  };
  await page.route('**/api/jobs/*', delayedDetail);
  await page.getByRole('button', { name: 'Inspect Release notes · word frequency' }).click();
  await page.getByRole('heading', { name: 'Loading execution record…', exact: true }).waitFor();
  assert.equal(
    await page
      .getByRole('heading', { name: 'Retry demonstration · succeeds on attempt 3', exact: true })
      .count(),
    0,
    'Switching jobs must hide stale inspector data while the new record loads',
  );
  await page
    .getByRole('heading', { name: 'Release notes · word frequency', exact: true })
    .waitFor();
  await page.unroute('**/api/jobs/*', delayedDetail);
  let failedDetailRequests = 0;
  const failDetail = async (route) => {
    if (route.request().method() !== 'GET') return route.continue();
    failedDetailRequests++;
    await route.fulfill({
      status: 503,
      contentType: 'application/json',
      body: JSON.stringify({ error: 'Temporary detail service outage.' }),
    });
  };
  await page.route('**/api/jobs/*', failDetail);
  await page
    .getByRole('button', { name: 'Inspect Retry demonstration · succeeds on attempt 3' })
    .click();
  await page
    .getByRole('heading', { name: 'Could not load execution record', exact: true })
    .waitFor();
  assert.equal(
    await page.locator('.inspector').getAttribute('aria-busy'),
    'false',
    'A failed detail response must finish loading',
  );
  assert.equal(
    await page.getByRole('heading', { name: 'Loading execution record…', exact: true }).count(),
    0,
  );
  await page.getByRole('button', { name: 'Pause queue', exact: true }).click();
  await page.getByRole('button', { name: 'Resume queue', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Resume queue', exact: true }).click();
  await page.getByRole('button', { name: 'Pause queue', exact: true }).waitFor();
  assert.equal(
    failedDetailRequests,
    1,
    'Live queue snapshots must not silently retry a failed inspector request',
  );
  await page
    .getByRole('heading', { name: 'Could not load execution record', exact: true })
    .waitFor();
  assert.equal(await page.locator('.inspector').getAttribute('aria-busy'), 'false');
  await page.screenshot({
    path: 'docs/screenshot-inspector-error.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.unroute('**/api/jobs/*', failDetail);
  await page.getByRole('button', { name: 'Retry loading record', exact: true }).click();
  await page
    .getByRole('heading', { name: 'Retry demonstration · succeeds on attempt 3', exact: true })
    .waitFor();
  await page.getByRole('tab', { name: /Timeline/ }).click();

  await page
    .locator('.inspector')
    .evaluate((element) =>
      Promise.all(element.getAnimations({ subtree: true }).map((animation) => animation.finished)),
    );
  await mkdir('docs', { recursive: true });
  await page.screenshot({ path: 'docs/screenshot.png', fullPage: true, animations: 'disabled' });
  await page.setViewportSize({ width: 390, height: 844 });
  assert.equal(
    await page
      .locator('.job-table')
      .evaluate((element) => element.scrollWidth <= element.clientWidth),
    true,
    'Mobile execution records expose status, attempts and duration without sideways table scrolling',
  );
  const inspectorBox = await page.locator('.inspector').boundingBox();
  const queueBox = await page.locator('.queue-card').boundingBox();
  assert.ok(inspectorBox.y < queueBox.y, 'Selected mobile inspector appears above the queue');
  await page.screenshot({
    path: 'docs/screenshot-mobile.png',
    fullPage: true,
    animations: 'disabled',
  });
  assert.ok(
    await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth),
    'Mobile page must not overflow horizontally',
  );
  await page.getByRole('combobox', { name: 'Sort jobs' }).selectOption({ label: 'Job, ascending' });
  assert.match(await page.locator('.job-select').first().innerText(), /Build fingerprint/);
  await page.getByRole('combobox', { name: 'Job status' }).selectOption('completed');
  assert.equal(await page.locator('.job-select').count(), 5);
  await page.getByRole('combobox', { name: 'Sort jobs' }).selectOption({ label: 'Newest first' });
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.getByRole('button', { name: /Dead letters/ }).click();
  await page
    .getByRole('button', { name: 'Inspect Dead-letter demonstration · exhausted budget' })
    .click();
  await page
    .getByRole('heading', { name: 'Dead-letter demonstration · exhausted budget', exact: true })
    .waitFor();
  await page.setViewportSize({ width: 320, height: 800 });
  assert.equal(
    await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
    true,
    '320px Dead letters view with a nonzero badge must fit the document',
  );
  assert.equal(
    await page
      .locator('.sidebar nav')
      .evaluate((element) => element.getBoundingClientRect().right <= innerWidth),
    true,
    'The masthead navigation stays within the narrow viewport',
  );
  await page.screenshot({
    path: 'docs/screenshot-mobile-narrow.png',
    fullPage: true,
    animations: 'disabled',
  });
  await page.setViewportSize({ width: 1600, height: 1000 });
  await page.getByRole('button', { name: 'Retry job', exact: true }).click();
  await poll(async () => (await snapshot()).counts.completed === 6);
  await page.getByRole('button', { name: 'Job queue', exact: false }).click();
  await page.getByRole('button', { name: 'Pause queue', exact: true }).click();
  await page.getByRole('button', { name: 'Enqueue job', exact: true }).click();
  await page.getByLabel('Job name', { exact: true }).fill('Browser word report');
  await page
    .getByLabel('Text to analyze', { exact: true })
    .fill('Browser verified work. Durable work.');
  await page.getByRole('dialog').getByRole('button', { name: 'Enqueue job', exact: true }).click();
  await page.getByRole('heading', { name: 'Browser word report' }).waitFor();
  await page.getByRole('button', { name: 'Cancel job', exact: true }).click();
  await page.getByRole('button', { name: 'Retry job', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Retry job', exact: true }).click();
  await page.getByRole('button', { name: 'Resume queue', exact: true }).click();
  await poll(async () => (await snapshot()).counts.completed === 7);
  await page.getByRole('tab', { name: 'output', exact: true }).click();
  await page.locator('.payload-panel pre').filter({ hasText: '"words": 5' }).waitFor();
  await page.getByRole('button', { name: 'Enqueue job', exact: true }).click();
  await page.getByRole('button', { name: 'Hash chain', exact: true }).click();
  await page.getByLabel('Job name', { exact: true }).fill('Browser running cancellation');
  await page.getByLabel('SHA-256 iterations', { exact: true }).fill('2000000');
  await page.getByRole('dialog').getByRole('button', { name: 'Enqueue job', exact: true }).click();
  await page.getByRole('heading', { name: 'Browser running cancellation' }).waitFor();
  await page.locator('.capacity-slot[data-state="running"]').first().waitFor();
  assert.equal(
    await page.locator('.packet').count(),
    2,
    'Each active attempt has input and output traces',
  );
  await page.locator('.slot-running').first().click();
  await page.getByRole('heading', { name: 'Browser running cancellation' }).waitFor();
  assert.equal(
    await page
      .locator('.slot-running .slot-light')
      .first()
      .evaluate((element) => getComputedStyle(element).animationName),
    'running-pulse',
  );
  await page.emulateMedia({ reducedMotion: 'reduce' });
  assert.equal(
    await page
      .locator('.packet')
      .first()
      .evaluate((el) => getComputedStyle(el).animationName),
    'none',
  );
  assert.equal(
    await page
      .locator('.slot-running .slot-light')
      .first()
      .evaluate((element) => getComputedStyle(element).animationName),
    'none',
    'Reduced motion must stop the actual running pulse',
  );
  assert.equal(
    await page
      .locator('.view-content')
      .evaluate((element) => getComputedStyle(element).animationName),
    'none',
  );
  assert.equal(
    await page.locator('.inspector').evaluate((element) => getComputedStyle(element).animationName),
    'none',
  );
  await page.getByRole('button', { name: 'Cancel job', exact: true }).click();
  await page.getByRole('button', { name: 'Retry job', exact: true }).waitFor();
  assert.equal(app.queue.snapshot().counts.cancelled, 1);
  assert.equal(errors.length, 0, `Browser errors: ${errors.join('; ')}`);
  if (process.argv.includes('--record-motion')) await recordWalkthrough(browser, dir);
  console.log(
    'Browser smoke passed: processor shortcuts, concurrency controls, slot inspection, outcome filters, sorting, keyboard help, demo output/retry timeline, dead-letter recovery, enqueue, pause/resume, pending and running cancellation, SSE updates, desktop/mobile layout, real capacity/pulse, stable view intro, keyboard search, stale-inspector protection, mobile execution records, 320px dead-letter navigation, terminal inspector errors/manual reload and reduced-motion checks; zero page errors.',
  );
} finally {
  await browser?.close();
  await app.close();
  await rm(dir, { recursive: true, force: true });
}
