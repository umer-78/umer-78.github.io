import { scan, parse, tokenFile, parseTreeFile, errorsFile } from './cparse.js';
import { SAMPLE, ERRORS, PRECEDENCE } from './samples.js';

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
// colour = kind of rule (and, for the leaves, kind of token): the same in the code, the lists and the 3D tree
const TOK = { KEYWORD: '#FF79C6', IDENTIFIER: '#6CD4FF', NUMBER: '#FFB86C', OP: '#FF8A65', SEMI: '#A9B4C6', COMMA: '#A9B4C6', LBRACE: '#A9B4C6', RBRACE: '#A9B4C6', LPAREN: '#A9B4C6', RPAREN: '#A9B4C6' };
const KIND = {
  decl: { color: '#6CD4FF', names: ['Function', 'Declaration', 'ArgList', 'Arg', 'Type', 'IdentList'] },
  stmt: { color: '#FF79C6', names: ['Program', 'Stmt', 'StmtList', 'CompoundStmt', 'IfStmt', 'MagarPart', 'ForStmt', 'LoopStmt'] },
  expr: { color: '#FFB86C', names: ['Expr', 'OptExpr', 'Rvalue', "Rvalue'", 'Mag', "Mag'", 'Term', "Term'", 'Factor', 'Compare'] },
};
const kindOf = (name) => Object.keys(KIND).find((k) => KIND[k].names.includes(name)) || 'expr';
const colorOf = (n) => (n.token ? TOK[n.token.type] || '#A6E22E' : KIND[kindOf(n.name)].color);

const src = $('#src'), paint = $('#paint'), gutter = $('#gutter');
let res = { tokens: [], errors: [], p: { productions: [], errors: [], messages: [], skipped: [], tree: { name: 'Program', children: [] } } };
let mark = null; // [start, end] of source to light up

// ---------------------------------------------------------------- the editor
function lineStarts(text) { const s = [0]; for (let i = 0; i < text.length; i++) if (text[i] === '\n') s.push(i + 1); return s; }
function paintCode() {
  const text = src.value;
  const items = [...res.tokens.map((t) => ({ ...t, cls: `t-${t.type}` })), ...res.errors.map((e) => ({ ...e, cls: 't-ERR' }))].sort((a, b) => a.start - b.start);
  let html = '', at = 0;
  const gap = (a, b) => { html += esc(text.slice(a, b)).replace(/\/\/[^\n]*/g, (c) => `<span class="t-cmt">${c}</span>`); };
  for (const it of items) {
    gap(at, it.start);
    const lit = mark && it.start >= mark[0] && it.end <= mark[1];
    html += `<span class="${it.cls}${lit ? ' hl' : ''}">${esc(text.slice(it.start, it.end))}</span>`;
    at = it.end;
  }
  gap(at, text.length);
  paint.innerHTML = html + '\n';
  const bad = new Set([...res.errors.map((e) => e.line), ...res.p.errors.map((e) => e.line)]);
  gutter.innerHTML = Array.from({ length: text.split('\n').length }, (_, i) => (bad.has(i + 1) ? `<span class="bad">${i + 1}</span>` : String(i + 1))).join('\n');
}

// ---------------------------------------------------------------- the tree, tidied for reading
// The parse functions nest the way the grammar does once left recursion is
// removed (Term' inside Term inside Mag…). For reading, a primed rule's pieces
// are laid out beside its parent's, IdentList's chain is laid flat, and rules
// that matched nothing (an empty MagarPart, OptExpr or StmtList) are left out.
function tidy(n) {
  if (n.token) return { ...n };
  let kids = [];
  for (const c of n.children) {
    const t = tidy(c);
    if (!t) continue;
    const flat = c.name === `${n.name}'` || (c.name === n.name && (n.name.endsWith("'") || n.name === 'IdentList'));
    if (!t.token && flat) kids.push(...t.children);
    else kids.push(t);
  }
  if (!kids.length) return null;
  return { name: n.name.replace(/'$/, ''), rule: n.rule, children: kids };
}
// a chain of rules with one child each (Expr › Rvalue › Mag › Term › Factor) is drawn as one node
function squash(n) {
  if (n.token) return n;
  const chain = [n];
  let cur = n;
  while (!cur.token && cur.children.length === 1 && !cur.children[0].token) { cur = cur.children[0]; chain.push(cur); }
  return { name: chain.map((c) => c.name).join(' › '), rules: chain.map((c) => c.rule).filter(Boolean), head: n.name, children: cur.children.map(squash) };
}
function span(n) {
  if (n.token) return [n.token.start, n.token.end, n.token.line, n.token.line];
  let s = Infinity, e = -Infinity, l0 = Infinity, l1 = -Infinity;
  for (const c of n.children) { const [a, b, x, y] = span(c); s = Math.min(s, a); e = Math.max(e, b); l0 = Math.min(l0, x); l1 = Math.max(l1, y); }
  return [s, e, l0, l1];
}

function treeHTML(n, depth = 0) {
  if (n.token) return `<li><span class="t-${n.token.type}">${esc(n.token.lexeme)}</span> <span class="dim">line ${n.token.line}</span></li>`;
  const open = depth < 2 ? ' open' : '';
  return `<li><details${open}><summary><b style="color:${KIND[kindOf(n.name)].color}">${esc(n.name)}</b>${n.rule ? ` <span class="dim">${esc(n.rule)}</span>` : ''}</summary><ul>${n.children.map((c) => treeHTML(c, depth + 1)).join('')}</ul></details></li>`;
}

// ---------------------------------------------------------------- the outputs
function fill() {
  const p = res.p;
  $('#nTok').textContent = res.tokens.length;
  $('#nProd').textContent = p.productions.length;
  $('#nErr').textContent = p.errors.length + res.errors.length;
  $('#nErr').parentElement.classList.toggle('err', p.errors.length + res.errors.length > 0);
  $('#tabProd .n').textContent = p.productions.length;
  $('#tabErr .n').textContent = p.errors.length + res.errors.length;
  $('#tabTok .n').textContent = res.tokens.length;
  $('#prodList').innerHTML = p.productions.map((x) => { const [l, r] = x.split(' -> '); return `<li><b style="color:${KIND[kindOf(l)].color}">${esc(l)}</b> → ${esc(r)}</li>`; }).join('') || '<li class="empty">No tokens to parse yet.</li>';
  const tidyRoot = tidy(p.tree);
  $('#treeView').innerHTML = tidyRoot ? `<ul class="tree">${tidyRoot.children.map((c) => treeHTML(c)).join('')}</ul>` : '<p class="empty">The tree appears once there is a program.</p>';
  $('#tokBody').innerHTML = res.tokens.map((t) => `<tr data-s="${t.start}" data-e="${t.end}"><td class="ln">${t.line}</td><td class="t-${t.type}">${t.type}</td><td>${esc(t.lexeme)}</td></tr>`).join('') || '<tr><td colspan="3" class="empty">No tokens yet.</td></tr>';
  const errs = [...res.errors.map((e) => ({ line: e.line, what: `Unknown symbol "${e.lexeme}"`, by: 'scanner', s: e.start, e: e.end })),
    ...p.errors.map((e) => { const t = res.tokens[e.at]; return { line: e.line, what: `Expected ${e.expected}, found "${e.found}"`, by: 'parser', s: t?.start ?? 0, e: t?.end ?? 0 }; }),
    ...p.skipped.map((t) => ({ line: t.line, what: `Skipped "${t.lexeme}": no rule starts with it`, by: 'recovery', s: t.start, e: t.end }))];
  errs.sort((a, b) => a.s - b.s);
  $('#errBody').innerHTML = errs.length
    ? errs.map((x) => `<tr data-s="${x.s}" data-e="${x.e}"><td class="ln">${x.line}</td><td class="${x.by === 'recovery' ? '' : 't-ERR'}">${esc(x.what)}</td><td class="dim">${x.by}</td></tr>`).join('')
    : '<tr><td colspan="3" class="ok-line">Parsed with no syntax errors.</td></tr>';
  $('#verdict').textContent = p.errors.length || res.errors.length ? `Parsed with ${p.errors.length + res.errors.length} error${p.errors.length + res.errors.length === 1 ? '' : 's'}; recovery kept it going.` : 'Parsed with no syntax errors.';
  $('#verdict').className = p.errors.length || res.errors.length ? 'verdict bad' : 'verdict good';
}

function light(s, e, { scroll = true } = {}) {
  mark = s < e ? [s, e] : null;
  paintCode();
  if (scroll && mark) paint.querySelector('.hl')?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
}
for (const body of ['#tokBody', '#errBody']) {
  $(body).addEventListener('click', (ev) => { const tr = ev.target.closest('tr[data-s]'); if (tr) light(+tr.dataset.s, +tr.dataset.e); });
}

const tabs = [...document.querySelectorAll('.tabs button')];
for (const b of tabs) b.addEventListener('click', () => { for (const t of tabs) { t.setAttribute('aria-selected', String(t === b)); $(`#${t.getAttribute('aria-controls')}`).hidden = t !== b; } });

function download(name, text) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([text], { type: 'text/plain' }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
$('#dlTok').addEventListener('click', () => download('tokens.txt', tokenFile(res.tokens)));
$('#dlTree').addEventListener('click', () => download('parsetree.txt', parseTreeFile(res.p.productions, res.p.errors.length)));
$('#dlErr').addEventListener('click', () => download('errors.txt', errorsFile(res.errors, res.p.messages)));

// ---------------------------------------------------------------- run
let timer = 0, treeTimer = 0;
function run({ now = false } = {}) {
  clearTimeout(timer);
  const go = () => {
    const s = scan(src.value);
    res = { tokens: s.tokens, errors: s.errors, p: parse(s.tokens) };
    mark = null;
    paintCode();
    fill();
    clearTimeout(treeTimer);
    treeTimer = setTimeout(() => world?.build(res.p.tree), now ? 0 : 400);
  };
  if (now) go(); else timer = setTimeout(go, 110);
}
src.addEventListener('input', () => run());
src.addEventListener('scroll', () => { paint.parentElement.scrollTop = src.scrollTop; });
src.addEventListener('keydown', (e) => { if (e.key === 'Tab') { e.preventDefault(); src.setRangeText('    ', src.selectionStart, src.selectionEnd, 'end'); run(); } });
for (const [id, text] of [['#sample', SAMPLE], ['#errors', ERRORS], ['#precedence', PRECEDENCE]]) $(id).addEventListener('click', () => { src.value = text; run({ now: true }); });

// ---------------------------------------------------------------- the 3D parse tree
let world = null;
async function start3d() {
  const host = $('#stage');
  try {
    const { createStage } = await import('../compiler-shared/stage.js');
    const tip = $('#tip');
    let nodes = [], balls = null, hoverK = -1;
    const stage = await createStage(host, {
      pickables: () => (balls ? [balls] : []),
      onHover(hit) {
        const k = hit ? hit.instanceId : -1;
        if (k === hoverK) { if (k >= 0) place(k); return; }
        hoverK = k;
        if (k < 0 || !nodes[k]) { tip.hidden = true; light(0, 0, { scroll: false }); return; }
        const n = nodes[k].n;
        const [s, e, l0, l1] = span(n);
        tip.style.setProperty('--c', colorOf(n));
        tip.innerHTML = n.token
          ? `<b>${esc(n.token.lexeme)}</b><span>${n.token.type} · line ${n.token.line}</span>`
          : `<b>${esc(n.name)}</b><span>${(n.rules || []).map(esc).join('<br>') || 'Program'}</span><br><span>lines ${l0 === l1 ? l0 : `${l0}–${l1}`}</span>`;
        tip.hidden = false;
        place(k);
        light(s, e, { scroll: false });
      },
      onClick(hit) { const n = nodes[hit.instanceId]?.n; if (n) { const [s, e] = span(n); light(s, e); } },
    });
    const { THREE } = stage;
    function place(k) { const p = stage.project(nodes[k].p.clone().add(new THREE.Vector3(0, 0.5, 0))); tip.style.left = `${p.x}px`; tip.style.top = `${p.y}px`; }
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0.3 });
    mat.onBeforeCompile = (sh) => { sh.fragmentShader = sh.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n#ifdef USE_INSTANCING_COLOR\n totalEmissiveRadiance += vColor.rgb * 0.45;\n#endif'); };
    let edges = null, labels = [];
    const group = new THREE.Group();
    stage.scene.add(group);
    world = {
      build(rawTree) {
        group.clear();
        labels.forEach((l) => l.material.map.dispose());
        labels = [];
        const t = tidy(rawTree);
        if (!t) { nodes = []; balls = null; stage.mark(); return; }
        const root = squash(t);
        // a radial tree: the program at the top, each level a ring further out and lower,
        // every subtree given an arc in proportion to the tokens under it
        const leaves = (n) => (n.token ? 1 : (n.leaves ??= n.children.reduce((s, c) => s + leaves(c), 0)));
        leaves(root);
        let maxD = 0;
        const laid = [];
        const R = 2.1, H = 1.25;
        (function lay(n, d, a0, a1, parent) {
          maxD = Math.max(maxD, d);
          const a = (a0 + a1) / 2;
          laid.push({ n, d, a, parent });
          const me = laid.length - 1;
          let at = a0;
          for (const c of n.children || []) { const w = ((a1 - a0) * leaves(c)) / leaves(n); lay(c, d + 1, at, at + w, me); at += w; }
        })(root, 0, 0, Math.PI * 2, -1);
        nodes = laid.map(({ n, d, a }) => ({ n, p: new THREE.Vector3(Math.cos(a) * d * R, (maxD - d) * H, Math.sin(a) * d * R) }));
        balls = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 22, 16), mat, nodes.length);
        const m = new THREE.Matrix4(), q = new THREE.Quaternion(), c = new THREE.Color();
        nodes.forEach(({ n, p }, k) => {
          const s = n.token ? 0.17 : k === 0 ? 0.5 : 0.25 + Math.min(0.25, leaves(n) * 0.004);
          balls.setMatrixAt(k, m.compose(p, q, new THREE.Vector3(s, s, s)));
          balls.setColorAt(k, c.set(colorOf(n)));
        });
        group.add(balls);
        // edges: a gentle curve from each node down to its children, in the parent's colour
        const pos = [], col = [];
        laid.forEach((l, k) => {
          if (l.parent < 0) return;
          const a = nodes[l.parent].p, b = nodes[k].p;
          const mid = new THREE.Vector3((a.x + b.x) / 2, a.y - (a.y - b.y) * 0.15, (a.z + b.z) / 2);
          const curve = new THREE.QuadraticBezierCurve3(a, mid, b);
          const pts = curve.getPoints(10);
          c.set(colorOf(nodes[l.parent].n));
          for (let i = 0; i < pts.length - 1; i++) { pos.push(...pts[i].toArray(), ...pts[i + 1].toArray()); col.push(c.r, c.g, c.b, c.r, c.g, c.b); }
        });
        const eg = new THREE.BufferGeometry();
        eg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
        eg.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
        edges = new THREE.LineSegments(eg, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.55 }));
        group.add(edges);
        // names on the upper levels
        nodes.forEach(({ n, p }, k) => {
          if (n.token || laid[k].d > 1) return;
          const label = sprite(THREE, n.head || n.name, colorOf(n));
          label.position.copy(p).add(new THREE.Vector3(0, 0.75, 0));
          group.add(label);
          labels.push(label);
        });
        const box = new THREE.Box3().setFromObject(balls);
        if (!world.framed) { stage.fit(box, { tilt: 0.78, turn: 0.4, pad: 0.6 }); world.framed = true; }
        stage.mark();
      },
    };
    world.build(res.p.tree);
  } catch (err) {
    console.warn('3D view unavailable:', err);
    document.documentElement.classList.add('no3d');
  }
}
function sprite(THREE, text, color) {
  const cv = document.createElement('canvas');
  const g = cv.getContext('2d');
  const fs = 44;
  g.font = `600 ${fs}px 'Plex Mono', monospace`;
  const w = Math.ceil(g.measureText(text).width) + 36;
  cv.width = w; cv.height = fs + 26;
  g.font = `600 ${fs}px 'Plex Mono', monospace`;
  g.fillStyle = 'rgba(12, 15, 21, 0.86)';
  g.beginPath(); g.roundRect(0, 0, w, cv.height, 14); g.fill();
  g.fillStyle = color; g.textBaseline = 'middle'; g.fillText(text, 18, cv.height / 2 + 2);
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 8;
  const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, depthWrite: false, transparent: true }));
  const hgt = 0.95;
  sp.scale.set((hgt * w) / cv.height, hgt, 1);
  return sp;
}
function legend() {
  $('#legend').innerHTML = [['decl', 'declarations'], ['stmt', 'statements'], ['expr', 'expressions']].map(([k, l]) => `<span style="--c:${KIND[k].color}"><i></i>${l}</span>`).join('') +
    [['IDENTIFIER', 'names'], ['NUMBER', 'numbers'], ['OP', 'operators']].map(([k, l]) => `<span style="--c:${TOK[k]}"><i></i>${l}</span>`).join('');
}

src.value = SAMPLE;
legend();
run({ now: true });
start3d();
