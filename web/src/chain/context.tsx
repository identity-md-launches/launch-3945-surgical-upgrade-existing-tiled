/** Clients, wagmi and the shared read layer, all built from the loaded deployment file. */
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { createPublicClient, defineChain, fallback, http, keccak256, toBytes, type PublicClient } from "viem";
import { WagmiProvider, createConfig, useConnection } from "wagmi";
import { coinbaseWallet, injected } from "wagmi/connectors";
import { SITE_NAME, canonical, loadConfig, type Address, type ContractName, type Loaded } from "../config";

function build(l: Loaded) {
  const n = l.dep.network;
  const chain = defineChain({ id: n.chainId, name: n.name, nativeCurrency: n.nativeCurrency, rpcUrls: { default: { http: n.rpcUrls } }, blockExplorers: { default: { name: "Explorer", url: n.explorer } }, testnet: n.testnet });
  // Small JSON-RPC batches: free public endpoints cap how many calls one request may carry.
  const transport = fallback(n.rpcUrls.map((u, i) => http(u, { batch: { batchSize: i ? 3 : 20, wait: 12 }, retryCount: 1, timeout: 12_000 })));
  const wagmi = createConfig({
    chains: [chain], multiInjectedProviderDiscovery: true, transports: { [chain.id]: transport },
    connectors: [injected(), coinbaseWallet({ appName: SITE_NAME, preference: { options: "all", telemetry: false } })],
  });
  const client = createPublicClient({ chain, transport }) as PublicClient;
  const read = <T,>(name: ContractName, functionName: string, args: readonly unknown[] = []) => client.readContract({ address: l.address[name], abi: l.abis[name], functionName, args }) as Promise<T>;
  return { ...l, chain, wagmi, client, read };
}
export type Chain = ReturnType<typeof build>;
const Ctx = createContext<Chain | null>(null);
export const useChain = () => useContext(Ctx)!;
export const queries = new QueryClient({ defaultOptions: { queries: { retry: 1, staleTime: 10_000, refetchOnWindowFocus: false } } });
export function useRead<T>(key: readonly unknown[], fn: (c: Chain) => Promise<T>, o: { enabled?: boolean; every?: number; stale?: number } = {}) {
  const c = useChain();
  return useQuery({ queryKey: key, queryFn: () => fn(c), enabled: o.enabled ?? true, refetchInterval: o.every ?? false, ...(o.stale === undefined ? {} : { staleTime: o.stale }) });
}

export function ChainProvider({ children, failed }: { children: ReactNode; failed: (why: string, retry: () => void) => ReactNode }) {
  const [state, setState] = useState<{ c?: Chain; why?: string }>({}), [attempt, setAttempt] = useState(0);
  useEffect(() => { let live = true; setState({}); loadConfig().then((l) => live && setState({ c: build(l) }), (e: Error) => live && setState({ why: e.message })); return () => { live = false; }; }, [attempt]);
  if (state.why) return failed(state.why, () => setAttempt((n) => n + 1));
  if (!state.c) return null;
  return <WagmiProvider config={state.c.wagmi} reconnectOnMount><QueryClientProvider client={queries}><Ctx.Provider value={state.c}>{children}</Ctx.Provider></QueryClientProvider></WagmiProvider>;
}

/** Contracts are used only after their code, their links to each other and the ABI files have been checked. */
export const useVerified = () => useRead(["verify"], async (c) => {
  const id = await c.client.getChainId();
  if (id !== c.dep.chainId) throw new Error(`The public RPC answered for chain ${id}, not ${c.dep.chainId}.`);
  for (const k of c.dep.contracts) if (keccak256(toBytes(canonical(c.abis[k.name]))).slice(2) !== k.abiHash) throw new Error(`The ABI file for ${k.name} does not match the deployment.`);
  const codes = await Promise.all(c.dep.contracts.map((k) => c.client.getCode({ address: k.address })));
  c.dep.contracts.forEach((k, i) => { if (!codes[i] || codes[i] === "0x") throw new Error(`No contract code found for ${k.name}.`); });
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const [l, t, sa, sl, st] = await Promise.all([c.read<Address>("PlaneArtNFT", "levels"), c.read<Address>("PlaneArtNFT", "themes"), c.read<Address>("PlaneSpotlight", "art"), c.read<Address>("PlaneSpotlight", "levels"), c.read<Address>("PlaneSpotlight", "themes")]);
  if (!same(l, c.address.PlaneLevelCascade) || !same(t, c.address.PlaneThemeNFT) || !same(sa, c.address.PlaneArtNFT) || !same(sl, l) || !same(st, t)) throw new Error("The contracts do not point at each other as deployed.");
  return { block: await c.client.getBlockNumber() };
}, { stale: Infinity });

export function useNet() {
  const c = useChain(), { address, chainId, isConnected, connector, status } = useConnection();
  return { address, connected: isConnected && !!address, wrong: isConnected && chainId !== c.dep.chainId, connector, reconnecting: status === "reconnecting" };
}
type Eip1193 = { request: (a: { method: string; params?: unknown }) => Promise<unknown> };
/** Ask to switch; a wallet that does not know the chain is offered it, then asked again. */
export async function switchNetwork(c: Chain, provider: Eip1193) {
  const ask = () => provider.request({ method: "wallet_switchEthereumChain", params: [{ chainId: c.dep.walletAddChain.chainId }] });
  try { await ask(); } catch (e) {
    const x = e as { code?: number; message?: string; data?: { originalError?: { code?: number } } };
    if (x.code !== 4902 && x.data?.originalError?.code !== 4902 && !/unrecognized chain|unknown chain|not been added|does not exist/i.test(x.message ?? "")) throw e;
    await provider.request({ method: "wallet_addEthereumChain", params: [c.dep.walletAddChain] });
    await ask();
  }
}
