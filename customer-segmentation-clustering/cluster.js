/* Agglomerative (Ward) clustering and cluster-quality metrics, in plain JS.
 * The same job as the notebook: scipy's ward linkage + fcluster, and scikit-learn's
 * silhouette, Davies-Bouldin and Calinski-Harabasz scores — run live in the browser on the
 * standardised features, with no server. The data is the notebook's exact seeded sample.
 */
export function sqdist(a, b) { let s = 0; for (let i = 0; i < a.length; i++) { const d = a[i] - b[i]; s += d * d; } return s; }

// Ward agglomeration over points (centroid form of Ward's distance). Returns labelsByK: {k: labels[]}.
export function wardClusters(points, maxK = 8) {
  const dim = points[0].length;
  let clusters = points.map((p, i) => ({ members: [i], centroid: p.slice(), size: 1 }));
  const wardDist = (A, B) => (A.size * B.size / (A.size + B.size)) * sqdist(A.centroid, B.centroid);
  const labelsByK = {};
  const snapshot = () => {
    const labels = new Array(points.length);
    clusters.forEach((c, idx) => c.members.forEach((m) => { labels[m] = idx; }));
    return labels;
  };
  if (clusters.length <= maxK) labelsByK[clusters.length] = snapshot();
  while (clusters.length > 1) {
    let bi = 0, bj = 1, best = Infinity;
    for (let i = 0; i < clusters.length; i++)
      for (let j = i + 1; j < clusters.length; j++) {
        const d = wardDist(clusters[i], clusters[j]);
        if (d < best) { best = d; bi = i; bj = j; }
      }
    const A = clusters[bi], B = clusters[bj];
    const size = A.size + B.size;
    const centroid = new Array(dim);
    for (let d = 0; d < dim; d++) centroid[d] = (A.centroid[d] * A.size + B.centroid[d] * B.size) / size;
    const merged = { members: A.members.concat(B.members), centroid, size };
    clusters = clusters.filter((_, idx) => idx !== bi && idx !== bj);
    clusters.push(merged);
    if (clusters.length <= maxK && clusters.length >= 2) labelsByK[clusters.length] = snapshot();
  }
  return labelsByK;
}

const centroidsOf = (points, labels, k) => {
  const sum = Array.from({ length: k }, () => new Array(points[0].length).fill(0));
  const cnt = new Array(k).fill(0);
  points.forEach((p, i) => { const c = labels[i]; cnt[c]++; p.forEach((v, d) => { sum[c][d] += v; }); });
  return sum.map((s, c) => s.map((v) => (cnt[c] ? v / cnt[c] : 0)));
};

// scikit-learn silhouette_score (mean over samples)
export function silhouette(points, labels, k) {
  const byC = Array.from({ length: k }, () => []);
  labels.forEach((c, i) => byC[c].push(i));
  let total = 0, n = points.length;
  for (let i = 0; i < n; i++) {
    const ci = labels[i];
    if (byC[ci].length <= 1) { continue; } // s=0 for singletons
    let a = 0; for (const j of byC[ci]) if (j !== i) a += Math.sqrt(sqdist(points[i], points[j])); a /= (byC[ci].length - 1);
    let b = Infinity;
    for (let c = 0; c < k; c++) { if (c === ci || !byC[c].length) continue; let m = 0; for (const j of byC[c]) m += Math.sqrt(sqdist(points[i], points[j])); m /= byC[c].length; if (m < b) b = m; }
    total += (b - a) / Math.max(a, b);
  }
  return total / n;
}

// Davies-Bouldin index (lower is better)
export function daviesBouldin(points, labels, k) {
  const cen = centroidsOf(points, labels, k);
  const byC = Array.from({ length: k }, () => []);
  labels.forEach((c, i) => byC[c].push(i));
  const s = cen.map((cc, c) => { if (!byC[c].length) return 0; let m = 0; for (const i of byC[c]) m += Math.sqrt(sqdist(points[i], cc)); return m / byC[c].length; });
  let total = 0, used = 0;
  for (let i = 0; i < k; i++) {
    if (!byC[i].length) continue;
    let mx = 0;
    for (let j = 0; j < k; j++) { if (i === j || !byC[j].length) continue; const d = Math.sqrt(sqdist(cen[i], cen[j])); if (d > 0) mx = Math.max(mx, (s[i] + s[j]) / d); }
    total += mx; used++;
  }
  return used ? total / used : 0;
}

// Calinski-Harabasz index (higher is better)
export function calinskiHarabasz(points, labels, k) {
  const n = points.length;
  const overall = new Array(points[0].length).fill(0);
  points.forEach((p) => p.forEach((v, d) => { overall[d] += v; }));
  overall.forEach((_, d) => { overall[d] /= n; });
  const cen = centroidsOf(points, labels, k);
  const byC = Array.from({ length: k }, () => []);
  labels.forEach((c, i) => byC[c].push(i));
  let bgss = 0, wgss = 0;
  for (let c = 0; c < k; c++) { if (!byC[c].length) continue; bgss += byC[c].length * sqdist(cen[c], overall); for (const i of byC[c]) wgss += sqdist(points[i], cen[c]); }
  if (wgss === 0 || k <= 1) return 0;
  return (bgss / (k - 1)) / (wgss / (n - k));
}

export function clusterSummary(rows, labels, k, features) {
  const byC = Array.from({ length: k }, () => []);
  labels.forEach((c, i) => byC[c].push(i));
  const keys = ['age', 'income', 'spending', 'freq'];
  return byC.map((idxs, c) => {
    const m = { cluster: c, size: idxs.length };
    keys.forEach((key) => { m[key] = idxs.length ? idxs.reduce((a, i) => a + rows[i][key], 0) / idxs.length : 0; });
    return m;
  });
}
