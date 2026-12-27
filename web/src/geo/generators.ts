/** Reference tilings. Each generator returns raw rings; the catalog derives outlines and poses from them. */
import { add, area, ccw, centroid, cross, dist, faces, mul, rad, rot, sub, Verts, type Pt, type Ring } from "./poly";

const S3 = Math.sqrt(3), PHI = (1 + Math.sqrt(5)) / 2;
const polar = (r: number, deg: number): Pt => [r * Math.cos(rad(deg)), r * Math.sin(rad(deg))];
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

/* ---------- lattices ---------- */
function lattice(cell: Pt[], v1: Pt, v2: Pt, radius: number): Pt[] {
  const out: Pt[] = [], n = Math.ceil((radius * 3) / Math.min(Math.hypot(...v1), Math.hypot(...v2)));
  for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) {
    const o = add(mul(v1, i), mul(v2, j));
    if (Math.hypot(...o) <= radius) for (const p of cell) out.push(add(p, o));
  }
  return out;
}
/** Equilateral edge-to-edge tilings: join vertices exactly one unit apart and read off the faces. */
function unitFaces(points: Pt[], radius: number): Ring[] {
  const v = new Verts(1e-3);
  points.forEach((p) => v.id(p));
  const pts = v.pts.filter((p) => Math.hypot(...p) < radius), grid = new Map<string, number[]>();
  pts.forEach((p, i) => { const k = `${Math.floor(p[0])},${Math.floor(p[1])}`; grid.set(k, [...(grid.get(k) ?? []), i]); });
  const edges: [number, number][] = [];
  pts.forEach((p, i) => {
    for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++)
      for (const j of grid.get(`${Math.floor(p[0]) + x},${Math.floor(p[1]) + y}`) ?? [])
        if (j > i && Math.abs(dist(p, pts[j]!) - 1) < 1e-4) edges.push([i, j]);
  });
  return faces(pts, edges);
}
const R12 = 1 / (2 * Math.sin(rad(15)));
const uniform: Record<string, () => { cell: Pt[]; v1: Pt; v2: Pt }> = {
  "3^6": () => ({ cell: [[0, 0]], v1: [1, 0], v2: [0.5, S3 / 2] }),
  "4^4": () => ({ cell: [[0, 0]], v1: [1, 0], v2: [0, 1] }),
  "6^3": () => ({ cell: range(6).map((k) => polar(1, 60 * k + 30)), v1: [S3, 0], v2: [S3 / 2, 1.5] }),
  "3.6.3.6": () => ({ cell: range(6).map((k) => polar(1, 60 * k)), v1: [2, 0], v2: [1, S3] }),
  "4.8.8": () => ({ cell: range(4).map((k) => polar(Math.SQRT1_2, 90 * k)), v1: [1 + Math.SQRT2, 0], v2: [0, 1 + Math.SQRT2] }),
  "3.12.12": () => ({ cell: range(12).map((k) => polar(R12, 30 * k + 15)), v1: [2 + S3, 0], v2: rot([2 + S3, 0], rad(60)) }),
  "3.4.6.4": () => ({ cell: range(6).map((k) => polar(1, 60 * k + 30)), v1: [1 + S3, 0], v2: rot([1 + S3, 0], rad(60)) }),
  "4.6.12": () => ({ cell: range(12).map((k) => polar(R12, 30 * k + 15)), v1: [3 + S3, 0], v2: rot([3 + S3, 0], rad(60)) }),
  "3.3.4.3.4": () => {
    const L = Math.sqrt(2 + S3);
    return { cell: [...range(4).map((k) => polar(Math.SQRT1_2, 90 * k + 60)), ...range(4).map((k) => add(polar(Math.SQRT1_2, 90 * k + 30), [L / 2, L / 2]))], v1: [L, 0], v2: [0, L] };
  },
  "3^4.6": () => {
    const a: Pt = [1, 0], b: Pt = [0.5, S3 / 2];
    return { cell: range(6).map((i) => mul(a, i + 1)), v1: add(mul(a, 2), b), v2: add(mul(b, 3), mul(a, -1)) };
  },
  "3^3.4^2": () => ({ cell: [[0, 0], [0, 1]], v1: [1, 0], v2: [0.5, 1 + S3 / 2] }),
};
export function archimedean(symbol: string): Ring[] {
  const { cell, v1, v2 } = uniform[symbol]!(), radius = { "3^6": 14, "4^4": 15, "6^3": 26, "4.8.8": 24, "3.12.12": 30, "4.6.12": 30 }[symbol] ?? 19;
  return unitFaces(lattice(cell, v1, v2, radius + 3), radius);
}
/** Laves tilings: join the centres of the regular faces around every vertex of the uniform tiling. */
export function laves(symbol: string): Ring[] {
  const fs = archimedean(symbol), v = new Verts(1e-3), around = new Map<number, Pt[]>();
  for (const f of fs) { const c = centroid(f); for (const p of f) { const i = v.id(p); around.set(i, [...(around.get(i) ?? []), c]); } }
  const out: Ring[] = [];
  for (const [i, cs] of around) {
    const p = v.pts[i]!;
    const turn = cs.map((c) => Math.atan2(c[1] - p[1], c[0] - p[0])).sort((a, b) => a - b);
    // Corners on the rim of the patch miss a face; a full ring of faces never leaves half a turn empty.
    if (turn.length < 3 || turn.some((t, k) => ((turn[(k + 1) % turn.length]! - t + 4 * Math.PI) % (2 * Math.PI)) > Math.PI - 0.05)) continue;
    out.push([...cs].sort((a, b) => Math.atan2(a[1] - p[1], a[0] - p[0]) - Math.atan2(b[1] - p[1], b[0] - p[0])));
  }
  return out;
}

/* ---------- de Bruijn multigrids ---------- */
function grid(n: number, radius: number, offset: (j: number) => number): { rings: Ring[]; index: number[][] } {
  const reach = Math.ceil(radius);
  const dir = range(n).map((j) => polar(1, n % 2 ? (360 * j) / n : (180 * j) / n)), g = range(n).map(offset), out: Ring[] = [], index: number[][] = [];
  for (let r = 0; r < n; r++) for (let s = r + 1; s < n; s++) {
    const det = cross(dir[r]!, dir[s]!);
    for (let kr = -reach; kr <= reach; kr++) for (let ks = -reach; ks <= reach; ks++) {
      const cr = kr - g[r]!, cs = ks - g[s]!;
      const p: Pt = [(cr * dir[s]![1] - cs * dir[r]![1]) / det, (cs * dir[r]![0] - cr * dir[s]![0]) / det];
      if (Math.hypot(...p) > radius) continue;
      const k = dir.map((d, j) => (j === r ? kr : j === s ? ks : Math.ceil(d[0] * p[0] + d[1] * p[1] + g[j]! - 1e-9)));
      const at = (dr: number, ds: number): Pt => k.reduce<Pt>((acc, kj, j) => add(acc, mul(dir[j]!, kj + (j === r ? dr : j === s ? ds : 0))), [0, 0]);
      const sum = k.reduce((a, b) => a + b, 0), ring: Ring = [at(0, 0), at(1, 0), at(1, 1), at(0, 1)], idx = [sum, sum + 1, sum + 2, sum + 1];
      const flip = area(ring) < 0;
      out.push(flip ? ring.reverse() : ring); index.push(flip ? idx.reverse() : idx);
    }
  }
  return { rings: out, index };
}
export const multigrid = (n: number, radius: number, offset: (j: number) => number) => grid(n, radius, offset).rings;
const penroseIndexed = (radius: number) => grid(5, radius, penroseOffset);
export const penroseOffset = (j: number) => [0.1731, 0.2914, -0.3377, 0.0853, -0.2121][j]!;
export const spread = (j: number) => ((j + 1) * 0.38196601125 + 0.0137) % 1;

/* ---------- Penrose P2 and its half tiles ---------- */
/** Half kite: tip, side, end, with its axis tip to end. Half dart: tip, wing, reflex corner, axis tip to reflex. */
interface Half { dart: boolean; p: [Pt, Pt, Pt] }
const HALF_LEVELS = 6;
function halves(): Half[] {
  const on = (a: Pt, b: Pt, t: number) => add(a, mul(sub(b, a), t)), k1 = 1 / PHI, k2 = k1 * k1;
  let hs: Half[] = range(10).map((i) => ({ dart: false, p: i % 2 ? [[0, 0], polar(1, 36 * i + 36), polar(1, 36 * i)] : [[0, 0], polar(1, 36 * i), polar(1, 36 * i + 36)] }));
  for (let l = 0; l < HALF_LEVELS; l++) hs = hs.flatMap(({ dart, p: [a, b, c] }): Half[] => {
    if (!dart) {
      const s = on(a, b, k2), q = on(a, c, k1);
      return [{ dart: false, p: [b, s, q] }, { dart: false, p: [b, c, q] }, { dart: true, p: [a, q, s] }];
    }
    const p = on(b, a, k2);
    return [{ dart: false, p: [a, p, c] }, { dart: true, p: [b, c, p] }];
  });
  return hs.map((h) => ({ dart: h.dart, p: h.p.map((x) => mul(x, PHI ** HALF_LEVELS)) as [Pt, Pt, Pt] }));
}
const rescale = (rs: Ring[], k: number): Ring[] => rs.map((r) => r.map((p) => mul(p, k)));
export const goldenTriangles = (): Ring[] => halves().map((h) => ccw([...h.p]));
/** Glue mirror-image halves along their shared axis. */
export function kitesAndDarts(): Ring[] {
  const v = new Verts(1e-4), half = new Map<string, Half>(), out: Ring[] = [];
  for (const h of halves()) {
    const k = `${h.dart}:${v.id(h.p[0])}:${v.id(h.p[2])}`, twin = half.get(k);
    if (twin) out.push(ccw([h.p[0], h.p[1], h.p[2], twin.p[1]])); else half.set(k, h);
  }
  return out;
}

/* ---------- pinwheel ---------- */
export function pinwheel(levels = 4): Ring[] {
  let ts: [Pt, Pt, Pt][] = [[[0, 0], [2, 0], [0, 1]]]; // right angle, end of the long leg, end of the short leg
  for (let l = 0; l < levels; l++) ts = ts.flatMap(([o, x, y]): [Pt, Pt, Pt][] => {
    const s = (p: Pt) => mul(p, Math.sqrt(5)), O = s(o), X = s(x), Y = s(y), at = (a: Pt, b: Pt, t: number) => add(a, mul(sub(b, a), t));
    const h = at(Y, X, 0.2), k = at(Y, X, 0.6), m = at(O, X, 0.5), f = at(O, h, 0.5);
    return [[h, O, Y], [f, m, O], [f, m, h], [k, h, m], [k, X, m]];
  });
  return ts.map((t) => ccw([...t]));
}

/* ---------- cell-based rep-tiles ---------- */
type Lat = "square" | "tri";
const cellCentres = (lat: Lat, r: Ring): Pt[] => {
  const xs = r.map((p) => p[0]), ys = r.map((p) => p[1]), out: Pt[] = [];
  const lo = (v: number[]) => Math.floor(Math.min(...v)) - 2, hi = (v: number[]) => Math.ceil(Math.max(...v)) + 2;
  const inPoly = (p: Pt) => { let h = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { const a = r[i]!, b = r[j]!; if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) h = !h; } return h; };
  if (lat === "square") { for (let x = lo(xs); x < hi(xs); x++) for (let y = lo(ys); y < hi(ys); y++) out.push([x + 0.5, y + 0.5]); }
  else for (let j = lo(ys) * 2; j < hi(ys) * 2; j++) for (let i = lo(xs) * 2 - 8; i < hi(xs) * 2 + 8; i++) {
    out.push([i + j / 2 + 0.5, j * S3 / 2 + S3 / 6], [i + j / 2 + 1, j * S3 / 2 + S3 / 3]);
  }
  return out.filter(inPoly);
};
const ck = (p: Pt) => `${Math.round(p[0] * 60)},${Math.round(p[1] * 60)}`;
type Mat = { a: number; f: boolean; t: Pt };
const act = (m: Mat, p: Pt): Pt => add(rot(m.f ? [-p[0], p[1]] : p, m.a), m.t);
/** Cut a k-times enlarged tile back into unit copies by exact cover, so no dissection is transcribed by hand. */
function dissect(lat: Lat, tile: Ring, region: Ring): Mat[] {
  const cells = cellCentres(lat, tile), goal = cellCentres(lat, region), goalKeys = new Set(goal.map(ck));
  const options: { m: Mat; keys: string[] }[] = [], seen = new Set<string>(), step = lat === "square" ? 90 : 60;
  for (const f of [false, true]) for (let d = 0; d < 360; d += step) {
    const base = cells.map((p) => rot(f ? [-p[0], p[1]] : p, rad(d)));
    for (const g of goal) {
      const t = sub(g, base[0]!), keys = base.map((p) => ck(add(p, t)));
      const id = [...keys].sort().join("|");
      if (seen.has(id) || !keys.every((x) => goalKeys.has(x))) continue;
      seen.add(id); options.push({ m: { a: rad(d), f, t }, keys });
    }
  }
  const order = goal.map(ck), used = new Set<string>(), pick: Mat[] = [];
  const solve = (): boolean => {
    const next = order.find((x) => !used.has(x));
    if (!next) return true;
    for (const o of options) if (o.keys.includes(next) && !o.keys.some((x) => used.has(x))) {
      o.keys.forEach((x) => used.add(x)); pick.push(o.m);
      if (solve()) return true;
      o.keys.forEach((x) => used.delete(x)); pick.pop();
    }
    return false;
  };
  if (!solve()) throw new Error("No dissection");
  return pick;
}
export function repTile(lat: Lat, tile: Ring, k: number, levels: number): Ring[] {
  const parts = dissect(lat, tile, tile.map((p) => mul(p, k)));
  let ms: Mat[] = [{ a: 0, f: false, t: [0, 0] }];
  for (let l = 0; l < levels; l++) ms = ms.flatMap((m) => parts.map((p): Mat => {
    const flipA = m.f ? -p.a : p.a;
    return { a: m.a + flipA, f: m.f !== p.f, t: add(rot(m.f ? [-p.t[0], p.t[1]] : p.t, m.a), mul(m.t, k)) };
  }));
  return ms.map((m) => ccw(tile.map((p) => act(m, p))));
}
/** Copies that fill a square block, repeated across the plane. */
export function blockTiling(tile: Ring, size: number, radius = 22): Ring[] {
  const parts = dissect("square", tile, [[0, 0], [size, 0], [size, size], [0, size]]).map((m) => ccw(tile.map((p) => act(m, p))));
  return lattice([[0, 0]], [size, 0], [0, size], radius).flatMap((o) => parts.map((r) => r.map((p) => add(p, o))));
}
/** Table substitution: a 4 by 2 block becomes two upright dominoes around two stacked ones. */
export function tableDominoes(levels = 5): Ring[] {
  let ds: { x: number; y: number; h: boolean }[] = [{ x: 0, y: 0, h: true }];
  for (let l = 0; l < levels; l++) ds = ds.flatMap(({ x, y, h }) => {
    const X = 2 * x, Y = 2 * y;
    return h ? [{ x: X, y: Y, h: false }, { x: X + 1, y: Y, h: true }, { x: X + 1, y: Y + 1, h: true }, { x: X + 3, y: Y, h: false }]
      : [{ x: X, y: Y, h: true }, { x: X, y: Y + 1, h: false }, { x: X + 1, y: Y + 1, h: false }, { x: X, y: Y + 3, h: true }];
  });
  return ds.map(({ x, y, h }) => { const w = h ? 2 : 1, t = h ? 1 : 2; return [[x, y], [x + w, y], [x + w, y + t], [x, y + t]]; });
}
export const cells = (rows: string[]): Pt[] => rows.flatMap((r, y) => [...r].flatMap((c, x): Pt[] => (c === "#" ? [[x, y]] : [])));
export function outline(cs: Pt[]): Ring {
  const e = new Map<string, Pt>(), k = (p: Pt) => p.join();
  const has = new Set(cs.map(k));
  for (const [x, y] of cs) {
    if (!has.has(k([x, y - 1]))) e.set(k([x, y]), [x + 1, y]);
    if (!has.has(k([x + 1, y]))) e.set(k([x + 1, y]), [x + 1, y + 1]);
    if (!has.has(k([x, y + 1]))) e.set(k([x + 1, y + 1]), [x, y + 1]);
    if (!has.has(k([x - 1, y]))) e.set(k([x, y + 1]), [x, y]);
  }
  const start = e.keys().next().value!.split(",").map(Number) as unknown as Pt, out: Pt[] = [];
  let p = start;
  do { out.push(p); p = e.get(k(p))!; } while (k(p) !== k(start));
  return out;
}
/** Polyomino tiled by translations, searched over every lattice of the right index. */
export function polyominoLattice(cs: Pt[], radius = 14): Ring[] {
  const n = cs.length;
  for (let h = 1; h <= n; h++) if (n % h === 0) for (let s = 0; s < n / h; s++) {
    const w = n / h; // basis (w,0),(s,h)
    const res = new Set(cs.map(([x, y]) => { const q = Math.floor(y / h); return `${(((x - q * s) % w) + w) % w},${((y % h) + h) % h}`; }));
    if (res.size === n) return lattice([[0, 0]], [w, 0], [s, h], radius).map((o) => outline(cs).map((p) => add(p, o)));
  }
  throw new Error("No lattice tiling");
}
export const pythagorean = (): Ring[] => {
  const sq = (x: number, y: number, s: number): Ring => [[x, y], [x + s, y], [x + s, y + s], [x, y + s]];
  return lattice([[0, 0]], [2, 1], [-1, 2], 18).flatMap(([x, y]) => [sq(x, y, 2), sq(x + 2, y, 1)]);
};

/* ---------- hat family ---------- */
type A6 = [number, number, number, number, number, number];
const ID: A6 = [1, 0, 0, 0, 1, 0];
const mm = (A: A6, B: A6): A6 => [A[0] * B[0] + A[1] * B[3], A[0] * B[1] + A[1] * B[4], A[0] * B[2] + A[1] * B[5] + A[2], A[3] * B[0] + A[4] * B[3], A[3] * B[1] + A[4] * B[4], A[3] * B[2] + A[4] * B[5] + A[5]];
const inv = (T: A6): A6 => { const d = T[0] * T[4] - T[1] * T[3]; return [T[4] / d, -T[1] / d, (T[1] * T[5] - T[2] * T[4]) / d, -T[3] / d, T[0] / d, (T[2] * T[3] - T[0] * T[5]) / d]; };
const tp = (M: A6, p: Pt): Pt => [M[0] * p[0] + M[1] * p[1] + M[2], M[3] * p[0] + M[4] * p[1] + M[5]];
const tr = (x: number, y: number): A6 => [1, 0, x, 0, 1, y];
const ro = (a: number): A6 => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, s, c, 0]; };
const rotAbout = (p: Pt, a: number) => mm(tr(...p), mm(ro(a), tr(-p[0], -p[1])));
const matchSeg = (p: Pt, q: Pt): A6 => [q[0] - p[0], p[1] - q[1], p[0], q[1] - p[1], q[0] - p[0], p[1]];
const matchTwo = (p1: Pt, q1: Pt, p2: Pt, q2: Pt) => mm(matchSeg(p2, q2), inv(matchSeg(p1, q1)));
const meet = (p1: Pt, q1: Pt, p2: Pt, q2: Pt): Pt => {
  const d = (q2[1] - p2[1]) * (q1[0] - p1[0]) - (q2[0] - p2[0]) * (q1[1] - p1[1]);
  const u = ((q2[0] - p2[0]) * (p1[1] - p2[1]) - (q2[1] - p2[1]) * (p1[0] - p2[0])) / d;
  return add(p1, mul(sub(q1, p1), u));
};
const H3 = S3 / 2;
const HAT: Ring = ([[0, 0], [-1, -1], [0, -2], [2, -2], [2, -1], [4, -2], [5, -1], [4, 0], [3, 0], [2, 2], [0, 3], [0, 2], [-1, 2]] as Pt[]).map(([x, y]) => [x + 0.5 * y, H3 * y]);
class Meta {
  kids: { T: A6; g: Meta | null }[] = [];
  constructor(public shape: Pt[]) {}
  put(T: A6, g: Meta | null) { this.kids.push({ T, g }); }
  pt(n: number, i: number) { return tp(this.kids[n]!.T, this.kids[n]!.g!.shape[i]!); }
  recentre() {
    const c = mul(this.shape.reduce<Pt>((a, b) => add(a, b), [0, 0]), -1 / this.shape.length);
    this.shape = this.shape.map((p) => add(p, c));
    for (const k of this.kids) k.T = mm(tr(...c), k.T);
  }
  leaves(T: A6, out: Ring[]) { for (const k of this.kids) { const M = mm(T, k.T); if (k.g) k.g.leaves(M, out); else out.push(HAT.map((p) => tp(M, p))); } }
}
export function hats(): Ring[] {
  const O = {
    H: [[0, 0], [4, 0], [4.5, H3], [2.5, 5 * H3], [1.5, 5 * H3], [-0.5, H3]] as Pt[],
    T: [[0, 0], [3, 0], [1.5, 3 * H3]] as Pt[],
    P: [[0, 0], [4, 0], [3, 2 * H3], [-1, 2 * H3]] as Pt[],
    F: [[0, 0], [3, 0], [3.5, H3], [3, 2 * H3], [-1, 2 * H3]] as Pt[],
  };
  const H = new Meta(O.H), T = new Meta(O.T), P = new Meta(O.P), F = new Meta(O.F);
  H.put(matchTwo(HAT[5]!, HAT[7]!, O.H[5]!, O.H[0]!), null);
  H.put(matchTwo(HAT[9]!, HAT[11]!, O.H[1]!, O.H[2]!), null);
  H.put(matchTwo(HAT[5]!, HAT[7]!, O.H[3]!, O.H[4]!), null);
  H.put(mm(tr(2.5, H3), mm([-0.5, -H3, 0, H3, -0.5, 0], [0.5, 0, 0, 0, -0.5, 0])), null);
  T.put([0.5, 0, 0.5, 0, 0.5, H3], null);
  for (const M of [P, F]) { M.put([0.5, 0, 1.5, 0, 0.5, H3], null); M.put(mm(tr(0, 2 * H3), mm([0.5, H3, 0, -H3, 0.5, 0], [0.5, 0, 0, 0, 0.5, 0])), null); }
  type Rule = [string] | [number, number, string, number] | [number, number, number, number, string, number];
  const rules: Rule[] = [["H"], [0, 0, "P", 2], [1, 0, "H", 2], [2, 0, "P", 2], [3, 0, "H", 2], [4, 4, "P", 2], [0, 4, "F", 3], [2, 4, "F", 3], [4, 1, 3, 2, "F", 0], [8, 3, "H", 0], [9, 2, "P", 0], [10, 2, "H", 0], [11, 4, "P", 2], [12, 0, "H", 2], [13, 0, "F", 3], [14, 2, "F", 1], [15, 3, "H", 4], [8, 2, "F", 1], [17, 3, "H", 0], [18, 2, "P", 0], [19, 2, "H", 2], [20, 4, "F", 3], [20, 0, "P", 2], [22, 0, "H", 2], [23, 4, "F", 3], [23, 0, "F", 3], [16, 0, "P", 2], [9, 4, 0, 2, "T", 2], [4, 0, "F", 3]];
  let M: Record<string, Meta> = { H, T, P, F };
  const patchOf = () => {
    const out = new Meta([]);
    for (const r of rules) {
      if (r.length === 1) out.put(ID, M[r[0]]!);
      else if (r.length === 4) {
        const at = out.kids[r[0]]!, poly = at.g!.shape, Pp = tp(at.T, poly[(r[1] + 1) % poly.length]!), Q = tp(at.T, poly[r[1]]!), n = M[r[2]]!, q = n.shape;
        out.put(matchTwo(q[r[3]]!, q[(r[3] + 1) % q.length]!, Pp, Q), n);
      } else {
        const cP = out.kids[r[0]]!, cQ = out.kids[r[2]]!, Pp = tp(cQ.T, cQ.g!.shape[r[3]]!), Q = tp(cP.T, cP.g!.shape[r[1]]!), n = M[r[4]]!, q = n.shape;
        out.put(matchTwo(q[r[5]]!, q[(r[5] + 1) % q.length]!, Pp, Q), n);
      }
    }
    return out;
  };
  const p = patchOf();
  const next = (patch: Meta): Record<string, Meta> => {
    const b1 = patch.pt(8, 2), b2 = patch.pt(21, 2), rb = tp(rotAbout(b1, (-2 * Math.PI) / 3), b2), p72 = patch.pt(7, 2), p252 = patch.pt(25, 2);
    const llc = meet(b1, rb, patch.pt(6, 2), p72);
    let w = sub(patch.pt(6, 2), llc);
    const h: Pt[] = [llc, b1];
    w = tp(ro(-Math.PI / 3), w); h.push(add(h[1]!, w)); h.push(patch.pt(14, 2));
    w = tp(ro(-Math.PI / 3), w); h.push(sub(h[3]!, w)); h.push(patch.pt(6, 2));
    const make = (shape: Pt[], ids: number[]) => { const m = new Meta(shape); for (const i of ids) m.put(patch.kids[i]!.T, patch.kids[i]!.g); return m; };
    const nH = make(h, [0, 9, 16, 27, 26, 6, 1, 8, 10, 15]);
    const nP = make([p72, add(p72, sub(b1, llc)), b1, llc], [7, 2, 3, 4, 28]);
    const nF = make([b2, patch.pt(24, 2), patch.pt(25, 0), p252, add(p252, sub(llc, b1))], [21, 20, 22, 23, 24, 25]);
    const A = h[2]!, B = add(h[1]!, sub(h[4]!, h[5]!)), C = tp(rotAbout(B, -Math.PI / 3), A);
    const nT = make([B, C, A], [11]);
    for (const m of [nH, nP, nF, nT]) m.recentre();
    return { H: nH, T: nT, P: nP, F: nF };
  };
  M = next(p);
  const out: Ring[] = [];
  patchOf().leaves(ID, out);
  // Scale so the short side is 1 and expose the straight-angle vertex in the length-2 side.
  return rescale(out, 2).map((r) => ccw(r)).map((r) => r.flatMap((a, i) => { const b = r[(i + 1) % r.length]!; return dist(a, b) > 1.9 ? [a, mul(add(a, b), 0.5)] : [a]; }));
}
/** Walk the vertex graph and relax every side to a new length: Tile(a,b) for the hat, its odd twin for the spectre. */
export function relength(rings: Ring[], len: (v: Pt) => number): Ring[] {
  const v = new Verts(1e-3), ids = rings.map((r) => r.map((p) => v.id(p))), nb: number[][] = v.pts.map(() => []);
  for (const r of ids) r.forEach((a, i) => { const b = r[(i + 1) % r.length]!; nb[a]!.push(b); nb[b]!.push(a); });
  const pos: (Pt | undefined)[] = v.pts.map(() => undefined), queue = [ids[0]![0]!];
  pos[queue[0]!] = [0, 0];
  for (let q = 0; q < queue.length; q++) {
    const a = queue[q]!;
    for (const b of nb[a]!) if (!pos[b]) { const d = sub(v.pts[b]!, v.pts[a]!), l = Math.hypot(...d); pos[b] = add(pos[a]!, mul(d, len(d) / l)); queue.push(b); }
  }
  // A tile that only touches the walk across a hole in the ragged rim can close wrongly; leave it out.
  return ids.filter((r) => r.every((a, i) => { const b = r[(i + 1) % r.length]!; return pos[a] && pos[b] && Math.abs(dist(pos[a]!, pos[b]!) - len(sub(v.pts[b]!, v.pts[a]!))) < 1e-3; })).map((r) => r.map((i) => pos[i]!));
}
export const hatFamily = (a: number, b: number) => relength(hats(), (d) => (Math.hypot(...d) < 1.3 ? a : b));

/* ---------- spectre ---------- */
export function spectres(levels = 3): Ring[] {
  const r = H3, S: Ring = [[0, 0], [1, 0], [1.5, -r], [1.5 + r, 0.5 - r], [1.5 + r, 1.5 - r], [2.5 + r, 1.5 - r], [3 + r, 1.5], [3, 2], [3 - r, 1.5], [2.5 - r, 1.5 + r], [1.5 - r, 1.5 + r], [0.5 - r, 1.5 + r], [-r, 1.5], [0, 1]];
  type Node = { quad: Pt[]; kids: { T: A6; n: Node | null }[] };
  const names = ["Delta", "Theta", "Lambda", "Xi", "Pi", "Sigma", "Phi", "Psi"], quad = [S[3]!, S[5]!, S[7]!, S[11]!];
  let sys: Record<string, Node> = Object.fromEntries(names.map((n) => [n, { quad, kids: [{ T: ID, n: null }] }]));
  sys.Gamma = { quad, kids: [{ T: ID, n: null }, { T: mm(tr(...S[8]!), ro(Math.PI / 6)), n: null }] };
  const rules: Record<string, (string | null)[]> = {
    Gamma: ["Pi", "Delta", null, "Theta", "Sigma", "Xi", "Phi", "Gamma"], Delta: ["Xi", "Delta", "Xi", "Phi", "Sigma", "Pi", "Phi", "Gamma"],
    Theta: ["Psi", "Delta", "Pi", "Phi", "Sigma", "Pi", "Phi", "Gamma"], Lambda: ["Psi", "Delta", "Xi", "Phi", "Sigma", "Pi", "Phi", "Gamma"],
    Xi: ["Psi", "Delta", "Pi", "Phi", "Sigma", "Psi", "Phi", "Gamma"], Pi: ["Psi", "Delta", "Xi", "Phi", "Sigma", "Psi", "Phi", "Gamma"],
    Sigma: ["Xi", "Delta", "Xi", "Phi", "Sigma", "Pi", "Lambda", "Gamma"], Phi: ["Psi", "Delta", "Psi", "Phi", "Sigma", "Pi", "Phi", "Gamma"],
    Psi: ["Psi", "Delta", "Psi", "Phi", "Sigma", "Psi", "Phi", "Gamma"],
  };
  for (let l = 0; l < levels; l++) {
    const q = sys.Delta!.quad, R: A6 = [-1, 0, 0, 0, 1, 0];
    let ts: A6[] = [ID], total = 0, rotation = ID, tq = q;
    for (const [ang, from, to] of [[60, 3, 1], [0, 2, 0], [60, 3, 1], [60, 3, 1], [0, 2, 0], [60, 3, 1], [-120, 3, 3]] as const) {
      if (ang) { total += ang; rotation = ro(rad(total)); tq = q.map((p) => tp(rotation, p)); }
      const d = sub(tp(ts[ts.length - 1]!, q[from]!), tq[to]!);
      ts.push(mm(tr(...d), rotation));
    }
    ts = ts.map((t) => mm(R, t));
    const sq = [tp(ts[6]!, q[2]!), tp(ts[5]!, q[1]!), tp(ts[3]!, q[2]!), tp(ts[0]!, q[1]!)];
    const prev = sys;
    sys = Object.fromEntries(Object.entries(rules).map(([n, subs]) => [n, { quad: sq, kids: subs.flatMap((s, i) => (s ? [{ T: ts[i]!, n: prev[s]! }] : [])) }]));
  }
  const out: Ring[] = [], walk = (n: Node, T: A6) => { for (const k of n.kids) { const M = mm(T, k.T); if (k.n) walk(k.n, M); else out.push(ccw(S.map((p) => tp(M, p)))); } };
  walk(sys.Delta!, ID);
  return out;
}
/** Sides of the spectre in one half of its twelve directions grow to root three: hats and turtles, all one hand. */
export function hatTurtle(): Ring[] {
  return relength(spectres(), (d) => { const k = Math.round((Math.atan2(d[1], d[0]) * 180) / Math.PI / 30); return ((k % 2) + 2) % 2 ? S3 : 1; });
}

/* ---------- Penrose P1 ---------- */
/**
 * Pentagons centred on the first and last vertex classes of the rhomb tiling, alternately turned, meet side to side.
 * The gaps they leave are exactly the stars, boats and diamonds.
 */
export function penroseP1(): Ring[] {
  const { rings, index } = penroseIndexed(13), v = new Verts(1e-3), edges = new Map<string, [number, number]>(), seen = new Verts(1e-3);
  rings.forEach((ring, t) => ring.forEach((p, i) => {
    const c = index[t]![i]!, n = seen.pts.length;
    if ((c !== 1 && c !== 4) || seen.id(p) < n) return;
    const ids = range(5).map((k) => v.id(add(p, polar(1, 72 * k + (c === 4 ? 0 : 36)))));
    ids.forEach((a, k) => { const b = ids[(k + 1) % 5]!; edges.set(a < b ? `${a},${b}` : `${b},${a}`, [a, b]); });
  }));
  return faces(v.pts, [...edges.values()], 10);
}
export { PHI, S3 };
