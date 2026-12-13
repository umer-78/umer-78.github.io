import { scan, tokenFile, errorFile, RULES } from './uhl.js';
import { SAMPLE, ERRORS, LONGEST } from './samples.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// one colour per kind of token, shared by the code, the tables and the 3D view
const COLOR = { KEYWORD: '#FF79C6', IDENTIFIER: '#6CD4FF', HEX_NUMBER: '#FFB86C', OCT_NUMBER: '#FFC98A', DECIMAL_NUMBER: '#FFD7A0', STRING: '#A6E22E', CHAR_LITERAL: '#C3F57B', OPERATOR: '#FF8A65', SEMICOLON: '#A9B4C6', LBRACE: '#A9B4C6', RBRACE: '#A9B4C6', LPAREN: '#A9B4C6', RPAREN: '#A9B4C6', COMMA: '#A9B4C6', ERROR: '#FF4D5E', COMMENT: '#3E4A5E' };
const LEGEND = [['KEYWORD', 'keyword'], ['IDENTIFIER', 'identifier'], ['HEX_NUMBER', 'number'], ['STRING', 'string'], ['OPERATOR', 'operator'], ['SEMICOLON', 'punctuation'], ['ERROR', 'error']];

const src = $('#src'), paint = $('#paint'), gutter = $('#gutter');
let result = scan('');
let selected = -1; // index into result.events

// ---------------------------------------------------------------- the editor
function lineStarts(text) { const s = [0]; for (let i = 0; i < text.length; i++) if (text[i] === '\n') s.push(i + 1); return s; }
function paintCode() {
  const text = src.value;
  let html = '', at = 0;
  const gap = (a, b) => {
    // between tokens: spaces, newlines and comments (comments painted quietly)
    const piece = text.slice(a, b);
    html += esc(piece).replace(/\/\/[^\n]*/g, (c) => `<span class="t-cmt">${c}</span>`);
  };
  result.events.forEach((ev, k) => {
    gap(at, ev.start);
    const cls = ev.error ? 't-ERR' : `t-${ev.type}`;
    html += `<span class="${cls}${k === selected ? ' hl' : ''}" data-k="${k}">${esc(ev.lexeme)}</span>`;
    at = ev.end;
  });
  gap(at, text.length);
  paint.innerHTML = html + '\n';
  const bad = new Set(result.errors.map((e) => e.line));
  const n = text.split('\n').length;
  gutter.innerHTML = Array.from({ length: n }, (_, i) => (bad.has(i + 1) ? `<span class="bad">${i + 1}</span>` : String(i + 1))).join('\n');
}

// ---------------------------------------------------------------- the outputs
function fillTables() {
  $('#nTok').textContent = result.tokens.length;
  $('#nErr').textContent = result.errors.length;
  $('#nErr').parentElement.classList.toggle('err', result.errors.length > 0);
  $('#nLines').textContent = src.value.split('\n').length;
  $('#tabTok .n').textContent = result.tokens.length;
  $('#tabErr .n').textContent = result.errors.length;
  const k = (ev) => result.events.indexOf(ev);
  $('#tokBody').innerHTML = result.tokens.length
    ? result.tokens.map((t) => `<tr data-k="${k(t)}"><td class="ln">${t.line}</td><td class="t-${t.type}">${t.type}</td><td>${esc(t.lexeme)}</td></tr>`).join('')
    : '<tr><td colspan="3" class="empty">No tokens yet. Type a program on the left.</td></tr>';
  $('#errBody').innerHTML = result.errors.length
    ? result.errors.map((e) => `<tr data-k="${k(e)}"><td class="ln">${e.line}</td><td class="t-ERR">${esc(e.msg)}</td><td>${esc(e.lexeme)}</td></tr>`).join('')
    : '<tr><td colspan="3" class="ok-line">No lexical errors: every character belongs to a token.</td></tr>';
}

function rulesTable() {
  $('#ruleBody').innerHTML = RULES.map((r, i) => `<tr><td>${i + 1}</td><td><code>${esc(r.src)}</code></td><td>${r.kind === 'token' ? `<span class="t-${r.type}">${r.type}</span>` : r.kind === 'error' ? `<span class="t-ERR">error: ${esc(r.msg)}</span>` : r.kind === 'newline' ? 'next line' : 'skipped'}</td></tr>`).join('');
}

function select(k, { from } = {}) {
  selected = k;
  paintCode();
  for (const tr of document.querySelectorAll('tbody tr.on')) tr.classList.remove('on');
  const ev = result.events[k];
  if (!ev) return;
  const row = document.querySelector(`tbody tr[data-k="${k}"]`);
  if (row) { row.classList.add('on'); if (from !== 'table') row.scrollIntoView({ block: 'nearest' }); }
  const mark = paint.querySelector(`[data-k="${k}"]`);
  if (mark && from !== 'editor') mark.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  city?.focus(k);
}

for (const body of ['#tokBody', '#errBody']) {
  $(body).addEventListener('click', (e) => { const tr = e.target.closest('tr[data-k]'); if (tr) select(+tr.dataset.k, { from: 'table' }); });
}
// a click in the code selects the token under the caret
src.addEventListener('click', () => {
  const p = src.selectionStart;
  const k = result.events.findIndex((ev) => p >= ev.start && p <= ev.end);
  if (k >= 0) select(k, { from: 'editor' });
});

// tabs
const tabs = [...document.querySelectorAll('.tabs button')];
for (const b of tabs) {
  b.addEventListener('click', () => {
    for (const t of tabs) { t.setAttribute('aria-selected', String(t === b)); $(`#${t.getAttribute('aria-controls')}`).hidden = t !== b; }
  });
}

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$('#dlTok').addEventListener('click', () => download('tokens.txt', tokenFile(result.tokens)));
$('#dlErr').addEventListener('click', () => download('errors.txt', errorFile(result.errors)));

// ---------------------------------------------------------------- run
let timer = 0, cityTimer = 0;
function run({ now = false } = {}) {
  clearTimeout(timer);
  const go = () => {
    result = scan(src.value);
    selected = -1;
    paintCode();
    fillTables();
    clearTimeout(cityTimer);
    cityTimer = setTimeout(() => city?.build(result, src.value), now ? 0 : 350);
  };
  if (now) go(); else timer = setTimeout(go, 90);
}
src.addEventListener('input', () => run());
src.addEventListener('scroll', () => { paint.parentElement.scrollTop = src.scrollTop; });
src.addEventListener('keydown', (e) => {
  if (e.key === 'Tab') { e.preventDefault(); const s = src.selectionStart; src.setRangeText('    ', s, src.selectionEnd, 'end'); run(); }
});
for (const [id, text] of [['#sample', SAMPLE], ['#errors', ERRORS], ['#longest', LONGEST]]) {
  $(id).addEventListener('click', () => { src.value = text; run({ now: true }); });
}

// ---------------------------------------------------------------- the 3D city of tokens
let city = null;
async function start3d() {
  const host = $('#stage');
  try {
    const { createStage } = await import('../compiler-shared/stage.js');
    const tip = $('#tip');
    let blocks = null, events = [], hoverK = -1;
    const stage = await createStage(host, {
      pickables: () => (blocks ? [blocks] : []),
      onHover(hit) {
        const k = hit ? hit.instanceId : -1;
        if (k === hoverK) { if (k >= 0) place(k); return; }
        hoverK = k;
        if (k < 0 || !events[k]) { tip.hidden = true; return; }
        const ev = events[k];
        tip.style.setProperty('--c', COLOR[ev.error ? 'ERROR' : ev.type]);
        tip.innerHTML = `<b>${esc(ev.lexeme)}</b><span>${ev.error ? `Error: ${esc(ev.msg)}` : ev.type} · line ${ev.line}</span>`;
        tip.hidden = false;
        place(k);
      },
      onClick(hit) { if (hit.instanceId >= 0) select(hit.instanceId); },
    });
    const { THREE } = stage;
    const at = [];
    function place(k) { if (!at[k]) return; const p = stage.project(at[k]); tip.style.left = `${p.x}px`; tip.style.top = `${p.y}px`; }
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.32, metalness: 0.25 });
    // blocks glow in their own colour, so the bloom picks them out
    mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_INSTANCING_COLOR\n totalEmissiveRadiance += vColor.rgb * 0.38;\n#endif'); };
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0x0d1118, roughness: 0.9, metalness: 0 }));
    ground.rotation.x = -Math.PI / 2;
    stage.scene.add(ground);
    let streets = null, slabs = null, pulse = [];
    const CW = 0.3, LH = 0.7;
    city = {
      build(res, text) {
        if (blocks) { stage.scene.remove(blocks); blocks.geometry.dispose(); }
        if (streets) { stage.scene.remove(streets); streets.geometry.dispose(); }
        if (slabs) { stage.scene.remove(slabs); slabs.geometry.dispose(); }
        events = res.events;
        const starts = lineStarts(text);
        const n = Math.max(1, events.length);
        blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, n);
        const m = new THREE.Matrix4(), c = new THREE.Color(), q = new THREE.Quaternion();
        pulse = [];
        let maxCol = 10;
        events.forEach((ev, k) => {
          const col = ev.start - starts[ev.line - 1];
          const len = Math.max(1, ev.lexeme.length);
          maxCol = Math.max(maxCol, col + len);
          const h = 0.3 + Math.log2(1 + len) * 0.4 + (ev.error ? 0.8 : 0);
          const p = new THREE.Vector3((col + len / 2) * CW, h / 2, (ev.line - 1) * LH);
          at[k] = new THREE.Vector3(p.x, h + 0.15, p.z);
          m.compose(p, q, new THREE.Vector3(len * CW * 0.92, h, LH * 0.62));
          blocks.setMatrixAt(k, m);
          blocks.setColorAt(k, c.set(COLOR[ev.error ? 'ERROR' : ev.type] || '#ffffff'));
          if (ev.error) pulse.push(k);
        });
        blocks.count = events.length;
        if (blocks.instanceColor) blocks.instanceColor.needsUpdate = true;
        stage.scene.add(blocks);
        // comments lie flat where they are written, so the shape of the program shows
        const cm = [];
        const re = /\/\/[^\n]*/g; let mm;
        while ((mm = re.exec(text))) { const line = text.slice(0, mm.index).split('\n').length; cm.push({ line, col: mm.index - starts[line - 1], len: mm[0].length }); }
        slabs = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: 0x2a3446, roughness: 0.8 }), Math.max(1, cm.length));
        cm.forEach((s, k) => { m.compose(new THREE.Vector3((s.col + s.len / 2) * CW, 0.03, (s.line - 1) * LH), q, new THREE.Vector3(s.len * CW * 0.96, 0.06, LH * 0.5)); slabs.setMatrixAt(k, m); });
        slabs.count = cm.length;
        stage.scene.add(slabs);
        const lines = text.split('\n').length;
        // a faint street under every line
        const pts = [];
        for (let l = 0; l < lines; l++) pts.push(0, 0.005, l * LH + LH * 0.36, maxCol * CW, 0.005, l * LH + LH * 0.36);
        streets = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)), new THREE.LineBasicMaterial({ color: 0x1f2a3a }));
        stage.scene.add(streets);
        ground.scale.set(maxCol * CW + 8, 1, lines * LH + 8);
        ground.position.set((maxCol * CW) / 2, 0, (lines * LH) / 2);
        const box = new THREE.Box3(new THREE.Vector3(0, 0, 0), new THREE.Vector3(maxCol * CW, 3, lines * LH));
        // seen from the side, so the program's length runs across the wide stage
        if (!city.framed) { stage.fit(box, { tilt: 0.68, turn: 1.22, pad: 0.56 }); city.framed = true; }
        stage.mark();
        renderLegend();
      },
      focus(k) {
        if (!at[k]) return;
        stage.controls.target.lerp(at[k], 0.5);
        stage.controls.update();
        stage.mark();
      },
    };
    // errors glow brighter and dimmer, so they are the first thing the eye finds
    const red = new THREE.Color(COLOR.ERROR), glow = new THREE.Color();
    stage.onFrame = (t) => {
      if (!blocks || !pulse.length || matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
      glow.copy(red).multiplyScalar(1.15 + Math.sin(t * 3.2) * 0.45);
      for (const k of pulse) blocks.setColorAt(k, glow);
      blocks.instanceColor.needsUpdate = true;
      return true;
    };
    city.build(result, src.value);
  } catch (err) {
    console.warn('3D view unavailable:', err);
    document.documentElement.classList.add('no3d');
  }
}
function renderLegend() {
  $('#legend').innerHTML = LEGEND.map(([k, label]) => `<span style="--c:${COLOR[k]}"><i></i>${label}</span>`).join('');
}

src.value = SAMPLE;
rulesTable();
run({ now: true });
start3d();
