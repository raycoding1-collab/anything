// One struck-drum recording per outline, built by adding up its decaying
// modes. Higher notes replay it faster, which is exactly what a smaller copy
// of the same drum would do: every mode rises, and dies away, in proportion.
export const BASE = 220;

// The drum's sound as samples. Dividing by the summed amplitudes means it can
// never exceed full scale.
export function synthesise(partials, sr, seconds = 2.6) {
  const n = Math.floor(sr * seconds), d = new Float32Array(n);
  const total = partials.reduce((s, p) => s + Math.abs(p.amp), 0) || 1;
  for (const { ratio, amp, decay } of partials) {
    const f = BASE * ratio;
    if (Math.abs(amp) < 0.004 || f > sr * 0.4) continue;
    // Damped sine by recurrence: x[i] = 2r·cos(w)·x[i-1] − r²·x[i-2].
    const w = (2 * Math.PI * f) / sr, r = Math.exp(-1 / (0.6 * decay * sr)), k = 2 * r * Math.cos(w), r2 = r * r;
    let a = 0, b = (Math.sin(w) * r * amp) / total;
    for (let i = 1; i < n; i++) { d[i] += b; const c = k * b - r2 * a; a = b; b = c; }
  }
  for (let i = 0; i < 90; i++) d[i] *= i / 90; // soften the click of the attack
  return d;
}

export function createSynth() {
  let ctx, out, buffer = null, pending = null;
  function wake() {
    if (!ctx) {
      ctx = new (window.AudioContext || window.webkitAudioContext)();
      out = ctx.createDynamicsCompressor();
      out.threshold.value = -14; out.ratio.value = 6;
      out.connect(ctx.destination);
      const room = ctx.createConvolver(), wet = ctx.createGain(), n = ctx.sampleRate * 1.1;
      const ir = ctx.createBuffer(2, n, ctx.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n) ** 4; }
      room.buffer = ir; wet.gain.value = 0.05;
      room.connect(wet).connect(out);
      out.room = room;
    }
    if (ctx.state === 'suspended') ctx.resume();
    if (pending) { buffer = render(pending); pending = null; }
    return ctx;
  }
  function render(partials) {
    const d = synthesise(partials, ctx.sampleRate), buf = ctx.createBuffer(1, d.length, ctx.sampleRate);
    buf.copyToChannel(d, 0);
    return buf;
  }
  return {
    wake,
    now: () => (ctx ? ctx.currentTime : 0),
    setDrum(partials) { pending = partials; },
    hit(ratio = 1, gain = 0.8, when = 0, only = null) {
      wake();
      const s = ctx.createBufferSource(), g = ctx.createGain();
      s.buffer = only ? render(only) : buffer;
      s.playbackRate.value = ratio; g.gain.value = gain;
      s.connect(g); g.connect(out); g.connect(out.room);
      s.start(Math.max(when, ctx.currentTime));
    },
  };
}
