/** The Shatter pot: the vendored scorer, driven by a clock that stands still while the player cannot fairly act. */
import { boundary } from "../geo/poly";
import { ringOf, type Tile, type TileSet } from "./engine";
import { attachAuthorHook, createScorer, type Hook, type Pace, type PotView } from "./scoring/index.mjs";

export type { Pace, PotView };
export const PACES: readonly Pace[] = ["standard", "relaxed", "off"];
export type Hold = "hidden" | "menu" | "shards" | "pan" | "zoom";
/** Milliseconds of play. Any hold stops it; holds with different reasons overlap safely. */
export class PlayClock {
  private spent = 0; private since: number; private holds = new Set<Hold>();
  constructor(private wall: () => number) { this.since = wall(); }
  now() { return this.spent + (this.holds.size ? 0 : Math.max(0, this.wall() - this.since)); }
  hold(r: Hold) { this.spent = this.now(); this.since = this.wall(); this.holds.add(r); }
  release(r: Hold) { if (this.holds.delete(r)) this.since = this.wall(); }
  get held() { return this.holds.size > 0; }
}
let games = 0;
export interface PotResult { pot: PotView; banked: number; held: number; refill: number }
/** One Shatter board, from its deal to its last tap. */
export class PotGame {
  readonly clock: PlayClock; private hook: Hook;
  constructor(private set: TileSet, tiles: Tile[], readonly pace: Pace, entry: number, wall: () => number = () => performance.now()) {
    this.clock = new PlayClock(wall);
    this.hook = attachAuthorHook(createScorer({ pace }), { now: () => this.clock.now(), sessionId: `shatter-${++games}` });
    const { near } = boundary(tiles.map((t) => ringOf(set, t)), 0.2);
    const r = this.hook.boardOpened({ boardId: games, historyEntryId: entry, mode: "Shatter", setIndex: set.index, tiles: this.parts(tiles), adjacency: Object.fromEntries(tiles.map((t, i) => [t.id, [...near[i]!].map((n) => tiles[n]!.id)])) });
    if (!r.ok) throw new Error(`The pot refused this board: ${r.reason}`);
  }
  private parts = (tiles: Tile[]) => tiles.map((t) => ({ id: t.id, polygon: ringOf(this.set, t) }));
  view() { return this.hook.tick().view.pot!; }
  /** Ask before breaking anything, so the board and the score cannot part ways. */
  ready() { return this.hook.canAct().ok; }
  tap(left: Tile[], removed: Tile[], entry: number): PotResult {
    const before = this.hook.canAct().view.pot!;
    this.hook.turnOpened({ cause: "playerTap" });
    this.hook.commit({ tiles: this.parts(left), removedIds: removed.map((t) => t.id), solved: !left.length });
    const r = this.hook.turnFinished({ historyEntryId: entry });
    if (!r.ok) throw new Error(`The pot refused this tap: ${r.reason}`);
    const pot = r.view.pot!;
    return { pot, banked: pot.bank - before.bank, held: pot.held - before.held, refill: r.result!.refillMs };
  }
  step(direction: "undo" | "redo", entry: number) { this.hook.historyRestored({ direction, historyEntryId: entry }); return this.view(); }
  hide(on: boolean) { if (on) { this.hook.pause("hidden"); this.clock.hold("hidden"); } else { this.clock.release("hidden"); this.hook.resume("hidden"); } }
}
