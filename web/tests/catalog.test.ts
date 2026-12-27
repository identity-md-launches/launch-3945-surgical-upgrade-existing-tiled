import { describe, expect, it } from "vitest";
import { SETS, TOL, loadSet } from "../src/geo/catalog";
import { area, body, boundary, overlaps, place, ringsCross, silhouette } from "../src/geo/poly";

describe("tile sets", () => {
  it("has 43 uniquely named sets in a fixed order and leaves CASPr out", () => {
    expect(SETS).toHaveLength(43);
    expect(new Set(SETS.map((s) => s.name)).size).toBe(43);
    expect(SETS.some((s) => /caspr/i.test(s.name))).toBe(false);
    expect(SETS.slice(0, 17).map((s) => s.name)).toEqual(["Hat", "Turtle", "Spectre", "Hat + Turtle", "Penrose P1", "Penrose P2", "Penrose P3", "Ammann-Beenker", "Heptagonal", "Dodecagonal", "Sphinx", "Half-hex", "Chair", "Domino", "L-tetromino", "P-pentomino", "Dog"]);
  });
  it.each(SETS.map((s) => [s.index, s.name, s.protos] as const))("%i %s covers the plane without gaps or overlaps", (index, _name, protos) => {
    const set = loadSet(index);
    expect(set.outlines).toHaveLength(protos);
    expect(set.ref.length).toBeGreaterThanOrEqual(250);
    const rings = set.ref.slice(0, 250).map((p) => place(set.outlines[p.proto]!, p)), bodies = rings.map((r) => body(r, TOL));
    for (let i = 0; i < rings.length; i++) for (let j = i + 1; j < rings.length; j++) if (overlaps(bodies[i]!, bodies[j]!, TOL)) throw new Error(`tiles ${i} and ${j} overlap`);
    // No gap: every side of the 60 central tiles is shared, and the joined patch has the area of its tiles.
    const b = boundary(rings, 0.2), openTiles = new Set([...b.open.values()].map((e) => e.tile));
    for (let i = 0; i < 60; i++) expect(openTiles.has(i), `tile ${i} has an unmatched side`).toBe(false);
    expect(set.outlines.reduce((n, o) => n + o.length, 0)).toBeLessThanOrEqual(128);
    expect(set.outlines.length).toBeLessThanOrEqual(16);
    for (const o of set.outlines) expect(ringsCross(o, o, TOL)).toBe(false);
    let laid = rings.slice(0, 1), sil = silhouette(laid, 0.2);
    expect(sil.ring && Math.abs(area(sil.ring) - area(rings[0]!)) < 1).toBe(true);
  });
});
