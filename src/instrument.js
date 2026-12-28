// Ties a drum outline and a strike point to a list of audible partials.
import { solveDrum, locate, sample } from './drum.js';

export const MODES = 16;

// An impulse at a point drives each mode by its height there (a mode struck on
// its nodal line stays silent) and by 1/ω. A soft mallet rolls off the top.
// Upper modes also die sooner, as they do on a real skin.
export function partials(drum, where, softness = 5) {
  const f = drum.lambda.map(l => Math.sqrt(l / drum.lambda[0]));
  const raw = drum.shapes.map((u, i) => (sample(u, where) / f[i]) * Math.exp(-((f[i] / softness) ** 2)));
  const top = Math.max(...raw.map(Math.abs)) || 1;
  return f.map((r, i) => ({ ratio: r, amp: raw[i] / top, decay: 1 / r }));
}

export const audible = ps => ps.filter(p => Math.abs(p.amp) > 0.02).map(p => [p.ratio, Math.abs(p.amp)]);

export { solveDrum, locate };
