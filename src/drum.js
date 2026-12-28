// Vibration modes of an ideal membrane of any outline, clamped at its rim.
//
// Solves  -∇²u = λu,  u = 0 on the rim  with linear finite elements on an
// equilateral-triangle lattice. Triangles that straddle the rim are clipped
// to it, so the outline is not staircased. The mass matrix is the average of
// the consistent and the lumped one: on this lattice their second-order
// errors are equal and opposite, which leaves the interior fourth-order.
//
// Frequencies are proportional to sqrt(λ).

export const polygonArea = P => {
  let a = 0;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) a += P[j][0] * P[i][1] - P[i][0] * P[j][1];
  return a / 2;
};

export function inside(P, x, y) {
  let c = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c;
  }
  return c;
}

// First crossing of segment a→b with the outline, as a fraction of a→b.
function crossing(P, ax, ay, bx, by) {
  let best = 1;
  const dx = bx - ax, dy = by - ay;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const ex = P[i][0] - P[j][0], ey = P[i][1] - P[j][1];
    const den = dx * ey - dy * ex;
    if (den === 0) continue;
    const qx = P[j][0] - ax, qy = P[j][1] - ay;
    const t = (qx * ey - qy * ex) / den, s = (qx * dy - qy * dx) / den;
    if (t >= 0 && t < best && s >= -1e-12 && s <= 1 + 1e-12) best = t;
  }
  return best;
}

export function mesh(P, target = 1100) {
  const area = Math.abs(polygonArea(P));
  const h = Math.sqrt(area / (target * Math.sqrt(3) / 2)), rowH = (h * Math.sqrt(3)) / 2;
  let x0 = 1 / 0, x1 = -1 / 0, y0 = 1 / 0, y1 = -1 / 0;
  for (const [x, y] of P) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  // Off-centre origin, so no lattice point sits exactly on a symmetric rim.
  const ox = x0 - h * 1.137, oy = y0 - rowH * 1.271;
  const cols = Math.ceil((x1 - ox) / h) + 3, rows = Math.ceil((y1 - oy) / rowH) + 3;
  const pos = (r, c) => [ox + (c + (r & 1) / 2) * h, oy + r * rowH];
  const id = new Int32Array(rows * cols).fill(-1);
  const xs = [], ys = [];
  // Number along the short side, so the matrix stays narrow-banded.
  const wide = cols > rows * 1.15;
  for (let a = 0; a < (wide ? cols : rows); a++)
    for (let b = 0; b < (wide ? rows : cols); b++) {
      const r = wide ? b : a, c = wide ? a : b, [x, y] = pos(r, c);
      if (inside(P, x, y)) { id[r * cols + c] = xs.length; xs.push(x); ys.push(y); }
    }
  const tris = [];
  for (let r = 0; r + 1 < rows; r++)
    for (let c = 0; c + 1 < cols; c++) {
      const A = [r, c], B = [r, c + 1], C = [r + 1, c], D = [r + 1, c + 1];
      if (r & 1) tris.push([A, B, D], [A, D, C]); else tris.push([A, B, C], [B, D, C]);
    }
  // Elements: three corners, each { x, y, i } with i = -1 on the rim.
  const elements = [];
  for (const t of tris) {
    const v = t.map(([r, c]) => { const [x, y] = pos(r, c); return { x, y, i: id[r * cols + c] }; });
    const n = v.filter(p => p.i >= 0).length;
    if (n === 0) continue;
    if (n === 3) { elements.push(v); continue; }
    const cut = (p, q) => {
      const t = Math.max(crossing(P, p.x, p.y, q.x, q.y), 1e-3);
      return { x: p.x + t * (q.x - p.x), y: p.y + t * (q.y - p.y), i: -1 };
    };
    // Rotate (keeping orientation) so the odd one out comes first.
    while ((v[0].i >= 0) !== (n === 1) || (v[1].i >= 0) === (n === 1) || (v[2].i >= 0) === (n === 1)) v.push(v.shift());
    if (n === 1) elements.push([v[0], cut(v[0], v[1]), cut(v[0], v[2])]);
    else {
      const [o, p, q] = v, cp = cut(p, o), cq = cut(q, o);
      const d = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
      if (d(p, cq) < d(q, cp)) elements.push([p, q, cq], [p, cq, cp]);
      else elements.push([p, q, cp], [q, cq, cp]);
    }
  }
  return { n: xs.length, xs: Float64Array.from(xs), ys: Float64Array.from(ys), elements, h, area };
}

// Symmetric band matrices are stored by row: entry (i, i-k) at i*w + k.
function assemble({ n, elements }) {
  let band = 0;
  for (const e of elements) for (const p of e) for (const q of e) if (p.i >= 0 && q.i >= 0) band = Math.max(band, p.i - q.i);
  const w = band + 1, K = new Float64Array(n * w), M = new Float64Array(n * w);
  for (const [a, b, c] of elements) {
    const A2 = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y), A = Math.abs(A2) / 2;
    if (A < 1e-14) continue;
    const v = [a, b, c], gx = [b.y - c.y, c.y - a.y, a.y - b.y], gy = [c.x - b.x, a.x - c.x, b.x - a.x];
    for (let s = 0; s < 3; s++) for (let t = 0; t < 3; t++) {
      const i = v[s].i, j = v[t].i;
      if (i < 0 || j < 0 || j > i) continue;
      K[i * w + i - j] += (gx[s] * gx[t] + gy[s] * gy[t]) / (4 * A);
      M[i * w + i - j] += s === t ? A / 4 : A / 24; // mean of consistent (1/6, 1/12) and lumped (1/3, 0)
    }
  }
  return { K, M, w };
}

function bandCholesky(K, n, w) {
  const L = Float64Array.from(K);
  for (let i = 0; i < n; i++)
    for (let j = Math.max(0, i - w + 1); j <= i; j++) {
      let s = L[i * w + i - j];
      for (let k = Math.max(0, i - w + 1, j - w + 1); k < j; k++) s -= L[i * w + i - k] * L[j * w + j - k];
      L[i * w + i - j] = i === j ? Math.sqrt(s) : s / L[j * w];
    }
  return L;
}

function bandSolve(L, n, w, x) {
  for (let i = 0; i < n; i++) {
    let s = x[i];
    for (let k = 1, m = Math.min(i, w - 1); k <= m; k++) s -= L[i * w + k] * x[i - k];
    x[i] = s / L[i * w];
  }
  for (let i = n - 1; i >= 0; i--) {
    const v = (x[i] /= L[i * w]);
    for (let k = 1, m = Math.min(i, w - 1); k <= m; k++) x[i - k] -= L[i * w + k] * v;
  }
}

function bandMul(M, n, w, x) {
  const y = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    y[i] += M[i * w] * x[i];
    for (let k = 1, m = Math.min(i, w - 1); k <= m; k++) {
      const a = M[i * w + k];
      if (a) { y[i] += a * x[i - k]; y[i - k] += a * x[i]; }
    }
  }
  return y;
}

// Eigen-decomposition of a small dense symmetric matrix (cyclic Jacobi).
function jacobi(A, p) {
  const V = Array.from({ length: p }, (_, i) => Float64Array.from({ length: p }, (_, j) => +(i === j)));
  for (let sweep = 0; sweep < 30; sweep++) {
    let off = 0, diag = 0;
    for (let i = 0; i < p; i++) { diag += A[i][i] ** 2; for (let j = 0; j < i; j++) off += A[i][j] ** 2; }
    if (off < 1e-24 * diag) break;
    for (let i = 0; i < p; i++) for (let j = i + 1; j < p; j++) {
      if (Math.abs(A[i][j]) < 1e-300) continue;
      const th = (A[j][j] - A[i][i]) / (2 * A[i][j]);
      const t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1)), c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < p; k++) { const x = A[k][i], y = A[k][j]; A[k][i] = c * x - s * y; A[k][j] = s * x + c * y; }
      for (let k = 0; k < p; k++) { const x = A[i][k], y = A[j][k]; A[i][k] = c * x - s * y; A[j][k] = s * x + c * y; }
      for (let k = 0; k < p; k++) { const x = V[k][i], y = V[k][j]; V[k][i] = c * x - s * y; V[k][j] = s * x + c * y; }
    }
  }
  return { values: A.map((r, i) => r[i]), V };
}

const dot = (a, b) => { let s = 0; for (let i = 0; i < a.length; i++) s += a[i] * b[i]; return s; };

// Lowest `count` modes: { lambda[], shapes[] (one value per lattice node), mesh }.
export function solveDrum(P, { count = 16, nodes = 1100, iterations = 9 } = {}) {
  const m = mesh(P, nodes), { n } = m;
  if (n < count * 3) throw new Error('outline too thin or too small to solve');
  const { K, M, w } = assemble(m), L = bandCholesky(K, n, w);
  const p = Math.min(count + 12, n);
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 - 0.5;
  let X = Array.from({ length: p }, () => Float64Array.from({ length: n }, rnd)), values;
  // Inverse subspace iteration with Rayleigh–Ritz. Blocks (rather than single
  // vectors) matter: symmetric drums have exactly repeated modes.
  for (let it = 0; it < iterations; it++) {
    const Y = X.map(x => bandMul(M, n, w, x));
    const Z = Y.map(y => { const z = Float64Array.from(y); bandSolve(L, n, w, z); return z; });
    const MZ = Z.map(z => bandMul(M, n, w, z));
    // In the span of Z: K-form = ZᵀY, M-form = ZᵀMZ. Reduce by Cholesky of the
    // K-form, so the wanted modes are the largest eigenvalues 1/λ.
    const G = Z.map((z, i) => Float64Array.from({ length: p }, (_, j) => j <= i ? dot(z, Y[j]) : 0));
    const B = Z.map((z, i) => Float64Array.from({ length: p }, (_, j) => j <= i ? dot(z, MZ[j]) : 0));
    for (let i = 0; i < p; i++) for (let j = 0; j < i; j++) B[j][i] = B[i][j];
    for (let i = 0; i < p; i++) for (let j = 0; j <= i; j++) {
      let s = G[i][j]; for (let k = 0; k < j; k++) s -= G[i][k] * G[j][k];
      G[i][j] = i === j ? Math.sqrt(Math.max(s, 1e-300)) : s / G[j][j];
    }
    const left = A => { for (let c = 0; c < p; c++) for (let i = 0; i < p; i++) { let s = A[i][c]; for (let k = 0; k < i; k++) s -= G[i][k] * A[k][c]; A[i][c] = s / G[i][i]; } };
    left(B);
    const C = B.map((_, i) => Float64Array.from({ length: p }, (_, j) => B[j][i]));
    left(C);
    const { values: mu, V } = jacobi(C, p);
    const order = mu.map((_, i) => i).sort((a, b) => mu[b] - mu[a]);
    values = order.map(i => 1 / mu[i]);
    X = order.map(o => {
      const c = Float64Array.from({ length: p }, (_, i) => V[i][o]);
      for (let i = p - 1; i >= 0; i--) { let s = c[i]; for (let k = i + 1; k < p; k++) s -= G[k][i] * c[k]; c[i] = s / G[i][i]; }
      const x = new Float64Array(n), norm = 1 / Math.sqrt(mu[o]);
      for (let k = 0; k < p; k++) { const f = c[k] * norm, z = Z[k]; for (let i = 0; i < n; i++) x[i] += f * z[i]; }
      return x;
    });
  }
  return { lambda: values.slice(0, count), shapes: X.slice(0, count), mesh: m };
}

// Barycentric lookup: which element covers (x, y), and with what weights?
export function locate(m, x, y) {
  for (const e of m.elements) {
    const [a, b, c] = e, d = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y);
    const u = ((x - a.x) * (c.y - a.y) - (c.x - a.x) * (y - a.y)) / d;
    const v = ((b.x - a.x) * (y - a.y) - (x - a.x) * (b.y - a.y)) / d;
    if (u >= -1e-9 && v >= -1e-9 && u + v <= 1 + 1e-9) return [[a.i, 1 - u - v], [b.i, u], [c.i, v]].filter(q => q[0] >= 0);
  }
  return null;
}

export const sample = (shape, where) => where ? where.reduce((s, [i, w]) => s + shape[i] * w, 0) : 0;
