/** The scoring that a player opens on purpose: calm tallies, the Shatter pot and the replay receipt. */
import { useEffect, useRef, useState } from "react";
import { SETS } from "./geo/catalog";
import { PACES, type Pace } from "./game/pot";
import { receipt } from "./game/receipt";
import { V_TABLE, LOW_CLOCK_MS } from "./game/scoring/index.mjs";
import { ladder, scored, tierLabel, SLEEPERS } from "./game/score";
import { receiptInput, setPace, tally, useGame } from "./game/store";
import { Icon, Segments } from "./ui";

export function TierBadge({ setIndex }: { setIndex: number }) {
  const label = tierLabel(setIndex);
  return label ? <span className={SLEEPERS.includes(setIndex) ? "tier sleeper" : "tier"}>{label}</span> : null;
}
export const TierKey = () => <p className="tier-key">Tiers come from two scripts filling silhouettes in Bound: 0 is easiest, 4 is hardest. They do not measure people. <span className="tier sleeper">Sleepers</span> look plain: four came out hardest, and the fifth is still unmeasured. Sets with no badge have no tier yet.</p>;

const seconds = (ms: number) => (ms / 1000).toFixed(1);
export function PotMeter() {
  const pot = useGame((s) => s.pot);
  if (!pot) return null;
  const low = pot.ms !== null && pot.started && !pot.expired && !pot.settled && pot.ms < LOW_CLOCK_MS, cap = pot.pace === "relaxed" ? 40000 : 20000;
  return (
    <div className={low ? "pot low" : "pot"}>
      <dl><div><dt>Banked</dt><dd>{pot.bank}</dd></div><div><dt>Held</dt><dd>{pot.held}</dd></div>
        <div><dt>{pot.settled ? "Settled with" : pot.expired ? "Time is up" : pot.ms !== null && !pot.started ? "Starts on a tap" : "Clock"}</dt><dd>{pot.ms === null ? "Off" : `${seconds(pot.ms)} s`}</dd></div></dl>
      {pot.ms !== null && <div className="pot-track" aria-hidden="true"><i style={{ inlineSize: `${(pot.ms / cap) * 100}%` }} /></div>}
    </div>
  );
}
const PACE_NAMES: Record<Pace, string> = { standard: "Standard", relaxed: "Relaxed", off: "Off" };
function PotRules() {
  const pace = useGame((s) => s.pace);
  return (
    <>
      <Segments legend="Clock" options={PACES.map((p) => PACE_NAMES[p])} value={PACE_NAMES[pace]} onPick={(n) => setPace(PACES.find((p) => PACE_NAMES[p] === n)!)} />
      <p className="hint">{pace === "off" ? "No clock. " : `Starts with ${pace === "relaxed" ? 30 : 15} seconds and holds up to ${pace === "relaxed" ? 40 : 20}. `}Changing the clock deals the same board again.</p>
      <ul className="rules">
        <li>Bigger breaks are worth more. Points are held while an island of one or two tiles is left, and banked when none is.</li>
        <li>A break of three or more that leaves no island adds 15.</li>
        <li>Breaking the last island, even a single tile, saves what is held{pace === "off" ? "." : " and adds time."}</li>
        <li>When no group left can split, the rest is counted for you.</li>
        {pace !== "off" && <li>Held points are lost when time runs out. The clock waits while tiles break, while you move or zoom the board, and while this page is hidden.</li>}
      </ul>
    </>
  );
}
function BloomTally() {
  useGame((s) => s.tiles);
  const mode = useGame((s) => s.mode), setIndex = useGame((s) => s.setIndex), solved = useGame((s) => s.solved), v = tally(), row = ladder(setIndex);
  if (!v) return null;
  return (
    <>
      <dl className="facts"><div><dt>Corner Bloom</dt><dd>{v.total} points</dd></div>
        {mode === "Bound" && <div><dt>{tierLabel(setIndex) ?? "No tier yet"}</dt><dd>{row.factorPermille === 1000 ? "No bonus" : solved ? `Raised by ${(row.factorPermille - 1000) / 10}%` : `${(row.factorPermille - 1000) / 10}% more when filled`}</dd></div>}</dl>
      {v.kinds.length > 0 && <table className="corners"><caption>Closed corners by the angles that meet</caption><tbody>{v.kinds.map(([k, n]) => <tr key={k}><th scope="row">{k.split("-").map((a) => `${a}°`).join(" ")}</th><td>{n}</td></tr>)}</tbody></table>}
      <p className="hint">A corner blooms when tiles close all the way around it. The first of a kind adds {V_TABLE[1]}, the next two add 10 each, the three after that 5 each. Corners the board opened with are not counted. There is no clock.</p>
    </>
  );
}
function CopyReceipt() {
  const tiles = useGame((s) => s.tiles), taps = useGame((s) => s.taps);
  const [made, setMade] = useState<{ text: string; digest: string; copied: boolean } | null>(null), box = useRef<HTMLTextAreaElement>(null);
  // A receipt speaks for one board, so it goes as soon as that board changes.
  useEffect(() => setMade(null), [tiles, taps]);
  const copy = async () => {
    const { text, digest } = receipt(receiptInput());
    let copied = true;
    try { await navigator.clipboard.writeText(text); } catch { copied = false; }
    setMade({ text, digest, copied });
    if (!copied) setTimeout(() => { box.current?.focus(); box.current?.select(); });
  };
  return (
    <div className="receipt">
      <button type="button" className="btn" onClick={() => void copy()}><Icon name="copy" />Copy replay receipt</button>
      <p role="status" className="hint">{made ? (made.copied ? `Copied. Digest ${made.digest.slice(0, 10)}…${made.digest.slice(-6)}` : "This browser blocked copying. The receipt is selected below.") : ""}</p>
      {made && !made.copied && <textarea ref={box} readOnly rows={6} aria-label="Replay receipt" value={made.text} />}
      <p className="hint">Records the mode, set, seed, score, taps and tiles as they are now, with a KECCAK-256 digest. Nothing is sent.</p>
    </div>
  );
}
/** Closed until asked for, and closed again in the next mode. */
export function Tally() {
  const mode = useGame((s) => s.mode), setIndex = useGame((s) => s.setIndex);
  if (!scored(mode)) return null;
  return <details className="tally" key={mode}><summary>Tally<span className="sr"> for {mode} on {SETS[setIndex - 1]!.name}</span></summary><div className="stack">{mode === "Shatter" ? <PotRules /> : <BloomTally />}<CopyReceipt /></div></details>;
}
