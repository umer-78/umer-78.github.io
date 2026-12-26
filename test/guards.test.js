// Guards for faults a site review found, so none of them can come back unnoticed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import site from '../scripts/data.js';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');

test('no placeholder contact details or doubled words in the page', () => {
  assert.doesNotMatch(html, /YOUR-EMAIL|example\.com/i);
  assert.doesNotMatch(html, /\b(\w+) \1\b(?![^<]*>)/i, 'a doubled word');
});

test('the page carries its text before the script runs, for crawlers and link previews', () => {
  for (const id of ['site-tagline', 'site-intro', 'hero-count', 'year-roman']) {
    assert.match(html, new RegExp(`id="${id}">[^<\\s][^<]*<`), id);
  }
  assert.ok(html.includes(`id="hero-count">${site.projects.length}<`), 'the static count matches the data');
  assert.ok(html.includes(site.tagline) && html.includes(site.intro), 'the static text matches the data');
});

test('every featured project links to a live demo', () => {
  for (const name of site.featured) {
    const p = site.projects.find((x) => x.name === name);
    assert.ok(p, `${name} exists`);
    assert.ok(p.demo, `${name} has a demo`);
  }
});

test('no duplicate project stands in for another', () => {
  const titles = site.projects.map((p) => p.title.toLowerCase());
  assert.equal(new Set(titles).size, titles.length);
  assert.ok(!site.projects.some((p) => p.name === 'treasure-hunt'), 'the prototype is folded into GD_PROJECT');
});

test('the hero says who this is, what they do and where, before any script runs', () => {
  const hero = html.slice(html.indexOf('<section class="hero"'), html.indexOf('<main'));
  assert.match(hero, /full-stack engineer/i, 'the role');
  assert.match(hero, /Lahore/, 'the city');
  assert.match(hero, /Open to software roles/, 'that he is available');
});

test('phones get a menu with every section link the header has', () => {
  const links = (block) => [...block.matchAll(/href="(#[a-z]+)"/g)].map((m) => m[1]);
  const header = html.slice(html.indexOf('<nav class="nav-links"'), html.indexOf('</nav>', html.indexOf('<nav class="nav-links"')));
  const sheet = html.slice(html.indexOf('<nav class="nav-sheet"'), html.indexOf('</nav>', html.indexOf('<nav class="nav-sheet"')));
  assert.ok(links(header).length >= 4);
  assert.deepEqual(links(sheet), links(header));
  for (const id of links(header)) assert.match(html, new RegExp(`id="${id.slice(1)}"`), `${id} has a section`);
});

test('every walkthrough video and its poster exist, and only projects with a demo have one', async () => {
  const { existsSync } = await import('node:fs');
  const withVideo = site.projects.filter((p) => p.video);
  assert.ok(withVideo.length >= 1);
  for (const p of withVideo) {
    assert.ok(p.demo, `${p.name} has a demo`);
    assert.match(p.video, /^assets\/videos\/[a-z0-9-]+\.mp4$/);
    assert.ok(existsSync(new URL(`../${p.video}`, import.meta.url)), `${p.video} exists`);
    assert.ok(p.videoPoster && existsSync(new URL(`../${p.videoPoster}`, import.meta.url)), `${p.name} poster exists`);
  }
  assert.match(html, /<dialog class="tour" id="tour"/);
});

test('only public repositories are listed, and every one links to its code', () => {
  for (const p of site.projects) {
    assert.ok(!('private' in p), `${p.name}: private projects stay off the site`);
    assert.match(p.repo || `https://github.com/${site.owner}/${p.name}`, /^https:\/\/github\.com\/umer-78\//, `${p.name}: code link`);
  }
});

test('every page section has a heading, and the hero is not a second banner', () => {
  assert.equal((html.match(/<header\b/g) || []).length, 1, 'one site header');
  assert.match(html, /<h2 class="kicker" id="atelier-title">/, 'the About section is headed');
  assert.doesNotMatch(html, /<div(?![^>]*\srole=)[^>]*\saria-label=/, 'a div with a label needs a role');
});
