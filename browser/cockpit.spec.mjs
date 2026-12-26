import { test, expect } from '@playwright/test';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname } from 'node:path';

const mount = '/tao-guard/';
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml' };
const assets = new Set(['index.html', 'src/app.js', 'src/styles.css', 'src/mark.svg', 'vendor/taoguard.js']);
let server, origin;

test.beforeAll(async () => {
  server = createServer(async (req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname;
    const file = path === mount ? 'index.html' : path.startsWith(mount) ? path.slice(mount.length) : '';
    if (!assets.has(file)) return res.writeHead(404).end();
    try {
      const bytes = await readFile(new URL(`../app/${file}`, import.meta.url));
      res.writeHead(200, { 'Content-Type': mime[extname(file)], 'Cache-Control': 'no-store' }).end(bytes);
    } catch {
      res.writeHead(500).end();
    }
  });
  await new Promise(resolve => server.listen(0, resolve));
  origin = `http://localhost:${server.address().port}`;
});
test.afterAll(async () => {
  if (server) await new Promise(resolve => server.close(resolve));
});

async function audit(page) {
  const errors = [];
  const outbound = [];
  const badResponses = [];
  page.on('console', msg => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', error => errors.push(error.message));
  page.on('response', response => { if (response.status() >= 400) badResponses.push(response.url()); });
  await page.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (['http:', 'https:'].includes(url.protocol) && url.origin !== origin) {
      outbound.push(url.href);
      return route.abort();
    }
    return route.continue();
  });
  await page.goto(`${origin}${mount}`);
  return () => {
    expect(errors, 'console and page errors').toEqual([]);
    expect(outbound, 'external HTTP(S) requests').toEqual([]);
    expect(badResponses, 'non-success asset responses').toEqual([]);
  };
}

test('desktop: timed four-stage judge run, exact ledger and downloadable evidence', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 1000 });
  const verify = await audit(page);
  await expect(page.locator('#naive')).toHaveText('31.5%');
  await expect(page.locator('#clipped')).toHaveText('0.0%');
  await expect(page.locator('#chart svg')).toHaveCount(4);
  await page.screenshot({ path: 'test-results/desktop.png', fullPage: true });
  const started = Date.now();
  await page.getByRole('button', { name: 'Run 15s Judge Demo' }).click();
  for (const name of ['ATTACK', 'DEFENSE', 'DETECTION', 'PROOF']) {
    await expect(page.locator('#stage-tag')).toContainText(name, { timeout: 5500 });
  }
  await expect(page.getByRole('button', { name: 'Replay 15s Judge Demo' })).toBeVisible({ timeout: 5500 });
  expect(Date.now() - started).toBeGreaterThanOrEqual(14_900);
  await expect(page.locator('#timer')).toHaveText('15 / 15s');
  await expect(page.locator('#conservation')).toHaveText('CONSERVES');
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export audit JSON' }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toBe('taoguard-audit.json');
  const result = JSON.parse(await readFile(await download.path(), 'utf8'));
  expect(result.scope).toBe('local simulation');
  expect(Object.values(result.split).reduce((sum, n) => sum + BigInt(n), 0n)).toBe(BigInt(result.total));
  expect(result.candidates).toHaveLength(1);
  verify();
});

test.describe('360px mobile', () => {
  test.use({ viewport: { width: 360, height: 800 }, isMobile: true, hasTouch: true });
  test('no horizontal overflow, live controls, manual steps and reset', async ({ page }) => {
    const verify = await audit(page);
    await expect(page.getByRole('button', { name: 'Run 15s Judge Demo' })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    await page.screenshot({ path: 'test-results/mobile.png', fullPage: true });
    await page.getByRole('button', { name: 'Run 15s Judge Demo' }).tap();
    await page.getByRole('button', { name: 'Pause' }).tap();
    await expect(page.getByRole('button', { name: 'Resume' })).toBeVisible();
    await page.getByRole('button', { name: 'Resume' }).tap();
    await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible();
    await page.getByRole('button', { name: /Balance the ledger/ }).tap();
    await expect(page.locator('#stage-tag')).toContainText('PROOF');
    const cartel = page.getByRole('slider', { name: 'Cartel stake' });
    await cartel.fill('60');
    await expect(page.locator('#clipped')).toHaveText('54.0%');
    await expect(page.locator('#stake-hint')).toContainText('clears κ');
    await page.getByRole('slider', { name: 'κ support required' }).fill('61');
    await expect(page.locator('#clipped')).toHaveText('0.0%');
    await page.getByRole('slider', { name: 'Validators' }).fill('4');
    await expect(page.locator('#validators-value')).toHaveText('4');
    await page.getByRole('slider', { name: 'Copy similarity threshold' }).fill('93');
    await expect(page.locator('#similarity-value')).toHaveText('93%');
    await page.getByRole('button', { name: 'Reset scenario' }).tap();
    await expect(page.locator('#stage-tag')).toContainText('ATTACK');
    await expect(page.locator('#naive')).toHaveText('31.5%');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(360);
    verify();
  });
});
