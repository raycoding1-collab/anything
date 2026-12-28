// Which drum would have led to our scale? CMA-ES over outline and strike point,
// maximising likeness to a string. Three freeform searches and one restricted
// to rectangles run side by side; each spends its last stretch on the fine
// mesh so it cannot win by exploiting coarse-mesh error.
//   node research/evolve.js [seconds]      → research/evolved.json
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { solveDrum, locate } from '../src/drum.js';
import { partials, audible } from '../src/instrument.js';
import { dissonanceCurve, deriveScale, likeness } from '../src/tuning.js';
import { fourier, rectangle, circle } from '../src/shapes.js';

const rng = seed => () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// Genes → outline and strike. The last two genes are the strike point.
const decode = (g, kind) => ({
  outline: kind === 'rectangle' ? rectangle(1 + Math.abs(g[0]) * 3, 1) : fourier(g.slice(0, -2)),
  strike: g.slice(-2),
});
const waist = g => { let lo = 9; for (let i = 0; i < 90; i++) { let r = 1; for (let k = 0; k < (g.length - 2) / 2; k++) r += g[2 * k] * Math.cos((k + 2) * i * Math.PI / 45) + g[2 * k + 1] * Math.sin((k + 2) * i * Math.PI / 45); lo = Math.min(lo, r); } return lo; };

function listen({ outline, strike }, opts) {
  const d = solveDrum(outline, opts), at = locate(d.mesh, ...strike);
  if (!at) return null;
  const heard = audible(partials(d, at)), curve = dissonanceCurve(heard);
  return { score: likeness(curve), heard, scale: deriveScale(curve) };
}
function fitness(g, kind, opts) {
  if (kind !== 'rectangle' && waist(g) < 0.3) return -1 + waist(g); // no pinched-off drums
  try { return listen(decode(g, kind), opts)?.score ?? -0.5 - Math.hypot(...g.slice(-2)); } catch { return -1; }
}

if (isMainThread) {
  const seconds = +process.argv[2] || 60, runs = ['freeform', 'freeform', 'freeform', 'rectangle'], found = [];
  await Promise.all(runs.map((kind, id) => new Promise((ok, no) => new Worker(new URL(import.meta.url), { workerData: { kind, id, seconds } }).on('message', m => found.push(m)).on('exit', ok).on('error', no))));
  // Judge the finalists on a much finer mesh than the search ever saw.
  for (const f of found) Object.assign(f, listen(decode(f.genes, f.kind), { nodes: 3000 }));
  found.sort((a, b) => b.score - a.score);
  for (const f of found) console.log(f.kind, 'evals', f.evals, 'search', f.best.toFixed(3), 'fine mesh', f.score.toFixed(3), 'period', f.scale.period?.cents.toFixed(0), 'steps', f.scale.steps.map(s => s.cents.toFixed(0)).join(' '), '\n   partials', f.heard.map(([r, a]) => `${r.toFixed(3)}(${a.toFixed(2)})`).join(' '), '\n   genes', f.genes.map(v => +v.toFixed(4)).join(','));
  writeFileSync(new URL('evolved.json', import.meta.url), JSON.stringify(found, null, 1));
} else {
  const { kind, id, seconds } = workerData, r = rng(50 + id), t0 = performance.now(), spent = () => (performance.now() - t0) / 1000 / seconds;
  const gauss = () => Math.sqrt(-2 * Math.log(1 - r())) * Math.cos(2 * Math.PI * r());
  const n = kind === 'rectangle' ? 3 : 14, lam = 4 + Math.floor(3 * Math.log(n)) + 5, mu = lam >> 1;
  const w = Array.from({ length: mu }, (_, i) => Math.log(mu + 0.5) - Math.log(i + 1)), ws = w.reduce((a, b) => a + b); w.forEach((_, i) => (w[i] /= ws));
  const me = 1 / w.reduce((a, b) => a + b * b, 0), cs = (me + 2) / (n + me + 5), ds = 1 + cs + 2 * Math.max(0, Math.sqrt((me - 1) / (n + 1)) - 1);
  const cc = (4 + me / n) / (n + 4 + 2 * me / n), c1 = 2 / ((n + 1.3) ** 2 + me), cm = Math.min(1 - c1, 2 * (me - 2 + 1 / me) / ((n + 2) ** 2 + me)), chi = Math.sqrt(n) * (1 - 1 / (4 * n) + 1 / (21 * n * n));
  const eye = () => Array.from({ length: n }, (_, i) => Array.from({ length: n }, (_, j) => +(i === j)));
  const start = () => Array.from({ length: n }, (_, i) => i >= n - 2 ? 0.2 * gauss() : 0.08 * gauss());
  // Look around first: begin from the best of a handful of random drums.
  const coarse = { nodes: 450, iterations: 5 }, fine = { nodes: 1100, iterations: 8 };
  let m = null, mf = -9, evals = 0;
  while (spent() < 0.12) { const g = start(), f = fitness(g, kind, coarse); evals++; if (f > mf) { mf = f; m = g; } }
  let C = eye(), ps = Array(n).fill(0), pc = Array(n).fill(0), sig = 0.06, best = { f: -9 }, polishing = false;
  while (spent() < 1) {
    if (!polishing && spent() > 0.65) { polishing = true; if (best.g) m = best.g; best = { f: -9 }; sig = Math.min(sig, 0.02); }
    const A = eye(); // Cholesky factor of C
    for (let i = 0; i < n; i++) for (let j = 0; j <= i; j++) { let s = C[i][j]; for (let k = 0; k < j; k++) s -= A[i][k] * A[j][k]; A[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-14)) : s / A[j][j]; }
    const pop = Array.from({ length: lam }, () => {
      const z = Array.from({ length: n }, gauss), y = A.map((row, i) => row.reduce((s, a, k) => k <= i ? s + a * z[k] : s, 0)), g = m.map((v, i) => v + sig * y[i]);
      evals++; return { z, y, g, f: fitness(g, kind, polishing ? fine : coarse) };
    }).sort((a, b) => b.f - a.f);
    if (pop[0].f > best.f) best = pop[0];
    const yw = m.map((_, i) => w.reduce((s, v, k) => s + v * pop[k].y[i], 0)), zw = m.map((_, i) => w.reduce((s, v, k) => s + v * pop[k].z[i], 0));
    m = m.map((v, i) => v + sig * yw[i]);
    ps = ps.map((v, i) => (1 - cs) * v + Math.sqrt(cs * (2 - cs) * me) * zw[i]);
    const len = Math.hypot(...ps), hs = len < (1.4 + 2 / (n + 1)) * chi * 1.3 ? 1 : 0;
    pc = pc.map((v, i) => (1 - cc) * v + hs * Math.sqrt(cc * (2 - cc) * me) * yw[i]);
    C = C.map((row, i) => row.map((v, j) => (1 - c1 - cm) * v + c1 * pc[i] * pc[j] + cm * w.reduce((s, q, k) => s + q * pop[k].y[i] * pop[k].y[j], 0)));
    sig *= Math.exp((cs / ds) * (len / chi - 1));
  }
  parentPort.postMessage({ kind, evals, best: best.f, genes: best.g });
}
