/** EIN themes: 1 to 7 palettes, a colour map, a blend, a pattern and an epoch. Same schema and rules as PlaneThemeNFT. */
import { fromHex, toHex, type Hex } from "./geo/codec";

export const BLENDS = ["Drift", "Solid", "Overprint", "Merged", "Radial", "Relief"] as const;
export const PATTERNS = ["None", "Inset", "Hatch", "Cross", "Dots"] as const;
export const INK = "#25251f";
export interface Theme { groups: string[][]; map: number[]; blend: number; pattern: number; drift: number; stroke: number; epoch: bigint }
export interface ChainTheme { palette: Hex; paletteSizes: Hex; colorMap: Hex; blendMode: number; pattern: number; driftAngle: number; strokeWidth: number; epoch: bigint }

export const PALETTES: Record<string, string[]> = {
  Standard: ["#f5f0e2", "#d4b68a", "#6e7c56"],
  Cream: ["#f5f0e2", "#eadfbf", "#d9c79a"],
  Bamboo: ["#d4b68a", "#a98a55", "#6e7c56"],
  Citrus: ["#73ed1d", "#d5f122", "#f4c12a"],
  Neon: ["#f019a9", "#ed511d", "#f0de19", "#5adc18"],
  Magma: ["#c62e10", "#f26c0d", "#f6c531"],
  Ember: ["#f1bd22", "#d51525"],
  Tide: ["#0f4c5c", "#2a9d8f", "#bfe3d0"],
  Porcelain: ["#f3f6fb", "#9db4d6", "#2b4a86"],
  Slate: ["#dfe3e0", "#8d9a93", "#3c4a45"],
};
/** What PlaneArtNFT draws when no theme token is referenced. */
export const DEFAULT_THEME: Theme = { groups: [["#f5f0e2", "#d4b68a", "#6e7c56"]], map: [0, 1, 2], blend: 0, pattern: 0, drift: 0, stroke: 100, epoch: 0n };

const esc = (c: string) => (/^#[0-9a-f]{6}$/.test(c) ? c : "#000000");
export const stops = (t: Theme) => t.groups.flat();
export const tidy = (t: Theme): Theme => {
  const n = stops(t).length;
  const map = t.map.map((i) => (i < n ? i : i % n)).slice(0, 64);
  return { ...t, map: map.length ? map : [0] };
};
export const defaultMap = (groups: string[][]) => groups.flat().map((_, i) => i).slice(0, 64);

export function toChain(t: Theme): ChainTheme {
  return {
    palette: `0x${stops(t).map((c) => esc(c).slice(1)).join("")}`, paletteSizes: toHex(Uint8Array.from(t.groups, (g) => g.length)),
    colorMap: toHex(Uint8Array.from(t.map)), blendMode: t.blend, pattern: t.pattern, driftAngle: t.drift, strokeWidth: t.stroke, epoch: t.epoch,
  };
}
export function fromChain(c: ChainTheme): Theme {
  const flat = c.palette.slice(2).match(/.{6}/g)?.map((x) => `#${x.toLowerCase()}`) ?? [], groups: string[][] = [];
  for (const n of fromHex(c.paletteSizes)) groups.push(flat.splice(0, n));
  return { groups, map: [...fromHex(c.colorMap)], blend: c.blendMode, pattern: c.pattern, drift: c.driftAngle, stroke: c.strokeWidth, epoch: BigInt(c.epoch) };
}
export const themeJson = (t: Theme) => ({ format: "tiled-planes-theme", version: 1, ...t, epoch: t.epoch.toString() });
export function parseTheme(j: unknown): Theme {
  const o = j as Record<string, unknown>, bad = (): never => { throw new TypeError("This file is not a Tiled Planes theme"); };
  const int = (v: unknown, lo: number, hi: number): number => (Number.isInteger(v) && (v as number) >= lo && (v as number) <= hi ? (v as number) : bad());
  if (!o || !Array.isArray(o.groups) || o.groups.length < 1 || o.groups.length > 7) return bad();
  const groups = (o.groups as unknown[]).map((g): string[] => (Array.isArray(g) && g.length >= 1 && g.length <= 8 && g.every((c) => /^#[0-9a-f]{6}$/i.test(String(c))) ? g.map((c) => String(c).toLowerCase()) : bad()));
  const n = groups.flat().length, map: number[] = Array.isArray(o.map) && o.map.length >= 1 && o.map.length <= 64 ? o.map.map((v) => int(v, 0, n - 1)) : bad();
  if (!/^\d{1,20}$/.test(String(o.epoch)) || BigInt(String(o.epoch)) > 2n ** 64n - 1n) bad();
  return { groups, map, blend: int(o.blend, 0, 5), pattern: int(o.pattern, 0, 4), drift: int(o.drift, -359, 359), stroke: int(o.stroke, 0, 2000), epoch: BigInt(String(o.epoch)) };
}

/* Drawing rules, string for string the ones in PlaneThemeData.sol. `px` keeps ids apart when drawings share a page. */
export const strokeText = (t: Theme) => `${Math.floor(t.stroke / 100)}.${String(t.stroke % 100).padStart(2, "0")}`;
export const slot = (t: Theme, i: number) => t.map[(i + Number(t.epoch % BigInt(t.map.length))) % t.map.length]!;
export function fill(t: Theme, i: number, px = "") {
  const idx = slot(t, i);
  if (t.blend === 1 || t.blend === 2) return stops(t)[idx]!;
  if (t.blend === 3) return `url(#${px}merged)`;
  let g = 0, end = t.groups[0]!.length;
  while (idx >= end) end += t.groups[++g]!.length;
  return `url(#${px}p${g})`;
}
export const attributes = (t: Theme, px = "") => ` stroke="${INK}" stroke-linejoin="round" stroke-width="${strokeText(t)}"${t.blend === 2 ? ' style="mix-blend-mode:multiply" opacity="0.8"' : t.blend === 5 ? ` filter="url(#${px}relief)"` : ""}`;
function gradient(t: Theme, id: string, cs: string[]) {
  const s = cs.map((c, i) => `<stop offset="${cs.length === 1 ? 0 : Math.floor((i * 100) / (cs.length - 1))}%" stop-color="${esc(c)}"/>`).join("");
  return t.blend === 4 ? `<radialGradient id="${id}">${s}</radialGradient>` : `<linearGradient id="${id}" gradientTransform="rotate(${t.drift + Number(t.epoch % 360n)} .5 .5)">${s}</linearGradient>`;
}
export function definitions(t: Theme, px = "") {
  let out = t.groups.map((g, i) => gradient(t, `${px}p${i}`, g)).join("");
  if (t.blend === 3) out += gradient(t, `${px}merged`, stops(t));
  if (t.blend === 5) out += `<filter id="${px}relief" x="-50%" y="-50%" width="200%" height="200%"><feDropShadow dx="1" dy="2" stdDeviation="1" flood-opacity="0.35"/></filter>`;
  if (t.pattern >= 2) {
    const mark = t.pattern === 4 ? `<circle cx="4" cy="4" r="1" fill="${INK}" fill-opacity="0.35"/>` : `<path d="M0 0L0 8${t.pattern === 3 ? "M0 0L8 0" : ""}" stroke="${INK}" stroke-opacity="0.35" stroke-width="1"/>`;
    out += `<pattern id="${px}overlay" patternUnits="userSpaceOnUse" width="8" height="8" patternTransform="rotate(${t.drift})">${mark}</pattern>`;
  }
  return out;
}
export const overlay = (t: Theme, id: string, px = "") => (t.pattern === 0 ? "" : t.pattern === 1
  ? `<use href="#${px}${id}" transform="scale(0.82)" fill="none" stroke="${INK}" stroke-width="${strokeText(t)}"/>`
  : `<use href="#${px}${id}" fill="url(#${px}overlay)" stroke="none"/>`);
