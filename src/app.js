import { solveDrum, locate, inside } from './drum.js';
import { partials, audible } from './instrument.js';
import { dissonanceCurve, deriveScale, likeness, ratio, RANGE, STEP, STRING } from './tuning.js';
import { PRESETS, frame, normalise, resample } from './shapes.js';
import { createSynth, BASE } from './synth.js';

const $ = id => document.getElementById(id);
const synth = createSynth(), still = matchMedia('(prefers-reduced-motion: reduce)');
const cv = $('drum'), g = cv.getContext('2d');
const NAMES = [[112, 'semitone'], [204, 'whole tone'], [316, 'minor third'], [386, 'major third'], [498, 'fourth'], [702, 'fifth'], [814, 'minor sixth'], [884, 'major sixth'], [996, 'minor seventh'], [1088, 'major seventh'], [1200, 'octave'], [1902, 'octave + fifth']];
const nameOf = c => NAMES.find(([n]) => Math.abs(n - c) <= 14)?.[1] ?? '';
const HINT = 'Tap the skin to strike it. Pull the rim to reshape it.';

// ---- State: an outline, a strike point, and everything derived from them ----
const S = { P: null, strike: [0, 0], preset: null, drum: null, parts: [], curve: [], scale: null, notes: [] };
const history = [];
let raster = null, motion = null, drawing = null, view = { k: 1, x: 0, y: 0 };

function anywhereInside(P) { // the roomiest of a grid of points
  let best = [0, 0], bd = -1;
  for (let x = -1; x <= 1; x += 0.08) for (let y = -1; y <= 1; y += 0.08) if (inside(P, x, y)) {
    const d = Math.min(...P.map(q => Math.hypot(q[0] - x, q[1] - y)));
    if (d > bd) { bd = d; best = [x, y]; }
  }
  return best;
}

function setShape(P, { strike = S.strike, preset = null, quick = false } = {}) {
  let drum;
  try { drum = solveDrum(P, quick ? { nodes: 400, iterations: 5 } : { nodes: 1100, iterations: 8 }); } catch { return false; }
  S.P = P; S.preset = preset; S.drum = drum;
  raster = buildRaster(drum, P, quick ? 90 : 170);
  setStrike(strike, quick);
  return true;
}
function setStrike(p, quick) {
  let at = locate(S.drum.mesh, ...p);
  if (!at) { p = anywhereInside(S.P); at = locate(S.drum.mesh, ...p); }
  S.strike = p;
  S.parts = partials(S.drum, at);
  S.curve = dissonanceCurve(audible(S.parts), BASE);
  S.scale = deriveScale(S.curve);
  S.notes = [0, ...S.scale.steps.map(s => s.cents), ...(S.scale.period ? [S.scale.period.cents] : [])];
  synth.setDrum(S.parts);
  motion = null; compose(1); paint(); drawPanels(quick);
}
const remember = () => { history.push({ P: S.P, strike: S.strike, preset: S.preset }); if (history.length > 60) history.shift(); $('undo').disabled = false; };

// ---- The skin ----
// For each pixel: which three lattice nodes, with what weights.
function buildRaster({ mesh }, P, size) {
  let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
  for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  const s = size / Math.max(x1 - x0, y1 - y0), w = Math.ceil((x1 - x0) * s) + 1, h = Math.ceil((y1 - y0) * s) + 1;
  const px = [], ix = [], wt = [];
  const seen = new Uint8Array(w * h);
  for (const [a, b, c] of mesh.elements) {
    const d = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
    if (Math.abs(d) < 1e-14) continue;
    const X = [a.x, b.x, c.x].map(v => (v - x0) * s), Y = [a.y, b.y, c.y].map(v => (v - y0) * s);
    for (let j = Math.max(0, Math.floor(Math.min(...Y))); j <= Math.min(h - 1, Math.ceil(Math.max(...Y))); j++)
      for (let i = Math.max(0, Math.floor(Math.min(...X))); i <= Math.min(w - 1, Math.ceil(Math.max(...X))); i++) {
        if (seen[j * w + i]) continue;
        const x = x0 + i / s, y = y0 + j / s;
        const u = ((x - a.x) * (c.y - a.y) - (c.x - a.x) * (y - a.y)) / d, v = ((b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y)) / d;
        if (u < -1e-6 || v < -1e-6 || u + v > 1.000001) continue;
        seen[j * w + i] = 1; px.push(j * w + i); ix.push(a.i, b.i, c.i); wt.push(1 - u - v, u, v);
      }
  }
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const x = c.getContext('2d'), img = x.createImageData(w, h);
  img.data.fill(255);
  return { c, x, img, px: Int32Array.from(px), ix: Int32Array.from(ix), wt: Float32Array.from(wt), x0, y0, s, w, h };
}
const UP = [36, 56, 224], DOWN = [232, 64, 31]; // blue rises, red sinks, white is still
function tint(R, u, peak, strength = 1) {
  const { px, ix, wt, img } = R, D = img.data;
  for (let k = 0; k < px.length; k++) {
    let v = 0;
    for (let q = 0; q < 3; q++) { const n = ix[3 * k + q]; if (n >= 0) v += u[n] * wt[3 * k + q]; }
    v = Math.max(-1, Math.min(1, v / peak));
    const c = v > 0 ? UP : DOWN, a = Math.sqrt(Math.abs(v)) * 0.92 * strength, o = px[k] * 4;
    for (let q = 0; q < 3; q++) D[o + q] = 255 + (c[q] - 255) * a;
  }
  R.x.putImageData(img, 0, 0);
}
let peakRef = 1;
const height = new Float64Array(20000);
// Sum the modes at time t (in units of the lowest mode's period).
function sumModes(t, parts = S.parts) {
  const n = S.drum.mesh.n; height.fill(0, 0, n);
  let peak = 0;
  parts.forEach((p, m) => {
    const a = p.amp * Math.sin(2 * Math.PI * p.ratio * t) * Math.exp((-t * p.ratio) / 3.2);
    if (Math.abs(a) > 1e-3) { const u = S.drum.shapes[m]; for (let i = 0; i < n; i++) height[i] += a * u[i]; }
  });
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(height[i]));
  return peak;
}
const FROZEN = 0.36;
function compose(strength) { peakRef = sumModes(FROZEN) || 1; tint(raster, height, peakRef, strength); }

function fit() {
  const w = cv.clientWidth, h = cv.clientHeight, d = Math.min(devicePixelRatio || 1, 2);
  if (cv.width !== Math.round(w * d) || cv.height !== Math.round(h * d)) { cv.width = Math.round(w * d); cv.height = Math.round(h * d); }
  g.setTransform(d, 0, 0, d, 0, 0);
  if (!drag) { // hold the frame still while the rim is being pulled
    let x0 = 9, x1 = -9, y0 = 9, y1 = -9;
    for (const [x, y] of S.P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
    const k = Math.min((w - 64) / (x1 - x0), (h - 64) / (y1 - y0), Math.min(w, h) * 0.8);
    view = { k, x: w / 2 - (k * (x0 + x1)) / 2, y: h / 2 - (k * (y0 + y1)) / 2 };
  }
  return [w, h];
}
const toScreen = ([x, y]) => [view.x + x * view.k, view.y + y * view.k];
const toDrum = e => { const r = cv.getBoundingClientRect(); return [(e.clientX - r.left - view.x) / view.k, (e.clientY - r.top - view.y) / view.k]; };
function trace(c, P, close = true) { c.beginPath(); P.forEach((p, i) => c[i ? 'lineTo' : 'moveTo'](...toScreen(p))); if (close) c.closePath(); }

const pegs = () => Array.from({ length: 12 }, (_, i) => S.P[Math.floor((i * S.P.length) / 12)]);
function paint() {
  const [w, h] = fit();
  g.clearRect(0, 0, w, h);
  g.lineJoin = 'round';
  if (drawing) {
    trace(g, drawing, false); g.strokeStyle = '#fff'; g.lineWidth = 5; g.lineCap = 'round'; g.stroke();
    return;
  }
  g.save(); g.translate(10, 14); trace(g, S.P); g.fillStyle = g.strokeStyle = 'rgb(38 17 43 / .34)'; g.lineWidth = 22; g.fill(); g.stroke(); g.restore();
  trace(g, S.P); g.strokeStyle = '#26112b'; g.lineWidth = 20; g.stroke();
  g.fillStyle = '#fff'; g.fill();
  g.save(); g.clip(); g.imageSmoothingQuality = 'high';
  const [a, b] = toScreen([raster.x0, raster.y0]), z = view.k / raster.s;
  g.drawImage(raster.c, a - z / 2, b - z / 2, raster.w * z, raster.h * z);
  g.restore();
  for (const p of pegs()) { const [x, y] = toScreen(p); g.beginPath(); g.arc(x, y, 5, 0, 7); g.fillStyle = '#fff'; g.fill(); }
  const [x, y] = toScreen(S.strike);
  g.beginPath(); g.arc(x, y, 11, 0, 7); g.strokeStyle = '#fff'; g.lineWidth = 6; g.stroke(); g.strokeStyle = '#26112b'; g.lineWidth = 3; g.stroke();
}

let frameId = 0;
function shake(parts = S.parts) {
  if (still.matches) return;
  motion = { start: performance.now(), parts, peak: 0 };
  // Scale colours to the biggest swing in the first cycle.
  for (let t = 0.05; t < 0.7; t += 0.09) motion.peak = Math.max(motion.peak, sumModes(t, parts));
  cancelAnimationFrame(frameId);
  const step = now => {
    if (!motion || drag || drawing) return;
    const t = ((now - motion.start) / 1000) * 1.5; // about 1/150 of real speed
    if (t > 5) { motion = null; compose(1); paint(); return; }
    sumModes(t, motion.parts); tint(raster, height, motion.peak); paint();
    frameId = requestAnimationFrame(step);
  };
  frameId = requestAnimationFrame(step);
}

// ---- Pulling the rim, striking, drawing ----
let drag = null, wantsDraw = false, queued = 0;
const rimPoint = p => { let bi = 0, bd = 9; S.P.forEach((q, i) => { const d = Math.hypot(q[0] - p[0], q[1] - p[1]); if (d < bd) { bd = d; bi = i; } }); return [bi, bd * view.k]; };
function drawMode(on) { wantsDraw = on; $('draw').setAttribute('aria-pressed', on); $('hint').textContent = on ? 'Draw a closed outline in one stroke.' : HINT; }

cv.addEventListener('pointerdown', e => {
  const p = toDrum(e);
  cv.setPointerCapture(e.pointerId);
  if (wantsDraw) { drawing = [p]; paint(); return; }
  const dense = S.P.length < 100 ? resample(S.P, 180) : S.P, before = S.P;
  S.P = dense;
  const [i, px] = rimPoint(p);
  if (px < (e.pointerType === 'touch' ? 24 : 16)) {
    S.P = before; remember(); S.P = dense;
    drag = { i, from: dense.map(q => [...q]), at: p };
    cancelAnimationFrame(frameId);
  } else {
    S.P = before;
    if (inside(S.P, ...p)) { setStrike(p); play(0); }
  }
});
cv.addEventListener('pointermove', e => {
  const p = toDrum(e);
  if (drawing) { const q = drawing.at(-1); if (Math.hypot(q[0] - p[0], q[1] - p[1]) > 0.015) { drawing.push(p); paint(); } return; }
  if (!drag) { cv.style.cursor = wantsDraw ? 'crosshair' : rimPoint(p)[1] < 16 ? 'grab' : 'crosshair'; return; }
  drag.to = p;
  if (queued) return;
  queued = requestAnimationFrame(() => { queued = 0; if (drag?.to) pull(true); });
});
function pull(quick) {
  const { from, i, at, to } = drag, n = from.length, dx = to[0] - at[0], dy = to[1] - at[1];
  const Q = from.map(([x, y], k) => { const d = Math.min(Math.abs(k - i), n - Math.abs(k - i)) / (n * 0.07), f = Math.exp(-(d ** 2) / 2); return [x + dx * f, y + dy * f]; });
  setShape(Q, { quick });
}
function release() {
  if (drawing) {
    const d = drawing; drawing = null; drawMode(false);
    const xs = d.map(p => p[0]), ys = d.map(p => p[1]), big = Math.min(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    if (d.length < 12 || big < 0.12) { $('hint').textContent = 'That outline was too small. Try a bigger one.'; paint(); return; }
    let P = resample(d, 180);
    for (let k = 0; k < 3; k++) P = P.map((p, i) => { const a = P[(i + 179) % 180], b = P[(i + 1) % 180]; return [(a[0] + 2 * p[0] + b[0]) / 4, (a[1] + 2 * p[1] + b[1]) / 4]; });
    remember(); P = normalise(P);
    if (setShape(P, { strike: anywhereInside(P) })) play(0);
    else { undo(); $('hint').textContent = 'That outline crosses itself too much to solve. Try another.'; }
    return;
  }
  if (!drag) return;
  if (queued) { cancelAnimationFrame(queued); queued = 0; }
  if (drag.to) pull(true);
  const f = frame(S.P), moved = !!drag.to; drag = null;
  if (!moved) { undo(); return; }
  setShape(S.P.map(f), { strike: f(S.strike) }); play(0);
}
cv.addEventListener('pointerup', release);
cv.addEventListener('pointercancel', release);
cv.addEventListener('keydown', e => {
  const m = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
  if (m) { e.preventDefault(); const p = [S.strike[0] + m[0] * 0.03, S.strike[1] + m[1] * 0.03]; if (inside(S.P, ...p)) { setStrike(p); play(0); } }
  else if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); play(0); }
});
addEventListener('keydown', e => { const n = +e.key; if (n >= 1 && n <= S.notes.length && !e.metaKey && !e.ctrlKey && !e.altKey) play(n - 1); });

function undo() { const h = history.pop(); if (h) setShape(h.P, h); $('undo').disabled = !history.length; }
$('undo').onclick = undo;
$('draw').onclick = () => drawMode(!wantsDraw);
function load(id) { const p = PRESETS.find(q => q.id === id); remember(); drawMode(false); setShape(p.make(), { strike: p.strike, preset: id }); }

// ---- Playing ----
function flash(i) { const b = $('rack').children[i]; if (!b) return; b.classList.add('hit'); setTimeout(() => b.classList.remove('hit'), 160); }
function play(i, gain = 0.8) { synth.hit(ratio(S.notes[i]), gain); flash(i); shake(); }

// A tune is a contour over the scale's steps, above a low copy of the drum.
// Four phrases, A A B A; the generator is seeded so both tunings get the same one.
let tune = null;
function compose16(n) {
  let s = 11; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const phrase = (from, up) => { let k = from; return Array.from({ length: 16 }, (_, i) => { if (i % 4 && r() < 0.36) return null; k += [-2, -1, -1, 1, 1, 2][Math.floor(r() * 6)] + (i < 8 ? up : -up); k = Math.max(0, Math.min(n - 1, k)); return i === 14 ? 0 : k; }); };
  const A = phrase(0, 1), B = phrase(n - 1, -1);
  return [...A, ...A, ...B, ...A];
}
function startTune(kind) {
  const was = tune?.kind; stopTune();
  if (was === kind) return;
  synth.wake();
  tune = { kind, i: 0, next: synth.now() + 0.08 };
  $(kind).setAttribute('aria-pressed', 'true');
  const beat = 0.19;
  const tick = () => {
    while (tune && tune.next < synth.now() + 0.16) {
      const score = compose16(S.notes.length), i = tune.i % 64, step = score[i], when = tune.next;
      const pitch = c => ratio(tune.kind === 'piano' ? Math.round(c / 100) * 100 : c);
      if (i % 8 === 0) synth.hit(0.5, 0.62, when);
      if (i % 8 === 4) synth.hit(1, 0.34, when);
      if (step != null) {
        synth.hit(pitch(S.notes[step]), i % 4 ? 0.5 : 0.68, when);
        // Every other bar line, a second voice from the same scale.
        if (i % 8 === 0) synth.hit(pitch(S.notes[(step + 2) % S.notes.length]), 0.42, when);
        const t = tune;
        setTimeout(() => { if (tune === t) { flash(step); if (i % 4 === 0) shake(); } }, Math.max(0, (when - synth.now()) * 1000));
      }
      tune.next += beat; tune.i++;
    }
  };
  tick(); tune.timer = setInterval(tick, 40);
}
function stopTune() { if (tune) clearInterval(tune.timer); tune = null; for (const k of ['own', 'piano']) $(k).setAttribute('aria-pressed', 'false'); }
$('own').onclick = () => startTune('own');
$('piano').onclick = () => startTune('piano');

// ---- Panels ----
const pathOf = P => 'M' + P.map(p => p.map(v => v.toFixed(3)).join(' ')).join('L') + 'Z';
function drawPanels(quick) {
  const like = likeness(S.curve);
  $('like').textContent = Math.max(0, like * 100).toFixed(0) + '%';
  document.querySelector('.track i').style.width = Math.max(0, like * 100) + '%';
  for (const b of $('presets').children) b.setAttribute('aria-pressed', b.dataset.load === S.preset);
  drawRack(); drawCurve();
  if (!quick) drawModes();
}
function drawRack() {
  const xs = S.P.map(p => p[0]), ys = S.P.map(p => p[1]), x0 = Math.min(...xs), y0 = Math.min(...ys), w = Math.max(...xs) - x0, h = Math.max(...ys) - y0, H = Math.max(h, w * 0.6), d = pathOf(S.P);
  $('rack').innerHTML = S.notes.map((c, i) => {
    const k = 1 / ratio(c), W = Math.max(w, h * 0.8) + 0.1;
    return `<button data-i="${i}" aria-label="Note ${i + 1}, ${Math.round(c)} cents ${nameOf(c)}"><svg viewBox="${-W / 2} ${-H - 0.1} ${W} ${H + 0.15}"><g transform="scale(${k}) translate(${-(x0 + w / 2)} ${-(y0 + h)})"><path d="${d}"/></g></svg><span><strong>${Math.round(c)}</strong><small>${i ? nameOf(c) : 'cents'}</small></span></button>`;
  }).join('');
}
$('rack').addEventListener('click', e => { const b = e.target.closest('button'); if (b) play(+b.dataset.i); });

const stringCurve = dissonanceCurve(STRING, BASE);
let plot = null;
function drawCurve() {
  const el = $('curve'), W = el.clientWidth, H = el.clientHeight, L = 4, R = 4, T = 40, KEYS = 46, B = H - KEYS - 26;
  if (!W) return;
  const lo = Math.min(...S.curve, ...stringCurve), x = c => L + (c / RANGE) * (W - L - R), y = v => B - ((v - lo) / (1 - lo)) * (B - T);
  plot = c => ((c - L) / (W - L - R)) * RANGE;
  const line = v => v.map((q, i) => `${i ? 'L' : 'M'}${x(i * STEP).toFixed(1)} ${y(q).toFixed(1)}`).join('');
  let out = '';
  // A piano's keys for a ruler: where our pitches fall.
  for (let k = 0; k <= 20; k++) {
    const black = [1, 3, 6, 8, 10].includes(k % 12), a = x(Math.max(0, k * 100 - 50)), b = x(Math.min(RANGE, k * 100 + 50));
    out += `<rect x="${a + 0.75}" y="${B + 8}" width="${b - a - 1.5}" height="${KEYS}" rx="3" fill="${black ? 'var(--ink)' : 'var(--bg)'}" stroke="var(--ink)" stroke-width="1.5"/>`;
  }
  out += `<path d="${line(S.curve)}L${x(RANGE)} ${B}L${x(0)} ${B}Z" fill="var(--ground)" opacity=".16"/><path d="${line(stringCurve)}" fill="none" stroke="var(--soft)" stroke-width="1.5" stroke-dasharray="2 4"/><path d="${line(S.curve)}" fill="none" stroke="var(--hot)" stroke-width="3" stroke-linejoin="round"/>`;
  let last = -99, tier = 0;
  for (const c of S.notes.slice(1)) {
    const v = S.curve[Math.round(c / STEP)], X = x(c);
    tier = X - last < 36 ? 1 - tier : 0; last = X;
    out += `<line x1="${X}" x2="${X}" y1="${y(v)}" y2="${B + 8 + KEYS}" stroke="var(--mark)" stroke-width="2"/><circle cx="${X}" cy="${y(v)}" r="5" fill="var(--mark)" stroke="var(--bg)" stroke-width="2"/><text x="${Math.min(W - 16, X)}" y="${tier ? 14 : 30}" text-anchor="middle" style="fill:var(--mark)">${Math.round(c)}</text>`;
  }
  out += `<text x="${L}" y="${H - 2}">Same note</text><text x="${x(1200)}" y="${H - 2}" text-anchor="middle">Our octave</text><text x="${W - R}" y="${H - 2}" text-anchor="end" style="fill:var(--soft)">dotted: a string</text>`;
  el.setAttribute('viewBox', `0 0 ${W} ${H}`); el.innerHTML = out;
}
$('curve').addEventListener('click', e => { const c = Math.max(0, Math.min(RANGE, plot(e.clientX - $('curve').getBoundingClientRect().left))); synth.hit(1, 0.6); synth.hit(ratio(c), 0.6); shake(); });

function drawModes() {
  const small = buildRaster(S.drum, S.P, 64), top = Math.max(...S.parts.map(p => Math.abs(p.amp)));
  $('modes').innerHTML = S.parts.slice(0, 12).map((p, i) => `<button data-m="${i}" aria-label="Overtone at ${p.ratio.toFixed(2)} times the lowest"><canvas width="128" height="128"></canvas><span>×${p.ratio.toFixed(2)}</span><i style="--w:${((100 * Math.abs(p.amp)) / top).toFixed(0)}%"></i></button>`).join('');
  [...$('modes').querySelectorAll('canvas')].forEach((c, m) => {
    const u = S.drum.shapes[m], x = c.getContext('2d'); let peak = 0; for (const v of u) peak = Math.max(peak, Math.abs(v));
    tint(small, u, peak);
    const k = 116 / Math.max(small.w, small.h), ox = 64 - (small.w * k) / 2, oy = 64 - (small.h * k) / 2;
    x.beginPath(); S.P.forEach(([a, b], i) => x[i ? 'lineTo' : 'moveTo'](ox + (a - small.x0) * small.s * k, oy + (b - small.y0) * small.s * k)); x.closePath();
    x.save(); x.clip(); x.drawImage(small.c, ox - k / 2, oy - k / 2, small.w * k, small.h * k); x.restore();
    x.strokeStyle = getComputedStyle(c).color; x.lineWidth = 3; x.stroke();
  });
}
$('modes').addEventListener('click', e => {
  const b = e.target.closest('button'); if (!b) return;
  const m = +b.dataset.m, only = S.parts.map((p, i) => ({ ...p, amp: i === m ? 1 : 0 }));
  synth.hit(1, 0.7, 0, only); shake(only);
});

$('presets').innerHTML = PRESETS.map(p => `<button data-load="${p.id}">${p.name}</button>`).join('');
document.addEventListener('click', e => {
  const b = e.target.closest('[data-load]'); if (!b) return;
  load(b.dataset.load); play(0);
  if (!b.closest('#presets')) scrollTo({ top: 0, behavior: still.matches ? 'auto' : 'smooth' });
});

// ---- Findings ----
const TARGETS = [['Minor third', 316], ['Major third', 386], ['Fourth', 498], ['Fifth', 702], ['Major sixth', 884], ['Octave', 1200]];
function drawEvolved() {
  const p = PRESETS[0], d = solveDrum(p.make()), s = deriveScale(dissonanceCurve(audible(partials(d, locate(d.mesh, ...p.strike))), BASE));
  const have = [...s.steps, s.period].map(q => q.cents);
  $('steps').innerHTML = TARGETS.map(([n, c]) => { const v = have.reduce((a, b) => Math.abs(b - c) < Math.abs(a - c) ? b : a), off = Math.round(v - c); return `<div><span>${n}</span><span><u style="width:${v / 12}%"></u></span><span>${Math.round(v)}${off ? ` (${off > 0 ? '+' : '−'}${Math.abs(off)})` : ''}</span></div>`; }).join('');
}
let survey = null;
const FAMILY = [['round', 'Round'], ['rectangle', 'Rectangular'], ['freeform', 'Freeform']];
function drawHist() {
  if (!survey) return;
  $('hist').innerHTML = FAMILY.map(([k, n]) => `<div><b>${(survey[k].octave * 100).toFixed(0)}%</b>${n} drums with a clear dip at the octave<svg data-k="${k}" role="img" aria-label="${n} drums: share with a dip at each interval"></svg></div>`).join('');
  for (const el of $('hist').querySelectorAll('svg')) {
    const W = el.clientWidth, H = el.clientHeight, { share, binCents } = survey[el.dataset.k], B = H - 20, w = W / share.length;
    el.setAttribute('viewBox', `0 0 ${W} ${H}`);
    el.innerHTML = share.map((v, i) => { const oct = i * binCents === 1200; return `<rect x="${i * w}" y="${B - v * (B - 8)}" width="${Math.max(1, w - 0.8)}" height="${v * (B - 8)}" fill="${oct ? '#fff' : '#ff6a45'}"/>`; }).join('') + `<line x1="0" x2="${W}" y1="${B}" y2="${B}" stroke="#fff"/><text x="0" y="${H - 3}">0</text><text x="${(1200 / binCents + 0.5) * w}" y="${H - 3}" text-anchor="middle">1,200</text><text x="${W}" y="${H - 3}" text-anchor="end">cents</text>`;
  }
}
fetch('research/survey.json').then(r => r.json()).then(d => {
  survey = d; drawHist();
  const marks = [[d.round.likeness.max, 'round, at best'], [d.freeform.likeness.max, 'best of 2,000<br>random shapes'], [1, 'string']];
  $('track').innerHTML += marks.map(([v, t]) => `<span style="${v < 1 ? `left:${v * 100}%` : ''}">${t}</span>`).join('');
  $('track').querySelector('i').style.width = Math.max(0, likeness(S.curve) * 100) + '%';
}).catch(() => { $('hist').textContent = 'The survey data did not load.'; });

const start = saved => {
  $('hint').textContent = HINT;
  const p = PRESETS[0];
  if (!(saved?.P && setShape(saved.P, saved))) setShape(p.make(), { strike: p.strike, preset: p.id });
  drawEvolved();
  const sizes = new ResizeObserver(() => { if (!S.drum) return; if (!motion) paint(); drawCurve(); drawHist(); });
  sizes.observe(cv); sizes.observe($('curve')); sizes.observe($('modes'));
};
const hot = window.claude?.hot;
hot?.snapshot?.(() => ({ P: S.P, strike: S.strike, preset: S.preset }));
if (hot?.ready) hot.ready(start); else start(hot?.data);
