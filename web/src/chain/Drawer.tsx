import { useState, type ReactNode } from "react";
import { erc20Abi } from "viem";
import type { Address } from "../config";
import { SETS } from "../geo/catalog";
import { packPoses, packRing, toLevel, toPayload } from "../geo/codec";
import { silhouette } from "../geo/poly";
import { ringOf } from "../game/engine";
import { loadLevel, setTheme, tileSet, useGame } from "../game/store";
import { artSvg, dataUri, levelSvg, themeSvg } from "../render";
import { DEFAULT_THEME, toChain } from "../theme";
import { DRAWER_TABS, Dialog, Segments, Tabs, openPanel, referrer, usePanel, type MintKind } from "../ui";
import { leave, rememberTab } from "./Connect";
import { useChain, useNet, useRead } from "./context";
import { explain } from "./errors";
import { Addr, Field, ZERO, addressInput, amount, eth, parseAmount, same } from "./format";
import { SwapPanel } from "./Swap";
import { KINDS, listingOf, useBoosts, useRecent, useScan, useToken, useTotals, type Kind, type Token } from "./tokens";
import { Action, NoticeBar, setNotice, type Call } from "./tx";

const goStudio = () => { location.hash = "#/studio"; openPanel({ tab: null }); };
const plural = (n: number | bigint, one: string, many = `${one}s`) => `${n.toString()} ${Number(n) === 1 ? one : many}`;
export const State = ({ q, empty, children }: { q: { isPending: boolean; error: Error | null; refetch: () => unknown }; empty?: ReactNode; children: ReactNode }) =>
  q.error ? <p className="error" role="alert">Unable to read the contracts. {explain(q.error)} <button type="button" className="link" onClick={() => void q.refetch()}>Try again</button></p> : q.isPending ? <p className="hint" role="status">Reading the contracts</p> : <>{empty ?? children}</>;

function WalletSummary() {
  const c = useChain(), net = useNet();
  const q = useRead(["wallet", net.address], async (x) => {
    const [bal, planes, mask] = await Promise.all([x.client.getBalance({ address: net.address! }), x.client.readContract({ address: x.address.LaunchToken, abi: erc20Abi, functionName: "balanceOf", args: [net.address!] }), x.read<bigint>("PlaneArtNFT", "holderSetMask", [net.address!])]);
    return { bal, planes, sets: SETS.filter((s) => (mask >> BigInt(s.index - 1)) & 1n) };
  }, { enabled: !!net.address, every: 15_000 });
  if (!net.connected) return <div className="wallet-line"><p>Connect a wallet to mint, trade and withdraw. Browsing needs none.</p><button type="button" className="btn" onClick={() => openPanel({ connect: true })}>Connect wallet</button></div>;
  return (
    <div className="wallet-line">
      <div className="row between"><Addr a={net.address!} /><button type="button" className="link" onClick={() => leave(c)}>Disconnect</button></div>
      {net.wrong ? <p className="error" role="alert">This wallet is on another network. The contracts are on {c.dep.network.name}.</p> : <State q={q}>{q.data && <><dl className="facts three"><div><dt>ETH</dt><dd>{amount(q.data.bal, 18, 4)}</dd></div><div><dt>PLANES</dt><dd>{amount(q.data.planes, 18, 2)}</dd></div><div><dt>Sets held</dt><dd>{q.data.sets.length} of 43</dd></div></dl>{q.data.sets.length > 0 && <p className="hint">Sets held: {q.data.sets.map((s) => s.name).join(", ")}</p>}</>}</State>}
    </div>
  );
}
const Shares = ({ rows }: { rows: { who: ReactNode; bps: number; wei: bigint }[] }) => <table className="shares"><caption>Who is paid</caption><tbody>{rows.map((r, i) => <tr key={i}><th scope="row">{r.who}</th><td>{r.bps / 100}%</td><td>{eth(r.wei)}</td></tr>)}</tbody></table>;
const part = (v: bigint, bps: number) => (v * BigInt(bps)) / 10_000n;

function MintPlane() {
  const c = useChain(), t = useTotals(), tiles = useGame((s) => s.tiles), setIndex = useGame((s) => s.setIndex), levelId = useGame((s) => s.levelId), solved = useGame((s) => s.solved), mode = useGame((s) => s.mode);
  const [themeId, setThemeId] = useState("0"), [ref, setRef] = useState(referrer);
  const themeText = themeId.trim() || "0", idOk = /^\d{1,20}$/.test(themeText), token = useToken(2, themeText), level = mode === "Bound" && levelId && solved ? levelId : null, lvl = useToken(1, level ?? "0");
  const broker = addressInput(ref), brokerBad = same(broker.value ?? undefined, c.address.PlaneArtNFT);
  const theme = themeText === "0" ? DEFAULT_THEME : token.data?.theme;
  let pay: ReturnType<typeof toPayload> | null = null, why = "";
  try { pay = toPayload(setIndex, tileSet().outlines, tiles, !!level); } catch (e) { why = (e as Error).message; }
  const fee = t.data?.fee ?? 0n, owner = t.data?.owner, real = (a?: Address | null) => (a && !same(a, c.address.PlaneArtNFT) ? a : null);
  const lh = level ? real(lvl.data?.owner) : null, th = themeText !== "0" ? real(token.data?.owner) : null, br = broker.value && !same(broker.value, ZERO) ? broker.value : null;
  const rest = 10_000 - (lh ? 2500 : 0) - (th ? 1000 : 0) - (br ? 1500 : 0);
  const themeWhy = !idOk ? "Enter a theme number, or 0 for the standard colours." : themeText !== "0" && token.isPending ? "Reading that theme" : themeText !== "0" && !token.data ? "No theme has that number." : "";
  const blocked = why || themeWhy || broker.error || (brokerBad ? "The plane contract cannot be the referrer." : "") || (level && !lvl.data ? "Reading the level" : "") || (!t.data ? "Reading the price" : "");
  return (
    <div className="stack">
      {pay && theme ? <figure className="preview"><img src={dataUri(artSvg(pay.outlines, pay.poses, theme))} alt={`Preview of ${tiles.length} ${SETS[setIndex - 1]!.name} tiles as they will be stored`} /><figcaption>This is the drawing the contract will store. {pay.drift >= 0.05 ? `Whole-number positions move corners by up to ${pay.drift.toFixed(1)} units.` : "Every corner is stored exactly."}</figcaption></figure> : <p className="hint">{why || themeWhy}</p>}
      <dl className="facts"><div><dt>Tile set</dt><dd>{SETS[setIndex - 1]!.name}</dd></div><div><dt>Tiles</dt><dd>{tiles.length} of 128</dd></div><div><dt>Level</dt><dd>{level ? `Level ${level}` : "None"}</dd></div></dl>
      <button type="button" className="link start" onClick={goStudio}>Change this plane in the studio</button>
      <Field label="Theme number" value={themeId} onChange={setThemeId} inputMode="numeric" error={themeWhy.startsWith("Reading") ? "" : themeWhy} hint="0 uses the standard cream and bamboo. Your studio colours count only once they are minted as a theme." />
      <Field label="Referrer address (optional)" value={ref} onChange={setRef} placeholder="0x…" error={broker.error || (brokerBad ? "The plane contract cannot be the referrer." : "")} hint="Recorded forever. Earns 15% of this mint and 5.5% of every resale here." />
      {t.data && <Shares rows={[...(lh ? [{ who: <>Level holder <Addr a={lh} /></>, bps: 2500, wei: part(fee, 2500) }] : []), ...(th ? [{ who: <>Theme holder <Addr a={th} /></>, bps: 1000, wei: part(fee, 1000) }] : []), ...(br ? [{ who: <>Referrer <Addr a={br} /></>, bps: 1500, wei: part(fee, 1500) }] : []), { who: <>Launch owner <Addr a={owner!} /></>, bps: rest, wei: part(fee, rest) }]} />}
      <Action label={t.data ? `Mint plane for ${eth(fee)}` : "Mint plane"} busyLabel="Minting" blocked={blocked}
        prepare={(): Call => ({ address: c.address.PlaneArtNFT, abi: c.abis.PlaneArtNFT, functionName: "mint", value: fee, args: [{ setIndex, themeId: BigInt(themeText), levelId: BigInt(level ?? "0"), poses: packPoses(pay!.poses), prototypes: pay!.outlines.map(packRing) }, br ?? ZERO] })}
        outcome={(ev) => { const e = ev("PlaneArtNFT", "ArtMinted")[0]; return e ? `Plane ${e.tokenId} is yours, in the ${SETS[Number(e.setIndex) - 1]!.name} set.` : null; }} />
      <p className="hint">The network fee is extra and shown by your wallet. A mint cannot be undone.</p>
    </div>
  );
}
function MintLevel() {
  const c = useChain(), t = useTotals(), tiles = useGame((s) => s.tiles), setIndex = useGame((s) => s.setIndex), set = tileSet();
  let ring: ReturnType<typeof toLevel> | null = null, why = "";
  try { const s = silhouette(tiles.map((x) => ringOf(set, x)), 0.2); if (s.ring) ring = toLevel(s.ring); else why = s.why!; } catch (e) { why = (e as Error).message; }
  return (
    <div className="stack">
      <p>A level is the outline of the tiles on your board. Others fill it, and when they mint a plane from it, the level's holder earns 25% of that mint.</p>
      {ring ? <figure className="preview"><img src={dataUri(levelSvg(ring))} alt={`Silhouette with ${ring.length} corners`} /><figcaption>{ring.length} of 128 corners, for the {set.name} set.</figcaption></figure> : <p className="error">{why}</p>}
      <button type="button" className="link start" onClick={goStudio}>Change the shape in the studio</button>
      <Action label={t.data ? `Mint level for ${eth(t.data.fee)}` : "Mint level"} busyLabel="Minting" blocked={why || (!t.data ? "Reading the price" : "")}
        prepare={(): Call => ({ address: c.address.PlaneLevelCascade, abi: c.abis.PlaneLevelCascade, functionName: "mint", value: t.data!.fee, args: [setIndex, packRing(ring!)] })}
        outcome={(ev) => { const e = ev("PlaneLevelCascade", "LevelMinted")[0]; return e ? `Level ${e.tokenId} is yours and ready to play.` : null; }} />
      <p className="hint">The whole price goes to the launch owner. A mint cannot be undone.</p>
      <Pick kind={1} />
    </div>
  );
}
function MintTheme() {
  const c = useChain(), t = useTotals(), theme = useGame((s) => s.theme), turning = useGame((s) => s.turning);
  return (
    <div className="stack">
      <p>A theme stores your studio colours. When a plane is minted in it, the theme's holder earns 10% of that mint.</p>
      <figure className="preview wide"><img src={dataUri(themeSvg(theme))} alt="Swatch of the current studio theme" /><figcaption>{plural(theme.groups.length, "palette")}, {plural(theme.map.length, "colour step")}, epoch {theme.epoch.toString()}.</figcaption></figure>
      <button type="button" className="link start" onClick={goStudio}>Change the colours in the studio</button>
      <Action label={t.data ? `Mint theme for ${eth(t.data.fee)}` : "Mint theme"} busyLabel="Minting" blocked={turning ? "Freeze the epoch in the studio first, so the colours hold still." : !t.data ? "Reading the price" : ""}
        prepare={(): Call => ({ address: c.address.PlaneThemeNFT, abi: c.abis.PlaneThemeNFT, functionName: "mint", value: t.data!.fee, args: [toChain(theme)] })}
        outcome={(ev) => { const e = ev("PlaneThemeNFT", "ThemeMinted")[0]; return e ? `Theme ${e.tokenId} is yours. Enter its number when you mint a plane.` : null; }} />
      <p className="hint">The whole price goes to the launch owner. A mint cannot be undone.</p>
      <Pick kind={2} />
    </div>
  );
}
/** Recent levels to play, or themes to try. */
function Pick({ kind }: { kind: 1 | 2 }) {
  const t = useTotals(), total = kind === 1 ? t.data?.levels : t.data?.themes, [depth, setDepth] = useState(6), q = useRecent(kind, total, depth), what = kind === 1 ? "level" : "theme";
  return (
    <section className="stack"><h3>{kind === 1 ? "Play a minted level" : "Try a minted theme"}</h3>
      <State q={t.error ? t : q} empty={total === 0n ? <p className="hint">No {what}s have been minted yet. Yours would be the first.</p> : undefined}>
        <ul className="cards">{q.data?.map((x) => <li key={x.id.toString()} className="card"><img src={x.image} alt="" /><p>{kind === 1 ? "Level" : "Theme"} {x.id.toString()}, {x.title}</p><Addr a={x.owner!} />
          <button type="button" className="btn" onClick={() => { if (kind === 1) loadLevel(x.id.toString(), x.setIndex!, x.ring!); else setTheme(x.theme!); goStudio(); }}>{kind === 1 ? "Play level" : "Use colours"}</button></li>)}</ul>
        {total !== undefined && total > BigInt(depth) && <button type="button" className="btn" onClick={() => setDepth(depth + 12)}>Show older {what}s</button>}
      </State></section>
  );
}

const about = (x: Token) => `Plane ${x.id}`;
function Buy({ x }: { x: Token }) {
  const c = useChain(), net = useNet(), [ref, setRef] = useState(referrer), b = addressInput(ref), bad = same(b.value ?? undefined, c.address.PlaneArtNFT), l = x.listing!, br = b.value && !same(b.value, ZERO) ? b.value : null, ob = x.broker && !same(x.broker, ZERO) ? x.broker : null;
  const mine = same(l.seller, net.address), t = useTotals();
  return (
    <details><summary>Buy {about(x)} for {eth(l.price)}</summary><div className="stack">
      <Field label="Buyer's referrer (optional)" value={ref} onChange={setRef} placeholder="0x…" error={b.error || (bad ? "The plane contract cannot be the referrer." : "")} hint="Earns 2.5% of this sale." />
      <Shares rows={[{ who: <>Seller <Addr a={l.seller} /></>, bps: 9000, wei: part(l.price, 9000) }, ...(ob ? [{ who: <>First referrer <Addr a={ob} /></>, bps: 550, wei: part(l.price, 550) }] : []), ...(br ? [{ who: <>Buyer's referrer <Addr a={br} /></>, bps: 250, wei: part(l.price, 250) }] : []), { who: <>Launch owner {t.data && <Addr a={t.data.owner} />}</>, bps: 1000 - (ob ? 550 : 0) - (br ? 250 : 0), wei: l.price - part(l.price, 9000) - (ob ? part(l.price, 550) : 0n) - (br ? part(l.price, 250) : 0n) }]} />
      {mine && <p className="hint">This is your own listing. Cancelling returns it without the sale fees.</p>}
      <Action lasting label={`Buy for ${eth(l.price)}`} busyLabel="Buying" blocked={b.error || (bad ? "Change the referrer first." : "")}
        prepare={async (): Promise<Call> => {
          const now = await listingOf(c, x.id);
          if (!now) throw new Error("This plane is no longer for sale.");
          if (now.listingId !== l.listingId || now.price !== l.price) throw new Error(`The listing changed. The price is now ${eth(now.price)}. Check it, then buy again.`);
          return { address: c.address.PlaneArtNFT, abi: c.abis.PlaneArtNFT, functionName: "buy", value: now.price, args: [x.id, now.listingId, br ?? ZERO] };
        }}
        outcome={(ev, _r, me) => { const e = ev("PlaneArtNFT", "ArtSold")[0]; return e && same(e.buyer as string, me) ? `${about(x)} is yours for ${eth(e.price as bigint)}.` : null; }} />
    </div></details>
  );
}
function Own({ x }: { x: Token }) {
  const c = useChain(), [price, setPrice] = useState(""), wei = parseAmount(price), [to, setTo] = useState(""), dest = addressInput(to), [sure, setSure] = useState(false), at = { address: c.address.PlaneArtNFT, abi: c.abis.PlaneArtNFT };
  if (x.listing) return (
    <details key="listed"><summary>Listed for {eth(x.listing.price)}. Cancel the listing</summary><div className="stack">
      <Field label="Return it to another address (optional)" value={to} onChange={setTo} placeholder="0x…" error={dest.error || (same(dest.value ?? undefined, c.address.PlaneArtNFT) ? "The plane contract cannot receive it." : "")} hint="Leave empty to return it to this wallet." />
      <Action lasting label="Cancel listing" busyLabel="Cancelling" blocked={dest.error} prepare={(): Call => (dest.value ? { ...at, functionName: "cancelTo", args: [x.id, dest.value] } : { ...at, functionName: "cancel", args: [x.id] })}
        outcome={(ev) => { const e = ev("PlaneArtNFT", "ListingCancelled")[0]; return e ? <>{about(x)} went back to <Addr a={e.recipient as Address} />.</> : null; }} />
    </div></details>);
  return (
    <>
      <details key="sell"><summary>Sell {about(x)}</summary><div className="stack">
        <Field label="Price in ETH" value={price} onChange={setPrice} inputMode="decimal" placeholder="0.05" error={price && (wei === null || wei === 0n) ? "Enter a price above zero, such as 0.05." : ""} hint={wei ? `You would receive ${eth(part(wei, 9000))} after a sale. Listing moves the plane into the contract until it sells or you cancel.` : "Listing moves the plane into the contract until it sells or you cancel."} />
        <Action lasting label="List for sale" busyLabel="Listing" blocked={!wei ? "Enter a price." : ""} prepare={(): Call => ({ ...at, functionName: "list", args: [x.id, wei!] })}
          outcome={(ev) => { const e = ev("PlaneArtNFT", "ArtListed")[0]; return e ? `${about(x)} is for sale at ${eth(e.price as bigint)}.` : null; }} />
      </div></details>
      <details key="burn"><summary>Burn {about(x)}</summary><div className="stack">
        <p>Burning destroys the token for good. Its data stays readable, but nobody can own it again.</p>
        <label className="check"><input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} />I want to destroy {about(x)}</label>
        <Action lasting primary={false} label={`Burn ${about(x)}`} busyLabel="Burning" blocked={sure ? "" : "Tick the box to continue."} prepare={(): Call => ({ ...at, functionName: "burn", args: [x.id] })}
          outcome={(ev) => (ev("PlaneArtNFT", "Transfer").some((e) => same(e.to as string, ZERO)) ? `${about(x)} was destroyed.` : null)} />
      </div></details>
    </>);
}
export function PlaneCard({ x, children }: { x: Token; children?: ReactNode }) {
  return <li className="card wide"><img src={x.image} alt={`${about(x)}, ${x.title} tiles`} /><div className="stack"><p><strong>{about(x)}</strong>, {x.title}{x.listing ? `, ${eth(x.listing.price)}` : ""}</p>{x.owner && !x.listing && <p className="hint">Held by <Addr a={x.owner} /></p>}{children}</div></li>;
}
function Market() {
  const net = useNet(), t = useTotals(), focus = usePanel().focus, [view, setView] = useState<"For sale" | "Yours" | "Find by number">(focus?.kind === 0 ? "Find by number" : "For sale"), [depth, setDepth] = useState(48), [id, setId] = useState(focus?.kind === 0 ? focus.id : "");
  const want = view === "Yours" ? "mine" : "sale", q = useScan(t.data?.planes, depth, net.address, want), one = useToken(0, id.trim());
  const total = t.data?.planes, held = view === "For sale" && t.data ? t.data.inEscrow : null;
  const more = total !== undefined && total > BigInt(depth) && <p className="hint">Checked the newest {depth} of {total.toString()} planes. <button type="button" className="link" onClick={() => setDepth(depth + 96)}>Look further back</button></p>;
  const find = view === "Find by number";
  return (
    <div className="stack">
      <Segments legend="Show" options={["For sale", "Yours", "Find by number"]} value={view} onPick={setView} hideLegend />
      {find ? <><Field label="Plane number" value={id} onChange={setId} inputMode="numeric" placeholder="1" />{/^[1-9]\d*$/.test(id.trim()) && <State q={one} empty={one.data === null ? <p className="hint">No plane has that number.</p> : undefined}>{one.data && <ul className="cards"><PlaneCard x={one.data}>{one.data.listing ? (same(one.data.listing.seller, net.address) ? <Own x={one.data} /> : <Buy x={one.data} />) : same(one.data.owner ?? undefined, net.address) ? <Own x={one.data} /> : one.data.owner ? null : <p className="hint">This plane was burned.</p>}</PlaneCard></ul>}</State>}</>
        : view === "Yours" && !net.connected ? <p className="hint">Connect a wallet to see the planes you hold and have listed.</p>
        : <State q={t.error ? t : q}>
          {q.data?.length ? <ul className="cards">{q.data.map((x) => <PlaneCard key={x.id.toString()} x={x}>{view === "Yours" ? <Own x={x} /> : <Buy x={x} />}</PlaneCard>)}</ul>
            : <div className="empty"><p><strong>{view === "Yours" ? "No planes in this wallet yet" : "Nothing is for sale yet"}</strong></p><p>{view === "Yours" ? "Mint the plane on your board and it appears here." : "Holders list planes at a fixed price. Sellers keep 90%."}</p><button type="button" className="btn" onClick={() => openPanel({ tab: "Mint", mint: "Plane" })}>Mint a plane</button></div>}
          {held !== null && held > BigInt(q.data?.length ?? 0) && <p className="hint">{plural(held, "plane is", "planes are")} in the sale contract.</p>}
          {more}
        </State>}
    </div>
  );
}
export const ago = (s: number) => { const d = Math.max(0, Date.now() / 1000 - s); return d < 90 ? "just now" : d < 5400 ? `${Math.round(d / 60)} minutes ago` : d < 129600 ? `${Math.round(d / 3600)} hours ago` : `${Math.round(d / 86400)} days ago`; };
function BoostRow({ b }: { b: NonNullable<ReturnType<typeof useBoosts>["data"]>[number] }) {
  const tok = useToken(b.kind, b.tokenId.toString()), name = `${KINDS[b.kind].name} ${b.tokenId}`;
  return <li className="card wide">{tok.data ? <img src={tok.data.image} alt="" /> : <span className="blank" />}<div><p><strong>{name}</strong>{tok.data === null ? ", no longer held" : ""}</p><p>{eth(b.amount)}, {ago(b.time)}</p><p className="hint">From <Addr a={b.supporter} /></p></div></li>;
}
export function BoostList({ depth }: { depth: number }) {
  const t = useTotals(), q = useBoosts(t.data?.boosts, depth);
  return <State q={t.error ? t : q}>{q.data?.length ? <ul className="cards">{q.data.map((b) => <BoostRow key={b.id.toString()} b={b} />)}</ul> : <div className="empty"><p><strong>The board is empty</strong></p><p>Boost any plane, level or theme to put it here first.</p></div>}</State>;
}
function Spotlight() {
  const c = useChain(), t = useTotals(), focus = usePanel().focus, [kind, setKind] = useState<"Plane" | "Level" | "Theme">(KINDS[focus?.kind ?? 0].name), [id, setId] = useState(focus?.id ?? ""), [sum, setSum] = useState("0.002"), [depth, setDepth] = useState(8);
  const k = KINDS.findIndex((x) => x.name === kind) as Kind, wei = parseAmount(sum), idOk = /^[1-9]\d*$/.test(id.trim()), tok = useToken(k, id.trim()), min = t.data?.minBoost ?? 0n;
  const total = useRead(["boosted", k, id.trim()], (x) => x.read<bigint>("PlaneSpotlight", "totalBoosted", [k, BigInt(id.trim())]), { enabled: idOk });
  const why = !idOk ? "Enter a token number." : tok.isPending ? "Looking up the token" : !tok.data?.owner ? `No ${kind.toLowerCase()} has that number.` : !t.data ? "Reading the minimum" : wei === null || wei < min ? `Boost with at least ${eth(min)}.` : "";
  return (
    <div className="stack">
      <p>A boost puts a token at the top of the public board. It is a payment to the launch owner, with no refund and no expiry.</p>
      <Segments legend="What to boost" options={["Plane", "Level", "Theme"]} value={kind} onPick={setKind} />
      <Field label={`${kind} number`} value={id} onChange={setId} inputMode="numeric" placeholder="1" error={idOk && !tok.isPending && !tok.error && !tok.data?.owner ? `No ${kind.toLowerCase()} has that number.` : ""} hint={idOk && tok.data?.owner && total.data !== undefined ? `Boosted with ${eth(total.data)} so far.` : ""} />
      {tok.data?.owner && <figure className="preview"><img src={tok.data.image} alt={`${kind} ${id}`} /></figure>}
      <Field label="Amount in ETH" value={sum} onChange={setSum} inputMode="decimal" error={t.data && (wei === null || wei < min) ? `Enter at least ${eth(min)}.` : ""} />
      <Action label={wei ? `Boost with ${eth(wei)}` : "Boost"} busyLabel="Boosting" blocked={why} prepare={(): Call => ({ address: c.address.PlaneSpotlight, abi: c.abis.PlaneSpotlight, functionName: "boost", value: wei!, args: [k, BigInt(id.trim())] })}
        outcome={(ev) => { const e = ev("PlaneSpotlight", "Spotlighted")[0]; return e ? `${KINDS[Number(e.kind) as Kind].name} ${e.tokenId} is on the board as boost ${e.boostId}, with ${eth(e.amount as bigint)}.` : null; }} />
      <h3>Spotlight board</h3>
      <BoostList depth={depth} />
      {t.data && t.data.boosts > BigInt(depth) && <button type="button" className="btn" onClick={() => setDepth(depth + 16)}>Show older boosts</button>}
    </div>
  );
}
const LEDGERS = [{ n: "PlaneArtNFT", what: "Planes: sales, level and theme shares, referrals" }, { n: "PlaneLevelCascade", what: "Levels" }, { n: "PlaneThemeNFT", what: "Themes" }, { n: "PlaneSpotlight", what: "Spotlight" }] as const;
function Earnings() {
  const c = useChain(), net = useNet(), [to, setTo] = useState(""), dest = addressInput(to), self = dest.value && c.dep.contracts.some((k) => same(k.address, dest.value!)) ? "Send to a wallet, not to one of these contracts." : "";
  const q = useRead(["earned", net.address], (x) => Promise.all(LEDGERS.map((l) => x.read<bigint>(l.n, "pendingWithdrawals", [net.address!]))), { enabled: !!net.address, every: 15_000 });
  if (!net.connected) return <div className="stack"><p>Sales, royalties and referrals collect in the contracts until you withdraw them. Connect a wallet to see yours.</p><button type="button" className="btn primary" onClick={() => openPanel({ connect: true })}>Connect wallet</button></div>;
  const sum = q.data?.reduce((a, b) => a + b, 0n) ?? 0n;
  return (
    <div className="stack">
      <State q={q}><p><strong>{eth(sum)}</strong> ready to withdraw.</p>
        <Field label="Send to another address (optional)" value={to} onChange={setTo} placeholder="0x…" error={dest.error || self} hint="Leave empty to withdraw to this wallet." />
        <ul className="ledger">{LEDGERS.map((l, i) => <li key={l.n}><div className="row between"><span>{l.what}</span><strong>{eth(q.data?.[i] ?? 0n)}</strong></div>
          <Action primary={false} label="Withdraw" busyLabel="Withdrawing" blocked={!q.data?.[i] ? "Nothing to withdraw here." : dest.error || self}
            prepare={(): Call => ({ address: c.address[l.n], abi: c.abis[l.n], ...(dest.value ? { functionName: "withdrawTo", args: [dest.value] } : { functionName: "withdraw", args: [] }) })}
            outcome={(ev) => { const e = ev(l.n, "Withdrawn")[0]; return e ? <>{eth(e.amount as bigint)} went to <Addr a={e.recipient as Address} />.</> : null; }} /></li>)}</ul>
      </State>
      {net.address && <ReferralLink a={net.address} />}
    </div>
  );
}
function ReferralLink({ a }: { a: Address }) {
  const url = `${location.origin}${location.pathname}?ref=${a}`;
  return <section className="stack"><h3>Refer a player</h3><p>Planes minted through this link record you as referrer: 15% of the mint, then 5.5% of every resale here.</p><Field label="Your referral link" value={url} onChange={() => undefined} readOnly onFocus={(e) => e.target.select()} /></section>;
}
export function Drawer() {
  const { tab, mint } = usePanel();
  return (
    <Dialog open={tab !== null} onClose={() => { setNotice(null); openPanel({ tab: null, focus: null }); }} title="On chain" className="drawer">
      <WalletSummary />
      <Tabs id="chain" label="On chain" tabs={DRAWER_TABS} value={tab ?? "Mint"} onPick={(t) => { rememberTab(t); setNotice(null); openPanel({ tab: t, focus: null }); }} />
      <div role="tabpanel" id="chain-panel" aria-labelledby={`chain-${tab ?? "Mint"}`} className="stack">
        {tab === "Mint" && <><Segments<MintKind> legend="What to mint" options={["Plane", "Level", "Theme"]} value={mint} onPick={(m) => openPanel({ mint: m })} hideLegend />{mint === "Plane" ? <MintPlane /> : mint === "Level" ? <MintLevel /> : <MintTheme />}</>}
        {tab === "Market" && <Market />}{tab === "Spotlight" && <Spotlight />}{tab === "Earnings" && <Earnings />}{tab === "Swap" && <SwapPanel />}
      </div>
      <NoticeBar />
    </Dialog>
  );
}
