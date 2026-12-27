/** Drawings identical to the contracts' own svg() output, so a preview shows what a token will show. */
import type { Pose, Ring } from "./geo/poly";
import { attributes, definitions, fill, overlay, type Theme } from "./theme";

const pts = (r: Ring) => r.map(([x, y]) => `${x},${y} `).join("");
export function artSvg(outlines: Ring[], poses: Pose[], t: Theme) {
  let radius = 0;
  const shapes = outlines.map((r, i) => { for (const [x, y] of r) radius = Math.max(radius, Math.abs(x) + Math.abs(y)); return `<polygon id="tile${i}" points="${pts(r)}"/>`; }).join("");
  radius += 40;
  const xs = poses.map((p) => p.x), ys = poses.map((p) => p.y), x0 = Math.min(...xs), y0 = Math.min(...ys);
  const tiles = poses.map((p, i) => `<g transform="translate(${p.x} ${p.y}) rotate(${p.deg})${p.flip ? " scale(-1 1)" : ""}"><use href="#tile${p.proto}" fill="${fill(t, i)}"${attributes(t)}/>${overlay(t, `tile${p.proto}`)}</g>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x0 - radius} ${y0 - radius} ${Math.max(...xs) - x0 + 2 * radius} ${Math.max(...ys) - y0 + 2 * radius}"><defs>${definitions(t)}${shapes}</defs>${tiles}</svg>`;
}
export function levelSvg(r: Ring) {
  const xs = r.map((p) => p[0]), ys = r.map((p) => p[1]), x = Math.min(...xs), y = Math.min(...ys);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${x - 4} ${y - 4} ${Math.max(...xs) - x + 8} ${Math.max(...ys) - y + 8}"><polygon points="${pts(r)}" fill="#d4b68a" stroke="#25251f" stroke-width="1" stroke-linejoin="round"/></svg>`;
}
export function themeSvg(t: Theme) {
  const n = t.map.length;
  const tiles = t.map.map((_, i) => `<g transform="translate(${(i % 8) * 40} ${Math.floor(i / 8) * 40})"><use href="#swatch" fill="${fill(t, i)}"${attributes(t)}/>${overlay(t, "swatch")}</g>`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-16 -16 ${Math.min(n, 8) * 40 + 32} ${Math.floor((n + 7) / 8) * 40 + 32}"><defs><rect id="swatch" x="2" y="2" width="36" height="36"/>${definitions(t)}</defs>${tiles}</svg>`;
}
export const dataUri = (svg: string) => `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
