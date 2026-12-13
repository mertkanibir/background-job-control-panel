import { copyFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createApp } from '../server/index.mjs';

// Keep the recording separate from the smoke run and the operator's local database.
export async function recordWalkthrough(browser, dir) {
  const app = createApp({ database: join(dir, 'walkthrough.sqlite') });
  await new Promise((resolve) => app.server.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${app.server.address().port}`;
  const viewport = { width: 1440, height: 960 };
  const context = await browser.newContext({
    viewport,
    recordVideo: { dir: join(dir, 'motion'), size: viewport },
  });
  const page = await context.newPage();
  const video = page.video();
  const mobile = await browser.newPage({ viewport: { width: 390, height: 844 } });
  const button = (name) => page.getByRole('button', { name, exact: typeof name === 'string' });
  // Pauses control playback pacing. Use visible state for synchronization.
  const hold = (ms) => page.waitForTimeout(ms);
  try {
    await Promise.all([page.goto(url), mobile.goto(url)]);
    await page.getByRole('heading', { name: 'Start your first job' }).waitFor();
    await hold(750);
    await button('Run demo batch').click();
    await page.locator('.status-dead').waitFor();
    await button('Enqueue job').click();
    await hold(330);
    await button('Hash chain').click();
    await page.getByLabel('Job name', { exact: true }).fill('Release archive · SHA-256');
    await page.getByLabel('SHA-256 iterations').fill('2000000');
    await hold(450);
    await page.getByRole('dialog').getByRole('button', { name: 'Enqueue job' }).click();
    await page.getByRole('heading', { name: 'Release archive · SHA-256' }).waitFor();
    await button('Close job inspector').click();
    await mobile.getByRole('button', { name: /Inspect Release archive/ }).waitFor();
    await page.mouse.move(1080, 92);
    await hold(180);
    await page.screenshot({ path: 'docs/screenshot-dashboard.png', fullPage: true });
    if (process.env.RELAY_CAPTURE_DIR) {
      await Promise.all([
        page.screenshot({ path: join(process.env.RELAY_CAPTURE_DIR, 'relay.png') }),
        mobile.screenshot({ path: join(process.env.RELAY_CAPTURE_DIR, 'relay-mobile.png') }),
      ]);
    }
    await hold(1150);
    await button(/Inspect Retry demonstration/).click();
    await page.locator('.inspector .status-completed').waitFor();
    await hold(500);
    await page.getByRole('tab', { name: /Timeline/ }).click();
    await page.evaluate(() =>
      window.scrollTo({ top: document.body.scrollHeight, behavior: 'smooth' }),
    );
    await hold(1700);
    await page.evaluate(() => window.scrollTo({ top: 0, behavior: 'smooth' }));
    await hold(750);
    await button(/Dead letters/).click();
    await hold(500);
    await button(/Inspect Dead-letter demonstration/).click();
    await button('Retry job').waitFor();
    await hold(800);
    await button('Retry job').click();
    await page.locator('.inspector .status-completed').waitFor();
    await hold(900);
    await button('Activity').click();
    await hold(1000);
    await button('Job queue').click();
    await button('Pause queue').click();
    await hold(600);
    await button('Enqueue job').click();
    await page.getByLabel('Job name', { exact: true }).fill('Draft notes · word count');
    await hold(550);
    await page.getByRole('dialog').getByRole('button', { name: 'Enqueue job' }).click();
    await page.getByRole('heading', { name: 'Draft notes · word count' }).waitFor();
    await button('Cancel job').click();
    await button('Retry job').waitFor();
    await hold(750);
    await button('Resume queue').click();
    await button('Close job inspector').click();
    await hold(900);
  } finally {
    await mobile.close();
    await context.close();
    await app.close();
  }
  await copyFile(await video.path(), 'docs/motion-demo.webm');
  console.log('Dashboard and interaction recording saved to docs.');
}
