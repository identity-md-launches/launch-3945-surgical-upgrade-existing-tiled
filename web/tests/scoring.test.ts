/** Corner Bloom, the Shatter pot, the ladder and receipts. Expected numbers are worked by hand from the published rules. */
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { keccak256, toBytes } from "viem";
import { describe, expect, it } from "vitest";
import { MODES, SETS, dealt, loadSet, mk, neighbours, refTile, ringOf, spreadFrom, type Tile } from "../src/game/engine";
import { PlayClock, PotGame, type Pace } from "../src/game/pot";
import { modeId, receipt, tileHash } from "../src/game/receipt";
import { SLEEPERS, bloomView, ladder, solvedTotal, tierLabel } from "../src/game/score";
import { LADDER_PERMILLE, attachAuthorHook, createScorer } from "../src/game/scoring/index.mjs";

const SHA: Record<string, string> = JSON.parse(readFileSync(new URL("./scoring.sha256.json", import.meta.url), "utf8"));
const squares = loadSet(19), S = Math.sqrt(2600), at = (cells: [number, number][]): Tile[] => cells.map(([i, j]) => mk({ ...squares.ref[0]!, x: i * S, y: j * S }));
const grid = (w: number, h: number) => at(Array.from({ length: w * h }, (_, k) => [k % w, Math.floor(k / w)]));

describe("vendored scorer", () => {
  it.each(Object.entries(SHA))("%s is the published file", (name, hash) => expect(createHash("sha256").update(readFileSync(new URL(`../src/game/scoring/${name}`, import.meta.url))).digest("hex")).toBe(hash));
});
describe("Corner Bloom", () => {
  const total = (tiles: Tile[], opening: Tile[] = []) => bloomView(squares, tiles, { opening, frozen: null }).total;
  it("pays the published values for squares", () => { expect(total(grid(2, 2))).toBe(30); expect(total(grid(4, 2))).toBe(50); expect(total(grid(3, 3))).toBe(55); });
  it("does not pay for the board it opened with, or for the order of laying", () => {
    const b = grid(3, 3), o = b.slice(0, 1);
    expect(total(b, b)).toBe(0); expect(total([...b].reverse(), o)).toBe(total(b, o)); expect(total(b.filter((_, i) => i !== 4), o)).toBe(0);
  });
  it("agrees with the full scorer through lays, a solve and the ladder factor", () => {
    const set = loadSet(28), tiles = spreadFrom(set, 0, 14).map((i) => refTile(set, i)), part = (t: Tile[]) => t.map((x) => ({ id: x.id, polygon: ringOf(set, x) }));
    const hook = attachAuthorHook(createScorer({ ranks: LADDER_PERMILLE }), { now: () => 0, sessionId: "t" });
    hook.boardOpened({ boardId: 1, historyEntryId: 1, mode: "Bound", setIndex: 28, tiles: [] });
    tiles.forEach((_, i) => {
      const now = tiles.slice(0, i + 1), solved = i === tiles.length - 1, b = { opening: [], frozen: null };
      hook.turnOpened({ cause: "playerLay" }); hook.commit({ tiles: part(now), solved });
      const r = hook.turnFinished({ historyEntryId: i + 2 });
      expect(r.ok).toBe(true); expect(solved ? solvedTotal(set, now, b) : bloomView(set, now, b).total).toBe(r.view.total);
    });
    expect(solvedTotal(set, tiles, { opening: [], frozen: null })).toBeGreaterThan(bloomView(set, tiles, { opening: [], frozen: null }).total);
  });
});
describe("ladder", () => {
  it("names all 43 sets as the game does, 25 of them ranked", () => { for (const s of SETS) expect(ladder(s.index).name).toBe(s.name); expect(SETS.filter((s) => ladder(s.index).tier !== null)).toHaveLength(25); });
  it("marks the five sleepers and never invents a tier", () => {
    expect(SLEEPERS.map((i) => SETS[i - 1]!.name)).toEqual(["Elongated triangular", "Golden triangles", "Rhombitrihexagonal", "Truncated square", "Truncated hexagonal"]);
    expect(SETS.filter((s) => ladder(s.index).tier === 4).map((s) => s.index).sort()).toEqual([22, 24, 28, 39]);
    expect(tierLabel(28)).toBe("Tier 4 sleeper"); expect(tierLabel(23)).toBe("Sleeper, no tier yet"); expect(tierLabel(1)).toBeNull(); expect(tierLabel(21)).toBe("Tier 0"); expect(ladder(23).factorPermille).toBe(1000);
  });
});
describe("the Shatter pot", () => {
  /** A row of squares: tapping one removes it and its row neighbours. */
  const play = (n: number, pace: Pace = "standard") => {
    let wall = 0, tiles = at(Array.from({ length: n }, (_, i) => [i - Math.floor(n / 2), 0])), entry = 1;
    const x = new Map(tiles.map((t, i) => [t.id, i])), g = new PotGame(squares, tiles, pace, 1, () => wall), past: { tiles: Tile[]; entry: number }[] = [];
    return { g, wait: (ms: number) => { wall += ms; return g.view(); }, get left() { return tiles.length; },
      tap(col: number) { const i = tiles.findIndex((t) => x.get(t.id) === col), gone = new Set([i, ...neighbours(squares, tiles, i)]), next = tiles.filter((_, k) => !gone.has(k)), r = (past.push({ tiles, entry }), g.tap(next, tiles.filter((_, k) => gone.has(k)), ++entry)); tiles = next; return r; },
      undo() { const p = past.pop()!; tiles = p.tiles; return g.step("undo", p.entry); } };
  };
  it.each([["standard", 15000, 20000, 1000], ["relaxed", 30000, 40000, 2000]] as const)("%s starts at %i ms on the first tap and never passes %i", (pace, start, cap, each) => {
    const p = play(24, pace); expect(p.wait(60000).ms).toBe(start); expect(p.wait(0).started).toBe(false);
    p.tap(1); p.wait(1000); expect(p.g.view().ms).toBe(start - 1000);
    expect(p.tap(4).refill).toBe(3 * each); expect(p.tap(7).pot.ms).toBeLessThanOrEqual(cap); p.tap(10); expect(p.tap(13).pot.ms).toBe(cap);
  });
  it("off keeps points and has no clock", () => { const p = play(12, "off"); p.tap(1); const v = p.wait(9e6); expect(v.ms).toBeNull(); expect(v.expired).toBe(false); expect(v.bank).toBe(45); });
  it("adds 15 for a clean cut", () => { const p = play(12).tap(1); expect(p.banked).toBe(5 * 3 * 2 + 15); expect(p.held).toBe(0); });
  it("holds points beside an island and saves them with one tile, adding three seconds", () => {
    const p = play(12), a = p.tap(2); expect(a.pot).toMatchObject({ bank: 0, held: 30, islands: 1 });
    p.wait(5000); const b = p.tap(0); expect(b.pot).toMatchObject({ bank: 30, held: 0, islands: 0 }); expect(b.refill).toBe(3000);
  });
  it("loses held points, not banked ones, when time runs out, and lets play go on", () => {
    const p = play(16); p.tap(1); p.tap(5); expect(p.g.view().held).toBe(30); const v = p.wait(21000); expect(v).toMatchObject({ expired: true, held: 0, bank: 45, ms: 0 });
    expect(p.g.ready()).toBe(true); const r = p.tap(8); expect(r.banked + r.held).toBe(0); expect(p.left).toBeLessThan(10);
  });
  it("settles the tail once nothing can split", () => { const p = play(5), r = p.tap(1); expect(r.pot).toMatchObject({ settled: true, held: 0, bank: 30 + 10 }); expect(p.wait(60000)).toMatchObject({ expired: false, bank: 40 }); expect(p.undo()).toMatchObject({ settled: false, bank: 0 }); });
  it("undo takes the points back but not the time", () => { const p = play(24); p.tap(1); p.wait(4000); expect(p.undo()).toMatchObject({ bank: 0, held: 0, ms: 11000, started: true }); });
  it("stands still for overlapping holds and when hidden", () => {
    let wall = 0; const c = new PlayClock(() => wall); wall = 100; c.hold("shards"); wall = 200; c.hold("pan"); c.release("shards"); wall = 900; expect(c.now()).toBe(100); c.release("pan"); wall = 950; expect(c.now()).toBe(150); c.release("pan"); expect(c.now()).toBe(150);
    const p = play(24); p.tap(1); p.g.hide(true); p.wait(50000); expect(p.g.ready()).toBe(false); p.g.hide(false); expect(p.g.ready()).toBe(true); expect(p.g.view().ms).toBe(15000);
    p.g.clock.hold("shards"); p.wait(420); expect(p.g.ready()).toBe(true); expect(p.g.view().ms).toBe(15000); p.g.clock.release("shards"); expect(p.wait(10).ms).toBe(14990);
  });
});
describe("replay receipts", () => {
  const set = loadSet(1), tiles = dealt(set, 48, 12345), base = { mode: "Shatter" as const, setIndex: 1, seed: 12345, score: 270, taps: 9, tiles };
  it("is canonical JSON and the KECCAK-256 of those bytes", () => {
    const r = receipt(base); expect(r.json).toBe(`{"modeId":7,"setIndex":1,"seed":12345,"score":270,"taps":9,"tileHash":"${tileHash(tiles)}"}`);
    expect(r.digest).toBe(keccak256(toBytes(r.json))); expect(r.text).toBe(`${r.json}\nbin: ${r.digest}`); expect(r.digest).toMatch(/^0x[0-9a-f]{64}$/);
  });
  it("matches a fixed answer", () => { expect(tileHash([])).toBe("0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470"); expect(tileHash([{ proto: 1, x: 1.5, y: -2, deg: 90, flip: true }])).toBe(keccak256("0x80010000000fffffffec00000384")); });
  it("is the same for the same game dealt again and for any laying order, and changes with every field", () => {
    const again = dealt(set, 48, 12345); expect(again[0]!.id).not.toBe(tiles[0]!.id); expect(receipt({ ...base, tiles: [...again].reverse() })).toEqual(receipt(base));
    const other = [{ mode: "Clear" as const }, { setIndex: 2 }, { seed: 12346 }, { score: 271 }, { taps: 10 }, { tiles: tiles.slice(1) }].map((c) => receipt({ ...base, ...c }).digest); expect(new Set([receipt(base).digest, ...other]).size).toBe(7);
  });
  it("numbers the modes 1 to 9 and refuses values out of range", () => { expect(MODES.map(modeId)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9]); for (const bad of [{ setIndex: 0 }, { setIndex: 44 }, { score: 1.5 }, { seed: 2 ** 32 }, { taps: -1 }]) expect(() => receipt({ ...base, ...bad })).toThrow(RangeError); });
});
