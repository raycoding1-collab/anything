import test from 'node:test';
import assert from 'node:assert/strict';
import { synthesise, BASE } from '../src/synth.js';
import { solveDrum, locate } from '../src/drum.js';
import { partials, audible } from '../src/instrument.js';
import { dissonanceCurve, deriveScale, dips, likeness } from '../src/tuning.js';
import { PRESETS, circle } from '../src/shapes.js';

const SR = 44100;
const power = (d, f) => { let a = 0, b = 0; for (let i = 0; i < d.length; i++) { a += d[i] * Math.cos((2 * Math.PI * f * i) / SR); b += d[i] * Math.sin((2 * Math.PI * f * i) / SR); } return Math.hypot(a, b); };
const load = id => { const p = PRESETS.find(q => q.id === id), d = solveDrum(p.make()); return partials(d, locate(d.mesh, ...p.strike)); };

test('the rendered sound peaks at the solved overtones, and never clips', () => {
  const ps = load('evolved'), d = synthesise(ps, SR);
  assert.ok(d.every(v => Number.isFinite(v) && Math.abs(v) <= 1));
  assert.ok(Math.max(...d.slice(0, 5000)) > 0.2);
  for (const r of [1, 1.505, 2.002]) {
    const at = [-12, -6, 0, 6, 12].map(o => power(d, BASE * r + o));
    assert.equal(at.indexOf(Math.max(...at)), 2, `no peak at ${r}`);
  }
});
test('the evolved drum finds third, fourth, fifth, sixth and octave', () => {
  const c = dissonanceCurve(audible(load('evolved')), BASE), s = deriveScale(c), have = [...s.steps, s.period].map(d => d.cents);
  for (const t of [316, 386, 498, 702, 884, 1200]) assert.ok(have.some(h => Math.abs(h - t) < 10), `${t} missing`);
  assert.ok(likeness(c) > 0.88);
});
test('a round drum’s nearest clear dip is about 17 cents short of an octave', () => {
  const d = solveDrum(circle(), { nodes: 3000 }), near = [];
  for (let r = 0.05; r < 0.55; r += 0.05) for (const q of dips(dissonanceCurve(audible(partials(d, locate(d.mesh, r, 0.01)))))) if (q.depth >= 0.03 && Math.abs(q.cents - 1200) < 60) near.push(q.cents);
  console.log('  near-octave dips', near.map(c => c.toFixed(1)).join(' '));
  assert.ok(near.length && near.every(c => Math.abs(c - 1183) < 5));
});
