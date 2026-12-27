import { useEffect, useMemo, useState } from "react";
import { BUILD_MODES, MODES, MODE_HELP, fillOf, ringOf, spreadFrom, type Mode } from "./game/engine";
import { canRedo, canStepBack, canUndo, chooseVoice, clearBoard, flip, get, loadPlane, pick, readTiles, redo, restart, rotate, sameBoard, set, setMode, setSet, setTheme, showOrder, skipPiece, step, tileSet, toggleMute, turn, undo, useGame, zoomed } from "./game/store";
import { PotMeter, TierBadge, TierKey } from "./Tally";
import { VOICES } from "./game/sound";
import { SETS, loadSet, type Family } from "./geo/catalog";
import { MAX_TILES } from "./geo/codec";
import { place, silhouette, type Pt, type Ring } from "./geo/poly";
import { artSvg } from "./render";
import { BLENDS, DEFAULT_THEME, PALETTES, PATTERNS, defaultMap, parseTheme, stops, themeJson } from "./theme";
import { Icon, IconButton, Segments, download, openPanel } from "./ui";

const FAMILIES: Family[] = ["Aperiodic", "Substitution", "Polyomino", "Uniform", "Dual"];
const boxOf = (rs: Ring[], pad: number) => { const xs = rs.flat().map((p) => p[0]), ys = rs.flat().map((p) => p[1]), x = Math.min(...xs), y = Math.min(...ys), w = Math.max(...xs) - x, h = Math.max(...ys) - y, s = Math.max(w, h) + 2 * pad; return `${x - (s - w) / 2} ${y - (s - h) / 2} ${s} ${s}`; };
const d = (r: Ring) => `M${r.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join("L")}Z`;

export function SetSelect() {
  const i = useGame((s) => s.setIndex);
  return (
    <div className="set-select">
      <IconButton name="prev" label="Previous tile set" onClick={() => setSet(i === 1 ? SETS.length : i - 1)} />
      <label className="sr" htmlFor="set">Tile set</label>
      <select id="set" value={i} onChange={(e) => setSet(Number(e.target.value))}>{FAMILIES.map((f) => <optgroup key={f} label={f}>{SETS.filter((s) => s.family === f).map((s) => <option key={s.index} value={s.index}>{s.name}</option>)}</optgroup>)}</select>
      <IconButton name="next" label="Next tile set" onClick={() => setSet(i === SETS.length ? 1 : i + 1)} />
    </div>
  );
}
export function Tools({ zoom }: { zoom?: boolean }) {
  useGame((s) => s.tiles); useGame((s) => s.taps);
  const muted = useGame((s) => s.muted), camera = useGame((s) => s.camera);
  const scale = (k: number) => { const el = document.querySelector<SVGSVGElement>("svg.board"), v = el?.viewBox.baseVal; zoomed(); if (v) set({ camera: { x: v.x + v.width / 2, y: v.y + v.height / 2, w: Math.min(4000, Math.max(120, v.width * k)) } }); };
  return (
    <div className="tools" role="group" aria-label="Board tools">
      <IconButton name="undo" label="Undo" disabled={!canUndo()} onClick={undo} />
      <IconButton name="redo" label="Redo" disabled={!canRedo()} onClick={redo} />
      {zoom && <><IconButton name="minus" label="Zoom out" onClick={() => scale(1.25)} /><IconButton name="plus" label="Zoom in" onClick={() => scale(0.8)} /></>}
      <IconButton name="fit" label="Fit the board" disabled={!camera} onClick={() => set({ camera: null })} />
      <IconButton name={muted ? "mute" : "sound"} label={muted ? "Turn sound on" : "Mute"} aria-pressed={muted} onClick={toggleMute} />
    </div>
  );
}
export function Status() {
  const mode = useGame((s) => s.mode), status = useGame((s) => s.status);
  return <p className="board-status"><span role="status">{status}</span>{!status && MODE_HELP[mode]}</p>;
}
/** 128 is the most a minted plane can hold, so it is named only where the board is the visitor's own plane. */
export const Count = () => { const n = useGame((s) => s.tiles.length), mode = useGame((s) => s.mode); return <p className="count"><strong>{n}</strong> {BUILD_MODES.includes(mode) ? `of ${MAX_TILES} tiles` : n === 1 ? "tile" : "tiles"}</p>; };

function PieceIcon({ proto, deg, flipped, size = 40 }: { proto: number; deg: number; flipped: boolean; size?: number }) {
  const s = tileSet(), r = place(s.outlines[proto]!, { proto, x: 0, y: 0, deg, flip: flipped });
  return <svg className="piece" width={size} height={size} viewBox={boxOf([r], 5)} aria-hidden="true"><path d={d(r)} /></svg>;
}
function Pieces() {
  const hand = useGame((s) => s.hand), erase = useGame((s) => s.erase), mode = useGame((s) => s.mode), s = tileSet();
  return (
    <div className="pieces" role="group" aria-label="Pieces">
      {s.outlines.map((o, i) => <button key={i} type="button" className="piece-btn" aria-pressed={!erase && hand.proto === i} aria-label={`Piece ${i + 1}, ${o.length} corners${hand.proto === i ? `, turned ${Math.round(hand.deg)} degrees` : ""}`} onClick={() => pick(i)}><PieceIcon proto={i} deg={hand.proto === i ? hand.deg : 0} flipped={hand.proto === i && hand.flip} /></button>)}
      <button type="button" className="btn" onClick={rotate}><Icon name="turn" />Rotate</button>
      {s.mirrors && <button type="button" className="btn" aria-pressed={hand.flip} onClick={flip}><Icon name="flip" />Flip</button>}
      {mode === "Free-Lay" && <button type="button" className="btn" aria-pressed={erase} onClick={() => set({ erase: !erase, cursor: -1 })}><Icon name="trash" />Remove tiles</button>}
    </div>
  );
}
/** What a player must see while looking at the board: the pot in Shatter and the dealt piece in Locked. Every page with a Board puts it right below. */
export function BoardSlot() {
  const mode = useGame((s) => s.mode), hand = useGame((s) => s.hand), blocked = useGame((s) => s.blocked);
  if (mode === "Shatter") return <div className="board-slot"><PotMeter /></div>;
  if (mode !== "Locked") return null;
  return <div className="board-slot">{!blocked && <span className="dealt"><PieceIcon proto={hand.proto} deg={hand.deg} flipped={hand.flip} size={56} /><span className="sr">Piece {hand.proto + 1} at {Math.round(hand.deg)} degrees</span></span>}</div>;
}
export function ModeBar() {
  const mode = useGame((s) => s.mode), tiles = useGame((s) => s.tiles), region = useGame((s) => s.region), taps = useGame((s) => s.taps), follow = useGame((s) => s.follow), solved = useGame((s) => s.solved), levelId = useGame((s) => s.levelId), blocked = useGame((s) => s.blocked), seed = useGame((s) => s.seed);
  const again = (label: string) => <button type="button" className="btn" onClick={restart}><Icon name="again" />{label}</button>;
  switch (mode) {
    case "Free-Lay": return <div className="mode-bar"><Pieces /><div className="row"><button type="button" className="btn" disabled={!tiles.length} onClick={clearBoard}>Empty the board</button>{again("Start over")}</div></div>;
    case "Grow": return <div className="mode-bar row">{again("Start over")}</div>;
    case "Fill": return <div className="mode-bar row"><button type="button" className="btn" disabled={tiles.length >= MAX_TILES} onClick={() => step(MAX_TILES)}>Fill to 128</button>{again("Start over")}</div>;
    case "Stepped": return <div className="mode-bar row"><button type="button" className="btn" disabled={!canStepBack()} onClick={() => step(-1)}>Back</button><button type="button" className="btn" disabled={tiles.length >= MAX_TILES} onClick={() => step(1)}>Next tile</button><button type="button" className="btn" disabled={tiles.length >= MAX_TILES} onClick={() => step(10)}>Ten more</button>{again("Start over")}</div>;
    case "Bound": return <div className="mode-bar"><p>{levelId ? `Level ${levelId}. ` : ""}{region ? `${solved ? 100 : Math.min(99, Math.floor(fillOf(tileSet(), tiles, region).coverage * 100))}% covered.` : ""}{solved ? " Solved." : ""}</p><Pieces /><div className="row"><button type="button" className="btn" disabled={!tiles.length} onClick={clearBoard}>Empty the board</button>{again("New silhouette")}<button type="button" className="btn" onClick={() => openPanel({ tab: "Mint", mint: "Level" })}>Find minted levels</button></div></div>;
    case "Clear": case "Shatter": return <div className="mode-bar"><div className="row between"><p>{taps} {taps === 1 ? "tap" : "taps"}</p><p className="seed">Seed {seed}</p></div><div className="row"><button type="button" className="btn" onClick={sameBoard}>Same board again</button>{again("New board")}</div></div>;
    case "Follow": return <div className="mode-bar row"><p>Round {follow?.round ?? 1}</p><button type="button" className="btn" disabled={follow?.phase === "watch"} onClick={showOrder}>{follow?.phase === "missed" ? "Try this round again" : "Show it again"}</button>{again("New game")}</div>;
    case "Locked": return <div className="mode-bar row"><p>{tiles.length - 1} locked</p><button type="button" className="btn" disabled={blocked} onClick={skipPiece}>Deal another</button>{again("New board")}</div>;
  }
}
export const ModePicker = () => { const mode = useGame((s) => s.mode); return <Segments<Mode> legend="Plane mode" options={MODES} value={mode} onPick={(m) => { if (m !== mode) setMode(m); }} />; };

/* Thumbnails are worked out one at a time in idle moments, so they never hold up the board. */
const thumbs = new Map<number, { box: string; paths: string[] }>();
const queue: (() => void)[] = [];
let pumping = false;
const later = (f: () => void, ms: number) => { if ("requestIdleCallback" in window) requestIdleCallback(f, { timeout: ms }); else setTimeout(f, 30); };
const pump = () => { const f = queue.shift(); if (!f) { pumping = false; return; } f(); later(pump, 200); };
function Thumb({ index }: { index: number }) {
  const [art, setArt] = useState(thumbs.get(index));
  useEffect(() => {
    if (thumbs.has(index)) return;
    let live = true;
    queue.push(() => {
      if (!live) return;
      const s = loadSet(index), rs = spreadFrom(s, 0, 16).map((i) => ringOf(s, s.ref[i]!)), t = { box: boxOf(rs, 4), paths: rs.map(d) };
      thumbs.set(index, t); setArt(t);
    });
    if (!pumping) { pumping = true; later(pump, 800); }
    return () => { live = false; };
  }, [index]);
  return <span className="thumb">{art && <svg viewBox={art.box} aria-hidden="true">{art.paths.map((p, i) => <path key={i} d={p} className={`t${i % 3}`} />)}</svg>}</span>;
}
export function SetGrid({ onPick, heading: H = "h2" }: { onPick?: () => void; heading?: "h2" | "h3" }) {
  const cur = useGame((s) => s.setIndex);
  return <><TierKey />{FAMILIES.map((f) => <section key={f} className="family"><H>{f}</H><ul className="set-grid">{SETS.filter((s) => s.family === f).map((s) => <li key={s.index}><button type="button" className="set-card" aria-pressed={cur === s.index} onClick={() => { setSet(s.index); onPick?.(); }}><Thumb index={s.index} /><span><strong>{s.name}</strong><TierBadge setIndex={s.index} /><small>{s.note}</small></span></button></li>)}</ul></section>)}</>;
}

export function ColourPanel() {
  const t = useGame((s) => s.theme), turning = useGame((s) => s.turning), all = stops(t);
  const change = (groups: string[][]) => setTheme({ groups, map: defaultMap(groups) });
  const has = (cs: string[]) => t.groups.findIndex((g) => g.join() === cs.join());
  const standard = JSON.stringify(themeJson(t)) === JSON.stringify(themeJson(DEFAULT_THEME));
  return (
    <div className="stack">
      <fieldset className="segments"><legend>Palettes, {t.groups.length} of 7 mixed</legend><div className="chips">{Object.entries(PALETTES).map(([n, cs]) => { const at = has(cs); return <button key={n} type="button" className="chip swatches" aria-pressed={at >= 0} disabled={(at >= 0 && t.groups.length === 1) || (at < 0 && t.groups.length === 7)} onClick={() => change(at >= 0 ? t.groups.filter((_, i) => i !== at) : [...t.groups, cs])}><span aria-hidden="true">{cs.map((c) => <i key={c} style={{ background: c }} />)}</span>{n}</button>; })}</div></fieldset>
      <details><summary>Edit the colours</summary><div className="stack">
        {t.groups.map((g, gi) => <div key={gi} className="stops" role="group" aria-label={`Palette ${gi + 1}`}><span>Palette {gi + 1}</span>{g.map((c, ci) => <input key={ci} type="color" aria-label={`Palette ${gi + 1}, colour ${ci + 1}`} value={c} onChange={(e) => setTheme({ groups: t.groups.map((x, i) => (i === gi ? x.map((y, j) => (j === ci ? e.target.value : y)) : x)) })} />)}
          <IconButton name="plus" label={`Add a colour to palette ${gi + 1}`} disabled={g.length >= 8} onClick={() => change(t.groups.map((x, i) => (i === gi ? [...x, x.at(-1)!] : x)))} /><IconButton name="minus" label={`Remove the last colour from palette ${gi + 1}`} disabled={g.length <= 1 && t.groups.length <= 1} onClick={() => change(t.groups.map((x, i) => (i === gi ? x.slice(0, -1) : x)).filter((x) => x.length))} /></div>)}
        <button type="button" className="btn" disabled={t.groups.length >= 7} onClick={() => change([...t.groups, ["#f5f0e2", "#6e7c56"]])}>Add a palette</button>
      </div></details>
      <Segments legend="Blend" options={BLENDS} value={BLENDS[t.blend]!} onPick={(b) => setTheme({ blend: BLENDS.indexOf(b) })} />
      <Segments legend="Pattern" options={PATTERNS} value={PATTERNS[t.pattern]!} onPick={(p) => setTheme({ pattern: PATTERNS.indexOf(p) })} />
      <fieldset className="segments"><legend>Colour order, {t.map.length} steps. Tap a step to change its colour.</legend>
        <div className="order">{t.map.map((c, i) => <button key={i} type="button" className="step" style={{ background: all[c] }} aria-label={`Step ${i + 1}, colour ${c + 1}`} onClick={() => setTheme({ map: t.map.map((x, j) => (j === i ? (x + 1) % all.length : x)) })} />)}</div>
        <div className="row"><button type="button" className="btn" onClick={() => setTheme({ map: t.map.map((_, i, a) => [i, a] as const).map(([i]) => t.map[(i * 7 + 3 + Math.floor(Math.random() * 64)) % t.map.length]!) })}>Shuffle</button><button type="button" className="btn" disabled={t.map.length >= 64} onClick={() => setTheme({ map: [...t.map, t.map.length % all.length] })}>Add a step</button><button type="button" className="btn" disabled={t.map.length <= 1} onClick={() => setTheme({ map: t.map.slice(0, -1) })}>Remove a step</button></div>
      </fieldset>
      <Range label="Drift angle" value={t.drift} min={-359} max={359} step={1} unit="°" onChange={(drift) => setTheme({ drift })} />
      <Range label="Line width" value={t.stroke / 100} min={0} max={20} step={0.25} unit="" onChange={(v) => setTheme({ stroke: Math.round(v * 100) })} />
      <div className="epoch"><p>Epoch <strong>{t.epoch.toString()}</strong></p><div className="row"><button type="button" className="btn" aria-pressed={turning} onClick={() => turn(!turning)}>{turning ? "Freeze" : "Turn"}</button><button type="button" className="btn" disabled={turning} onClick={() => setTheme({ epoch: t.epoch + 1n })}>Next epoch</button><button type="button" className="btn" disabled={turning || t.epoch === 0n} onClick={() => setTheme({ epoch: 0n })}>Back to 0</button></div></div>
      <p className="hint">{standard ? "These are the colours a plane gets when it is minted without a theme." : "To mint a plane in these colours, mint them as a theme first."}</p>
      <div className="row"><button type="button" className="btn" disabled={standard} onClick={() => { turn(false); set({ theme: DEFAULT_THEME }); }}>Standard colours</button><button type="button" className="btn" onClick={() => openPanel({ tab: "Mint", mint: "Theme" })}>Mint this theme</button></div>
    </div>
  );
}
const Range = ({ label, value, min, max, step: s, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit: string; onChange: (v: number) => void }) => { const id = label.replace(/ /g, "-"); return <div className="range"><label htmlFor={id}>{label}</label><output htmlFor={id}>{value}{unit}</output><input id={id} type="range" min={min} max={max} step={s} value={value} onChange={(e) => onChange(Number(e.target.value))} /></div>; };

export function SoundPanel() {
  const voice = useGame((s) => s.voice), muted = useGame((s) => s.muted);
  return <div className="stack"><Segments legend="Voice" options={VOICES} value={voice} onPick={chooseVoice} /><p className="hint">Wood knocks and clacks. The other seven play a note for each piece and angle.</p><button type="button" className="btn" aria-pressed={muted} onClick={toggleMute}><Icon name={muted ? "mute" : "sound"} />{muted ? "Muted" : "Mute"}</button></div>;
}
const trim = (n: number) => Math.round(n * 1000) / 1000;
export function planeSvg() {
  const s = get(), set_ = tileSet();
  return artSvg(set_.outlines.map((o) => o.map(([x, y]): Pt => [trim(x), trim(y)])), s.tiles.map((t) => ({ ...t, x: trim(t.x), y: trim(t.y), deg: trim(t.deg) })), s.theme);
}
export const planeJson = () => { const s = get(); return JSON.stringify({ format: "tiled-planes-plane", version: 1, setIndex: s.setIndex, setName: SETS[s.setIndex - 1]!.name, tiles: s.tiles.map(({ proto, x, y, deg, flip: f }) => ({ proto, x, y, deg, flip: f })), theme: themeJson(s.theme) }, null, 1); };
export function openFile(text: string): string {
  const j = JSON.parse(text) as Record<string, unknown>;
  if (j.format === "tiled-planes-theme") { set({ theme: parseTheme(j) }); return "Theme loaded."; }
  const i = j.setIndex as number;
  if (j.format !== "tiled-planes-plane" || !Number.isInteger(i) || i < 1 || i > SETS.length) throw new Error("Choose a JSON file exported from this studio.");
  const tiles = readTiles(i, j.tiles);
  if (!tiles.length) throw new Error("This file has no usable tiles.");
  loadPlane(i, tiles, j.theme ? parseTheme(j.theme) : undefined);
  return `Plane loaded with ${tiles.length} tiles.`;
}
export function SavePanel() {
  const tiles = useGame((s) => s.tiles), setIndex = useGame((s) => s.setIndex), [note, setNote] = useState<{ ok: boolean; text: string }>({ ok: true, text: "" }), name = `tiled-planes-${SETS[setIndex - 1]!.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
  const joined = useMemo(() => silhouette(tiles.map((t) => ringOf(tileSet(), t)), 0.2), [tiles, setIndex]);
  return (
    <div className="stack">
      <p>Files are made in your browser and never uploaded.</p>
      <div className="row"><button type="button" className="btn" disabled={!tiles.length} onClick={() => { download(`${name}.svg`, planeSvg(), "image/svg+xml"); setNote({ ok: true, text: "Saved the drawing as SVG." }); }}>Save SVG</button><button type="button" className="btn" disabled={!tiles.length} onClick={() => { download(`${name}.json`, planeJson(), "application/json"); setNote({ ok: true, text: "Saved the plane as JSON." }); }}>Save JSON</button><button type="button" className="btn" onClick={() => { download("tiled-planes-theme.json", JSON.stringify(themeJson(get().theme), null, 1), "application/json"); setNote({ ok: true, text: "Saved the theme." }); }}>Save theme</button></div>
      <label className="file">Open a saved plane or theme<input type="file" accept="application/json,.json" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void f.text().then((x) => setNote({ ok: true, text: openFile(x) })).catch((x: Error) => setNote({ ok: false, text: x instanceof SyntaxError ? "This file is not JSON. Choose one exported from this studio." : x.message })); }} /></label>
      <p role="status" className={note.ok ? "hint" : "error"}>{note.text}</p>
      <h2>Make it a level</h2>
      <p>{joined.ring ? "The outline of these tiles can be minted as a level for others to fill." : joined.why}</p>
      <button type="button" className="btn" onClick={() => openPanel({ tab: "Mint", mint: "Level" })}>Mint as a level</button>
    </div>
  );
}
