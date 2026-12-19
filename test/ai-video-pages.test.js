import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, statSync, existsSync, mkdtempSync, cpSync, symlinkSync, rmSync } from 'node:fs';
import { join, relative } from 'node:path';
import { tmpdir } from 'node:os';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = fileURLToPath(new URL('../ai-video-portfolio/', import.meta.url));
const SITE = 'https://umer-78.github.io/ai-video-portfolio/';

function pages(dir = ROOT) {
  const out = [];
  for (const name of readdirSync(dir)) {
    const p = join(dir, name);
    if (['media', 'vendor', 'tools'].includes(name)) continue;
    if (statSync(p).isDirectory()) out.push(...pages(p));
    else if (name.endsWith('.html')) out.push(relative(ROOT, p));
  }
  return out.sort();
}

const ALL = pages();

test('the AI video site has its 50 pages', () => {
  assert.equal(ALL.length, 50);
});

for (const page of ALL) {
  test(`ai-video-portfolio/${page}: CSP, share tags and no running inline script`, () => {
    const html = readFileSync(join(ROOT, page), 'utf8');
    const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)?.[1] ?? '';
    for (const d of ["default-src 'self'", "object-src 'none'", "base-uri 'self'", "script-src 'self'", "script-src-attr 'none'"]) assert.ok(csp.includes(d), d);
    assert.doesNotMatch(csp, /unsafe-eval|script-src[^;]*unsafe-inline/);
    for (const [, attrs, body] of html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>([\s\S]*?)<\/script>/g)) {
      assert.match(attrs, /type="application\/ld\+json"/, 'only structured data may be inline');
      JSON.parse(body);
    }
    assert.doesNotMatch(html, /\son[a-z]+="/, 'no inline event handlers');
    const canon = html.match(/rel="canonical" href="([^"]+)"/)?.[1];
    assert.ok(canon?.startsWith(SITE), 'canonical URL');
    assert.ok(html.includes(`<meta property="og:url" content="${canon}" />`), 'og:url matches canonical');
    assert.match(html, /<meta property="og:image:width" content="\d+" \/>/);
    assert.match(html, /<meta name="twitter:card" content="summary_large_image" \/>/);
  });
}

for (const page of ALL.filter((p) => /^work\/[^/]+\/index\.html$/.test(p))) {
  test(`ai-video-portfolio/${page} describes its video for search engines`, () => {
    const html = readFileSync(join(ROOT, page), 'utf8');
    const ld = JSON.parse(html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/)[1]);
    assert.equal(ld['@type'], 'VideoObject');
    for (const k of ['name', 'description', 'thumbnailUrl', 'contentUrl', 'uploadDate', 'duration']) assert.ok(ld[k], k);
    assert.match(ld.duration, /^PT(\d+M)?\d+S$/);
    for (const k of ['thumbnailUrl', 'contentUrl']) {
      assert.ok(ld[k].startsWith(SITE), k);
      assert.ok(existsSync(join(ROOT, ld[k].slice(SITE.length))), `${k} file exists`);
    }
  });
}

test('the page generator reproduces every committed page', (t) => {
  if (spawnSync('python3', ['--version']).status !== 0) return t.skip('python3 not installed');
  const out = mkdtempSync(join(tmpdir(), 'avp-'));
  try {
    cpSync(ROOT, out, { recursive: true, filter: (src) => !src.startsWith(join(ROOT, 'media')) });
    rmSync(join(out, 'media'), { recursive: true, force: true });
    symlinkSync(join(ROOT, 'media'), join(out, 'media'));
    const run = spawnSync('python3', [join(ROOT, 'tools', 'build.py'), out], { encoding: 'utf8', env: { ...process.env, PYTHONDONTWRITEBYTECODE: '1' } });
    assert.equal(run.status, 0, run.stderr);
    for (const page of ALL) {
      assert.equal(readFileSync(join(out, page), 'utf8'), readFileSync(join(ROOT, page), 'utf8'),
        `${page} differs from tools/build.py output: edit the generator, then rebuild`);
    }
  } finally {
    rmSync(out, { recursive: true, force: true });
  }
});
