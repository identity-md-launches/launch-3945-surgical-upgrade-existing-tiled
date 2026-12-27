/** planes-v1 wire format: big-endian int16 coordinates, whole degrees, bit 15 of the outline index for reflection. */
import { cross, dist, place, simplify, sub, type Pose, type Pt, type Ring } from "./poly";

export type Hex = `0x${string}`;
export const MAX_TILES = 128, MAX_VERTICES = 128, MAX_OUTLINES = 16;
export const toHex = (b: Uint8Array): Hex => `0x${Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("")}`;
export const fromHex = (h: string) => {
  if (!/^0x(?:[0-9a-fA-F]{2})*$/.test(h)) throw new TypeError("Expected whole bytes of hex");
  return Uint8Array.from(h.slice(2).match(/../g) ?? [], (b) => parseInt(b, 16));
};
const whole = (v: number, lo: number, hi: number, what: string) => {
  if (!Number.isInteger(v) || v < lo || v > hi) throw new RangeError(`${what} must be a whole number from ${lo} to ${hi}`);
  return v;
};
export function packPoses(poses: Pose[]): Hex {
  if (poses.length < 1 || poses.length > MAX_TILES) throw new RangeError("Use 1 to 128 tiles");
  const data = new Uint8Array(poses.length * 8), v = new DataView(data.buffer);
  poses.forEach((p, i) => {
    v.setUint16(i * 8, whole(p.proto, 0, 15, "Outline") | (p.flip ? 0x8000 : 0));
    v.setInt16(i * 8 + 2, whole(p.x, -32768, 32767, "x"));
    v.setInt16(i * 8 + 4, whole(p.y, -32768, 32767, "y"));
    v.setUint16(i * 8 + 6, whole(p.deg, 0, 359, "Angle"));
  });
  return toHex(data);
}
export function unpackPoses(h: string): Pose[] {
  const d = fromHex(h), v = new DataView(d.buffer);
  return Array.from({ length: d.length >> 3 }, (_, i) => {
    const raw = v.getUint16(i * 8);
    return { proto: raw & 0x7fff, flip: (raw & 0x8000) !== 0, x: v.getInt16(i * 8 + 2), y: v.getInt16(i * 8 + 4), deg: v.getUint16(i * 8 + 6) };
  });
}
export function packRing(r: Ring): Hex {
  if (r.length < 3 || r.length > MAX_VERTICES) throw new RangeError("An outline needs 3 to 128 corners");
  const data = new Uint8Array(r.length * 4), v = new DataView(data.buffer);
  r.forEach(([x, y], i) => { v.setInt16(i * 4, whole(x, -32768, 32767, "x")); v.setInt16(i * 4 + 2, whole(y, -32768, 32767, "y")); });
  return toHex(data);
}
export function unpackRing(h: string): Ring {
  const d = fromHex(h), v = new DataView(d.buffer);
  return Array.from({ length: d.length >> 2 }, (_, i): Pt => [v.getInt16(i * 4), v.getInt16(i * 4 + 2)]);
}
const z = (n: number) => (Object.is(n, -0) ? 0 : n);
export const roundRing = (r: Ring): Ring => r.map(([x, y]): Pt => [z(Math.round(x)), z(Math.round(y))]).filter((p, i, a) => { const q = a[(i + 1) % a.length]!; return p[0] !== q[0] || p[1] !== q[1]; });

/** The contract's rule: one ring, no repeated corner, no crossing or doubling back, some area. */
export function isSimpleRing(r: Ring) {
  const n = r.length;
  if (n < 3 || n > MAX_VERTICES) return false;
  const side = (a: Pt, b: Pt, c: Pt) => Math.sign(cross(sub(b, a), sub(c, a)));
  const on = (a: Pt, b: Pt, p: Pt) => Math.min(a[0], b[0]) <= p[0] && p[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= p[1] && p[1] <= Math.max(a[1], b[1]);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    const a = r[i]!, b = r[(i + 1) % n]!, p = r[(i - 1 + n) % n]!;
    sum += cross(a, b);
    if (a[0] === b[0] && a[1] === b[1]) return false;
    const u = sub(p, a), w = sub(b, a);
    if (cross(u, w) === 0 && u[0] * w[0] + u[1] * w[1] > 0) return false;
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const c = r[j]!, d = r[(j + 1) % n]!, s1 = side(a, b, c), s2 = side(a, b, d), s3 = side(c, d, a), s4 = side(c, d, b);
      if (s1 !== s2 && s3 !== s4) return false;
      if ((s1 === 0 && on(a, b, c)) || (s2 === 0 && on(a, b, d)) || (s3 === 0 && on(c, d, a)) || (s4 === 0 && on(c, d, b))) return false;
    }
  }
  return sum !== 0;
}

export interface Payload { setIndex: number; poses: Pose[]; outlines: Ring[]; drift: number }
/** Quantize a played plane to the contract's whole units and report the largest corner movement that causes. */
export function toPayload(setIndex: number, outlines: Ring[], tiles: Pose[], keepOrigin = false): Payload {
  if (!tiles.length) throw new RangeError("Lay at least one tile first");
  if (tiles.length > MAX_TILES) throw new RangeError("A minted plane holds up to 128 tiles");
  const used = [...new Set(tiles.map((t) => t.proto))].sort((a, b) => a - b), rounded = used.map((i) => roundRing(outlines[i]!));
  const mid = (k: "x" | "y") => (keepOrigin ? 0 : Math.round((Math.min(...tiles.map((t) => t[k])) + Math.max(...tiles.map((t) => t[k]))) / 2));
  const ox = mid("x"), oy = mid("y");
  let drift = 0;
  const poses = tiles.map((t): Pose => {
    const q = { proto: used.indexOf(t.proto), x: z(Math.round(t.x) - ox), y: z(Math.round(t.y) - oy), deg: Math.round(t.deg) % 360, flip: t.flip };
    const a = place(outlines[t.proto]!, t), b = place(rounded[q.proto]!, q);
    if (a.length === b.length) a.forEach((p, i) => { drift = Math.max(drift, dist([p[0] - ox, p[1] - oy], b[i]!)); });
    return q;
  });
  if (rounded.length > MAX_OUTLINES || rounded.reduce((n, r) => n + r.length, 0) > MAX_VERTICES || !rounded.every(isSimpleRing)) throw new RangeError("These outlines do not fit the contract's limits");
  return { setIndex, poses, outlines: rounded, drift };
}
export function toLevel(ring: Ring): Ring {
  const r = roundRing(simplify(ring, 1e-3));
  if (r.length > MAX_VERTICES) throw new RangeError(`The outline has ${r.length} corners. The contract accepts up to 128, so use fewer tiles.`);
  if (!isSimpleRing(r)) throw new RangeError("The outline touches itself. Fill the pinched corner first.");
  return r;
}
