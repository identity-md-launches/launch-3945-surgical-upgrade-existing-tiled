import { Component, Suspense, lazy, useEffect, useState, type ReactNode } from "react";
import { Board } from "./Board";
import { ColourPanel, Count, ModeBar, ModePicker, SavePanel, SetGrid, SetSelect, SoundPanel, Status, Tools } from "./Controls";
import { SITE_NAME } from "./config";
import { hold, release, setHidden, useGame } from "./game/store";
import { Tally } from "./Tally";
import { Tabs, openPanel, usePanel, useRoute } from "./ui";

const ChainRoot = lazy(() => import("./chain/Root"));
/** If the wallet code cannot load, for example offline, the game carries on without it. */
class Guard extends Component<{ children: ReactNode }, { failed: boolean }> { state = { failed: false }; static getDerivedStateFromError() { return { failed: true }; } render() { return this.state.failed ? null : this.props.children; } }
const mint = () => openPanel({ tab: "Mint", mint: "Plane" });
const Mark = () => <svg className="mark" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="7" /><path d="M16 5 25.5 10.5V21.5L16 27 6.5 21.5V10.5Z" /><path className="cut" d="M16 5V16M16 16 25.5 21.5M16 16 6.5 21.5" /></svg>;
const Keys = () => <p id="board-keys" className="sr">Use the arrow keys to move between places or tiles and Enter to act. R rotates, F flips, P changes piece, U undoes, plus and minus zoom, 0 fits the board.</p>;

type Slot = (e: Element | null) => void;
function Home({ live, contracts }: { live: Slot; contracts: Slot }) {
  const mode = useGame((s) => s.mode);
  return (
    <main id="main">
      <Keys />
      <div className={mode === "Grow" ? "hero" : "hero has-mode"}>
        <div className="intro"><h1>Forty-three ways to cover infinity</h1><p className="lead">Lay tiles free in your browser, then mint the pattern on Ethereum for 0.005&nbsp;ETH.</p></div>
        <div className="stage"><Board page="home" /><div className="stage-bar"><Count /><Tools /></div></div>
        <div className="hero-controls"><Status />{mode !== "Grow" && <ModeBar />}<SetSelect /><div className="row"><button type="button" className="btn primary" onClick={mint}>Mint this plane</button><a className="btn" href="#/studio">Open the studio</a></div><Tally /></div>
      </div>
      <div className="live" ref={live} />
      <section className="band" aria-labelledby="sets"><h2 id="sets">Pick a tile set</h2><p>Some repeat. Some never do. Every one fills the plane with no gaps.</p><SetGrid heading="h3" onPick={() => { document.querySelector("svg.board")?.scrollIntoView({ block: "center" }); document.querySelector<SVGSVGElement>("svg.board")?.focus({ preventScroll: true }); }} /></section>
      <section className="band" aria-labelledby="money"><h2 id="money">Where the fees go</h2>
        <div className="tables">
          <table><caption>Minting a plane, 0.005&nbsp;ETH</caption><tbody><tr><th scope="row">Holder of the level it fills</th><td>25%</td></tr><tr><th scope="row">Referrer</th><td>15%</td></tr><tr><th scope="row">Holder of the theme it wears</th><td>10%</td></tr><tr><th scope="row">Launch owner</th><td>50%</td></tr></tbody></table>
          <table><caption>Reselling a plane here</caption><tbody><tr><th scope="row">Seller</th><td>90%</td></tr><tr><th scope="row">First referrer</th><td>5.5%</td></tr><tr><th scope="row">Buyer's referrer</th><td>2.5%</td></tr><tr><th scope="row">Launch owner</th><td>2%</td></tr></tbody></table>
        </div>
        <p>If a plane has no level, theme or referrer, that share goes to the launch owner. Level, theme and boost payments go to the launch owner in full. Playing is free.</p>
      </section>
      <div ref={contracts} />
    </main>
  );
}
const PANELS = ["Play", "Tiles", "Colour", "Sound", "Save"] as const;
function Studio() {
  const [tab, setTab] = useState<(typeof PANELS)[number]>("Play");
  return (
    <main id="main" className="studio">
      <Keys />
      <h1 className="sr">Studio</h1>
      <div className="stage"><div className="stage-top"><SetSelect /><button type="button" className="btn primary" onClick={mint}>Mint plane</button></div><Board page="studio" /><div className="stage-bar"><Count /><Tools zoom /></div><Status /></div>
      <div className="panel"><Tabs id="studio" label="Studio panels" tabs={PANELS} value={tab} onPick={setTab} />
        <div role="tabpanel" id="studio-panel" aria-labelledby={`studio-${tab}`} className="panel-body">{tab === "Play" ? <div className="stack"><ModePicker /><ModeBar /><Tally /></div> : tab === "Tiles" ? <SetGrid /> : tab === "Colour" ? <ColourPanel /> : tab === "Sound" ? <SoundPanel /> : <SavePanel />}</div>
      </div>
    </main>
  );
}
export function App() {
  const route = useRoute(), [wallet, setWallet] = useState<Element | null>(null), [live, setLive] = useState<Element | null>(null), [contracts, setContracts] = useState<Element | null>(null), [ready, setReady] = useState(false), panel = usePanel(), busy = panel.tab !== null || panel.connect;
  // The Shatter clock waits while the page is hidden or a drawer covers the board.
  useEffect(() => { const f = () => setHidden(document.hidden); document.addEventListener("visibilitychange", f); return () => document.removeEventListener("visibilitychange", f); }, []);
  useEffect(() => { if (!busy) return; hold("menu"); return () => release("menu"); }, [busy]);
  return (
    <>
      <a className="skip" href="#main" onClick={(e) => { e.preventDefault(); const m = document.getElementById("main")!; m.tabIndex = -1; m.focus(); }}>Skip to content</a>
      <header className={route === "studio" ? "top wide" : "top"}><a className="brand" href="#/" aria-label={`${SITE_NAME}, home`}><Mark /><span>{SITE_NAME}</span></a>
        <nav aria-label="Main"><a href="#/studio" aria-current={route === "studio" ? "page" : undefined}>Studio</a><button type="button" className="nav-btn" onClick={() => openPanel({ tab: "Market" })}>Market</button><button type="button" className="nav-btn wide-only" onClick={() => openPanel({ tab: "Swap" })}>Swap</button></nav>
        <div className="wallet-slot"><div ref={setWallet} className="slot-in" />{!ready && <button type="button" className="btn wallet" onClick={() => openPanel({ connect: true })}>Connect</button>}</div>
      </header>
      {route === "studio" ? <Studio /> : <Home live={setLive} contracts={setContracts} />}
      <footer><p>{SITE_NAME} plays offline once loaded. Your board is kept in this browser only.</p></footer>
      <Guard><Suspense fallback={null}><ChainRoot wallet={wallet} live={live} contracts={contracts} onReady={setReady} /></Suspense></Guard>
    </>
  );
}
