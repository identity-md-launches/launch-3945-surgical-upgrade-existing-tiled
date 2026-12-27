/** Token reads. There is no indexer: ids run from 1 to totalMinted, so pages are read newest first. */
import { ContractFunctionRevertedError, BaseError } from "viem";
import type { Address } from "../config";
import { unpackPoses, unpackRing } from "../geo/codec";
import { SETS } from "../geo/catalog";
import { artSvg, dataUri, levelSvg, themeSvg } from "../render";
import { DEFAULT_THEME, fromChain, type ChainTheme, type Theme } from "../theme";
import type { Ring } from "../geo/poly";
import { queries, useRead, type Chain } from "./context";
import { same, ZERO } from "./format";

export const KINDS = [{ name: "Plane", contract: "PlaneArtNFT" }, { name: "Level", contract: "PlaneLevelCascade" }, { name: "Theme", contract: "PlaneThemeNFT" }] as const;
export type Kind = 0 | 1 | 2;
export interface Listing { seller: Address; price: bigint; listingId: bigint }
export interface Token { kind: Kind; id: bigint; owner: Address | null; image: string; title: string; theme?: Theme; ring?: Ring; setIndex?: number; listing?: Listing | null; broker?: Address; themeId?: bigint; levelId?: bigint }

const keep = <T,>(key: unknown[], fn: () => Promise<T>) => queries.fetchQuery({ queryKey: key, queryFn: fn, staleTime: Infinity });
/** Missing and burned tokens revert; network trouble must not be mistaken for that. */
const orNull = async <T,>(p: Promise<T>): Promise<T | null> => { try { return await p; } catch (e) { if (e instanceof BaseError && e.walk((x) => x instanceof ContractFunctionRevertedError)) return null; throw e; } };
export const themeOf = (c: Chain, id: bigint): Promise<Theme> => id === 0n ? Promise.resolve(DEFAULT_THEME) : keep(["theme-data", id.toString()], async () => fromChain(await c.read<ChainTheme>("PlaneThemeNFT", "getTheme", [id])));
export const ownerOf = (c: Chain, kind: Kind, id: bigint) => orNull(c.read<Address>(KINDS[kind].contract, "ownerOf", [id]));
export const listingOf = async (c: Chain, id: bigint): Promise<Listing | null> => { const [seller, price, listingId] = await c.read<[Address, bigint, bigint]>("PlaneArtNFT", "listings", [id]); return same(seller, ZERO) ? null : { seller, price, listingId }; };

export async function loadToken(c: Chain, kind: Kind, id: bigint): Promise<Token | null> {
  if (kind === 0) {
    type Art = { setIndex: number; themeId: bigint; levelId: bigint; poses: string; prototypes: string[] };
    const [art, owner, listing, broker] = await Promise.all([orNull(c.read<Art>("PlaneArtNFT", "getArtwork", [id])), ownerOf(c, 0, id), listingOf(c, id), c.read<Address>("PlaneArtNFT", "originalBroker", [id])]);
    if (!art) return null;
    const theme = await themeOf(c, art.themeId);
    return { kind, id, owner, listing, broker, theme, themeId: art.themeId, levelId: art.levelId, setIndex: art.setIndex, title: SETS[art.setIndex - 1]?.name ?? "Plane", image: dataUri(artSvg(art.prototypes.map(unpackRing), unpackPoses(art.poses), theme)) };
  }
  const owner = await ownerOf(c, kind, id);
  if (!owner) return null;
  if (kind === 1) {
    const l = await c.read<{ setIndex: number; vertices: string }>("PlaneLevelCascade", "getLevel", [id]), ring = unpackRing(l.vertices);
    return { kind, id, owner, ring, setIndex: l.setIndex, title: SETS[l.setIndex - 1]?.name ?? "Level", image: dataUri(levelSvg(ring)) };
  }
  const theme = await themeOf(c, id);
  return { kind, id, owner, theme, title: `${theme.groups.length} ${theme.groups.length === 1 ? "palette" : "palettes"}`, image: dataUri(themeSvg(theme)) };
}
export const useToken = (kind: Kind, id: string) => useRead(["token", kind, id], (c) => loadToken(c, kind, BigInt(id)), { enabled: /^[1-9]\d{0,20}$/.test(id) });
export const useTotals = () => useRead(["totals"], async (c) => {
  const [planes, levels, themes, boosts, inEscrow, fee, minBoost, owner] = await Promise.all([
    c.read<bigint>("PlaneArtNFT", "totalMinted"), c.read<bigint>("PlaneLevelCascade", "totalMinted"), c.read<bigint>("PlaneThemeNFT", "totalMinted"), c.read<bigint>("PlaneSpotlight", "totalBoosts"),
    c.read<bigint>("PlaneArtNFT", "balanceOf", [c.address.PlaneArtNFT]), c.read<bigint>("PlaneArtNFT", "MINT_FEE"), c.read<bigint>("PlaneSpotlight", "MIN_BOOST"), c.read<Address>("PlaneArtNFT", "launchOwner")]);
  return { planes, levels, themes, boosts, inEscrow, fee, minBoost, owner, at: await c.client.getBlockNumber() };
}, { every: 15_000 });
const span = (total: bigint, depth: number) => { const out: bigint[] = []; for (let i = total; i > 0n && out.length < depth; i--) out.push(i); return out; };
export const useRecent = (kind: Kind, total: bigint | undefined, depth: number) => useRead(["recent", kind, String(total), depth], async (c) => (await Promise.all(span(total!, depth).map((id) => loadToken(c, kind, id)))).filter((t): t is Token => !!t && !!t.owner), { enabled: total !== undefined });
export const useScan = (total: bigint | undefined, depth: number, who: Address | undefined, want: "sale" | "mine") => useRead(["scan", want, String(total), depth, who], async (c) => {
  const rows = await Promise.all(span(total!, depth).map(async (id) => ({ id, l: await listingOf(c, id), o: want === "mine" ? await ownerOf(c, 0, id) : null })));
  const ids = rows.filter((r) => (want === "sale" ? r.l : same(r.o ?? undefined, who) || same(r.l?.seller, who))).map((r) => r.id);
  return (await Promise.all(ids.map((id) => loadToken(c, 0, id)))).filter((t): t is Token => !!t);
}, { enabled: total !== undefined && (want === "sale" || !!who) });
export interface Boost { id: bigint; kind: Kind; tokenId: bigint; supporter: Address; amount: bigint; time: number }
export const useBoosts = (total: bigint | undefined, depth: number) => useRead(["boosts", String(total), depth], (c) => Promise.all(span(total!, depth).map(async (id): Promise<Boost> => { const [kind, tokenId, supporter, amount, time] = await c.read<[number, bigint, Address, bigint, bigint]>("PlaneSpotlight", "boosts", [id]); return { id, kind: kind as Kind, tokenId, supporter, amount, time: Number(time) }; })), { enabled: total !== undefined });
