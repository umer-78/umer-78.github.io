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
