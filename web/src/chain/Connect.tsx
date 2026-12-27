import { useState } from "react";
import { useConnectors, type Connector } from "wagmi";
import { connect, disconnect } from "wagmi/actions";
import { Dialog, openPanel, usePanel } from "../ui";
import { useChain, useNet } from "./context";
import { explain } from "./errors";
import { short } from "./format";
import { useSwitch } from "./tx";
import { WALLET_ICONS } from "./wallet-icons";

/** Links that open this page inside a wallet's own browser, where the wallet is injected. No relay, no project ID. */
const OPEN_IN = [
  { id: "metamask", name: "MetaMask", href: (u: string) => `https://link.metamask.io/dapp/${u.replace(/^https?:\/\//, "")}` },
  { id: "coinbase", name: "Coinbase Wallet", href: (u: string) => `https://go.cb-w.com/dapp?cb_url=${encodeURIComponent(u)}` },
  { id: "phantom", name: "Phantom", href: (u: string) => `https://phantom.app/ul/browse/${encodeURIComponent(u)}?ref=${encodeURIComponent(new URL(u).origin)}` },
];
const isPhone = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) && !(window as { ethereum?: unknown }).ethereum;
const mark = (id: string) => (WALLET_ICONS[id] ? `data:image/svg+xml;utf8,${encodeURIComponent(WALLET_ICONS[id]!)}` : undefined);

export function ConnectControl() {
  const net = useNet(), sw = useSwitch(), c = useChain();
  if (net.connected && net.wrong) return <button type="button" className="btn wallet warn" disabled={sw.busy} title={sw.error || undefined} onClick={() => void sw.go()}>Switch to {c.dep.network.name}</button>;
  if (net.connected) return <button type="button" className="btn wallet" aria-label={`Wallet ${short(net.address!)}. Open wallet panel`} onClick={() => openPanel({ tab: currentTab() })}>{short(net.address!)}</button>;
  return <button type="button" className="btn wallet" onClick={() => openPanel({ connect: true })}>Connect</button>;
}
let lastTab: "Mint" | "Market" | "Spotlight" | "Earnings" | "Swap" = "Mint";
export const rememberTab = (t: typeof lastTab) => { lastTab = t; };
const currentTab = () => lastTab;

export function ConnectSheet() {
  const { connect: open } = usePanel(), c = useChain(), connectors = useConnectors(), [busy, setBusy] = useState(""), [note, setNote] = useState("");
  const phone = isPhone(), named = connectors.some((x) => x.type === "injected" && x.id !== "injected");
  const rows = [...connectors.filter((x) => x.type === "injected"), ...connectors.filter((x) => x.type !== "injected")].filter((x) => !(x.id === "injected" && (named || phone)));
  const label = (x: Connector) => (x.id === "injected" ? "Browser wallet" : x.id === "coinbaseWalletSDK" ? (phone ? "Coinbase Smart Wallet" : "Coinbase Wallet") : x.name);
  const close = () => { setNote(""); openPanel({ connect: false }); };
  const pick = async (x: Connector) => {
    if (x.id === "injected" && !(window as { ethereum?: unknown }).ethereum) return setNote("No wallet extension was found in this browser. Install one, or use Coinbase Wallet to create a wallet with a passkey.");
    setBusy(x.uid); setNote("");
    try { await connect(c.wagmi, { connector: x }); close(); } catch (e) { setNote(explain(e)); } finally { setBusy(""); }
  };
  return (
    <Dialog open={open} onClose={close} title="Connect a wallet" className="sheet">
      <div className="wallet-rows">
        {phone && OPEN_IN.map((w) => <a key={w.id} className="wallet-row" href={w.href(location.href)}><img src={mark(w.id)} width={28} height={28} alt="" /><span>Open in {w.name}</span></a>)}
        {rows.map((x) => <button key={x.uid} type="button" className="wallet-row" disabled={!!busy} onClick={() => void pick(x)}>{x.icon || mark(x.id) ? <img src={x.icon ?? mark(x.id)} width={28} height={28} alt="" /> : <span className="blank-mark" aria-hidden="true" />}<span>{label(x)}{busy === x.uid ? ", opening" : ""}</span></button>)}
      </div>
      <p role="status" className="hint">{note}</p>
      <p className="hint">Playing, building and exporting need no wallet.</p>
    </Dialog>
  );
}
export const leave = (c: ReturnType<typeof useChain>) => void disconnect(c.wagmi);
