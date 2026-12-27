/** One transaction button: prerequisites, simulation, signature, confirmation, and an outcome read from the receipt. */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";
import { parseEventLogs, type Abi, type Hash, type TransactionReceipt } from "viem";
import { getWalletClient } from "wagmi/actions";
import { IconButton, openPanel } from "../ui";
import type { Address, ContractName } from "../config";
import { queries, switchNetwork, useChain, useNet, useVerified, type Chain } from "./context";
import { explain, isRejection } from "./errors";

export interface Call { address: Address; abi: Abi; functionName: string; args: readonly unknown[]; value?: bigint }
type Phase = { at: "idle" } | { at: "checking" } | { at: "wallet" } | { at: "pending"; hash: Hash } | { at: "done"; hash: Hash; text: ReactNode } | { at: "failed"; text: string; hash?: Hash };
export type Events = (name: ContractName, eventName: string) => Record<string, unknown>[];
export const eventsIn = (c: Chain, r: TransactionReceipt): Events => (name, eventName) =>
  parseEventLogs({ abi: c.abis[name], logs: r.logs.filter((l) => l.address.toLowerCase() === c.address[name].toLowerCase()), eventName }).map((l) => (l as unknown as { args: Record<string, unknown> }).args);

/** Results that must outlive their button, because a sold or cancelled plane leaves the list it was shown in. */
interface Notice { ok: boolean; text: ReactNode; hash?: Hash | undefined }
let notice: Notice | null = null;
const watchers = new Set<() => void>();
export const setNotice = (n: Notice | null) => { notice = n; watchers.forEach((f) => f()); };
export function NoticeBar() {
  const n = useSyncExternalStore((f) => { watchers.add(f); return () => watchers.delete(f); }, () => notice);
  return <div className="notice-slot" role={n && !n.ok ? "alert" : "status"}>{n && <div className={n.ok ? "notice" : "notice bad"}><p>{n.text} {n.hash && <TxLink hash={n.hash} />}</p><IconButton name="close" label="Dismiss" onClick={() => setNotice(null)} /></div>}</div>;
}
export const TxLink = ({ hash }: { hash: Hash }) => { const c = useChain(); return <a href={`${c.dep.network.explorer}/tx/${hash}`} target="_blank" rel="noreferrer">View transaction</a>; };

export function useSwitch() {
  const c = useChain(), net = useNet(), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const go = async () => { setBusy(true); setError(""); try { await switchNetwork(c, (await net.connector!.getProvider()) as never); } catch (e) { setError(explain(e)); } finally { setBusy(false); } };
  return { go, busy, error };
}
export function Action({ label, busyLabel, prepare, outcome, blocked, primary = true, onDone, lasting }: {
  label: string; busyLabel: string; prepare: (account: Address) => Call | Promise<Call>; outcome: (ev: Events, r: TransactionReceipt, account: Address) => ReactNode | null; blocked?: string | false | undefined; primary?: boolean; onDone?: () => void; lasting?: boolean;
}) {
  const c = useChain(), net = useNet(), ok = useVerified(), sw = useSwitch(), [p, setP] = useState<Phase>({ at: "idle" }), alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const put = (x: Phase) => { if (alive.current) setP(x); };
  const busy = p.at === "checking" || p.at === "wallet" || p.at === "pending", cls = primary ? "btn primary" : "btn";
  const end = (x: Phase & { at: "done" | "failed" }) => { if (lasting) { setNotice({ ok: x.at === "done", text: x.text, hash: x.hash }); put({ at: "idle" }); } else put(x); };
  const go = async () => {
    if (busy || !net.address) return;
    setNotice(null);
    const account = net.address;
    let hash: Hash | undefined;
    put({ at: "checking" });
    try {
      const call = await prepare(account);
      await c.client.simulateContract({ ...call, account } as never);
      put({ at: "wallet" });
      const wallet = await getWalletClient(c.wagmi, { account, chainId: c.dep.chainId });
      // No gas limit is set: the wallet's own estimate is used.
      hash = await wallet.writeContract({ ...call, account, chain: c.chain } as never);
      put({ at: "pending", hash });
      const r = await c.client.waitForTransactionReceipt({ hash, timeout: 600_000, onReplaced: (x) => { hash = x.transaction.hash; if (x.reason === "cancelled") throw new Error("The transaction was cancelled in the wallet."); put({ at: "pending", hash }); } });
      hash = r.transactionHash;
      if (r.status !== "success") { end({ at: "failed", hash, text: "The transaction was included but reverted. Nothing changed except the network fee." }); return; }
      const text = outcome(eventsIn(c, r), r, account);
      end(text ? { at: "done", hash, text } : { at: "failed", hash, text: "The transaction confirmed, but its receipt does not show the expected change. Check it on the explorer." });
      if (text) onDone?.();
    } catch (e) { (isRejection(e) ? put : end)({ at: "failed", text: explain(e), ...(hash ? { hash } : {}) }); }
    finally { void queries.invalidateQueries({ predicate: (q) => q.queryKey[0] !== "verify" }); }
  };
  let button: ReactNode;
  if (!net.connected) button = <button type="button" className={cls} onClick={() => openPanel({ connect: true })}>Connect wallet</button>;
  else if (net.wrong) button = <button type="button" className={cls} disabled={sw.busy} onClick={() => void sw.go()}>{sw.busy ? "Switching" : `Switch to ${c.dep.network.name}`}</button>;
  else button = <button type="button" className={cls} disabled={busy || !ok.data || !!blocked} aria-busy={busy} onClick={() => void go()}>{busy && <span className="spin" aria-hidden="true" />}{busy ? busyLabel : label}</button>;
  const why = !net.connected ? "" : net.wrong ? sw.error || `Your wallet is on another network. These contracts are on ${c.dep.network.name}.` : ok.error ? `Transactions are off: ${explain(ok.error)}` : ok.isPending ? "Checking the deployed contracts" : blocked || "";
  return (
    <div className="action">
      {button}
      {why && !busy && <p className="hint">{why}{ok.error && net.connected && !net.wrong ? <> <button type="button" className="link" onClick={() => void ok.refetch()}>Check again</button></> : null}</p>}
      <p role="status" className="hint">{p.at === "checking" ? "Simulating the call before you sign" : p.at === "wallet" ? "Confirm in your wallet" : p.at === "pending" ? <>Waiting for confirmation. <TxLink hash={p.hash} /></> : p.at === "done" ? <span className="ok">{p.text} <TxLink hash={p.hash} /></span> : ""}</p>
      {p.at === "failed" && <p role="alert" className="error">{p.text} {p.hash && <TxLink hash={p.hash} />}</p>}
    </div>
  );
}
