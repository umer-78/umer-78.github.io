import { load, fail, kpis, table, xy, num } from './kit.js';
import { wardClusters, silhouette, daviesBouldin, calinskiHarabasz, clusterSummary } from './cluster.js';

const $ = (s) => document.querySelector(s);
const COLORS = ['#0d9488', '#6366f1', '#f59e0b', '#ef4444', '#8b5cf6', '#10b981', '#ec4899', '#0ea5e9'];
const FEATS = [['income', 'Annual income'], ['spending', 'Spending score'], ['age', 'Age'], ['freq', 'Purchase frequency']];
const label = (k) => FEATS.find((f) => f[0] === k)[1];
const money = (v) => '$' + Math.round(v).toLocaleString('en-US');
const whole = (v) => String(Math.round(v));
const FMT = { income: money, spending: whole, age: whole, freq: whole };

try {
  const data = await load('data.json');
  const rows = data.rows, pts = data.scaled;
  const byK = wardClusters(pts, 8);
  const metricsByK = {};
  for (let k = 2; k <= 8; k++) { const lab = byK[k]; metricsByK[k] = { sil: silhouette(pts, lab, k), db: daviesBouldin(pts, lab, k), ch: calinskiHarabasz(pts, lab, k) }; }

  const fillSel = (sel, val) => { $(sel).innerHTML = FEATS.map(([k, l]) => `<option value="${k}"${k === val ? ' selected' : ''}>${l}</option>`).join(''); };
  fillSel('#xSel', 'income'); fillSel('#ySel', 'spending');

  function draw() {
    const k = Number($('#kSel').value); $('#kVal').textContent = k;
    const lab = byK[k], m = metricsByK[k];
    kpis($('#kpis'), [
      { label: 'Segments', value: String(k), note: 'cut from the Ward tree' },
      { label: 'Silhouette', value: num(m.sil, 3), note: 'higher is better (−1…1)' },
      { label: 'Davies–Bouldin', value: num(m.db, 3), note: 'lower is better' },
      { label: 'Calinski–Harabasz', value: num(m.ch, 1), note: 'higher is better' },
    ]);
    const xk = $('#xSel').value, yk = $('#ySel').value;
    const series = [];
    for (let c = 0; c < k; c++) {
      const points = [];
      rows.forEach((r, i) => { if (lab[i] === c) points.push({ x: r[xk], y: r[yk] }); });
      series.push({ name: 'Segment ' + (c + 1), color: COLORS[c % COLORS.length], points, line: false, dots: true, r: 4 });
    }
    xy($('#scatter'), { height: 360, label: 'Customers coloured by segment', x: { label: label(xk), fmt: FMT[xk] }, y: { label: label(yk), fmt: FMT[yk] }, series });
    $('#legend').innerHTML = series.map((s, c) => `<span style="margin-right:14px;font-size:13px;white-space:nowrap"><span class="legend-dot" style="background:${s.color}"></span>Segment ${c + 1} <b>(${s.points.length})</b></span>`).join('');

    const sum = clusterSummary(rows, lab, k, data.features).filter((r) => r.size > 0);
    table($('#summary'), [
      { key: 'cluster', label: 'Segment', fmt: (v) => 'Segment ' + (v + 1) },
      { key: 'size', label: 'Customers', num: true },
      { key: 'age', label: 'Avg age', num: true, fmt: (v) => Math.round(v) },
      { key: 'income', label: 'Avg income', num: true, fmt: money },
      { key: 'spending', label: 'Avg spending', num: true, fmt: (v) => Math.round(v) },
      { key: 'freq', label: 'Avg frequency', num: true, fmt: (v) => Math.round(v) },
    ], sum, { label: 'Segment profiles' });

    const krows = [];
    for (let kk = 2; kk <= 8; kk++) { const mm = metricsByK[kk]; krows.push({ k: kk, sil: mm.sil, db: mm.db, ch: mm.ch }); }
    table($('#kTable'), [
      { key: 'k', label: 'k', num: true },
      { key: 'sil', label: 'Silhouette', num: true, fmt: (v) => num(v, 3) },
      { key: 'db', label: 'Davies–Bouldin', num: true, fmt: (v) => num(v, 3) },
      { key: 'ch', label: 'Calinski–Harabasz', num: true, fmt: (v) => num(v, 1) },
    ], krows, { hl: (r) => r.k === k, label: 'Scores by number of segments' });
  }

  $('#kSel').addEventListener('input', draw);
  $('#xSel').addEventListener('change', draw);
  $('#ySel').addEventListener('change', draw);
  draw();
} catch (e) { fail(e); }
