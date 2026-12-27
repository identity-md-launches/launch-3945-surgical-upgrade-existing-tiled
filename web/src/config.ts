/**
 * The one place for deployment facts. Every address, the chain, the public RPC list, the pool key and the ABI paths come
 * from ./imd-deployment.json at runtime. Nothing here repeats an address, and nothing here is a secret.
 */
import type { Abi } from "viem";

export const SITE_NAME = "Tiled Planes";
export const DEPLOYMENT_FILE = "imd-deployment.json";
export type Address = `0x${string}`;
export type ContractName = "LaunchToken" | "PlaneLevelCascade" | "PlaneThemeNFT" | "PlaneArtNFT" | "PlaneSpotlight";
export interface PoolKey { currency0: Address; currency1: Address; fee: number; tickSpacing: number; hooks: Address }
export interface TokenRef { address: Address; symbol: string; name: string; decimals: number }
export interface Deployment {
  version: 1; launchId: string; chainId: number; sourceCommit: string; attestationHash: string;
  contracts: { name: ContractName; address: Address; abiHash: string; abiPath: string }[];
  poolKey?: PoolKey;
  network: {
    chainId: number; name: string; testnet: boolean; rpcUrls: string[]; explorer: string; nativeCurrency: { name: string; symbol: string; decimals: number };
    uniswapV4: { poolManager: Address; universalRouter: Address; quoter: Address; stateView: Address; positionManager: Address; permit2: Address; extendedSwapParams?: boolean };
    pairToken: TokenRef; otherPairTokens?: TokenRef[];
  };
  walletAddChain: { chainId: `0x${string}`; chainName: string; rpcUrls: string[]; nativeCurrency: { name: string; symbol: string; decimals: number }; blockExplorerUrls: string[] };
}
export interface Loaded { dep: Deployment; abis: Record<ContractName, Abi>; address: Record<ContractName, Address> }

const NAMES: ContractName[] = ["LaunchToken", "PlaneLevelCascade", "PlaneThemeNFT", "PlaneArtNFT", "PlaneSpotlight"];
const getJson = async (path: string) => {
  const r = await fetch(new URL(path, document.baseURI), { cache: "no-cache" });
  if (!r.ok) throw new Error(`${path} answered ${r.status}`);
  return r.json() as Promise<unknown>;
};
export async function loadConfig(): Promise<Loaded> {
  const dep = (await getJson(DEPLOYMENT_FILE)) as Deployment;
  if (dep.version !== 1 || dep.chainId !== dep.network?.chainId || Number(dep.walletAddChain?.chainId) !== dep.chainId) throw new Error("The deployment file does not describe one chain");
  const abis = {} as Record<ContractName, Abi>, address = {} as Record<ContractName, Address>;
  await Promise.all(NAMES.map(async (n) => {
    const c = dep.contracts.find((x) => x.name === n);
    if (!c || !/^0x[0-9a-fA-F]{40}$/.test(c.address) || /^[a-z]+:|^\/|\.\./i.test(c.abiPath)) throw new Error(`The deployment file has no usable ${n}`);
    address[n] = c.address;
    abis[n] = (await getJson(c.abiPath)) as Abi;
  }));
  return { dep, abis, address };
}
/** Key-sorted JSON without whitespace: the form the deployment's ABI hashes were taken over. */
export const canonical = (v: unknown): string => Array.isArray(v) ? `[${v.map(canonical).join(",")}]`
  : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}` : JSON.stringify(v);
