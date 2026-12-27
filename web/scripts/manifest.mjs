/** After the build: copy the pinned ABIs, then write (or --check) dist/imd-deployment.json over the final bytes. */
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { keccak256, toBytes } from "viem";

const web = join(dirname(fileURLToPath(import.meta.url)), ".."), root = join(web, ".."), dist = join(root, "dist"), file = join(dist, "imd-deployment.json"), check = process.argv.includes("--check");
const json = (p) => JSON.parse(readFileSync(p, "utf8")), fail = (m) => { console.error(m); process.exit(1); };
const canonical = (v) => Array.isArray(v) ? `[${v.map(canonical).join(",")}]` : v && typeof v === "object" ? `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical(v[k])}`).join(",")}}` : JSON.stringify(v);
const hashAbi = (abi) => keccak256(toBytes(canonical(abi))).slice(2);
// The task inputs are the source; a rebuild elsewhere reuses the committed manifest's identity instead.
const reads = join(root, ".imd", "reads"), handoffPath = join(reads, "deployment.json"), networkPath = join(reads, "network.json"), kept = join(web, "deployment.lock.json");
if (existsSync(handoffPath) && !check) {
  const { launchId, chainId, sourceCommit, attestationHash, contracts, poolKey } = json(handoffPath), { network, walletAddChain } = json(networkPath);
  writeFileSync(kept, `${JSON.stringify({ launchId, chainId, sourceCommit, attestationHash, contracts: contracts.map(({ name, address, abiHash }) => ({ name, address, abiHash })), poolKey, network, walletAddChain }, null, 2)}\n`);
}
const h = json(kept);
if (!check) {
  mkdirSync(join(dist, "abi"), { recursive: true });
  for (const c of h.contracts) {
    let text = readFileSync(join(root, "docs", "abi", `${c.name}.json`), "utf8");
    try { text = execFileSync("git", ["show", `${h.sourceCommit}:docs/abi/${c.name}.json`], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }); } catch { /* Shallow copies lack the pinned commit; the hash below still decides. */ }
    if (hashAbi(JSON.parse(text)) !== c.abiHash) fail(`${c.name}: ABI hash differs from the handoff`);
    writeFileSync(join(dist, "abi", `${c.name}.json`), JSON.stringify(JSON.parse(text)));
  }
}
const walk = (d) => readdirSync(d).flatMap((n) => { const p = join(d, n); return statSync(p).isDirectory() ? walk(p) : [p]; });
const assets = walk(dist).filter((p) => p !== file).map((p) => ({ path: relative(dist, p).split("\\").join("/"), sha256: createHash("sha256").update(readFileSync(p)).digest("hex"), size: statSync(p).size })).sort((a, b) => (a.path < b.path ? -1 : 1));
const bytes = assets.reduce((n, a) => n + a.size, 0);
if (assets.length > 128 || assets.some((a) => a.size > 8 * 2 ** 20) || bytes > 24 * 2 ** 20) fail("The export is over its size limits");
if (!assets.some((a) => a.path === "index.html")) fail("index.html is missing");
const manifest = { version: 1, launchId: h.launchId, chainId: h.chainId, sourceCommit: h.sourceCommit, attestationHash: h.attestationHash, contracts: h.contracts.map((c) => ({ name: c.name, address: c.address, abiHash: c.abiHash, abiPath: `abi/${c.name}.json` })), assets: assets.map(({ path, sha256 }) => ({ path, sha256 })), poolKey: h.poolKey, network: h.network, walletAddChain: h.walletAddChain };
if (check) {
  if (canonical(json(file)) !== canonical(manifest)) fail("dist/imd-deployment.json does not match the export");
  for (const c of manifest.contracts) if (hashAbi(json(join(dist, c.abiPath))) !== c.abiHash) fail(`${c.name}: exported ABI hash differs`);
  if (existsSync(handoffPath)) {
    const d = json(handoffPath), n = json(networkPath), eq = (a, b, m) => { if (canonical(a) !== canonical(b)) fail(`${m} differs from the handoff`); };
    for (const k of ["launchId", "chainId", "sourceCommit", "attestationHash", "poolKey"]) eq(manifest[k], d[k], k);
    eq(manifest.contracts.map(({ name, address, abiHash }) => ({ name, address, abiHash })), d.contracts.map(({ name, address, abiHash }) => ({ name, address, abiHash })), "contracts");
    eq(manifest.network, n.network, "network"); eq(manifest.walletAddChain, n.walletAddChain, "walletAddChain");
  }
} else writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`);
console.log(`${check ? "Checked" : "Wrote"} ${assets.length} assets, ${(bytes / 1024).toFixed(0)} KiB`);
