/** Game state lives outside React so the wallet code can load late, or not at all, without disturbing play. */
import { useSyncExternalStore } from "react";
import { MAX_TILES } from "../geo/codec";
import { rot, rad, type Pose, type Pt, type Ring } from "../geo/poly";
import { DEFAULT_THEME, parseTheme, themeJson, tidy, type Theme } from "../theme";
import { BUILD_MODES, MODES, MODE_HELP, SETS, aligned, asRegion, deal, dealt, fillOf, hands, loadSet, mk, neighbours, openRef, puzzle, refTile, ringOf, sameGroup, snaps, spreadFrom, tileAt, type Hand, type Mode, type Region, type Tile } from "./engine";
import { PACES, PotGame, type Hold, type Pace, type PotView } from "./pot";
import { CALM, bloomView, solvedTotal, type Bloom } from "./score";
import { branch, newSeed, prng } from "./seed";
import { VOICES, play, type Voice } from "./sound";

export interface Follow { order: number[]; at: number; lit: number; phase: "watch" | "play" | "missed"; round: number }
export interface State {
  setIndex: number; mode: Mode; tiles: Tile[]; hand: Hand; erase: boolean; region: Region | null; levelId: string | null; solved: boolean; taps: number;
  follow: Follow | null; theme: Theme; turning: boolean; voice: Voice; muted: boolean; status: string; cursor: number; camera: { x: number; y: number; w: number } | null;
  shards: { tiles: Tile[]; key: number } | null; fresh: number; blocked: boolean;
  seed: number; bloom: Bloom | null; pot: PotView | null; pace: Pace;
}
/** Everything a move can change, so undo and redo put back exactly what was there. `entry` is the pot's name for the same moment. */
interface Snap { setIndex: number; tiles: Tile[]; taps: number; hand: Hand; solved: boolean; blocked: boolean; seed: number; bloom: Bloom | null; entry: number }
const KEY = "tiled-planes-v1", MAX_PLAY = 360;
let past: Snap[] = [], future: Snap[] = [], stash: { setIndex: number; tiles: Tile[] } | null = null, run = 0, entry = 1, entries = 1, game: PotGame | null = null;
/** The tiles each kept plane opened with. They travel with the plane, so its tally is the same after a visit to another mode or a reload. */
const openings = new WeakMap<Tile[], Tile[]>();
const subs = new Set<() => void>();
const firstHand = (): Hand => ({ proto: 0, deg: 0, flip: false });
const grown = (i: number, n: number) => { const s = loadSet(i); return spreadFrom(s, 0, n).map((k) => refTile(s, k)); };

function restore(): Partial<State> {
  try {
    const j = JSON.parse(localStorage.getItem(KEY) ?? "null") as Record<string, unknown> | null;
    if (!j) return {};
    const out: Partial<State> = {};
    if (Number.isInteger(j.setIndex) && (j.setIndex as number) >= 1 && (j.setIndex as number) <= SETS.length) {
      out.setIndex = j.setIndex as number;
      const tiles = readTiles(out.setIndex, j.tiles);
      if (tiles.length) {
        out.tiles = tiles;
        const from = readTiles(out.setIndex, j.opening);
        if (Array.isArray(j.opening) && from.length === j.opening.length) openings.set(tiles, from);
      }
    }
    if (BUILD_MODES.includes(j.mode as Mode)) out.mode = j.mode as Mode;
    if (VOICES.includes(j.voice as Voice)) out.voice = j.voice as Voice;
    out.muted = j.muted === true;
    if (PACES.includes(j.pace as Pace)) out.pace = j.pace as Pace;
    if (j.theme) out.theme = parseTheme(j.theme);
    return out;
  } catch { return {}; }
}
export function readTiles(setIndex: number, raw: unknown): Tile[] {
  const set = loadSet(setIndex);
  if (!Array.isArray(raw) || raw.length > MAX_PLAY) return [];
  const ok = raw.every((t) => t && Number.isInteger(t.proto) && t.proto >= 0 && t.proto < set.outlines.length && [t.x, t.y, t.deg].every((n: unknown) => typeof n === "number" && Number.isFinite(n) && Math.abs(n) < 30000));
  if (!ok) return [];
  return (raw as (Pose & { ref?: number })[]).map((t) => {
    // Only trust a stored link to the reference tiling when the tile really sits there.
    const r = Number.isInteger(t.ref) ? set.ref[t.ref!] : undefined, same = r && r.proto === t.proto && Math.hypot(r.x - t.x, r.y - t.y) < 0.01;
    return mk({ proto: t.proto, x: t.x, y: t.y, deg: t.deg, flip: t.flip === true }, same ? t.ref! : -1);
  });
}
const saved = typeof localStorage === "undefined" ? {} : restore();
const at0 = saved.setIndex ?? 1;
let state: State = {
  setIndex: at0, mode: "Grow", tiles: saved.tiles ?? grown(at0, 14), hand: firstHand(), erase: false, region: null, levelId: null, solved: false, taps: 0, follow: null, theme: DEFAULT_THEME, turning: false,
  voice: "Wood", muted: false, status: "", cursor: -1, camera: null, shards: null, fresh: -1, blocked: false, seed: 0, bloom: null, pot: null, pace: "standard", ...saved,
};
const openBloom = (mode: Mode, tiles: Tile[]): Bloom | null => (CALM.includes(mode) ? { opening: openings.get(tiles) ?? tiles, frozen: null } : null);
state = { ...state, bloom: openBloom(state.mode, state.tiles) };
if (state.bloom) openings.set(state.tiles, state.bloom.opening);
export const get = () => state;
export const useGame = <T,>(pick: (s: State) => T): T => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => pick(state));
let saveTimer = 0;
export function set(p: Partial<State>) {
  state = { ...state, ...p };
  if (state.bloom && building()) openings.set(state.tiles, state.bloom.opening);
  subs.forEach((f) => f());
  if (typeof window === "undefined") return;
  clearTimeout(saveTimer);
  saveTimer = window.setTimeout(() => {
    const plane = building() ? state : stash ?? { setIndex: state.setIndex, tiles: [] };
    const poses = (tiles?: Tile[]) => tiles?.map(({ proto, x, y, deg, flip, ref }) => ({ proto, x, y, deg, flip, ref }));
    try {
      localStorage.setItem(KEY, JSON.stringify({ setIndex: plane.setIndex, mode: state.mode, voice: state.voice, muted: state.muted, pace: state.pace, theme: themeJson(state.theme), tiles: poses(plane.tiles), opening: poses(openings.get(plane.tiles)) }));
    } catch { /* Private browsing: play goes on without saving. */ }
  }, 300);
}
/** In a build mode the board is the visitor's own plane; the other modes deal a board and keep that plane in the stash. */
const building = () => BUILD_MODES.includes(state.mode);
const snapNow = (): Snap => ({ setIndex: state.setIndex, tiles: state.tiles, taps: state.taps, hand: state.hand, solved: state.solved, blocked: state.blocked, seed: state.seed, bloom: state.bloom, entry });
const remember = () => { past.push(snapNow()); if (past.length > 200) past.shift(); future = []; entry = ++entries; };
const sound = (note: number, kind?: "lay" | "lift" | "miss" | "win") => { if (!state.muted) play(state.voice, note, kind); };
export const tileSet = () => loadSet(state.setIndex);
const noteOf = (t: Pose) => t.proto * 3 + Math.round(t.deg / 30) + (t.flip ? 5 : 0);
const calm = () => typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches;
export const canUndo = () => past.length > 0;
export const canRedo = () => future.length > 0;

/** A camera set on one tile set means nothing on another. A board from an unscored mode starts a fresh tally. */
function back({ entry: to, ...s }: Snap, direction: "undo" | "redo", word: string) {
  run++; entry = to;
  const pot = game ? game.step(direction, to) : null, bloom = CALM.includes(state.mode) ? s.bloom ?? openBloom(state.mode, s.tiles) : null;
  landed();
  set({ ...s, ...(s.setIndex === state.setIndex ? {} : { camera: null }), pot, bloom, cursor: -1, fresh: -1, shards: null, status: `${word}${s.blocked ? " No piece fits here." : s.solved ? ` ${state.mode === "Bound" ? "The silhouette is filled." : "The board is clear."}` : ""}` });
  watch();
}
export function undo() { const s = past.pop(); if (!s) return; future.push(snapNow()); back(s, "undo", "Undone."); sound(0, "lift"); }
export function redo() { const s = future.pop(); if (!s) return; past.push(snapNow()); back(s, "redo", "Redone."); sound(2); }

/* The pot's clock. It runs from the first tap and stands still while shards fly, the board is moved, or the page is out of sight. */
let ticker = 0, landing = 0, settling = 0;
const running = (p: PotView | null) => !!p && p.started && !p.expired && !p.settled && p.pace !== "off";
function watch() {
  clearInterval(ticker);
  if (running(state.pot)) ticker = window.setInterval(() => {
    if (!game || game.clock.held) return;
    const pot = game.view();
    set(pot.expired ? { pot, status: "Time is up. Banked points stay, and you can still clear the board." } : { pot });
    if (!running(pot)) clearInterval(ticker);
  }, 100);
}
export const hold = (r: Hold) => game?.clock.hold(r);
export const release = (r: Hold) => game?.clock.release(r);
/** Wheel and button zooms have no end event, so the clock restarts shortly after the last one. */
export function zoomed() { hold("zoom"); clearTimeout(settling); settling = window.setTimeout(() => release("zoom"), 250); }
const landed = () => { clearTimeout(landing); release("shards"); };
export function shardsLanded() { landed(); set({ shards: null }); }
export function setHidden(on: boolean) { game?.hide(on); }
export function setPace(pace: Pace) { if (pace === state.pace) return; set({ pace }); if (state.mode === "Shatter") { sameBoard(); set({ status: "Same board, new pace." }); } }

function begin(mode: Mode, setIndex: number, keep: Tile[] | null, seed = BUILD_MODES.includes(mode) || mode === "Follow" ? 0 : newSeed()) {
  run++; past = []; future = []; entry = ++entries; game = null; clearInterval(ticker); clearTimeout(landing);
  const s = loadSet(setIndex), base: Partial<State> = { mode, setIndex, hand: firstHand(), erase: false, region: null, levelId: null, solved: false, taps: 0, follow: null, cursor: -1, camera: null, shards: null, fresh: -1, blocked: false, status: "", seed, pot: null, bloom: null };
  const rnd = prng(seed);
  switch (mode) {
    case "Grow": set({ ...base, tiles: keep ?? grown(setIndex, 14) }); break;
    case "Fill": case "Stepped": case "Free-Lay": set({ ...base, tiles: keep ?? grown(setIndex, 1) }); break;
    case "Bound": set({ ...base, tiles: [], region: puzzle(s, 6 + Math.floor(rnd() * 6), rnd) }); break;
    case "Clear": set({ ...base, tiles: dealt(s, 48, seed) }); break;
    case "Shatter": { const tiles = dealt(s, 48, seed); game = new PotGame(s, tiles, state.pace, entry); set({ ...base, tiles, pot: game.view() }); break; }
    case "Locked": { const tiles = grown(setIndex, 1); set({ ...base, tiles, hand: deal(s, tiles, rnd) ?? firstHand() }); break; }
    case "Follow": set({ ...base, tiles: grown(setIndex, 9) }); nextRound(1, []); break;
  }
  set({ bloom: openBloom(mode, state.tiles) });
}
export function setMode(m: Mode) {
  if (building()) stash = state;
  const kept = BUILD_MODES.includes(m) ? stash : null, fits = kept?.setIndex === state.setIndex, fresh = fits && CALM.includes(m) && !openings.has(kept!.tiles);
  begin(m, state.setIndex, fits ? kept!.tiles : null);
  if (kept && !fits) { past = [{ ...snapNow(), setIndex: kept.setIndex, tiles: kept.tiles, bloom: null }]; set({ status: "A new board for this tile set. Undo brings your last one back." }); }
  // Fill and Stepped lay tiles without a tally, so those do not count later.
  if (fresh) set({ status: `The tally starts from this board. ${MODE_HELP[m]}` });
}
/** Start a new board. In a build mode the one it replaces stays in the undo history. */
function replace(mode: Mode, setIndex: number, keep: Tile[] | null = null) {
  if (!building()) return begin(mode, setIndex, keep);
  remember();
  const kept = past;
  begin(mode, setIndex, keep);
  past = kept;
  set({ status: "Board replaced. Undo brings it back." });
}
export function setSet(i: number) { replace(building() || state.levelId === null ? state.mode : "Bound", i); }
export function restart() { replace(state.mode, state.setIndex); }
/** Deal the same tiles again from the same seed. */
export function sameBoard() { if (state.seed && !building()) { const { seed } = state; begin(state.mode, state.setIndex, null, seed); set({ status: "The same board again." }); } }
export function clearBoard() { remember(); set({ tiles: [], solved: false, bloom: openBloom(state.mode, []), cursor: -1, camera: null, status: "Board emptied. Undo brings it back." }); sound(0, "lift"); }
export function loadLevel(id: string, setIndex: number, ring: Ring) {
  if (building()) stash = state;
  begin("Bound", setIndex, null);
  set({ region: asRegion(ring), levelId: id, seed: 0, status: `Level ${id} is on the board. Fill the silhouette.` });
}
export function loadPlane(setIndex: number, tiles: Tile[], theme?: Theme) {
  replace("Free-Lay", setIndex, tiles);
  set({ status: `Loaded ${tiles.length} tiles.`, ...(theme ? { theme } : {}) });
}

/* Pieces in hand */
export function rotate() {
  if (state.mode === "Locked") return;
  const as = [...new Set(tileSet().angles[state.hand.proto]!.flatMap((a) => [a, (a + 180) % 360]))].sort((a, b) => a - b), i = as.findIndex((a) => a > state.hand.deg + 0.01);
  set({ hand: { ...state.hand, deg: as[i < 0 ? 0 : i]! }, cursor: -1 });
}
export function flip() { if (tileSet().mirrors && state.mode !== "Locked") set({ hand: { ...state.hand, flip: !state.hand.flip }, cursor: -1 }); }
export function pick(proto: number) { if (state.mode !== "Locked") set({ hand: { ...state.hand, proto, deg: 0 }, erase: false, cursor: -1 }); }
const nextHand = (tiles: Tile[], taps: number) => deal(tileSet(), tiles, prng(branch(state.seed, taps)));
export function skipPiece() { const taps = state.taps + 1, h = nextHand(state.tiles, taps); set(h ? { hand: h, taps, status: "A new piece is ready." } : { blocked: true, status: "No piece fits any more." }); }

/* What a tap at a point, or the keyboard cursor, would do */
export type Target = { kind: "add"; pose: Pose; ref: number } | { kind: "tile"; index: number };
const adding = () => state.mode === "Free-Lay" ? !state.erase : ["Grow", "Bound", "Locked", "Fill"].includes(state.mode);
export function aim(p: Pt): Target | null {
  const s = tileSet();
  if (!adding()) { const i = tileAt(s, state.tiles, p); return i < 0 ? null : { kind: "tile", index: i }; }
  if (state.mode === "Grow" || state.mode === "Fill") {
    if (aligned(state.tiles)) {
      let best = -1, d = 90;
      for (const i of openRef(s, state.tiles)) { const q = s.ref[i]!, e = Math.hypot(q.x - p[0], q.y - p[1]); if (e < d) { d = e; best = i; } }
      return best < 0 ? null : { kind: "add", pose: s.ref[best]!, ref: best };
    }
    if (!state.tiles.length) return { kind: "add", pose: s.ref[0]!, ref: 0 };
    const all = hands(s).flatMap((h) => snaps(s, state.tiles, h, { near: p, edges: 8 })).sort((a, b) => Math.hypot(a.x - p[0], a.y - p[1]) - Math.hypot(b.x - p[0], b.y - p[1]));
    return all[0] ? { kind: "add", pose: all[0], ref: -1 } : null;
  }
  if (!state.tiles.length && !state.region) return { kind: "add", pose: { ...state.hand, x: p[0], y: p[1] }, ref: -1 };
  const q = snaps(s, state.tiles, state.hand, { near: p, region: state.region, fixed: state.mode === "Locked" })[0];
  return q && Math.hypot(q.x - p[0], q.y - p[1]) < 160 ? { kind: "add", pose: q, ref: -1 } : null;
}
/** Everything the arrow keys can walk through: every open side is tried before the piece is said not to fit. */
export function targets(): Target[] {
  const { tiles, hand, mode, region, erase, setIndex } = state, m = walked;
  if (m && m.tiles === tiles && m.hand === hand && m.mode === mode && m.region === region && m.erase === erase && m.setIndex === setIndex) return m.found;
  walked = { tiles, hand, mode, region, erase, setIndex, found: walk() };
  return walked.found;
}
let walked: (Pick<State, "tiles" | "hand" | "mode" | "region" | "erase" | "setIndex"> & { found: Target[] }) | null = null;
function walk(): Target[] {
  const s = tileSet();
  if (!adding()) return state.tiles.map((_, index) => ({ kind: "tile", index }));
  if ((state.mode === "Grow" || state.mode === "Fill") && aligned(state.tiles)) {
    return openRef(s, state.tiles).map((ref) => ({ kind: "add" as const, pose: s.ref[ref]!, ref })).sort((a, b) => Math.atan2(a.pose.y, a.pose.x) - Math.atan2(b.pose.y, b.pose.x));
  }
  if (!state.tiles.length && !state.region) return [{ kind: "add", pose: { ...state.hand, x: 0, y: 0 }, ref: -1 }];
  // A square turned a quarter covers the same ground. One stop per place is enough for the arrow keys; the least turned comes first.
  const seen = new Set<string>(), out: Target[] = [];
  for (const pose of snaps(s, state.tiles, state.hand, { region: state.region, fixed: state.mode === "Locked", limit: Infinity, edges: Infinity })) {
    const k = ringOf(s, pose).map(([x, y]) => `${Math.round(x)},${Math.round(y)}`).sort().join(" ");
    if (!seen.has(k)) { seen.add(k); out.push({ kind: "add", pose, ref: -1 }); }
  }
  return out;
}
export function moveCursor(d: number) { const n = targets().length; set({ cursor: n ? (state.cursor + d + (state.cursor < 0 && d < 0 ? 1 : 0) + n) % n : -1, status: n ? "" : "This piece does not fit. Rotate it or pick another." }); }
export function act(t: Target | null) {
  const s = tileSet();
  if (!t) {
    if (adding()) { sound(0, "miss"); set({ status: state.mode === "Free-Lay" || state.mode === "Bound" ? "No side there takes this piece. Rotate it or pick another." : "Nothing fits there. Try closer to a side." }); }
    return;
  }
  if (t.kind === "add") {
    if (state.mode === "Fill") return spill(t);
    if (state.tiles.length >= MAX_PLAY) return set({ status: "The board is full." });
    remember();
    const tile = mk(t.pose, t.ref), tiles = [...state.tiles, tile];
    sound(noteOf(tile));
    const taps = state.taps + 1, next: Partial<State> = { tiles, taps, fresh: tile.id, cursor: -1, status: tiles.length === MAX_TILES + 1 ? "A minted plane holds up to 128 tiles. You can keep playing past that." : "" };
    if (state.mode === "Bound" && state.region) {
      const fill = fillOf(s, tiles, state.region);
      if (!fill.solved && fill.coverage >= 0.985) next.status = "Close, but a gap is left or a piece crosses the outline. Undo and try another place.";
      if (fill.solved) { next.solved = true; if (state.bloom) next.bloom = { ...state.bloom, frozen: solvedTotal(s, tiles, state.bloom) }; next.status = `Silhouette filled with ${tiles.length} tiles.`; window.setTimeout(() => sound(0, "win"), 160); }
    }
    if (state.mode === "Locked") {
      const h = nextHand(tiles, taps);
      if (h) next.hand = h; else { next.blocked = true; next.status = `No piece fits any more. You locked ${tiles.length} tiles.`; }
    }
    return set(next);
  }
  const tile = state.tiles[t.index];
  if (!tile) return;
  if (state.mode === "Follow") return answer(t.index);
  if (state.mode === "Grow" || state.mode === "Bound" || state.mode === "Fill" || state.mode === "Locked") return;
  if (state.mode === "Stepped") return;
  if (game && !game.ready()) return;
  remember();
  const gone = state.mode === "Clear" ? sameGroup(s, state.tiles, t.index) : state.mode === "Shatter" ? new Set([t.index, ...neighbours(s, state.tiles, t.index)]) : new Set([t.index]);
  const tiles = state.tiles.filter((_, i) => !gone.has(i)), taps = state.taps + 1, dealtGame = state.mode !== "Free-Lay";
  sound(noteOf(tile), state.mode === "Free-Lay" ? "lift" : "lay");
  if (dealtGame && !tiles.length) window.setTimeout(() => sound(0, "win"), 160);
  const lifted = [...gone].map((i) => state.tiles[i]!), pot = game?.tap(tiles, lifted, entry), flying = state.mode === "Shatter" && !calm();
  const points = !pot ? "" : pot.pot.settled ? ` The rest cannot split, so ${pot.pot.bank} points are settled.` : pot.banked > 0 ? ` ${pot.banked} banked.` : pot.held > 0 ? ` ${pot.held} held.` : "";
  set({ tiles, taps, cursor: -1, solved: dealtGame && !tiles.length, status: `${dealtGame && !tiles.length ? `Board cleared in ${taps} ${taps === 1 ? "tap" : "taps"}.` : `${gone.size} ${gone.size === 1 ? "tile" : "tiles"} removed, ${tiles.length} left.`}${points}`, shards: flying ? { tiles: lifted, key: Date.now() } : null, ...(pot ? { pot: pot.pot } : {}) });
  if (!pot) return;
  if (flying) { hold("shards"); clearTimeout(landing); landing = window.setTimeout(shardsLanded, 600); }
  watch();
}
export const tap = (p: Pt) => act(aim(p));

/* Fill and Stepped */
function grow(from: Target & { kind: "add" }, count: number, pace: number) {
  const s = tileSet(), token = ++run;
  remember();
  set({ taps: state.taps + 1 });
  if (from.ref >= 0 && (aligned(state.tiles) || !state.tiles.length)) {
    const have = new Set(state.tiles.map((t) => t.ref)), ids = spreadFrom(s, from.ref, count, have);
    const add = (n: number) => { const more = ids.splice(0, n).map((i) => refTile(s, i)); if (more[0]) sound(noteOf(more[0])); set({ tiles: [...state.tiles, ...more], fresh: more.at(-1)?.id ?? -1, status: "" }); };
    if (!pace || calm()) { add(ids.length); return finish(); }
    const go = () => { if (token !== run) return; add(3); if (ids.length) window.setTimeout(go, pace); else finish(); };
    return go();
  }
  const go = (n: number) => {
    if (token !== run) return;
    const c: Pt = [from.pose.x, from.pose.y], around = (edges: number) => hands(s).flatMap((h) => snaps(s, state.tiles, h, { near: c, edges })), close = around(16), best = (close.length ? close : around(Infinity)).sort((a, b) => Math.hypot(a.x - c[0], a.y - c[1]) - Math.hypot(b.x - c[0], b.y - c[1]))[0];
    if (!best) { set({ status: "No more tiles fit here. Undo a few, or start over for a seamless plane." }); return; }
    const t = mk(best); sound(noteOf(t)); set({ tiles: [...state.tiles, t], fresh: t.id });
    if (n > 1) window.setTimeout(() => go(n - 1), pace); else finish();
  };
  go(count);
}
const finish = () => set({ status: `${state.tiles.length} tiles on the board.` });
function spill(t: Target & { kind: "add" }) {
  const room = MAX_TILES - state.tiles.length;
  if (room <= 0) return set({ status: "The plane already holds 128 tiles, the most a token can store." });
  grow(t, room, 45);
}
/** Back retraces tiles laid on this board. It never jumps to a board that this one replaced; that is what Undo is for. */
const laidLast = () => { const s = past.at(-1); return !!s && s.setIndex === state.setIndex && s.tiles.length < state.tiles.length; };
export const canStepBack = () => state.tiles.length > 1 || laidLast();
export function step(n: number) {
  if (n < 0) { if (laidLast()) undo(); else if (state.tiles.length > 1) { set({ tiles: state.tiles.slice(0, -1), fresh: -1 }); sound(0, "lift"); } return; }
  const room = Math.min(n, MAX_TILES - state.tiles.length);
  if (room <= 0) return set({ status: "The plane already holds 128 tiles, the most a token can store." });
  const s = tileSet();
  if (aligned(state.tiles) || !state.tiles.length) {
    const near = state.tiles.length ? openRef(s, state.tiles)[0] : 0;
    if (near !== undefined) grow({ kind: "add", pose: s.ref[near]!, ref: near }, room, n > 1 ? 45 : 0);
  } else grow({ kind: "add", pose: { proto: 0, x: 0, y: 0, deg: 0, flip: false }, ref: -1 }, room, 45);
}

/* Follow */
function nextRound(round: number, order: number[]) {
  const o = [...order];
  while (o.length < round + 2) { const n = Math.floor(Math.random() * state.tiles.length); if (n !== o.at(-1)) o.push(n); }
  set({ follow: { order: o, at: 0, lit: -1, phase: "watch", round }, status: `Round ${round}. Watch.`, cursor: -1 });
  showOrder();
}
export function showOrder() {
  const token = ++run, f = state.follow;
  if (!f) return;
  set({ follow: { ...f, at: 0, lit: -1, phase: "watch" }, status: `Round ${f.round}. Watch.` });
  let k = 0;
  const on = () => {
    if (token !== run || !state.follow) return;
    if (k >= f.order.length) return set({ follow: { ...state.follow, lit: -1, phase: "play" }, status: `Round ${f.round}. Your turn: ${f.order.length} tiles.` });
    set({ follow: { ...state.follow, lit: f.order[k]! } }); sound(f.order[k]!); k++;
    window.setTimeout(() => { if (token === run && state.follow) { set({ follow: { ...state.follow, lit: -1 } }); window.setTimeout(on, 160); } }, 430);
  };
  window.setTimeout(on, 500);
}
function answer(i: number) {
  const f = state.follow, token = run;
  if (!f || f.phase !== "play") return;
  if (f.order[f.at] !== i) { sound(0, "miss"); return set({ follow: { ...f, phase: "missed", lit: f.order[f.at]! }, status: `That was not the next tile. You finished ${f.round - 1} ${f.round === 2 ? "round" : "rounds"}.` }); }
  sound(i);
  set({ follow: { ...f, at: f.at + 1, lit: i }, status: `${f.at + 1} of ${f.order.length}` });
  window.setTimeout(() => { if (token === run && state.follow?.lit === i) set({ follow: { ...state.follow, lit: -1 } }); }, 220);
  if (f.at + 1 === f.order.length) window.setTimeout(() => { if (token === run && state.mode === "Follow") nextRound(f.round + 1, f.order); }, 900);
}

/* Theme, voice, epoch */
export const setTheme = (p: Partial<Theme>) => set({ theme: tidy({ ...state.theme, ...p }) });
let clock = 0;
export function turn(on: boolean) {
  clearInterval(clock);
  set({ turning: on });
  if (on) clock = window.setInterval(() => set({ theme: { ...state.theme, epoch: state.theme.epoch + 1n } }), 120);
}
export function chooseVoice(v: Voice) { set({ voice: v, muted: false }); play(v, 0); window.setTimeout(() => play(v, 2), 160); window.setTimeout(() => play(v, 4), 320); }
export const toggleMute = () => { set({ muted: !state.muted }); if (!state.muted) play(state.voice, 2); };
export const worldTurn = (p: Pt, d: number) => rot(p, rad(d));
/** The calm tally, or nothing in a mode that keeps none. */
export const tally = () => (state.bloom ? bloomView(tileSet(), state.tiles, state.bloom) : null);
/** What a receipt says about this board. In Shatter only banked points count: held ones can still be lost. */
export const receiptInput = () => ({ mode: state.mode, setIndex: state.setIndex, seed: state.seed, score: state.pot ? state.pot.bank : tally()?.total ?? 0, taps: state.taps, tiles: state.tiles });
export { MODES };
