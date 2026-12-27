/**
 * Replay receipts. The text is canonical JSON, in the field order below with no spaces, then `bin:` and the KECCAK-256
 * digest of exactly those JSON bytes. The digest is what MasterScoreboardHook takes as `replayHash`.
 */
import { keccak256 } from "viem/utils";
import { MODES, SETS, type Mode, type Tile } from "./engine";

export interface ReceiptInput { mode: Mode; setIndex: number; seed: number; score: number; taps: number; tiles: readonly Pick<Tile, "proto" | "x" | "y" | "deg" | "flip">[] }
export interface Receipt { json: string; digest: `0x${string}`; text: string }
/** 1 to 9, in the order of MODES. */
export const modeId = (m: Mode) => MODES.indexOf(m) + 1;
const whole = (n: number, lo: number, hi: number, what: string) => { if (!Number.isSafeInteger(n) || n < lo || n > hi) throw new RangeError(`${what} must be a whole number from ${lo} to ${hi}`); return n; };

/**
 * 14 bytes a tile: shape and flip (u16), x and y (i32) in tenths of a unit, angle (u32) in tenths of a degree. Sorted, so the order of laying does not matter.
 * Tenths, because a tile's position drifts by up to 0.0004 units with the path that led to it. Against a step of 0.01 that was enough to change the hash.
 */
export function tileHash(tiles: ReceiptInput["tiles"]): `0x${string}` {
  const rows = tiles.map((t) => {
    const b = new Uint8Array(14), v = new DataView(b.buffer);
    v.setUint16(0, t.proto | (t.flip ? 0x8000 : 0)); v.setInt32(2, Math.round(t.x * 10)); v.setInt32(6, Math.round(t.y * 10)); v.setUint32(10, Math.round((((t.deg % 360) + 360) % 360) * 10) % 3600);
    return b;
  }).sort((a, b) => { for (let i = 0; i < 14; i++) if (a[i] !== b[i]) return a[i]! - b[i]!; return 0; });
  const all = new Uint8Array(rows.length * 14);
  rows.forEach((r, i) => all.set(r, i * 14));
  return keccak256(all);
}
export function receipt(r: ReceiptInput): Receipt {
  const json = JSON.stringify({
    modeId: whole(modeId(r.mode), 1, MODES.length, "Mode"), setIndex: whole(r.setIndex, 1, SETS.length, "Set"), seed: whole(r.seed, 0, 0xffffffff, "Seed"),
    score: whole(r.score, 0, Number.MAX_SAFE_INTEGER, "Score"), taps: whole(r.taps, 0, Number.MAX_SAFE_INTEGER, "Taps"), tileHash: tileHash(r.tiles),
  });
  const digest = keccak256(new TextEncoder().encode(json));
  return { json, digest, text: `${json}\nbin: ${digest}` };
}
