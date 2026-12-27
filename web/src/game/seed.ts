/** Repeatable deals. A seed is a whole number from 1 to 2^32 - 1; 0 means the board was not dealt from one. */
export const newSeed = () => { const a = new Uint32Array(1); globalThis.crypto.getRandomValues(a); return a[0]! || 1; };
/** mulberry32: integer arithmetic only, so every engine gives the same sequence. */
export const prng = (seed: number) => {
  let a = seed >>> 0;
  return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
};
/** A separate stream for the nth decision of one game. */
export const branch = (seed: number, n: number) => (Math.imul(seed ^ (n + 1), 2654435761) ^ (seed >>> 13)) >>> 0;
export function shuffled<T>(xs: readonly T[], rnd: () => number): T[] {
  const out = [...xs];
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!]; }
  return out;
}
