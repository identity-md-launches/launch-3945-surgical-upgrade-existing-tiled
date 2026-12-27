import { useEffect, useMemo, useRef, useState } from "react";
import { act, aim, flip, get, hold, moveCursor, pick, release, rotate, set, shardsLanded, tap, targets, tileSet, undo, useGame, zoomed, type Target } from "./game/store";
import { aligned, openRef, ringOf, type Tile } from "./game/engine";
import { centroid, place, type Pose, type Pt, type Ring } from "./geo/poly";
import { attributes, definitions, fill, overlay, stops, type Theme } from "./theme";

const path = (r: Ring) => `M${r.map(([x, y]) => `${x.toFixed(2)} ${y.toFixed(2)}`).join("L")}Z`;
const move = (p: Pose) => `translate(${p.x.toFixed(3)} ${p.y.toFixed(3)}) rotate(${p.deg})${p.flip ? " scale(-1 1)" : ""}`;
const flat = (t: Theme, c: number) => { const s = stops(t), k = Math.max(1, Math.floor(s.length / 4)); return s[(c * k) % s.length]!; };

function tilesMarkup(tiles: Tile[], theme: Theme, numbered: boolean, fresh: number) {
  return tiles.map((t, i) => `<g transform="${move(t)}"><g${t.id === fresh ? ' class="fresh"' : ""}><use href="#b-tile${t.proto}" fill="${numbered ? flat(theme, t.c) : fill(theme, i, "b-")}"${attributes(theme, "b-")}/>${overlay(theme, `tile${t.proto}`, "b-")}</g></g>`).join("");
}
function shardsOf(tiles: Tile[]) {
  const s = tileSet();
  return tiles.flatMap((t) => { const r = ringOf(s, t), c = centroid(r); return r.map((a, i) => { const b = r[(i + 1) % r.length]!, m: Pt = [(a[0] + b[0]) / 2 - c[0], (a[1] + b[1]) / 2 - c[1]]; return { d: path([c, a, b]), x: m[0] * 1.6, y: m[1] * 1.6 + 20, k: `${t.id}-${i}`, c: t.c }; }); });
}

export function Board({ page }: { page: "home" | "studio" }) {
  const setIndex = useGame((s) => s.setIndex), mode = useGame((s) => s.mode), tiles = useGame((s) => s.tiles), theme = useGame((s) => s.theme), region = useGame((s) => s.region), hand = useGame((s) => s.hand), erase = useGame((s) => s.erase);
  const camera = useGame((s) => s.camera), cursor = useGame((s) => s.cursor), follow = useGame((s) => s.follow), shards = useGame((s) => s.shards), fresh = useGame((s) => s.fresh);
  const svg = useRef<SVGSVGElement>(null), [size, setSize] = useState({ w: 390, h: 340 }), [ghost, setGhost] = useState<Target | null>(null);
  const tset = tileSet();
  useEffect(() => {
    const el = svg.current!;
    const ro = new ResizeObserver(([e]) => setSize({ w: Math.max(1, e!.contentRect.width), h: Math.max(1, e!.contentRect.height) }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const open = useMemo(() => (mode === "Grow" && aligned(tiles) ? openRef(tset, tiles) : []), [mode, tiles, tset]);
  const view = useMemo(() => {
    const aspect = size.h / size.w;
    if (camera) return { x: camera.x - camera.w / 2, y: camera.y - (camera.w * aspect) / 2, w: camera.w, h: camera.w * aspect };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const see = (r: Ring) => { for (const [x, y] of r) { x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y); } };
    tiles.forEach((t) => see(ringOf(tset, t)));
    open.forEach((i) => see(ringOf(tset, tset.ref[i]!)));
    if (region) see(region.ring);
    if (x0 === Infinity) { x0 = y0 = -100; x1 = y1 = 100; }
    const pad = 26, min = 300, cx = (x0 + x1) / 2, cy = (y0 + y1) / 2, w = Math.max(min, x1 - x0 + 2 * pad, (y1 - y0 + 2 * pad) / aspect);
    return { x: cx - w / 2, y: cy - (w * aspect) / 2, w, h: w * aspect };
  }, [camera, size, tiles, open, region, tset]);
  const live = useRef(view);
  live.current = view;

  const world = (e: { clientX: number; clientY: number }): Pt => { const r = svg.current!.getBoundingClientRect(), v = live.current; return [v.x + ((e.clientX - r.left) / r.width) * v.w, v.y + ((e.clientY - r.top) / r.height) * v.h]; };
  const zoomAt = (p: Pt, k: number) => { zoomed(); const v = live.current, w = Math.min(4000, Math.max(120, v.w * k)), q = w / v.w, cx = v.x + v.w / 2, cy = v.y + v.h / 2; set({ camera: { x: p[0] + (cx - p[0]) * q, y: p[1] + (cy - p[1]) * q, w } }); };
  useEffect(() => {
    const el = svg.current!;
    const wheel = (e: WheelEvent) => { if (page === "home" && !e.ctrlKey && !e.metaKey) return; e.preventDefault(); zoomAt(world(e), Math.exp(Math.sign(e.deltaY) * Math.min(0.18, Math.abs(e.deltaY) / 400))); };
    el.addEventListener("wheel", wheel, { passive: false });
    return () => el.removeEventListener("wheel", wheel);
  }, [page]);

  const pts = useRef(new Map<number, { x: number; y: number }>()), drag = useRef<{ moved: boolean; x: number; y: number; cam: { x: number; y: number; w: number }; gap: number }>(null);
  const spread = () => { const [a, b] = [...pts.current.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };
  const down = (e: React.PointerEvent) => {
    if (e.button) return;
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const v = live.current;
    drag.current = { moved: pts.current.size > 1, x: e.clientX, y: e.clientY, cam: { x: v.x + v.w / 2, y: v.y + v.h / 2, w: v.w }, gap: spread() };
  };
  const moved = (e: React.PointerEvent) => {
    const d = drag.current;
    if (!d || !pts.current.has(e.pointerId)) { if (e.pointerType === "mouse") setGhost(aim(world(e))); return; }
    pts.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    const r = svg.current!.getBoundingClientRect();
    if (pts.current.size === 2) { hold("pan"); const g = spread(); if (d.gap && g) set({ camera: { ...d.cam, w: Math.min(4000, Math.max(120, (d.cam.w * d.gap) / g)) } }); return; }
    const dx = e.clientX - d.x, dy = e.clientY - d.y;
    if (!d.moved && Math.hypot(dx, dy) < 7) return;
    if (!d.moved) { d.moved = true; setGhost(null); svg.current!.setPointerCapture(e.pointerId); }
    if (page === "home" && e.pointerType === "touch") return;
    hold("pan");
    set({ camera: { x: d.cam.x - (dx / r.width) * d.cam.w, y: d.cam.y - (dy / r.width) * d.cam.w, w: d.cam.w } });
  };
  const up = (e: React.PointerEvent) => {
    const d = drag.current, had = pts.current.delete(e.pointerId);
    if (had && d && !d.moved && e.type === "pointerup") { tap(world(e)); setGhost(e.pointerType === "mouse" ? aim(world(e)) : null); }
    if (!pts.current.size) { drag.current = null; release("pan"); }
  };
  useEffect(() => () => release("pan"), []);
  const keys = (e: React.KeyboardEvent) => {
    const k = e.key, s = get();
    const run: Record<string, () => void> = {
      ArrowRight: () => moveCursor(1), ArrowDown: () => moveCursor(1), ArrowLeft: () => moveCursor(-1), ArrowUp: () => moveCursor(-1),
      Enter: () => (s.cursor < 0 ? moveCursor(1) : act(targets()[s.cursor] ?? null)), " ": () => (s.cursor < 0 ? moveCursor(1) : act(targets()[s.cursor] ?? null)),
      r: rotate, f: flip, u: undo, p: () => pick((s.hand.proto + 1) % tset.outlines.length), "+": () => zoomAt([live.current.x + live.current.w / 2, live.current.y + live.current.h / 2], 0.85), "-": () => zoomAt([live.current.x + live.current.w / 2, live.current.y + live.current.h / 2], 1.18), "0": () => set({ camera: null }),
    };
    const f = run[k] ?? run[k.toLowerCase()];
    if (!f || e.ctrlKey || e.metaKey || e.altKey) return;
    e.preventDefault(); f(); setGhost(null);
  };
  useEffect(() => { setGhost(null); }, [mode, setIndex, hand, erase, tiles]);
  const shown = cursor >= 0 ? targets()[cursor] ?? null : ghost;
  const numbered = mode === "Clear" || mode === "Shatter";
  const markup = useMemo(() => tilesMarkup(tiles, theme, numbered, fresh), [tiles, theme, numbered, fresh]);
  const defs = useMemo(() => definitions(theme, "b-") + tset.outlines.map((o, i) => `<path id="b-tile${i}" d="${path(o)}"/>`).join(""), [theme, tset]);
  const lit = follow && follow.lit >= 0 ? tiles[follow.lit] : null;
  return (
    <svg ref={svg} className={`board ${page}`} viewBox={`${view.x} ${view.y} ${view.w} ${view.h}`} tabIndex={0} role="application" aria-label={`${tset.name} board, ${mode} mode, ${tiles.length} tiles`} aria-describedby="board-keys"
      onPointerDown={down} onPointerMove={moved} onPointerUp={up} onPointerCancel={up} onPointerLeave={(e) => { if (e.pointerType === "mouse") setGhost(null); }} onKeyDown={keys} onBlur={() => set({ cursor: -1 })}>
      <defs dangerouslySetInnerHTML={{ __html: defs }} />
      {region && <path className="region" d={path(region.ring)} />}
      <g dangerouslySetInnerHTML={{ __html: markup }} />
      {mode === "Clear" && <g className="numbers" aria-hidden="true">{tiles.map((t) => { const c = centroid(ringOf(tset, t)); return <text key={t.id} x={c[0]} y={c[1]}>{t.c + 1}</text>; })}</g>}
      {open.map((i) => <path key={i} className="slot" d={path(ringOf(tset, tset.ref[i]!))} />)}
      {shown?.kind === "add" && <path className="ghost" d={path(place(tset.outlines[shown.pose.proto]!, shown.pose))} />}
      {shown?.kind === "tile" && tiles[shown.index] && <path className="ring" d={path(ringOf(tset, tiles[shown.index]!))} />}
      {lit && <path className={follow!.phase === "missed" ? "lit missed" : "lit"} d={path(ringOf(tset, lit))} />}
      {shards && <g key={shards.key} className="shards" onAnimationEnd={shardsLanded}>{shardsOf(shards.tiles).map((s) => <path key={s.k} d={s.d} fill={flat(theme, s.c)} style={{ "--dx": `${s.x}px`, "--dy": `${s.y}px` } as React.CSSProperties} />)}</g>}
    </svg>
  );
}
