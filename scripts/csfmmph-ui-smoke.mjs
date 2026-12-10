#!/usr/bin/env node
/**
 * Smoke test mobile de l'interface CSFMMPH.
 * Ne crée ni ne modifie aucune donnée.
 *
 *   npm install --no-save playwright-core
 *   CSFMMPH_BASE_URL=https://staging.example.com node scripts/csfmmph-ui-smoke.mjs
 *
 * Connexion optionnelle (compte de test existant) :
 *   CSF_SMOKE_EMAIL=... CSF_SMOKE_PASSWORD=... node scripts/csfmmph-ui-smoke.mjs
 */
import { mkdir } from 'node:fs/promises';

const baseUrl = (process.env.CSFMMPH_BASE_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '');
const screenshotDir = process.env.CSFMMPH_SCREENSHOT_DIR ?? '/tmp/csfmmph-ui-smoke';
const executablePath = process.env.CHROMIUM_PATH ?? '/usr/bin/chromium';
const email = process.env.CSF_SMOKE_EMAIL;
const password = process.env.CSF_SMOKE_PASSWORD;

let chromium;
try {
  ({ chromium } = await import('playwright-core'));
} catch {
  console.error('playwright-core est requis : npm install --no-save playwright-core');
  process.exit(2);
}

const publicRoutes = [
  '/csfmmph',
  '/csfmmph/championships',
  '/csfmmph/competitions',
  '/csfmmph/players',
  '/csfmmph/rankings',
  '/csfmmph/records',
  '/csfmmph/hall-of-fame',
  '/csfmmph/trophies',
  '/csfmmph/news',
  '/csfmmph/register',
  '/csfmmph/login',
];

await mkdir(screenshotDir, { recursive: true });
const browser = await chromium.launch({ executablePath, args: ['--no-sandbox'] });
const context = await browser.newContext({
  viewport: { width: 390, height: 844 },
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
  reducedMotion: 'reduce',
});
const page = await context.newPage();
const failures = [];
const errors = [];
page.on('pageerror', (error) => errors.push(`pageerror: ${error.message}`));
page.on('console', (message) => {
  if (
    message.type() === 'error' &&
    !message.text().includes('speed-insights') &&
    !message.text().includes('Failed to load resource')
  ) {
    errors.push(`console: ${message.text()}`);
  }
});
page.on('response', (response) => {
  if (
    response.status() >= 400 &&
    !response.url().includes('speed-insights') &&
    !response.url().includes('favicon')
  ) {
    errors.push(`http ${response.status()}: ${response.url()}`);
  }
});

for (const route of publicRoutes) {
  const response = await page.goto(`${baseUrl}${route}`, { waitUntil: 'networkidle', timeout: 45000 });
  await page.waitForTimeout(800);
  const result = await page.evaluate(() => ({
    title: document.title,
    h1: document.querySelector('h1')?.textContent?.trim() ?? null,
    overflow: document.documentElement.scrollWidth > window.innerWidth + 1,
  }));
  const ok = response?.status() === 200 && Boolean(result.h1) && !result.overflow;
  if (!ok) failures.push(route);
  console.log(JSON.stringify({ route, status: response?.status(), ok, ...result }));
  await page.screenshot({ path: `${screenshotDir}/${route.replaceAll('/', '-') || 'home'}.png` });
}

const plus = page.getByRole('button', { name: 'Plus' });
if (await plus.count()) {
  await plus.click();
  await page.waitForTimeout(400);
  if (!(await page.getByRole('dialog').isVisible().catch(() => false))) failures.push('mobile-menu');
  await page.keyboard.press('Escape');
} else {
  failures.push('mobile-menu-missing');
}

const truncatedNav = await page.locator('.csf-mobile-nav__item span').evaluateAll((items) =>
  items.filter((item) => item.scrollWidth > item.clientWidth + 1).map((item) => item.textContent),
);
if (truncatedNav.length > 0) failures.push(`nav-truncated:${truncatedNav.join(',')}`);

if (email && password) {
  await page.goto(`${baseUrl}/csfmmph/login`, { waitUntil: 'networkidle' });
  await page.locator('#email').fill(email);
  await page.locator('#password').fill(password);
  await page.getByRole('button', { name: 'Se connecter' }).click();
  await page.waitForURL('**/csfmmph/dashboard', { timeout: 20000 }).catch(() => {});
  if (!page.url().includes('/csfmmph/dashboard')) failures.push('login');
  console.log(JSON.stringify({ route: '/csfmmph/dashboard', ok: page.url().includes('/csfmmph/dashboard') }));
}

await browser.close();
if (errors.length > 0) console.log(JSON.stringify({ errors }));
if (failures.length > 0) {
  console.error(JSON.stringify({ failures }));
  process.exit(1);
}
console.log('CSFMMPH UI smoke OK');
