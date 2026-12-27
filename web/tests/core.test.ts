import { describe, expect, it } from "vitest";
// @ts-expect-error the repository codec is plain JavaScript
import * as repo from "../../scripts/codec.mjs";
import { isSimpleRing, packPoses, packRing, toLevel, toPayload, unpackPoses, unpackRing } from "../src/geo/codec";
import { SETS, fillOf, deal, hands, loadSet, mk, openRef, puzzle, refTile, ringOf, sameGroup, snaps, spreadFrom, type Tile } from "../src/game/engine";
import { area, silhouette, type Pt } from "../src/geo/poly";
import { DEFAULT_THEME, PALETTES, fromChain, parseTheme, themeJson, toChain, type Theme } from "../src/theme";

const seeded = (s = 7) => () => ((s = (s * 48271) % 2147483647) / 2147483647);

describe("wire format", () => {
  it("matches the repository's reference codec", () => {
    const poses = [{ proto: 0, x: -20, y: 30, deg: 45, flip: false }, { proto: 15, x: -32768, y: 32767, deg: 359, flip: true }];
    expect(packPoses(poses)).toBe(repo.packPoses(poses.map((p) => ({ proto: p.proto, x: p.x, y: p.y, angleDeg: p.deg, reflected: p.flip }))));
    expect(unpackPoses(packPoses(poses))).toEqual(poses);
    const sq: Pt[] = [[-10, -10], [10, -10], [10, 10], [-10, 10]];
    expect(packRing(sq)).toBe("0xfff6fff6000afff6000a000afff6000a");
    expect(unpackRing(packRing(sq))).toEqual(sq);
    expect(() => packPoses([{ ...poses[0]!, x: 0.5 }])).toThrow(/whole number/);
    expect(() => packPoses([])).toThrow();
  });
  it("applies the contract's polygon rule", () => {
    expect(isSimpleRing([[0, 0], [10, 0], [10, 10], [0, 10]])).toBe(true);
    expect(isSimpleRing([[0, 0], [10, 10], [10, 0], [0, 10]])).toBe(false);
    expect(isSimpleRing([[0, 0], [10, 0], [5, 0]])).toBe(false);
    expect(isSimpleRing([[0, 0], [5, 0], [10, 0], [10, 10]])).toBe(true);
    expect(isSimpleRing([[0, 0], [10, 0], [5, 5], [10, 10], [0, 10], [5, 5]])).toBe(false);
  });
});
describe("every tile set", () => {
  it.each(SETS.map((s) => [s.index, s.name] as const))("%i %s packs 128 tiles, a silhouette, and accepts hand-laid pieces", (index) => {
    const set = loadSet(index), ids = spreadFrom(set, 0, 128);
    expect(ids).toHaveLength(128);
    const pay = toPayload(index, set.outlines, ids.map((i) => set.ref[i]!));
    expect(unpackPoses(packPoses(pay.poses))).toEqual(pay.poses);
    expect(pay.drift).toBeLessThan(2.6);
    const p = puzzle(set, 10, seeded(index)), level = toLevel(p.ring);
    expect(Math.abs(area(level)) / p.area).toBeCloseTo(1, 1);
    const tiles: Tile[] = [refTile(set, 0)], rnd = seeded(index);
    for (let k = 0; k < 4; k++) {
      const h = deal(set, tiles, rnd);
      expect(h, "a piece fits").not.toBeNull();
      const s = snaps(set, tiles, h!, { fixed: true, edges: 99 })[0];
      expect(s, "at its fixed angle").toBeTruthy();
      tiles.push(mk(s!));
    }
    expect(openRef(set, [refTile(set, 0)]).length).toBeGreaterThan(1);
  });
  it.each([1, 3, 7, 13, 20, 34])("set %i: a silhouette rounded for minting can be solved by snapping pieces inside it", (index) => {
    const set = loadSet(index), ids = spreadFrom(set, 5, 3), sil = silhouette(ids.map((i) => ringOf(set, refTile(set, i))), 0.2).ring!;
    const ring = unpackRing(packRing(toLevel(sil))), region = { ring, area: Math.abs(area(ring)) };
    const solve = (tiles: Tile[]): Tile[] | null => {
      if (fillOf(set, tiles, region).solved) return tiles;
      if (tiles.length >= 3) return null;
      for (const h of hands(set)) for (const s of snaps(set, tiles, h, { region, limit: 30, edges: 200 })) { const r = solve([...tiles, mk(s)]); if (r) return r; }
      return null;
    };
    expect(solve([])).toHaveLength(3);
  });
  it("clears joined groups only", () => {
    const set = loadSet(19), tiles = spreadFrom(set, 0, 9).map((i) => ({ ...refTile(set, i), c: 1 }));
    tiles[8] = { ...tiles[8]!, c: 2 };
    expect(sameGroup(set, tiles, 0).size).toBe(8);
  });
});
describe("themes", () => {
  it("carries the palettes the brief names, exactly", () => {
    expect(PALETTES.Citrus).toEqual(["#73ed1d", "#d5f122", "#f4c12a"]);
    expect(PALETTES.Neon).toEqual(["#f019a9", "#ed511d", "#f0de19", "#5adc18"]);
    expect(PALETTES.Magma).toEqual(["#c62e10", "#f26c0d", "#f6c531"]);
    expect(PALETTES.Ember).toEqual(["#f1bd22", "#d51525"]);
  });
  it("round trips through the contract tuple and the export file", () => {
    const t: Theme = { groups: [PALETTES.Neon!, PALETTES.Ember!], map: [5, 0, 3], blend: 4, pattern: 3, drift: -120, stroke: 250, epoch: 2n ** 60n };
    expect(fromChain(toChain(t))).toEqual(t);
    expect(parseTheme(JSON.parse(JSON.stringify(themeJson(t))))).toEqual(t);
    expect(toChain(DEFAULT_THEME)).toMatchObject({ palette: "0xf5f0e2d4b68a6e7c56", paletteSizes: "0x03", colorMap: "0x000102" });
    expect(() => parseTheme({ groups: [["red"]], map: [0] })).toThrow(/not a Tiled Planes theme/);
  });
});
