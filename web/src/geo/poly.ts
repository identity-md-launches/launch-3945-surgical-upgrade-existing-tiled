/** Plane geometry shared by the tile catalog, the game and the exporters. Rings are counter-clockwise. */
export type Pt = readonly [number, number];
export type Ring = Pt[];
export interface Pose { proto: number; x: number; y: number; deg: number; flip: boolean }

export const TAU = Math.PI * 2;
export const rad = (d: number) => (d * Math.PI) / 180;
export const add = (a: Pt, b: Pt): Pt => [a[0] + b[0], a[1] + b[1]];
export const sub = (a: Pt, b: Pt): Pt => [a[0] - b[0], a[1] - b[1]];
export const mul = (a: Pt, k: number): Pt => [a[0] * k, a[1] * k];
export const cross = (a: Pt, b: Pt) => a[0] * b[1] - a[1] * b[0];
export const dist = (a: Pt, b: Pt) => Math.hypot(a[0] - b[0], a[1] - b[1]);
export const rot = (p: Pt, a: number): Pt => {
  const c = Math.cos(a), s = Math.sin(a);
  return [c * p[0] - s * p[1], s * p[0] + c * p[1]];
};
export const norm360 = (d: number) => { const v = ((d % 360) + 360) % 360; return v > 359.999999 ? 0 : v; };

export function area(r: Ring) {
  let a = 0;
  for (let i = 0; i < r.length; i++) a += cross(r[i]!, r[(i + 1) % r.length]!);
  return a / 2;
}
export function centroid(r: Ring): Pt {
  let x = 0, y = 0, a = 0;
  const o = r[0]!;
  for (let i = 0; i < r.length; i++) {
    const p = sub(r[i]!, o), q = sub(r[(i + 1) % r.length]!, o), c = cross(p, q);
    x += (p[0] + q[0]) * c; y += (p[1] + q[1]) * c; a += c;
  }
  return [o[0] + x / (3 * a), o[1] + y / (3 * a)];
}
export const ccw = (r: Ring): Ring => (area(r) < 0 ? [...r].reverse() : r);

/** Local outline to world: reflect across the local Y axis first, then rotate, then translate (contract order). */
export function place(proto: Ring, p: Pose): Ring {
  const a = rad(p.deg), c = Math.cos(a), s = Math.sin(a);
  const out = proto.map(([x, y]): Pt => {
    const u = p.flip ? -x : x;
    return [c * u - s * y + p.x, s * u + c * y + p.y];
  });
  return p.flip ? out.reverse() : out;
}

/** Split every edge that is a whole multiple of `unit` so partly shared sides still meet vertex to vertex. */
export function subdivide(r: Ring, unit: number): Ring {
  const out: Pt[] = [];
  r.forEach((p, i) => {
    const q = r[(i + 1) % r.length]!, len = dist(p, q), k = Math.round(len / unit);
    out.push(p);
    if (k > 1 && Math.abs(len / unit - k) < 1e-4) for (let j = 1; j < k; j++) out.push(add(p, mul(sub(q, p), j / k)));
  });
  return out;
}
/** Drop vertices that lie on a straight side. */
export function simplify(r: Ring, eps = 1e-6): Ring {
  return r.filter((p, i) => {
    const a = r[(i - 1 + r.length) % r.length]!, b = r[(i + 1) % r.length]!;
    return Math.abs(cross(sub(p, a), sub(b, p))) > eps * (1 + dist(a, p) * dist(p, b));
  });
}

export function inside(p: Pt, r: Ring) {
  let hit = false;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) {
    const a = r[i]!, b = r[j]!;
    if (a[1] > p[1] !== b[1] > p[1] && p[0] < ((b[0] - a[0]) * (p[1] - a[1])) / (b[1] - a[1]) + a[0]) hit = !hit;
  }
  return hit;
}
/** Points a hair inside each side: they expose overlaps in which no two sides cross. */
export function innerPoints(r: Ring, inset: number): Pt[] {
  const out: Pt[] = [];
  r.forEach((a, i) => {
    const b = r[(i + 1) % r.length]!, d = dist(a, b);
    const n: Pt = [-(b[1] - a[1]) / d, (b[0] - a[0]) / d];
    const p: Pt = [(a[0] + b[0]) / 2 + n[0] * inset, (a[1] + b[1]) / 2 + n[1] * inset];
    if (inside(p, r)) out.push(p);
  });
  const c = centroid(r);
  if (inside(c, r)) out.push(c);
  return out;
}
const crosses = (a: Pt, b: Pt, c: Pt, d: Pt, eps: number) => {
  const ab = sub(b, a), cd = sub(d, c), l1 = Math.hypot(...ab), l2 = Math.hypot(...cd);
  const s1 = cross(ab, sub(c, a)) / l1, s2 = cross(ab, sub(d, a)) / l1;
  const s3 = cross(cd, sub(a, c)) / l2, s4 = cross(cd, sub(b, c)) / l2;
  return ((s1 > eps && s2 < -eps) || (s1 < -eps && s2 > eps)) && ((s3 > eps && s4 < -eps) || (s3 < -eps && s4 > eps));
};
export const ringsCross = (a: Ring, b: Ring, eps: number) => {
  for (let i = 0; i < a.length; i++) for (let j = 0; j < b.length; j++)
    if (crosses(a[i]!, a[(i + 1) % a.length]!, b[j]!, b[(j + 1) % b.length]!, eps)) return true;
  return false;
};
export interface Body { ring: Ring; c: Pt; r: number; inner: Pt[] }
export function body(ring: Ring, tol: number): Body {
  const c = centroid(ring);
  return { ring, c, r: Math.max(...ring.map((p) => dist(p, c))), inner: innerPoints(ring, tol * 4) };
}
export function overlaps(a: Body, b: Body, tol: number) {
  if (dist(a.c, b.c) > a.r + b.r - tol) return false;
  return a.inner.some((p) => inside(p, b.ring)) || b.inner.some((p) => inside(p, a.ring)) || ringsCross(a.ring, b.ring, tol);
}
export const contained = (a: Body, region: Ring, tol: number) =>
  a.inner.every((p) => inside(p, region)) && !ringsCross(a.ring, region, tol);

export const key = (p: Pt, q: number) => `${Math.round(p[0] / q)},${Math.round(p[1] / q)}`;
/** Vertex ids that tolerate floating point drift across rounding boundaries. */
export class Verts {
  pts: Pt[] = [];
  private map = new Map<string, number>();
  constructor(private q: number) {}
  id(p: Pt) {
    const x = Math.floor(p[0] / this.q), y = Math.floor(p[1] / this.q);
    for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
      const k = this.map.get(`${x + i},${y + j}`);
      if (k !== undefined && dist(this.pts[k]!, p) < this.q) return k;
    }
    this.pts.push(p);
    this.map.set(`${x},${y}`, this.pts.length - 1);
    return this.pts.length - 1;
  }
}
export interface Edge { a: Pt; b: Pt; tile: number }
/** Sides with no matching neighbour, plus the tile adjacency found on the way. */
export function boundary(rings: Ring[], q: number) {
  const v = new Verts(q), seen = new Map<string, Edge>();
  const near: Set<number>[] = rings.map(() => new Set());
  rings.forEach((r, tile) => {
    const ids = r.map((p) => v.id(p));
    ids.forEach((a, i) => {
      const b = ids[(i + 1) % ids.length]!, twin = seen.get(`${b}>${a}`);
      if (twin) { near[tile]!.add(twin.tile); near[twin.tile]!.add(tile); seen.delete(`${b}>${a}`); }
      else seen.set(`${a}>${b}`, { a: v.pts[a]!, b: v.pts[b]!, tile });
    });
  });
  return { open: seen, near };
}
/** The single closed silhouette of a joined patch, or a reason there is none. */
export function silhouette(rings: Ring[], q: number): { ring?: Ring; why?: string } {
  if (!rings.length) return { why: "Lay at least one tile first." };
  const { open } = boundary(rings, q), next = new Map<string, string>();
  const pts = new Map<string, Pt>();
  for (const [k, e] of open) {
    const [a, b] = k.split(">") as [string, string];
    if (next.has(a)) return { why: "The outline touches itself at a corner. Fill the pinch, then try again." };
    next.set(a, b); pts.set(a, e.a);
  }
  const start = next.keys().next().value!;
  const ring: Pt[] = [];
  let at = start;
  do { ring.push(pts.get(at)!); at = next.get(at)!; } while (at !== start && at !== undefined && ring.length <= next.size);
  if (ring.length !== next.size) return { why: "The tiles must form one joined shape with no holes." };
  return { ring: simplify(ring, 1e-3) };
}

/** Faces of a planar straight-line graph given by vertices and undirected edges; the outer face is dropped. */
export function faces(pts: Pt[], edges: [number, number][], maxSides = 14): Ring[] {
  const nb: number[][] = pts.map(() => []);
  for (const [a, b] of edges) { nb[a]!.push(b); nb[b]!.push(a); }
  const ang = (a: number, b: number) => Math.atan2(pts[b]![1] - pts[a]![1], pts[b]![0] - pts[a]![0]);
  nb.forEach((n, i) => n.sort((a, b) => ang(i, a) - ang(i, b)));
  const used = new Set<string>(), out: Ring[] = [];
  for (let s = 0; s < pts.length; s++) for (const t of nb[s]!) {
    if (used.has(`${s}>${t}`)) continue;
    const ids: number[] = [];
    let a = s, b = t;
    while (!used.has(`${a}>${b}`)) {
      used.add(`${a}>${b}`); ids.push(a);
      const n = nb[b]!, i = n.indexOf(a);
      const c = n[(i - 1 + n.length) % n.length]!;
      a = b; b = c;
    }
    const ring = ids.map((i) => pts[i]!);
    if (ring.length >= 3 && ring.length <= maxSides && area(ring) > 1e-6) out.push(ring);
  }
  return out;
}

/** Match raw rings to a minimal dictionary of outlines: rotations first, reflections only when needed. */
export function classify(rings: Ring[]): { protos: Ring[]; poses: Pose[] } {
  const protos: Ring[] = [], poses: Pose[] = [];
  const near = (a: number, b: number) => Math.abs(a - b) < 1e-3;
  const fit = (proto: Ring, ring: Ring, c: Pt, flip: boolean): Pose | null => {
    const src = flip ? proto.map(([x, y]): Pt => [-x, y]).reverse() : proto, n = ring.length;
    if (src.length !== n) return null;
    for (let k = 0; k < n; k++) {
      const p = sub(ring[k]!, c), s = src[0]!;
      if (!near(Math.hypot(...p), Math.hypot(...s))) continue;
      const a = Math.atan2(p[1], p[0]) - Math.atan2(s[1], s[0]);
      if (src.every((q, i) => dist(add(rot(q, a), c), ring[(k + i) % n]!) < 2e-3))
        return { proto: 0, x: c[0], y: c[1], deg: norm360(Math.round((a * 180) / Math.PI * 1e7) / 1e7), flip };
    }
    return null;
  };
  for (const raw of rings) {
    const ring = ccw(raw), c = centroid(ring);
    let hit: Pose | null = null;
    for (const flip of [false, true]) for (let i = 0; i < protos.length && !hit; i++) {
      const p = fit(protos[i]!, ring, c, flip);
      if (p) hit = { ...p, proto: i };
    }
    if (!hit) { protos.push(ring.map((p) => sub(p, c))); hit = { proto: protos.length - 1, x: c[0], y: c[1], deg: 0, flip: false }; }
    poses.push(hit);
  }
  return { protos, poses };
}

type Tri = [Pt, Pt, Pt];
/** A fan of signed triangles: added up, they cover any simple ring exactly, concave ones too. */
const fan = (r: Ring) => r.slice(1, -1).map((p, i) => { const t: Tri = [r[0]!, p, r[i + 2]!], s = Math.sign(area(t)); return { t: (s < 0 ? [t[0], t[2], t[1]] : t) as Tri, s }; }).filter((x) => x.s);
const clip = (a: Tri, b: Tri) => {
  let out: Pt[] = a;
  for (let i = 0; i < 3 && out.length; i++) {
    const p = b[i]!, d = sub(b[(i + 1) % 3]!, p), src = out;
    out = [];
    src.forEach((u, k) => {
      const v = src[(k + 1) % src.length]!, su = cross(d, sub(u, p)), sv = cross(d, sub(v, p));
      if (su >= 0) out.push(u);
      if (su >= 0 !== sv >= 0) out.push(add(u, mul(sub(v, u), su / (su - sv))));
    });
  }
  return out.length < 3 ? 0 : area(out);
};
/** The area two simple rings share. */
export function shared(a: Ring, b: Ring) {
  const fb = fan(b);
  let n = 0;
  for (const p of fan(a)) for (const q of fb) n += p.s * q.s * clip(p.t, q.t);
  return Math.abs(n);
}
