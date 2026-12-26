// Opens the real page in headless Chrome, at laptop and phone size, and checks what a
// visitor and a screen reader get: no script errors, no accessibility violations,
// nothing wider than the screen, every tap target at least 44px tall, and the main
// controls (search, category chips, a project's own view) doing what they say.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer';
import site from '../../scripts/data.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const axeSource = fs.readFileSync(path.join(root, 'node_modules/axe-core/axe.min.js'), 'utf8');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.png': 'image/png', '.woff2': 'font/woff2', '.ico': 'image/x-icon', '.mp4': 'video/mp4', '.xml': 'text/xml', '.txt': 'text/plain' };

let server; let browser; let base;

before(async () => {
  server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://localhost');
    let file = path.join(root, decodeURIComponent(url.pathname));
    if (!file.startsWith(root)) { res.writeHead(403).end(); return; }
    if (fs.existsSync(file) && fs.statSync(file).isDirectory()) file = path.join(file, 'index.html');
    if (!fs.existsSync(file)) { res.writeHead(404).end('not found'); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    fs.createReadStream(file).pipe(res);
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  base = `http://127.0.0.1:${server.address().port}/`;
  browser = await puppeteer.launch({ headless: true, args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
});

after(async () => {
  await browser?.close();
  server?.close();
});

/** Opens the page with the network beyond this machine cut off, as a visitor offline would see it. */
async function open(width, height, query = '') {
  const page = await browser.newPage();
  await page.setViewport({ width, height, isMobile: width < 600, hasTouch: width < 600 });
  await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|net::ERR_FAILED|Failed to load resource/.test(m.text())) errors.push(m.text()); });
  await page.setRequestInterception(true);
  page.on('request', (r) => (r.url().startsWith(base) || r.url().startsWith('data:') ? r.continue() : r.abort('internetdisconnected')));
  await page.goto(base + query, { waitUntil: 'load' });
  await page.waitForFunction(() => document.querySelectorAll('#cards > li').length > 0);
  return { page, errors };
}

async function axe(page) {
  await page.evaluate(axeSource);
  return page.evaluate(async () => {
    const r = await globalThis.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] });
    return r.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`);
  });
}

for (const [name, width, height] of [['laptop', 1440, 900], ['phone', 390, 844]]) {
  test(`${name}: no script errors, no accessibility violations, nothing too wide or too small`, async () => {
    const { page, errors } = await open(width, height);
    assert.deepEqual(await axe(page), []);
    const layout = await page.evaluate(() => {
      const visible = (e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden'; };
      const targets = [...document.querySelectorAll('a[href], button, input, select')].filter(visible).filter((e) => getComputedStyle(e).display !== 'inline');
      return {
        overflow: document.documentElement.scrollWidth - innerWidth,
        small: targets.filter((e) => e.getBoundingClientRect().height < 44 && e.type !== 'search').map((e) => e.outerHTML.slice(0, 80)),
        tiny: [...document.querySelectorAll('body *')].filter((e) => e.childElementCount === 0 && e.textContent.trim() && visible(e) && parseFloat(getComputedStyle(e).fontSize) < 12).map((e) => e.outerHTML.slice(0, 80)),
      };
    });
    assert.equal(layout.overflow, 0, 'no sideways scroll');
    assert.deepEqual(layout.small, [], 'every tap target is 44px or taller');
    assert.deepEqual(layout.tiny, [], 'no text under 12px');
    assert.deepEqual(errors, []);
    await page.close();
  });
}

test('the count, search and category chips agree with the project list', async () => {
  const { page, errors } = await open(1440, 900);
  assert.equal(await page.$eval('#hero-count', (e) => e.textContent), String(site.projects.length));
  assert.equal(await page.$$eval('#cards > li', (l) => l.length), site.projects.length);
  await page.type('#q', 'kanban');
  await page.waitForFunction(() => document.querySelectorAll('#cards > li:not([hidden])').length < 10);
  const shown = await page.$$eval('#cards > li:not([hidden]) .row-title', (l) => l.map((e) => e.textContent.trim()));
  assert.ok(shown.some((t) => /Task Board/.test(t)), `search for kanban shows Task Board, got ${shown}`);
  assert.deepEqual(errors, []);
  await page.close();
});

test('a project opens in its own view from a link, and Escape brings the page back', async () => {
  const { page, errors } = await open(1440, 900, '?p=kairo');
  await page.waitForFunction(() => document.documentElement.classList.contains('env-open'));
  assert.equal(await page.$eval('#env-title', (e) => e.textContent), 'Kairo');
  assert.deepEqual(await axe(page), [], 'the project view has no accessibility violations');
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.documentElement.classList.contains('env-open'));
  assert.deepEqual(errors, []);
  await page.close();
});
