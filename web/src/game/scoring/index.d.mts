/** Types for the parts of the Latch & Pot scorer this app calls. The .mjs files are verbatim copies; see README.md here. */
export type Pace = "standard" | "relaxed" | "off";
export interface ScoredTile { id: number | string; polygon: readonly (readonly [number, number])[] }
export interface PotView { pace: Pace; bank: number; held: number; ms: number | null; islands: number; started: boolean; expired: boolean; settled: boolean; paused: boolean; blocked: boolean; canUndo: boolean; canRedo: boolean }
export interface ScoreView { boardId: string | number | null; historyEntryId: string | number | null; mode: string | null; setIndex: number | null; total: number; B0: number; P: number; kinds: Readonly<Record<string, number>>; factor: number; solved: boolean; frozen: boolean; inputBlocked: boolean; pot: PotView | null; canUndo: boolean; canRedo: boolean }
export interface Scorer { ingest(event: object): { result: { ok: boolean; reason: string | null; scored: boolean; refillMs: number }; view: ScoreView; delta: object | null }; view(): ScoreView }
export interface HookReply { ok: boolean; reason: string | null; result: { ok: boolean; reason: string | null; scored: boolean; refillMs: number } | null; view: ScoreView; delta: { before: ScoreView; after: ScoreView; points: number } | null }
export interface Hook {
  boardOpened(b: { boardId: string | number; historyEntryId: string | number; mode: string; setIndex: number; tiles: ScoredTile[]; adjacency?: Record<string, (string | number)[]>; cause?: "opening" | "reset" }): HookReply;
  turnOpened(t: { cause: "playerLay" | "playerErase" | "playerTap" | "automatic" }): HookReply;
  commit(c: { tiles: ScoredTile[]; removedIds?: (string | number)[]; solved?: boolean }): HookReply;
  turnFinished(t: { historyEntryId?: string | number; solved?: boolean }): HookReply;
  historyRestored(h: { direction: "undo" | "redo"; historyEntryId: string | number }): HookReply;
  pause(reason: "hidden" | "menu" | "inputBlocked" | "settled"): HookReply; resume(reason: "hidden" | "menu" | "inputBlocked" | "settled"): HookReply;
  tick(): HookReply; canAct(): { ok: boolean; earns: boolean; reason: string | null; view: ScoreView };
}
export interface LadderRow { name: string; status: "ranked" | "unplayed" | "incomplete" | "control"; rank: number | null; x: number | null; tier: number | null; factorPermille: number; flags: readonly string[] }
export const LADDER: Readonly<Record<number, LadderRow>>;
export const LADDER_PERMILLE: Readonly<Record<number, number>>;
export const V_TABLE: readonly number[];
export const LOW_CLOCK_MS: number;
export const bloomRule: { open(tiles: ScoredTile[]): number; evaluate(tiles: ScoredTile[], B0: number): { total: number; P: number; kinds: Record<string, number> } };
export function createScorer(o?: { pace?: Pace; ranks?: Readonly<Record<number, number>> }): Scorer;
export function attachAuthorHook(s: Scorer, o: { now: () => number; sessionId: string | number }): Hook;
