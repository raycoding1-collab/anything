// What scales do drums in general lead to? Random outlines, random strikes.
//   node research/survey.js [count] [output]      → research/survey.json
// A dip counts if it is at least CLEAR deep, as a share of the curve's full
// height. Octave shares at other cut-offs are printed as a check on that choice.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { writeFileSync } from 'node:fs';
import { solveDrum, locate } from '../src/drum.js';
import { partials, audible } from '../src/instrument.js';
import { dissonanceCurve, dips, likeness } from '../src/tuning.js';
import { circle, rectangle, fourier } from '../src/shapes.js';

export function rng(seed) { return () => { seed = (seed + 0x6d2b79f5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

const CLEAR = 0.03, CUTS = [0.005, 0.01, 0.03, 0.06];
const families = {
  round: () => circle(),
  rectangle: r => rectangle(1 + 1.5 * r(), 1),
  freeform: r => { const g = 0.04 + 0.3 * r(); return fourier(Array.from({ length: 12 }, (_, i) => (g * 2 * (r() - 0.5)) / Math.sqrt((i >> 1) + 1))); },
};
const pick = (m, r) => { const i = Math.floor(r() * m.n); return [m.xs[i], m.ys[i]]; };

if (isMainThread) {
  const N = +process.argv[2] || 2000, T = 4, out = {};
  await Promise.all(Array.from({ length: T }, (_, id) => new Promise((ok, no) =>
    new Worker(new URL(import.meta.url), { workerData: { id, T, N } }).on('message', m => { for (const k in m) (out[k] ??= []).push(...m[k]); }).on('exit', ok).on('error', no))));
  const near = (d, c, t = 10) => d.some(x => Math.abs(x[0] - c) <= t);
  const summary = {};
  for (const [k, drums] of Object.entries(out)) {
    const cuts = CUTS.map(c => `${c}:${(100 * drums.filter(d => near(d.dips.filter(x => x[1] >= c), 1200)).length / drums.length).toFixed(1)}%`).join(' ');
    for (const d of drums) d.dips = d.dips.filter(x => x[1] >= CLEAR);
    const BIN = 20, hist = Array(100).fill(0);
    for (const d of drums) for (const b of new Set(d.dips.map(x => Math.floor((x[0] + BIN / 2) / BIN)))) if (b < 100) hist[b]++;
    const like = drums.map(d => d.like).sort((a, b) => a - b), n = drums.length;
    summary[k] = { drums: n, binCents: BIN, share: hist.map(h => +(h / n).toFixed(4)),
      octave: +(drums.filter(d => near(d.dips, 1200)).length / n).toFixed(4), fifth: +(drums.filter(d => near(d.dips, 702)).length / n).toFixed(4),
      likeness: { median: +like[n >> 1].toFixed(3), p95: +like[Math.floor(n * 0.95)].toFixed(3), max: +like[n - 1].toFixed(3) } };
    const { share, ...show } = summary[k];
    console.log(k, JSON.stringify(show));
    console.log('  octave share by cut-off', cuts);
    console.log('  top bins', share.map((s, i) => [i * BIN, s]).sort((a, b) => b[1] - a[1]).slice(0, 8).map(([c, s]) => `${c}:${(s * 100).toFixed(0)}%`).join(' '));
  }
  writeFileSync(process.argv[3] ?? new URL('survey.json', import.meta.url), JSON.stringify(summary));
} else {
  const { id, T, N } = workerData, out = {}, r = rng(1000 + id);
  let ring;
  for (const [k, make] of Object.entries(families)) {
    out[k] = [];
    for (let i = 0; i < N / T; i++) {
      const d = k === 'round' ? (ring ??= solveDrum(make(r))) : solveDrum(make(r), { nodes: 700, iterations: 7 });
      const curve = dissonanceCurve(audible(partials(d, locate(d.mesh, ...pick(d.mesh, r)))));
      out[k].push({ like: likeness(curve), dips: dips(curve).map(x => [x.cents, x.depth]) });
    }
  }
  parentPort.postMessage(out);
}
