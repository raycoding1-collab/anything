// Outlines, as closed polygons. Every shape is centred and scaled to area 1.
import { polygonArea } from './drum.js';

// Centroid and scale that take an outline to its normalised frame.
export function frame(P) {
  const a = polygonArea(P);
  let cx = 0, cy = 0;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const f = P[j][0] * P[i][1] - P[i][0] * P[j][1];
    cx += (P[j][0] + P[i][0]) * f; cy += (P[j][1] + P[i][1]) * f;
  }
  cx /= 6 * a; cy /= 6 * a;
  const s = 1 / Math.sqrt(Math.abs(a));
  return ([x, y]) => [(x - cx) * s, (y - cy) * s];
}
export const normalise = P => P.map(frame(P));

// Same outline, `n` points evenly spaced along the rim.
export function resample(P, n = 160) {
  const at = [0];
  for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; at.push(at[i] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const L = at[P.length], out = [];
  for (let k = 0, i = 0; k < n; k++) {
    const s = (k / n) * L;
    while (at[i + 1] < s) i++;
    const a = P[i], b = P[(i + 1) % P.length], t = (s - at[i]) / (at[i + 1] - at[i] || 1);
    out.push([a[0] + t * (b[0] - a[0]), a[1] + t * (b[1] - a[1])]);
  }
  return out;
}

export const polar = (r, n = 160) => normalise(Array.from({ length: n }, (_, i) => {
  const t = (i / n) * 2 * Math.PI, q = r(t);
  return [q * Math.cos(t), q * Math.sin(t)];
}));

// r(θ) = 1 + Σ aₖcos kθ + bₖsin kθ, coefficients [a₁, b₁, a₂, b₂, …] from k = 2.
export const fourier = (c, n = 160) => polar(t => {
  let r = 1;
  for (let k = 0; k < c.length / 2; k++) r += c[2 * k] * Math.cos((k + 2) * t) + c[2 * k + 1] * Math.sin((k + 2) * t);
  return Math.max(r, 0.12);
}, n);

export const circle = () => polar(() => 1);
export const rectangle = (w, h) => normalise([[0, 0], [w, 0], [w, h], [0, h]]);
export const triangle = () => normalise([[0, 0], [1, 0], [0.5, Math.sqrt(3) / 2]]);
export const star = () => normalise(Array.from({ length: 10 }, (_, i) => {
  const t = (i / 10) * 2 * Math.PI + Math.PI / 2, r = i & 1 ? 0.5 : 1;
  return [r * Math.cos(t), r * Math.sin(t)];
}));
// Gordon, Webb & Wolpert (1992): two different drums with identical spectra.
export const twinA = () => normalise([[0, 0], [0, 1], [2, 3], [2, 2], [3, 2], [2, 1], [1, 1], [1, 0]]);
export const twinB = () => normalise([[1, 0], [0, 1], [0, 2], [2, 2], [2, 3], [3, 2], [2, 1], [1, 1]]);

// Found by research/evolve.js (see research/evolved.json).
export const evolved = () => fourier([0.13608, -0.07289, 0.20911, -0.155, 0.00185, 0.00352, -0.01791, 0.0412, -0.02106, 0.06931, 0.01152, 0.06625]);
export const evolvedRectangle = () => rectangle(1.18331, 1);

export const PRESETS = [
  { id: 'evolved', name: 'Evolved', make: evolved, strike: [-0.24036, -0.38363] },
  { id: 'round', name: 'Round', make: circle, strike: [0.2, 0.12] },
  { id: 'rectangle', name: 'Rectangle', make: evolvedRectangle, strike: [0.19639, -0.21439] },
  { id: 'triangle', name: 'Triangle', make: triangle, strike: [0.17, 0.12] },
  { id: 'star', name: 'Star', make: star, strike: [0.17, 0.12] },
  { id: 'twin-a', name: 'Twin A', make: twinA, strike: [0.05, -0.1] },
  { id: 'twin-b', name: 'Twin B', make: twinB, strike: [0.05, -0.1] },
];
