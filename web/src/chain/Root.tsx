/** Everything that needs a chain, loaded after the game. It renders into slots so it can never interrupt play. */
import { useEffect, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { getAddress } from "viem";
import { CopyButton, openPanel } from "../ui";
import { ChainProvider, useChain, useVerified } from "./context";
import { ConnectControl, ConnectSheet } from "./Connect";
import { BoostList, Drawer, PlaneCard, State } from "./Drawer";
import { explain } from "./errors";
import { eth } from "./format";
import { useRecent, useScan, useTotals } from "./tokens";
import { loadLevel } from "../game/store";

const WHAT: Record<string, string> = { LaunchToken: "PLANES token", PlaneArtNFT: "Planes and their sales", PlaneLevelCascade: "Levels", PlaneThemeNFT: "Themes", PlaneSpotlight: "Spotlight board" };
function Live() {
  const c = useChain(), t = useTotals(), sale = useScan(t.data?.planes, 24, undefined, "sale"), recent = useRecent(0, t.data?.planes, 3), levels = useRecent(1, t.data?.levels, 3);
  const n = (x?: bigint) => (x === undefined ? "…" : x.toString());
  return (
    <section className="band" aria-labelledby="live">
      <h2 id="live">On {c.dep.network.name} now</h2>
      <dl className="totals"><div><dt>Planes minted</dt><dd>{n(t.data?.planes)}</dd></div><div><dt>Levels</dt><dd>{n(t.data?.levels)}</dd></div><div><dt>Themes</dt><dd>{n(t.data?.themes)}</dd></div><div><dt>Boosts</dt><dd>{n(t.data?.boosts)}</dd></div></dl>
      <div className="thirds">
        <section className="stack"><h3>{sale.data?.length || !recent.data?.length ? "For sale" : "Latest planes"}</h3><State q={t.error ? t : sale}>{sale.data?.length ? <ul className="cards">{sale.data.slice(0, 3).map((x) => <PlaneCard key={x.id.toString()} x={x} />)}</ul> : recent.data?.length ? <ul className="cards">{recent.data.map((x) => <PlaneCard key={x.id.toString()} x={x} />)}</ul> : <div className="empty"><p><strong>No planes yet</strong></p><p>The first one minted shows up here.</p></div>}</State><button type="button" className="btn" onClick={() => openPanel({ tab: "Market" })}>Open the market</button></section>
        <section className="stack"><h3>Spotlight</h3><BoostList depth={3} /><button type="button" className="btn" onClick={() => openPanel({ tab: "Spotlight" })}>Boost a token</button></section>
        <section className="stack"><h3>Levels to fill</h3><State q={t.error ? t : levels}>{levels.data?.length ? <ul className="cards">{levels.data.map((x) => <li key={x.id.toString()} className="card wide"><img src={x.image} alt="" /><div className="stack"><p><strong>Level {x.id.toString()}</strong>, {x.title}</p><button type="button" className="btn" onClick={() => { loadLevel(x.id.toString(), x.setIndex!, x.ring!); location.hash = "#/studio"; }}>Play level {x.id.toString()}</button></div></li>)}</ul> : <div className="empty"><p><strong>No levels yet</strong></p><p>Any joined shape you build can become one.</p></div>}</State><button type="button" className="btn" onClick={() => openPanel({ tab: "Mint", mint: "Level" })}>Mint a level</button></section>
      </div>
    </section>
  );
}
function Contracts() {
  const c = useChain(), t = useTotals(), v = useVerified();
  return (
    <section className="band" aria-labelledby="contracts">
      <h2 id="contracts">The contracts</h2>
      <p>{v.data ? `Code and links checked at block ${v.data.block.toLocaleString("en-US")}. ` : v.error ? <>The check failed: {explain(v.error)} <button type="button" className="link" onClick={() => void v.refetch()}>Check again</button>. </> : "Checking the deployed code. "}Nobody can change, pause or upgrade them.{t.data ? ` Mints cost ${eth(t.data.fee)} each and boosts start at ${eth(t.data.minBoost)}.` : ""}</p>
      <ul className="contracts">{c.dep.contracts.map((k) => <li key={k.name}><span><strong>{k.name}</strong><small>{WHAT[k.name]}</small></span><span className="addr full"><a href={`${c.dep.network.explorer}/address/${getAddress(k.address)}`} target="_blank" rel="noreferrer">{getAddress(k.address)}</a><CopyButton text={getAddress(k.address)} label={`Copy the ${k.name} address`} /></span></li>)}</ul>
    </section>
  );
}
const Ready = ({ onReady, children }: { onReady: (ok: boolean) => void; children: ReactNode }) => { useEffect(() => { onReady(true); return () => onReady(false); }, [onReady]); return children; };
export default function ChainRoot({ wallet, live, contracts, onReady }: { wallet: Element | null; live: Element | null; contracts: Element | null; onReady: (ok: boolean) => void }) {
  return (
    <ChainProvider failed={(why, retry) => live && createPortal(<section className="band"><h2>On chain</h2><p className="error" role="alert">Minting and trading are off: {why}. The studio still works.</p><button type="button" className="btn" onClick={retry}>Try again</button></section>, live)}>
      <Ready onReady={onReady}>{wallet && createPortal(<ConnectControl />, wallet)}{live && createPortal(<Live />, live)}{contracts && createPortal(<Contracts />, contracts)}<ConnectSheet /><Drawer /></Ready>
    </ChainProvider>
  );
}
