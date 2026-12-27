/** The 43 tile sets. An index is written into every minted token, so entries must never be reordered. */
import * as g from "./generators";
import { area, boundary, centroid, classify, dist, mul, sub, subdivide, type Pose, type Pt, type Ring } from "./poly";

export type Family = "Aperiodic" | "Substitution" | "Uniform" | "Dual" | "Polyomino";
export interface SetInfo { index: number; name: string; family: Family; note: string; protos: number; make: () => Ring[]; unit?: number }

const hex = (n: number): Pt => [Math.cos((n * Math.PI) / 3), Math.sin((n * Math.PI) / 3)];
const tri = (i: number, j: number): Pt => [i + j / 2, (j * Math.sqrt(3)) / 2];
const SPHINX: Ring = [tri(0, 0), tri(3, 0), tri(2, 1), tri(1, 1), tri(0, 2)];
const HALF_HEX: Ring = [[-1, 0], [1, 0], hex(1), hex(2)];
const poly = (...rows: string[]) => g.outline(g.cells(rows));

const list: Omit<SetInfo, "index">[] = [
  { name: "Hat", family: "Aperiodic", note: "The 2023 einstein: one shape, one tile in seven mirrored", protos: 1, make: () => g.hatFamily(1, g.S3) },
  { name: "Turtle", family: "Aperiodic", note: "The hat with its long and short sides exchanged", protos: 1, make: () => g.hatFamily(g.S3, 1) },
  { name: "Spectre", family: "Aperiodic", note: "One shape, never mirrored, never repeating", protos: 1, make: () => g.spectres() },
  { name: "Hat + Turtle", family: "Aperiodic", note: "Hats and turtles in one unmirrored tiling", protos: 2, make: () => g.hatTurtle() },
  { name: "Penrose P1", family: "Aperiodic", note: "Pentagons with stars, boats and diamonds", protos: 4, make: () => g.penroseP1() },
  { name: "Penrose P2", family: "Aperiodic", note: "Kites and darts", protos: 2, make: () => g.kitesAndDarts() },
  { name: "Penrose P3", family: "Aperiodic", note: "Thick and thin rhombs", protos: 2, make: () => g.multigrid(5, 8, g.penroseOffset) },
  { name: "Ammann-Beenker", family: "Aperiodic", note: "Eightfold squares and rhombs", protos: 2, make: () => g.multigrid(4, 8, g.spread) },
  { name: "Heptagonal", family: "Aperiodic", note: "Three rhombs with sevenfold directions", protos: 3, make: () => g.multigrid(7, 5, g.spread) },
  { name: "Dodecagonal", family: "Aperiodic", note: "Twelvefold squares and rhombs", protos: 3, make: () => g.multigrid(6, 6, g.spread) },
  { name: "Sphinx", family: "Substitution", note: "Four sphinxes make a larger sphinx", protos: 1, make: () => g.repTile("tri", SPHINX, 2, 5), unit: 1 },
  { name: "Half-hex", family: "Substitution", note: "Half a hexagon, cut into four of itself", protos: 1, make: () => g.repTile("tri", HALF_HEX, 2, 5), unit: 1 },
  { name: "Chair", family: "Substitution", note: "The L-shaped rep-tile", protos: 1, make: () => g.repTile("square", poly("#.", "##"), 2, 5), unit: 1 },
  { name: "Domino", family: "Substitution", note: "Two squares in the table tiling", protos: 1, make: () => g.tableDominoes(), unit: 1 },
  { name: "L-tetromino", family: "Polyomino", note: "Four squares with one step", protos: 1, make: () => g.repTile("square", poly("#.", "#.", "##"), 2, 5), unit: 1 },
  { name: "P-pentomino", family: "Polyomino", note: "Five squares that rebuild themselves", protos: 1, make: () => g.repTile("square", poly("#.", "##", "##"), 2, 5), unit: 1 },
  { name: "Dog", family: "Polyomino", note: "Nine squares: tail up, nose out", protos: 1, make: () => g.polyominoLattice(g.cells(["#.##", "####", "#..#"]), 34), unit: 1 },
  { name: "Triangles", family: "Uniform", note: "Six at every corner", protos: 1, make: () => g.archimedean("3^6") },
  { name: "Squares", family: "Uniform", note: "Four at every corner", protos: 1, make: () => g.archimedean("4^4") },
  { name: "Hexagons", family: "Uniform", note: "Three at every corner", protos: 1, make: () => g.archimedean("6^3") },
  { name: "Trihexagonal", family: "Uniform", note: "Triangles and hexagons, the kagome weave", protos: 2, make: () => g.archimedean("3.6.3.6") },
  { name: "Truncated square", family: "Uniform", note: "Octagons and small squares", protos: 2, make: () => g.archimedean("4.8.8") },
  { name: "Truncated hexagonal", family: "Uniform", note: "Twelve-gons and triangles", protos: 2, make: () => g.archimedean("3.12.12") },
  { name: "Rhombitrihexagonal", family: "Uniform", note: "Hexagons ringed by squares and triangles", protos: 3, make: () => g.archimedean("3.4.6.4") },
  { name: "Truncated trihexagonal", family: "Uniform", note: "Squares, hexagons and twelve-gons", protos: 3, make: () => g.archimedean("4.6.12") },
  { name: "Snub square", family: "Uniform", note: "Tilted squares held by triangles", protos: 2, make: () => g.archimedean("3.3.4.3.4") },
  { name: "Snub hexagonal", family: "Uniform", note: "Hexagons spinning in triangles", protos: 2, make: () => g.archimedean("3^4.6") },
  { name: "Elongated triangular", family: "Uniform", note: "Rows of squares and triangles", protos: 2, make: () => g.archimedean("3^3.4^2") },
  { name: "Rhombille", family: "Dual", note: "Tumbling blocks", protos: 1, make: () => g.laves("3.6.3.6") },
  { name: "Tetrakis square", family: "Dual", note: "Squares cut corner to corner", protos: 1, make: () => g.laves("4.8.8") },
  { name: "Triakis triangular", family: "Dual", note: "Triangles split from the middle", protos: 1, make: () => g.laves("3.12.12") },
  { name: "Deltoidal trihexagonal", family: "Dual", note: "The kites a hat is made of", protos: 1, make: () => g.laves("3.4.6.4") },
  { name: "Kisrhombille", family: "Dual", note: "Twelve right triangles at a point", protos: 1, make: () => g.laves("4.6.12") },
  { name: "Cairo pentagonal", family: "Dual", note: "The street paving of Cairo", protos: 1, make: () => g.laves("3.3.4.3.4") },
  { name: "Floret pentagonal", family: "Dual", note: "Six pentagons to a flower", protos: 1, make: () => g.laves("3^4.6") },
  { name: "Prismatic pentagonal", family: "Dual", note: "Rows of little houses", protos: 1, make: () => g.laves("3^3.4^2") },
  { name: "Enneagonal", family: "Aperiodic", note: "Four rhombs with ninefold directions", protos: 4, make: () => g.multigrid(9, 4, g.spread) },
  { name: "Hendecagonal", family: "Aperiodic", note: "Five rhombs with elevenfold directions", protos: 5, make: () => g.multigrid(11, 3.6, g.spread) },
  { name: "Golden triangles", family: "Aperiodic", note: "Robinson's halves of the kite and dart", protos: 2, make: () => g.goldenTriangles() },
  { name: "Pinwheel", family: "Aperiodic", note: "One triangle in endlessly many directions", protos: 1, make: () => g.pinwheel(), unit: 1 },
  { name: "Tile (1,1)", family: "Aperiodic", note: "The equal-sided cousin of the hat", protos: 1, make: () => g.hatFamily(1, 1) },
  { name: "T-tetromino", family: "Polyomino", note: "Four squares in a pinwheel block", protos: 1, make: () => g.blockTiling(poly("###", ".#."), 4), unit: 1 },
  { name: "Pythagorean", family: "Uniform", note: "Two sizes of square, offset", protos: 2, make: () => g.pythagorean(), unit: 1 },
];
export const SETS: SetInfo[] = list.map((s, i) => ({ ...s, index: i + 1 }));

/** Mean tile area in world units; one world unit is one contract coordinate. */
export const TILE_AREA = 2600;
export const TOL = 0.05;
export interface TileSet extends SetInfo { outlines: Ring[]; ref: Pose[]; near: number[][]; angles: number[][]; mirrors: boolean }
const cache = new Map<number, TileSet>();

export function loadSet(index: number, count = 400): TileSet {
  const hit = cache.get(index);
  if (hit) return hit;
  const info = SETS[index - 1];
  if (!info) throw new RangeError("Unknown tile set");
  let rings = info.make();
  if (info.unit) rings = rings.map((r) => subdivide(r, info.unit!));
  // Find the tile furthest from the ragged edge of the patch and keep its surroundings.
  const mids = [...boundary(rings, 1e-3).open.values()].map((e): Pt => [(e.a[0] + e.b[0]) / 2, (e.a[1] + e.b[1]) / 2]);
  const cs = rings.map(centroid);
  let best = 0, deep = -1;
  cs.forEach((c, i) => { let d = Infinity; for (const m of mids) { d = Math.min(d, dist(c, m)); if (d <= deep) return; } deep = d; best = i; });
  const o = cs[best]!, order = cs.map((c, i) => ({ i, d: dist(c, o) })).sort((a, b) => a.d - b.d || a.i - b.i).slice(0, count);
  const mean = order.reduce((s, { i }) => s + Math.abs(area(rings[i]!)), 0) / order.length, k = Math.sqrt(TILE_AREA / mean);
  const kept = order.map(({ i }) => rings[i]!.map((p) => mul(sub(p, o), k)));
  const { protos, poses } = classify(kept), { near } = boundary(kept, 0.2);
  const angles = protos.map((_, p) => [...new Set(poses.filter((q) => q.proto === p).map((q) => Math.round(q.deg * 1e4) / 1e4))].sort((a, b) => a - b));
  const set = { ...info, outlines: protos, ref: poses, near: near.map((s) => [...s]), angles, mirrors: poses.some((p) => p.flip) };
  cache.set(index, set);
  return set;
}
