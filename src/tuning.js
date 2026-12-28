// From overtones to a scale: Sethares' sensory-dissonance model, which fits
// Plomp & Levelt's 1965 listening data. Two sines clash most when about a
// quarter of a critical band apart; the roughness of an interval is that clash
// summed over every pair of partials. Its dips are the intervals that suit the
// timbre, and those become the scale.

export const cents = r => 1200 * Math.log2(r);
export const ratio = c => 2 ** (c / 1200);

export function roughness(partials) {
  let d = 0;
  for (let i = 0; i < partials.length; i++) for (let j = i + 1; j < partials.length; j++) {
    const [f1, a1] = partials[i], [f2, a2] = partials[j];
    const x = (0.24 / (0.0207 * Math.min(f1, f2) + 18.96)) * Math.abs(f2 - f1);
    d += Math.min(a1, a2) * (Math.exp(-3.51 * x) - Math.exp(-5.75 * x));
  }
  return d;
}

export const RANGE = 2000, STEP = 4;

// Roughness of two copies of the sound, against the interval between them.
export function dissonanceCurve(partials, base = 220) {
  const p = partials.map(([r, a]) => [r * base, a]), out = [];
  for (let c = 0; c <= RANGE; c += STEP) out.push(roughness([...p, ...p.map(([f, a]) => [f * ratio(c), a])]));
  const lo = out[0], hi = Math.max(...out) - lo || 1;
  return out.map(v => (v - lo) / hi); // 0 = as smooth as a unison, 1 = the roughest interval
}

// Dips, each with its prominence: how far you must climb to get out of it.
export function dips(curve) {
  const out = [];
  for (let i = 1; i < curve.length - 1; i++) {
    if (!(curve[i] < curve[i - 1] && curve[i] <= curve[i + 1])) continue;
    let l = curve[i], r = curve[i];
    for (let k = i; k >= 0 && curve[k] >= curve[i]; k--) l = Math.max(l, curve[k]);
    let k = i;
    for (; k < curve.length && curve[k] >= curve[i]; k++) r = Math.max(r, curve[k]);
    // Nudge to the true minimum with a parabola through three points.
    const a = curve[i - 1], b = curve[i], c = curve[i + 1], q = a - 2 * b + c;
    out.push({ cents: (i + (q > 0 ? (a - c) / (2 * q) : 0)) * STEP, depth: Math.min(l, r) - b, level: b });
  }
  return out;
}

// The scale: `period` plays the octave's part (the deepest dip in the range
// where an octave could live); `steps` are the audible dips up to it.
export function deriveScale(curve, { minDepth = 0.012, maxSteps = 8 } = {}) {
  const all = dips(curve).filter(d => d.depth >= minDepth);
  const period = all.filter(d => d.cents >= 1000 && d.cents <= 1500).sort((a, b) => b.depth - a.depth)[0] ?? null;
  const top = period ? period.cents : RANGE;
  const steps = all.filter(d => d.cents < top - 1 && d.cents > 40)
    .sort((a, b) => b.depth - a.depth).slice(0, maxSteps - 1).sort((a, b) => a.cents - b.cents);
  return { period, steps };
}

// An idealised plucked string: the sound our own scales grew up around.
export const STRING = [1, 2, 3, 4, 5, 6].map(n => [n, 0.88 ** (n - 1)]);

// Keep the dips, drop the overall slope: subtract a ±200-cent running mean.
function detrend(curve, half = 200 / STEP) {
  return curve.map((v, i) => {
    const a = Math.max(0, i - half), b = Math.min(curve.length - 1, i + half);
    let s = 0; for (let k = a; k <= b; k++) s += curve[k];
    return v - s / (b - a + 1);
  });
}

// How far would this sound have led to our scale? Correlation between its
// roughness curve and a string's, over intervals wider than a semitone or two
// (every sound is rough just next to the unison, so that part says nothing).
const FROM = 200 / STEP, stringShape = detrend(dissonanceCurve(STRING)).slice(FROM);
export function likeness(curve) {
  const a = detrend(curve).slice(FROM), b = stringShape, m = v => v.reduce((s, x) => s + x, 0) / v.length;
  const ma = m(a), mb = m(b);
  let ab = 0, aa = 0, bb = 0;
  for (let i = 0; i < a.length; i++) { ab += (a[i] - ma) * (b[i] - mb); aa += (a[i] - ma) ** 2; bb += (b[i] - mb) ** 2; }
  return aa ? ab / Math.sqrt(aa * bb) : 0;
}
