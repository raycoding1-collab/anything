import test from 'node:test';
import assert from 'node:assert/strict';
import { dissonanceCurve, deriveScale, dips, likeness, STRING } from '../src/tuning.js';
const near = (list, c, tol = 12) => list.some(d => Math.abs(d.cents - c) < tol);

test('string overtones recover the octave, fifth, fourth, sixth and third', () => {
  const curve = dissonanceCurve([1, 2, 3, 4, 5, 6].map(n => [n, 0.88 ** (n - 1)])), s = deriveScale(curve);
  console.log('  period', s.period, 'steps', s.steps.map(d => Math.round(d.cents)));
  assert.ok(Math.abs(s.period.cents - 1200) < 6);
  for (const c of [702, 498, 884, 386, 316]) assert.ok(near(s.steps, c), `${c} missing`);
});
// 3:1 and 7:3 (both pillars of the Bohlen–Pierce scale) tie for the
// deepest dip, to within 2%, and there is no octave at all.
test('odd overtones (a clarinet) find the tritave, and no octave', () => {
  const all = dips(dissonanceCurve([1, 3, 5, 7, 9].map((n, i) => [n, 0.88 ** i])));
  const t = all.find(d => Math.abs(d.cents - 1902) < 6), deepest = Math.max(...all.map(d => d.depth));
  assert.ok(t && t.depth > 0.98 * deepest);
  assert.ok(!near(all, 1200));
});
test('stretched overtones stretch the octave with them', () => {
  const s = deriveScale(dissonanceCurve([1, 2, 3, 4, 5, 6].map(n => [n ** Math.log2(2.1), 0.88 ** (n - 1)])));
  assert.ok(Math.abs(s.period.cents - 1284.5) < 6);
});
test('a pure tone implies no scale', () => assert.equal(dips(dissonanceCurve([[1, 1]])).length, 0));
test('likeness to a string is 1 for a string and falls when it is detuned', () => {
  assert.ok(Math.abs(likeness(dissonanceCurve(STRING)) - 1) < 1e-9);
  assert.ok(likeness(dissonanceCurve(STRING.map(([r, a]) => [r ** 1.08, a]))) < 0.3);
});
