// scoring/geometry.mjs
// Zero-dependency tile geometry for the bloom scorer. No network, no runtime deps.
// Contract: tile = {id, polygon:[[x,y],...]}, polygons already in world board units.
// Rules, tolerances and error behaviour are documented in docs/GEOMETRY.md.

export const COINCIDENCE_TOL = 0.3;  // board units: points closer than this coincide
export const STRAIGHT_TOL_DEG = 0.5; // vertex with angle 180 +/- this is deleted
export const CORNER_TOL_DEG = 1.5;   // closure sum 360 +/- this; also max per-gap/overlap
export const V_TABLE = Object.freeze([0, 30, 40, 50, 55, 60, 65]); // flat after index 6

const TOL = COINCIDENCE_TOL;
const RAD = 180 / Math.PI;

const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
const cross = (a, b) => a[0] * b[1] - a[1] * b[0];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
const mod360 = d => ((d % 360) + 360) % 360;
const dirDeg = v => mod360(Math.atan2(v[1], v[0]) * RAD);
// CCW angle in degrees from vector `from` to vector `to`, in [0, 360)
const ccwDeg = (from, to) => mod360(Math.atan2(cross(from, to), dot(from, to)) * RAD);

function toPoint(p, where) {
  if (!Array.isArray(p) || p.length < 2) throw new TypeError(`${where}: point must be [x,y]`);
  const x = p[0];
  const y = p[1];
  if (typeof x !== 'number' || typeof y !== 'number') throw new TypeError(`${where}: coordinates must be numbers`);
  if (!Number.isFinite(x) || !Number.isFinite(y)) throw new RangeError(`${where}: coordinates must be finite`);
  return [x, y];
}

/**
 * Canonical outline: CCW (positive shoelace area), no repeated closing point,
 * coincident consecutive points merged (within TOL), straight vertices (angle
 * 180 +/- STRAIGHT_TOL_DEG) deleted, and starting at the lowest (x, then y) corner.
 * Throws TypeError for bad shapes, RangeError for non-finite or degenerate input.
 */
export function normaliseOutline(points) {
  if (!Array.isArray(points)) throw new TypeError('normaliseOutline: points must be an array');
  const raw = points.map((p, i) => toPoint(p, `normaliseOutline point ${i}`));
  const merged = [];
  for (const p of raw) if (!merged.length || dist(merged[merged.length - 1], p) > TOL) merged.push(p);
  while (merged.length > 1 && dist(merged[merged.length - 1], merged[0]) <= TOL) merged.pop();

  let pts = merged;
  let removed = true;
  while (removed && pts.length >= 3) {
    removed = false;
    for (let i = 0; i < pts.length && pts.length >= 3; i++) {
      const n = pts.length;
      const u = pts[(i + n - 1) % n];
      const v = pts[i];
      const w = pts[(i + 1) % n];
      const a = sub(u, v);
      const b = sub(w, v);
      const unsigned = Math.atan2(Math.abs(cross(a, b)), dot(a, b)) * RAD;
      if (Math.abs(unsigned - 180) <= STRAIGHT_TOL_DEG) {
        pts.splice(i, 1);
        removed = true;
        i--;
      }
    }
  }
  if (pts.length < 3) throw new RangeError('normaliseOutline: fewer than 3 corners after cleanup (degenerate)');

  let area2 = 0;
  for (let i = 0; i < pts.length; i++) area2 += cross(pts[i], pts[(i + 1) % pts.length]);
  if (Math.abs(area2) <= 1e-9) throw new RangeError('normaliseOutline: zero-area outline');
  if (area2 < 0) pts = pts.reverse();

  let s = 0;
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[s];
    if (p[0] < q[0] || (p[0] === q[0] && p[1] < q[1])) s = i;
  }
  return pts.slice(s).concat(pts.slice(0, s));
}

/**
 * Canonical kind of a corner from its sector angles (degrees, spatial cyclic order).
 * Each angle rounds half-up to an integer; the kind is the lexicographically smallest
 * hyphen-joined string over all rotations and the reversal. Identity is not used.
 */
export function kindKey(angles) {
  if (!Array.isArray(angles) || angles.length === 0) throw new TypeError('kindKey: angles must be a non-empty array');
  const r = angles.map(a => {
    if (typeof a !== 'number' || !Number.isFinite(a)) throw new TypeError('kindKey: angles must be finite numbers');
    return Math.floor(a + 0.5);
  });
  const n = r.length;
  const rev = r.slice().reverse();
  let best = null;
  for (const seq of [r, rev]) {
    for (let k = 0; k < n; k++) {
      const s = seq.slice(k).concat(seq.slice(0, k)).join('-');
      if (best === null || s < best) best = s;
    }
  }
  return best;
}

function prepareTiles(tiles) {
  if (!Array.isArray(tiles)) throw new TypeError('tiles must be an array of {id, polygon}');
  return tiles.map((t, i) => {
    if (!t || typeof t !== 'object' || t.id === undefined) throw new TypeError(`tile ${i}: needs an id`);
    if (!Array.isArray(t.polygon)) throw new TypeError(`tile ${i}: polygon must be an array`);
    const poly = normaliseOutline(t.polygon);
    const n = poly.length;
    const edges = poly.map((a, k) => [a, poly[(k + 1) % n]]);
    const corners = poly.map((v, k) => {
      const u = poly[(k + n - 1) % n];
      const w = poly[(k + 1) % n];
      // Interior wedge of a CCW polygon runs CCW from (w - v) to (u - v).
      return { start: dirDeg(sub(w, v)), size: ccwDeg(sub(w, v), sub(u, v)) };
    });
    const xs = poly.map(p => p[0]);
    const ys = poly.map(p => p[1]);
    const box = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
    return { id: t.id, poly, edges, corners, box };
  });
}

// Single-linkage clustering of points within TOL (grid-hashed). Components do not
// depend on input order; members are summed in sorted order so the centroid is stable.
function clusterPoints(list) {
  const pts = list.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const n = pts.length;
  const parent = Array.from({ length: n }, (_, i) => i);
  const find = i => {
    while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; }
    return i;
  };
  const union = (i, j) => {
    const a = find(i);
    const b = find(j);
    if (a !== b) { if (a < b) parent[b] = a; else parent[a] = b; }
  };
  const grid = new Map();
  for (let i = 0; i < n; i++) {
    const cx = Math.floor(pts[i][0] / TOL);
    const cy = Math.floor(pts[i][1] / TOL);
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const bucket = grid.get(`${cx + dx},${cy + dy}`);
        if (!bucket) continue;
        for (const j of bucket) if (dist(pts[i], pts[j]) <= TOL) union(i, j);
      }
    }
    const k = `${cx},${cy}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(i);
  }
  const groups = new Map();
  for (let i = 0; i < n; i++) {
    const r = find(i);
    if (!groups.has(r)) groups.set(r, { sx: 0, sy: 0, c: 0 });
    const g = groups.get(r);
    g.sx += pts[i][0];
    g.sy += pts[i][1];
    g.c++;
  }
  return [...groups.values()]
    .map(g => [g.sx / g.c, g.sy / g.c])
    .sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

// Sector a tile covers around point p: a true vertex gives its interior wedge;
// a point in the interior of one of its edges gives the 180-degree interior half-plane.
function tileSector(p, t) {
  let best = -1;
  let bestD = Infinity;
  for (let k = 0; k < t.poly.length; k++) {
    const d = dist(p, t.poly[k]);
    if (d <= TOL && d < bestD) { bestD = d; best = k; }
  }
  if (best >= 0) return { start: t.corners[best].start, size: t.corners[best].size, vertex: true };
  let edge = null;
  bestD = Infinity;
  for (const [a, b] of t.edges) {
    const ab = sub(b, a);
    const len2 = dot(ab, ab);
    const s = dot(sub(p, a), ab) / len2;
    if (s <= 0 || s >= 1) continue;
    if (dist(p, a) <= TOL || dist(p, b) <= TOL) continue;
    const foot = [a[0] + ab[0] * s, a[1] + ab[1] * s];
    const d = dist(p, foot);
    if (d <= TOL && d < bestD) { bestD = d; edge = ab; }
  }
  if (edge) return { start: dirDeg(edge), size: 180, vertex: false };
  return null;
}

// Sorted by start angle (spatial cyclic order).
function orderSectors(sectors) {
  return sectors.slice().sort((p, q) => p.start - q.start || p.size - q.size);
}

// True when ordered sectors tile the full circle: sum 360 +/- CORNER_TOL_DEG and every
// consecutive gap (negative = overlap) within CORNER_TOL_DEG. Gaps and overlaps reject.
function tilesFully(ordered) {
  if (ordered.length < 2) return false;
  let total = 0;
  for (const s of ordered) total += s.size;
  if (Math.abs(total - 360) > CORNER_TOL_DEG) return false;
  for (let i = 0; i < ordered.length; i++) {
    const cur = ordered[i];
    const nxt = ordered[(i + 1) % ordered.length];
    const gap = mod360(nxt.start - (cur.start + cur.size) + 180) - 180;
    if (Math.abs(gap) > CORNER_TOL_DEG) return false;
  }
  return true;
}

/**
 * Closed corners: [{x, y, kind}] where a point is a true vertex of >= 1 tile and the
 * incident sectors (straight vertices removed, edge interiors counted as 180) tile
 * 360 +/- CORNER_TOL_DEG with no gap or overlap. Sorted by x, then y, then kind.
 */
export function closedCorners(tiles) {
  const T = prepareTiles(tiles);
  const raw = [];
  for (const t of T) for (const v of t.poly) raw.push(v);
  const out = [];
  for (const p of clusterPoints(raw)) {
    const sectors = [];
    let hasVertex = false;
    for (const t of T) {
      if (p[0] < t.box[0] - TOL || p[0] > t.box[2] + TOL || p[1] < t.box[1] - TOL || p[1] > t.box[3] + TOL) continue;
      const s = tileSector(p, t);
      if (s) {
        sectors.push(s);
        if (s.vertex) hasVertex = true;
      }
    }
    if (!hasVertex) continue;
    const ordered = orderSectors(sectors);
    if (!tilesFully(ordered)) continue;
    out.push({ x: p[0], y: p[1], kind: kindKey(ordered.map(s => s.size)) });
  }
  out.sort((a, b) => a.x - b.x || a.y - b.y || (a.kind < b.kind ? -1 : a.kind > b.kind ? 1 : 0));
  return out;
}

const vOf = n => V_TABLE[Math.min(n, V_TABLE.length - 1)];

/** P = sum over kinds of V(count_k). Returns {P, kinds: {kind: count}} (kinds sorted). */
export function bloomPotential(tiles) {
  const counts = new Map();
  for (const c of closedCorners(tiles)) counts.set(c.kind, (counts.get(c.kind) || 0) + 1);
  const kinds = {};
  let P = 0;
  for (const k of [...counts.keys()].sort()) {
    const n = counts.get(k);
    kinds[k] = n;
    P += vOf(n);
  }
  return { P, kinds };
}

function liveGraph(adjacency, liveIds) {
  if (!adjacency || typeof adjacency !== 'object') throw new TypeError('adjacency must be a record of id -> neighbour ids');
  if (!Array.isArray(liveIds)) throw new TypeError('liveIds must be an array of string ids');
  const live = new Set();
  for (const id of liveIds) {
    if (typeof id !== 'string') throw new TypeError('liveIds must be strings');
    live.add(id);
  }
  const nb = new Map();
  for (const id of live) nb.set(id, new Set());
  for (const a of live) {
    if (!Object.hasOwn(adjacency, a)) continue;
    const list = adjacency[a];
    if (!Array.isArray(list)) throw new TypeError(`adjacency[${a}] must be an array`);
    for (const b of list) {
      if (b !== a && live.has(b)) { nb.get(a).add(b); nb.get(b).add(a); }
    }
  }
  return { live, nb };
}

// Connected components over live IDs only (absent IDs excluded). Each sorted; list sorted
// by smallest member. Adjacency is treated as undirected.
function compsFrom(live, nb) {
  const seen = new Set();
  const out = [];
  for (const start of [...live].sort()) {
    if (seen.has(start)) continue;
    seen.add(start);
    const comp = [];
    const stack = [start];
    while (stack.length) {
      const x = stack.pop();
      comp.push(x);
      for (const y of nb.get(x)) if (!seen.has(y)) { seen.add(y); stack.push(y); }
    }
    out.push(comp.sort());
  }
  return out;
}

export function components(adjacency, liveIds) {
  const { live, nb } = liveGraph(adjacency, liveIds);
  return compsFrom(live, nb);
}

export function islands(adjacency, liveIds) {
  return components(adjacency, liveIds).filter(c => c.length >= 1 && c.length <= 2);
}

/** True when every live component is a clique (every pair adjacent). Empty => true. */
export function allComplete(adjacency, liveIds) {
  const { live, nb } = liveGraph(adjacency, liveIds);
  return compsFrom(live, nb).every(c =>
    c.every((a, i) => c.every((b, j) => i === j || nb.get(a).has(b))));
}
