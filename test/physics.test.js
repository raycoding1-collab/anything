import test from 'node:test';
import assert from 'node:assert/strict';
import { solveDrum, polygonArea } from '../src/drum.js';
import * as S from '../src/shapes.js';

const worst = (got, want) => Math.max(...want.map((w, i) => Math.abs(got[i] / w - 1)));
const freq = d => d.lambda.map(Math.sqrt);

test('circle matches the Bessel-function zeros, repeated modes included', () => {
  const z = [2.404826, 3.831706, 3.831706, 5.135622, 5.135622, 5.520078, 6.380162, 6.380162, 7.015587, 7.015587, 7.588342, 7.588342];
  const R = 1 / Math.sqrt(Math.PI), e = worst(freq(solveDrum(S.circle())), z.map(v => v / R));
  console.log('  circle error', e); assert.ok(e < 0.004);
});
test('rectangle matches the exact formula', () => {
  const w = Math.sqrt(1.5), h = 1 / w, all = [];
  for (let a = 1; a < 9; a++) for (let b = 1; b < 9; b++) all.push(Math.PI * Math.hypot(a / w, b / h));
  const e = worst(freq(solveDrum(S.rectangle(1.5, 1))), all.sort((a, b) => a - b).slice(0, 16));
  console.log('  rectangle error', e); assert.ok(e < 0.004);
});
test('equilateral triangle matches Lamé', () => {
  const side = Math.sqrt(4 / Math.sqrt(3)), all = [];
  for (let m = 1; m < 9; m++) for (let n = 1; n < 9; n++) all.push((4 * Math.PI / (3 * side)) * Math.sqrt(m * m + n * n + m * n));
  const e = worst(freq(solveDrum(S.triangle())), all.sort((a, b) => a - b).slice(0, 16));
  console.log('  triangle error', e); assert.ok(e < 0.004);
});
test('the isospectral twins cannot be told apart, and match published values', () => {
  const a = freq(solveDrum(S.twinA())), b = freq(solveDrum(S.twinB()));
  // Driscoll (1997) / Betcke & Trefethen (2005), first eigenvalues, as ratios.
  const pub = [2.53794399980, 3.65550971352, 5.17555935622, 6.53755744376, 7.24807786256].map(v => Math.sqrt(v / 2.53794399980));
  const e = worst(a, b), f = worst(a.map(v => v / a[0]), pub);
  console.log('  twin mismatch', e, 'vs published', f); assert.ok(e < 0.006 && f < 0.006);
});
test('refining the mesh converges', () => {
  const R = 1 / Math.sqrt(Math.PI), err = n => Math.abs(freq(solveDrum(S.circle(), { nodes: n }))[8] * R / 7.015587 - 1);
  assert.ok(err(4000) < err(400));
});
test('a drum’s ratios do not depend on its size or orientation', () => {
  const P = S.fourier([.2, .1, .05, .12]), t = 0.7, Q = P.map(([x, y]) => [3 * (x * Math.cos(t) - y * Math.sin(t)), 3 * (x * Math.sin(t) + y * Math.cos(t))]);
  assert.ok(Math.abs(Math.abs(polygonArea(Q)) - 9) < 1e-9);
  assert.ok(worst(freq(solveDrum(P)), freq(solveDrum(Q)).map(f => f * 3)) < 0.003);
});
