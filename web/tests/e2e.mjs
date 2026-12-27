/**
 * Browser checks of the finished export. Usage: node tests/e2e.mjs <play|modes|scoring|chain|swap|failure> with FORK_RPC set for chain and swap.
 * The export is served under a subpath. The public RPC hosts are answered by a local Anvil fork, and a test wallet announces
 * itself by EIP-6963. Nothing is ever sent to a real network.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:http";
import { createRequire } from "node:module";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { dirname, extname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { createPublicClient, encodeFunctionData, erc20Abi, formatEther, http, keccak256, parseEther, toBytes, toHex } from "viem";

const here = dirname(fileURLToPath(import.meta.url)), dist = join(here, "..", "..", "dist"), part = process.argv[2] ?? "play", shots = process.env.SHOTS ?? join(here, "..", "..", "test", "scratch", "e2e");
const pw = await import(process.env.IMD_PLAYWRIGHT ? pathToFileURL(process.env.IMD_PLAYWRIGHT).href : "playwright"), { chromium, webkit } = pw.default ?? pw;
mkdirSync(shots, { recursive: true });
const cfg = JSON.parse(readFileSync(join(dist, "imd-deployment.json"), "utf8")), RPCS = cfg.network.rpcUrls, port = { play: 8601, chain: 8602, swap: 8603, failure: 8604, modes: 8605, scoring: 8606 }[part], anvilPort = port + 100;
const at = (n) => cfg.contracts.find((c) => c.name === n).address, abi = (n) => JSON.parse(readFileSync(join(dist, "abi", `${n}.json`), "utf8"));
let passed = 0; const failed = [];
const ok = (cond, what, extra = "") => { if (cond) { passed++; if (process.env.VERBOSE) console.log("  ok", what, extra); } else { failed.push(what); console.log("  FAIL", what, extra); } };
const cleanup = [];
process.on("exit", () => cleanup.forEach((f) => f()));

const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
let tamper = {};
const server = createServer((q, r) => {
  const path = decodeURIComponent(new URL(q.url, "http://x").pathname).replace("/ipfs/test/", ""), name = path || "index.html";
  if (!q.url.startsWith("/ipfs/test/") || name.includes("..")) { r.writeHead(404); return r.end(); }
  if (tamper[name] === 404 || !existsSync(join(dist, name))) { r.writeHead(404); return r.end(); }
  r.writeHead(200, { "content-type": types[extname(name)] ?? "application/octet-stream" }); r.end(tamper[name] ?? readFileSync(join(dist, name)));
}).listen(port, "127.0.0.1");
cleanup.push(() => server.close());
const canWebkit = async () => { try { const b = await webkit.launch(); await b.close(); return true; } catch { return false; } };
const site = `http://127.0.0.1:${port}/ipfs/test/`, node = `http://127.0.0.1:${anvilPort}`;
const rpc = async (method, params = []) => { const j = await (await fetch(node, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }) })).json(); if (j.error) throw Object.assign(new Error(j.error.message), j.error); return j.result; };
async function fork() {
  if (!process.env.FORK_RPC) throw new Error("Set FORK_RPC to an Ethereum endpoint");
  const p = spawn("anvil", ["--fork-url", process.env.FORK_RPC, "--port", String(anvilPort), "--silent"], { stdio: "ignore" });
  cleanup.push(() => p.kill());
  for (let i = 0; i < 60; i++) { try { await rpc("eth_blockNumber"); return; } catch { await new Promise((r) => setTimeout(r, 500)); } }
  throw new Error("Anvil did not start");
}
const A = "0xA11CE0000000000000000000000000000000A11c".toLowerCase(), B = "0xb0b000000000000000000000000000000000b0b1", C = "0xca11ab1e0000000000000000000000000000c0de";
const wallet = { account: A, chain: cfg.walletAddChain.chainId, knows: true, reject: false, log: [], gas: [] };
async function answer(method, params = []) {
  wallet.log.push({ method, params });
  const no = (code, message) => ({ error: { code, message } });
  try {
    switch (method) {
      case "eth_requestAccounts": wallet.open = true; return { result: [wallet.account] };
      case "eth_accounts": return { result: wallet.open ? [wallet.account] : [] };
      case "eth_chainId": return { result: wallet.chain };
      case "wallet_requestPermissions": case "wallet_getPermissions": return { result: [{ parentCapability: "eth_accounts" }] };
      case "wallet_revokePermissions": wallet.open = false; return { result: null };
      case "wallet_switchEthereumChain": if (!wallet.knows) return no(4902, "Unrecognized chain ID"); wallet.chain = params[0].chainId; return { result: null, chain: wallet.chain };
      case "wallet_addEthereumChain": wallet.knows = true; return { result: null };
      case "eth_sendTransaction": {
        if (wallet.reject) return no(4001, "User rejected the request.");
        const { gas, ...tx } = params[0], est = BigInt(await rpc("eth_estimateGas", [tx])), limit = (est * 11n) / 10n; // Rainbow's rule
        wallet.gas.push({ to: tx.to, page: gas ?? null, est: Number(est), limit: Number(limit) });
        return { result: await rpc(method, [{ ...tx, gas: toHex(limit) }]) };
      }
      default: return { result: await rpc(method, params) };
    }
  } catch (e) { return no(e.code ?? -32000, e.message); }
}
const inject = () => {
  const on = {};
  const provider = { on: (e, f) => { (on[e] ??= []).push(f); }, removeListener: (e, f) => { on[e] = (on[e] ?? []).filter((x) => x !== f); }, request: async ({ method, params }) => { const r = await window.__wallet(method, params ?? []); if (r.chain) (on.chainChanged ?? []).forEach((f) => f(r.chain)); if (r.error) throw Object.assign(new Error(r.error.message), { code: r.error.code }); return r.result; } };
  window.__accounts = (a) => (on.accountsChanged ?? []).forEach((f) => f(a));
  const detail = Object.freeze({ info: { uuid: "3f0c1a52-0000-4000-8000-000000000001", name: "Test Wallet", rdns: "test.wallet", icon: "data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 28 28'><rect width='28' height='28' fill='purple'/></svg>" }, provider });
  const tell = () => window.dispatchEvent(new CustomEvent("eip6963:announceProvider", { detail }));
  window.addEventListener("eip6963:requestProvider", tell); tell();
};
let current = null;
async function open({ width = 390, height = 844, chain = "fork", withWallet = false, engine = chromium, path = "", opts = {} } = {}) {
  const browser = await engine.launch(engine === chromium ? { args: ["--no-sandbox"] } : {}); cleanup.push(() => browser.close().catch(() => {}));
  const ctx = await browser.newContext({ viewport: { width, height }, acceptDownloads: true, ...opts }), page = await ctx.newPage(), bad = [], hosts = new Set(); page.setDefaultTimeout(12000); current = page;
  page.on("console", (m) => { if (m.type() === "error" && !/Failed to load resource/.test(m.text())) bad.push(m.text()); });
  page.on("pageerror", (e) => bad.push(String(e)));
  await page.route((u) => !u.href.startsWith(site) && !/^(data|blob):/.test(u.protocol), async (route) => {
    const q = route.request(), u = q.url(); hosts.add(new URL(u).host);
    if (!RPCS.some((x) => u.startsWith(x))) return route.abort();
    if (chain === "down") return route.abort();
    const headers = { "access-control-allow-origin": "*", "access-control-allow-headers": "*", "content-type": "application/json" };
    if (q.method() === "OPTIONS") return route.fulfill({ status: 204, headers });
    const r = await fetch(node, { method: "POST", headers: { "content-type": "application/json" }, body: q.postData() });
    return route.fulfill({ status: 200, headers, body: await r.text() });
  });
  if (withWallet) { await page.exposeFunction("__wallet", answer); await page.addInitScript(inject); }
  await page.goto(site + path); await page.waitForSelector("svg.board");
  return { page, bad, hosts, ctx, browser };
}
const wide = (page) => page.evaluate(() => { const w = innerWidth, out = document.documentElement.scrollWidth > w ? [`page ${document.documentElement.scrollWidth}`] : []; for (const d of document.querySelectorAll("dialog[open]")) if (d.scrollWidth > d.clientWidth + 1) out.push(`dialog ${d.scrollWidth}>${d.clientWidth}`); return out.join(" "); });
const count = (page) => page.locator(".count strong").innerText().then(Number);
const status = (page) => page.locator(".action [role=status]").first();
const btn = (page, name) => page.getByRole("button", { name, exact: typeof name === "string" });
/** Screen point of a world coordinate path matching a selector. */
const middle = (page, sel, n = 0) => page.locator(sel).nth(n).evaluate((e) => { e.closest("svg").scrollIntoView({ block: "center" }); const r = e.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });

const axePath = createRequire(import.meta.url).resolve("axe-core/axe.min.js");
/** Automated accessibility audit (WCAG 2.2 A and AA rules plus best practices) of what is on screen, including measured contrast. */
async function audit(page, name) {
  if (!await page.evaluate(() => "axe" in window)) await page.evaluate(readFileSync(axePath, "utf8"));
  await page.waitForTimeout(250);
  const v = await page.evaluate(async () => { const top = [...document.querySelectorAll("dialog[open]")].pop() ?? document; const r = await window.axe.run(top, { resultTypes: ["violations"] }); return r.violations.map((x) => `${x.id} (${x.impact}) x${x.nodes.length}: ${x.nodes[0].target.join(" ")} ${(x.nodes[0].any[0]?.message ?? "").slice(0, 160)}`); });
  ok(!v.length, `audit: ${name}`, v.join("\n      "));
}
/** Tab through the page and return the stops that show no focus indicator. */
async function focusWalk(page, stops) {
  const bare = []; let seen = 0;
  for (let i = 0; i < stops; i++) {
    await page.keyboard.press("Tab");
    const r = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const s = getComputedStyle(e); return { ring: s.outlineStyle !== "none" && parseFloat(s.outlineWidth) >= 2, what: `${e.tagName} ${(e.getAttribute("aria-label") ?? e.textContent).slice(0, 30)}` }; });
    if (!r) break; seen++; if (!r.ring) bare.push(r.what);
  }
  return { seen, bare };
}

const runs = {
  async play() {
    const { page, bad, hosts, ctx } = await open({ chain: "down" });
    ok((await count(page)) === 14, "home starts with a joined plane");
    const p = await middle(page, "path.slot", 2); await page.mouse.click(p.x, p.y);
    ok((await count(page)) === 15, "tapping an outline lays a tile");
    await btn(page, "Undo").click(); ok((await count(page)) === 14, "undo"); await btn(page, "Redo").click(); ok((await count(page)) === 15, "redo");
    const mintBox = await btn(page, "Mint this plane").boundingBox(); ok(mintBox.y + mintBox.height < 844, "mint button on the first screen at 390", mintBox.y);
    for (const w of [320, 390, 768, 1024, 1280, 1440]) { await page.setViewportSize({ width: w, height: 844 }); await page.waitForTimeout(60); const o = await wide(page); ok(!o, `home fits ${w}`, o); }
    await page.setViewportSize({ width: 390, height: 844 }); await audit(page, "home at 390");
    await page.evaluate(() => { document.activeElement?.blur(); scrollTo(0, 0); }); const walk = await focusWalk(page, 14); ok(walk.seen >= 10 && !walk.bare.length, "every Tab stop shows a focus ring", `${walk.seen} stops ${walk.bare.join()}`);
    await page.setViewportSize({ width: 1280, height: 900 }); await page.evaluate(() => { document.documentElement.style.fontSize = "200%"; }); await page.waitForTimeout(100); ok(!(await wide(page)), "home fits with text at 200%", await wide(page)); await page.screenshot({ path: join(shots, "text-200.png") }); await page.evaluate(() => { document.documentElement.style.fontSize = ""; }); await page.setViewportSize({ width: 390, height: 844 });
    await page.getByRole("link", { name: "Studio", exact: true }).click(); await page.waitForSelector("svg.board.studio"); ok((await count(page)) === 15, "the plane carries into the studio");
    ok(await page.locator(".error[role=alert]").count() === 0, "RPC failure does not reach the studio");
    // Every mode does its own thing.
    const mode = (m) => btn(page, m).click();
    await mode("Free-Lay"); await btn(page, "Start over").click(); ok((await count(page)) === 1, "Free-Lay starts with one tile");
    const board = page.locator("svg.board");
    await board.focus(); await page.keyboard.press("ArrowRight"); ok(await page.locator(".ghost").count() === 1, "keyboard shows a placement"); await page.keyboard.press("Enter"); ok((await count(page)) === 2, "keyboard lays a piece");
    await btn(page, "Rotate").click(); await btn(page, "Flip").click(); await board.focus(); await page.keyboard.press("ArrowRight"); await page.keyboard.press("Enter"); ok((await count(page)) === 3, "a turned, flipped piece lays");
    await btn(page, "Remove tiles").click(); const g = await middle(page, "svg.board > g > g", 2); await page.mouse.click(g.x, g.y); ok((await count(page)) === 2, "remove tool lifts a tile", await count(page));
    await mode("Fill"); await btn(page, "Start over").click(); await btn(page, "Fill to 128").click(); await page.waitForFunction(() => document.querySelector(".count strong").textContent === "128", null, { timeout: 8000 }); ok(true, "Fill reaches 128");
    await mode("Stepped"); await btn(page, "Start over").click(); await btn(page, "Next tile").click(); ok((await count(page)) === 2, "Stepped goes forward"); await btn(page, "Back").click(); ok((await count(page)) === 1, "and back"); await btn(page, "Ten more").click(); await page.waitForFunction(() => document.querySelector(".count strong").textContent === "11"); ok(true, "ten at a time");
    await mode("Clear"); const c0 = await count(page); const cp = await middle(page, "svg.board > g > g", 4); await page.mouse.click(cp.x, cp.y); ok((await count(page)) < c0, "Clear removes a group");
    await mode("Shatter"); const s0 = await count(page); await page.mouse.click(cp.x, cp.y); ok((await count(page)) <= s0 - 3, "Shatter breaks a tile and its neighbours");
    for (let i = 0; i < 60 && (await count(page)) > 0; i++) { await board.focus(); await page.keyboard.press("ArrowRight"); await page.keyboard.press("Enter"); } ok(/Board cleared in \d+ taps/.test(await page.locator(".board-status").innerText()), "Shatter ends when the board is empty");
    await mode("Bound"); for (let i = 0; i < 6; i++) { await board.focus(); await page.keyboard.press("ArrowRight"); await page.keyboard.press("Enter"); } ok(/\d+% covered/.test(await page.locator(".mode-bar p").first().innerText()) && (await count(page)) >= 1, "Bound accepts pieces inside the silhouette", await page.locator(".mode-bar p").first().innerText());
    await mode("Locked"); await board.focus(); await page.keyboard.press("ArrowRight"); await page.keyboard.press("Enter"); ok((await page.locator(".mode-bar p").innerText()) === "1 locked", "Locked takes the dealt piece at its angle");
    await mode("Follow"); const seq = []; let last = null; const until = Date.now() + 9000;
    while (Date.now() < until) { const s = await page.evaluate(() => ({ lit: document.querySelector(".lit")?.getAttribute("d") ?? null, text: document.querySelector(".board-status").textContent })); if (s.lit && s.lit !== last) seq.push(s.lit); last = s.lit; if (/Your turn/.test(s.text)) break; await page.waitForTimeout(40); }
    const spots = await page.evaluate((ds) => { const svg = document.querySelector("svg.board"), m = svg.getScreenCTM(); return ds.map((d) => { const n = d.match(/-?[\d.]+/g).map(Number); let x = 0, y = 0, a = 0; for (let i = 0; i < n.length; i += 2) { const j = (i + 2) % n.length, c = n[i] * n[j + 1] - n[j] * n[i + 1]; a += c; x += (n[i] + n[j]) * c; y += (n[i + 1] + n[j + 1]) * c; } const q = new DOMPoint(x / (3 * a), y / (3 * a)).matrixTransform(m); return [q.x, q.y]; }); }, seq);
    for (const [x, y] of spots) { await page.mouse.click(x, y); await page.waitForTimeout(60); } await page.waitForTimeout(1100); ok(seq.length === 3 && /Round 2/.test(await page.locator(".mode-bar p").innerText()), "Follow: repeating the order wins the round", seq.length);
    // Sets, colour, sound, files.
    await mode("Grow"); await page.getByRole("tab", { name: "Tiles" }).click(); await page.waitForFunction(() => document.querySelectorAll(".thumb svg").length === 43, null, { timeout: 15000 }); ok(true, "43 set thumbnails draw");
    await page.screenshot({ path: join(shots, "studio-tiles-390.png"), fullPage: true });
    for (const n of ["Penrose P1", "Spectre", "Dog", "Chair"]) { await page.locator(".set-card", { hasText: n }).first().click(); ok((await count(page)) === 14, `${n} loads`); await board.screenshot({ path: join(shots, `set-${n.replace(/ /g, "-")}.png`) }); }
    await page.getByRole("tab", { name: "Colour" }).click(); for (const n of ["Neon", "Citrus", "Ember", "Magma", "Cream", "Bamboo"]) await btn(page, n).click(); ok(/7 of 7/.test(await page.locator("legend").first().innerText()), "seven palettes mix"); ok(await btn(page, "Tide").isDisabled(), "an eighth is refused");
    for (const b of ["Solid", "Overprint", "Merged", "Radial", "Relief", "Drift"]) await btn(page, b).click(); for (const b of ["Hatch", "Cross", "Dots", "Inset"]) await btn(page, b).click();
    await btn(page, "Turn").click(); await page.waitForTimeout(500); await btn(page, "Freeze").click(); const e1 = await page.locator(".epoch strong").innerText(); await page.waitForTimeout(300); ok(Number(e1) > 1 && e1 === (await page.locator(".epoch strong").innerText()), "epoch turns and freezes", e1);
    await page.screenshot({ path: join(shots, "studio-colour-390.png"), fullPage: true });
    await page.getByRole("tab", { name: "Sound" }).click(); for (const v of ["Marimba", "Kalimba", "Glass", "Bell", "Pluck", "Flute", "Organ", "Wood"]) await btn(page, v).click(); ok(await btn(page, "Wood").getAttribute("aria-pressed") === "true", "eight voices play without error"); await page.locator(".panel").getByRole("button", { name: "Mute" }).click(); ok(await btn(page, "Turn sound on").count() === 1, "mute");
    await page.getByRole("tab", { name: "Save" }).click(); const save = async (n) => { const [d] = await Promise.all([page.waitForEvent("download"), btn(page, n).click()]); return { name: d.suggestedFilename(), path: await d.path() }; };
    const svg = await save("Save SVG"), json = await save("Save JSON"), theme = await save("Save theme"); const text = readFileSync(svg.path, "utf8"); ok(await page.evaluate((t) => !new DOMParser().parseFromString(t, "image/svg+xml").querySelector("parsererror"), text) && !/http(?!:\/\/www\.w3\.org\/2000\/svg)/.test(text), "SVG export is valid and self-contained", svg.name);
    const buf = readFileSync(json.path); await btn(page, "Previous tile set").click(); await page.setInputFiles("input[type=file]", { name: "p.json", mimeType: "application/json", buffer: buf }); await page.waitForFunction(() => /Plane loaded with 14/.test(document.body.innerText)); ok(await page.locator("#set").inputValue() === "13", "JSON export opens again"); ok(readFileSync(theme.path, "utf8").includes("tiled-planes-theme"), "theme export");
    await page.setInputFiles("input[type=file]", { name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") }); await page.waitForFunction(() => /Choose a JSON file exported/.test(document.body.innerText)); ok(true, "a foreign file is refused with a reason");
    for (const w of [320, 390, 768, 960, 1280]) { await page.setViewportSize({ width: w, height: 844 }); for (const t of ["Play", "Tiles", "Colour", "Sound", "Save"]) { await page.getByRole("tab", { name: t }).click(); const o = await wide(page); ok(!o, `studio ${t} fits ${w}`, o); if (w === 390 || w === 1280) await audit(page, `studio ${t} at ${w}`); } }
    await page.getByRole("tab", { name: "Play" }).click(); await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForTimeout(150); await page.screenshot({ path: join(shots, "studio-1440.png") }); await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(100); await page.screenshot({ path: join(shots, "studio-390.png") });
    await page.waitForTimeout(400); await ctx.setOffline(true); await board.focus(); await page.keyboard.press("ArrowRight"); await page.keyboard.press("Enter"); ok((await count(page)) === 15, "play continues with the network off"); await ctx.setOffline(false);
    await page.waitForTimeout(400); await page.reload(); await page.waitForSelector("svg.board.studio"); ok((await count(page)) === 15 && await page.locator("#set").inputValue() === "13", "the board survives a reload");
    ok(bad.length === 0, "no script errors", bad.join(" | ")); ok([...hosts].every((h) => RPCS.some((u) => new URL(u).host === h)), "only the configured RPC hosts are contacted", [...hosts].join());
  },

  /** Tallies, the Shatter pot, seeds, tier badges and receipts, as a player meets them. */
  async scoring() {
    const { page, bad, ctx } = await open({ chain: "down", path: "#/studio" }); await ctx.grantPermissions(["clipboard-read", "clipboard-write"]);
    const mode = (m) => btn(page, m).click(), tally = page.locator("details.tally"), dd = (n) => page.locator(".pot dd").nth(n).innerText(), clock = async () => parseFloat(await dd(2)), clip = () => page.evaluate(() => navigator.clipboard.readText());
    const cells = () => page.locator("svg.board > g > g"), hit = async (n) => { const p = await middle(page, "svg.board > g > g", n); await page.mouse.click(p.x, p.y); };
    const check = async (id) => { await btn(page, "Copy replay receipt").click(); await page.waitForFunction(() => /Copied/.test(document.querySelector(".receipt [role=status]").textContent)); const [json, bin] = (await clip()).split("\n"), j = JSON.parse(json); ok(j.modeId === id && json === JSON.stringify({ modeId: j.modeId, setIndex: j.setIndex, seed: j.seed, score: j.score, taps: j.taps, tileHash: j.tileHash }) && bin === `bin: ${keccak256(toBytes(json))}`, `receipt for mode ${id} is canonical and its digest matches`, json); return j; };
    for (const m of ["Free-Lay", "Grow", "Bound", "Locked", "Shatter"]) { await mode(m); ok(await tally.count() === 1 && !(await tally.evaluate((e) => e.open)), `${m}: the tally starts closed`); }
    for (const m of ["Fill", "Stepped", "Clear", "Follow"]) { await mode(m); ok(await tally.count() === 0 && await page.locator(".pot").count() === 0, `${m} is unscored`); }
    await page.locator("#set").selectOption("19"); await mode("Free-Lay"); await btn(page, "Start over").click(); const board = page.locator("svg.board"); await tally.locator("summary").click();
    for (let i = 0; i < 8; i++) { await board.focus(); await page.keyboard.press("ArrowRight"); await page.keyboard.press("Enter"); } const pts = parseInt(await page.locator(".tally .facts dd").first().innerText()); ok(pts > 0, "laying squares blooms corners", pts); ok((await check(1)).score === pts, "the receipt carries the tally"); await audit(page, "studio with the tally open"); await page.screenshot({ path: join(shots, "tally-390.png"), fullPage: true });
    await mode("Shatter"); await page.locator("#set").selectOption("1"); const seed = await page.locator(".seed").innerText(), look = () => page.locator("svg.board > g").first().innerHTML(), first = await look(); ok(/^Seed \d+$/.test(seed) && await cells().count() === 48, "Shatter shows its seed", seed);
    await page.waitForTimeout(400); ok((await dd(2)) === "15.0 s", "the clock waits for the first tap"); await hit(20); await page.waitForTimeout(1300); const c1 = await clock(); ok(c1 < 14.9 && c1 > 13, "then runs, leaving out the time shards fly", c1); await page.screenshot({ path: join(shots, "shatter-390.png"), fullPage: true });
    const box = await board.boundingBox(); await board.evaluate((e) => e.scrollIntoView({ block: "center" })); const b2 = await board.boundingBox(); await page.mouse.move(b2.x + 60, b2.y + 60); await page.mouse.down(); await page.mouse.move(b2.x + 110, b2.y + 90, { steps: 4 }); const p0 = await clock(); await page.waitForTimeout(700); ok(Math.abs((await clock()) - p0) < 0.15, "panning stops the clock", p0); await page.mouse.up(); await page.waitForTimeout(500); ok((await clock()) < p0 - 0.2, "and letting go restarts it"); await btn(page, "Fit the board").click();
    await page.evaluate(() => { Object.defineProperty(document, "hidden", { configurable: true, get: () => window.__hid }); window.__hid = true; document.dispatchEvent(new Event("visibilitychange")); }); await page.waitForTimeout(120); const h0 = await clock(); await page.waitForTimeout(700); ok(Math.abs((await clock()) - h0) < 0.15, "a hidden page stops the clock"); await page.evaluate(() => { window.__hid = false; document.dispatchEvent(new Event("visibilitychange")); });
    await btn(page, "Market").click(); await page.waitForSelector("dialog[open]"); const m0 = await clock(); await page.waitForTimeout(700); ok(Math.abs((await clock()) - m0) < 0.15, "an open drawer stops the clock"); await page.keyboard.press("Escape"); await page.waitForTimeout(400); ok((await clock()) < m0, "closing it restarts the clock");
    await btn(page, "Undo").click(); ok(await cells().count() === 48 && (await dd(0)) === "0" && (await dd(1)) === "0", "undo returns tiles and points"); await btn(page, "Redo").click(); ok(await cells().count() < 48, "redo breaks them again");
    await btn(page, "Same board again").click(); ok((await page.locator(".seed").innerText()) === seed && (await look()) === first && (await dd(2)) === "15.0 s", "Same board again repeats the deal"); await btn(page, "New board").click(); ok((await page.locator(".seed").innerText()) !== seed, "New board deals another");
    await tally.locator("summary").click(); await btn(page, "Relaxed").click(); ok((await dd(2)) === "30.0 s", "Relaxed starts at 30"); await audit(page, "studio in Shatter with rules open"); await btn(page, "Off").click(); ok((await dd(2)) === "Off", "the clock can be off");
    for (let i = 0; i < 48 && await cells().count(); i++) { await hit(0); await page.waitForTimeout(30); } ok(/Board cleared/.test(await page.locator(".board-status").innerText()) && (await dd(1)) === "0" && Number(await dd(0)) > 0, "a cleared board banks everything", await dd(0)); const j = await check(7); ok(j.score === Number(await dd(0)) && j.taps > 0 && j.seed > 0, "the Shatter receipt carries bank, taps and seed");
    await page.waitForTimeout(400); await page.reload(); await page.waitForSelector("svg.board"); await mode("Shatter"); ok((await dd(2)) === "Off", "the clock choice is remembered");
    await page.getByRole("tab", { name: "Tiles" }).click(); ok(await page.locator(".tier:not(.tier-key .tier)").count() === 26 && await page.locator(".set-card .sleeper").count() === 5, "26 badges, five of them sleepers", await page.locator(".set-card .tier").count()); ok(/Sleeper, no tier yet/.test(await page.locator(".set-card", { hasText: "Truncated hexagonal" }).innerText()), "an unmeasured set is not given a tier"); await audit(page, "set picker with badges"); await page.locator(".set-card", { hasText: "Truncated square" }).scrollIntoViewIfNeeded(); await page.screenshot({ path: join(shots, "badges-390.png") });
    for (const w of [320, 390, 768, 1280]) { await page.setViewportSize({ width: w, height: 844 }); await page.getByRole("tab", { name: "Play" }).click(); for (const m of ["Bound", "Shatter"]) { await mode(m); await tally.locator("summary").click(); const o = await wide(page); ok(!o, `${m} with its tally fits ${w}`, o); } }
    await page.waitForTimeout(100); await page.screenshot({ path: join(shots, "shatter-1280.png") });
    // What a player needs while looking at the board sits right under it, on one screen, on both pages.
    for (const [w, h] of [[320, 640], [390, 844], [1280, 800], [1440, 900]]) { await page.setViewportSize({ width: w, height: h }); for (const at of ["#/studio", "#/"]) for (const [m, what] of [["Shatter", ".pot"], ["Locked", ".dealt"]]) {
      await page.evaluate(() => { location.hash = "#/studio"; }); await page.waitForSelector("svg.board.studio"); await mode(m); await page.evaluate((x) => { location.hash = x; }, at); await page.waitForSelector(`svg.board.${at === "#/" ? "home" : "studio"}`); await page.evaluate(() => scrollTo(0, 0)); await page.waitForTimeout(80);
      const r = await page.evaluate((s) => { const a = document.querySelector("svg.board").getBoundingClientRect(), b = document.querySelector(s).getBoundingClientRect(); return { board: a.top, under: b.top - a.bottom, end: b.bottom, h: innerHeight }; }, what); ok(r.board >= 0 && r.under >= 0 && r.under < 16 && r.end <= r.h, `${m}: ${what} is under the board and on screen, ${at} at ${w}x${h}`, JSON.stringify(r)); } }
    await page.setViewportSize({ width: 1280, height: 900 }); await page.evaluate(() => { location.hash = "#/studio"; }); await page.waitForSelector("svg.board.studio"); await mode("Shatter"); await tally.locator("summary").click();
    // A second press of the selected mode is not a restart, and a receipt leaves with its board.
    ok(/^48 tiles$/.test(await page.locator(".count").innerText()), "the minting limit is not shown in Shatter"); await hit(0); await page.waitForTimeout(700); const kept = await look(); await mode("Shatter"); ok(await look() === kept && !(await btn(page, "Undo").isDisabled()), "pressing the selected mode changes nothing"); await btn(page, "Copy replay receipt").click(); await page.waitForFunction(() => /Copied/.test(document.querySelector(".receipt [role=status]").textContent)); await hit(0); ok(await page.locator(".receipt [role=status]").textContent() === "", "the receipt line clears when the board changes");
    // A tally follows its board.
    await page.locator("#set").selectOption("19"); await mode("Free-Lay"); await btn(page, "Start over").click(); await tally.locator("summary").click(); await btn(page, "Empty the board").click(); const points = async () => parseInt(await page.locator(".tally .facts dd").first().innerText()); for (let i = 0; i < 9; i++) { await board.focus(); await page.keyboard.press("ArrowRight"); await page.keyboard.press("Enter"); } const nine = await points(); ok(await count(page) === 9 && nine >= 30, "an emptied board counts its corners from nothing", nine);
    await mode("Clear"); await mode("Free-Lay"); await tally.locator("summary").click(); ok(await points() === nine, "the tally is the same after another mode"); await page.waitForTimeout(400); await page.reload(); await page.waitForSelector("svg.board"); await tally.locator("summary").click(); ok(await count(page) === 9 && await points() === nine, "and after a reload"); await mode("Shatter"); await tally.locator("summary").click();
    await ctx.clearPermissions(); await page.evaluate(() => { Object.defineProperty(navigator, "clipboard", { value: { writeText: () => Promise.reject(new Error("no")) } }); }); await btn(page, "Copy replay receipt").click(); ok(/^\{"modeId":7/.test(await page.getByRole("textbox", { name: "Replay receipt" }).inputValue()), "a blocked clipboard offers the text instead");
    ok(!(await page.evaluate(() => /\b(yield|invest\w*|profit|earn\w*)\b/i.test(document.querySelector("main").innerText))), "the studio has no earning copy"); ok(!bad.length, "no script errors", bad.join(" | "));
  },

  /** The home board in every mode, and what replaces a board without losing it. */
  async modes() {
    const { page, bad } = await open({ chain: "down" }), n = () => count(page), home = async () => { await page.locator(".brand").click(); await page.waitForSelector("svg.board.home"); }, studio = async (m) => { await page.getByRole("link", { name: "Studio", exact: true }).click(); await btn(page, m).click(); };
    const said = () => page.locator(".board-status").innerText(), key = async () => { await page.locator("svg.board").focus(); await page.keyboard.press("ArrowRight"); await page.keyboard.press("Enter"); };
    ok(await page.locator(".hero .mode-bar").count() === 0, "Grow keeps the plain first screen");
    const lead = { "Free-Lay": "Rotate", Fill: "Fill to 128", Stepped: "Next tile", Bound: "New silhouette", Clear: "New board", Shatter: "New board", Follow: "Show it again", Locked: "Deal another" };
    for (const [m, name] of Object.entries(lead)) {
      await studio(m); await home(); ok(await page.locator(".hero").getByRole("button", { name, exact: true }).count() === 1, `home shows the ${m} controls`);
      await page.evaluate(() => scrollTo(0, 0)); const low = await page.locator(".hero .mode-bar").evaluate((e) => e.getBoundingClientRect().bottom); ok(low <= 844, `${m} controls are on the first screen at 390`, low);
      for (const w of [320, 1280]) { await page.setViewportSize({ width: w, height: 844 }); await page.waitForTimeout(60); const o = await wide(page); ok(!o, `home in ${m} fits ${w}`, o); } await page.setViewportSize({ width: 390, height: 844 });
      if (m === "Free-Lay" || m === "Locked") await audit(page, `home in ${m}`); await page.screenshot({ path: join(shots, `home-${m}-390.png`) });
    }
    await studio("Stepped"); await home(); const s0 = await n(); await btn(page, "Next tile").click(); ok((await n()) === s0 + 1, "Stepped plays from home"); await page.waitForTimeout(400); await page.reload(); await page.waitForSelector("svg.board.home"); await btn(page, "Next tile").click(); ok((await n()) === s0 + 2, "and after a reload");
    // Replacing a board is undoable.
    await studio("Grow"); await home(); while ((await n()) < 19) await key();
    await btn(page, "Next tile set").click(); ok((await n()) === 14 && /Undo brings it back/.test(await said()), "changing the set says how to go back"); await btn(page, "Next tile set").click(); await btn(page, "Undo").click(); await btn(page, "Undo").click(); ok((await n()) === 19 && await page.locator("#set").inputValue() === "1", "undo brings back the board and its tile set");
    await btn(page, "Redo").click(); ok(await page.locator("#set").inputValue() === "2" && (await n()) === 14, "redo changes the set again"); await btn(page, "Undo").click();
    await page.locator(".set-card", { hasText: "Spectre" }).click(); await btn(page, "Undo").click(); ok((await n()) === 19, "a set card is undoable");
    await studio("Fill"); await btn(page, "Fill to 128").click(); await page.waitForFunction(() => document.querySelector(".count strong").textContent === "128"); await btn(page, "Start over").click(); ok((await n()) === 1, "Start over leaves one tile"); await btn(page, "Undo").click(); ok((await n()) === 128, "and undo brings back 128");
    await btn(page, "Stepped").click(); await btn(page, "Start over").click(); ok(await btn(page, "Back").isDisabled(), "Back does not jump to the replaced board"); await btn(page, "Next tile").click(); await btn(page, "Back").click(); ok((await n()) === 1 && await btn(page, "Back").isDisabled(), "Back lifts only what was laid"); await btn(page, "Undo").click(); ok((await n()) === 128, "Undo still reaches it");
    // The plane waits while a game mode is played, even on another set.
    await btn(page, "Clear").click(); await btn(page, "New board").click(); await btn(page, "Grow").click(); ok((await n()) === 128, "a new game board leaves the plane alone");
    await btn(page, "Clear").click(); await btn(page, "Next tile set").click(); await btn(page, "Grow").click(); ok((await n()) === 14 && /Undo brings your last one back/.test(await said()), "another set in a game mode starts a new plane"); await btn(page, "Undo").click(); ok((await n()) === 128 && await page.locator("#set").inputValue() === "1", "and undo returns the last one");
    await btn(page, "Clear").click(); await btn(page, "Next tile set").click(); await page.waitForTimeout(400); await page.reload(); await page.waitForSelector("svg.board"); ok((await n()) === 128 && await page.locator("#set").inputValue() === "1", "a reload in a game mode keeps the plane with its own set");
    // One palette on its own.
    await page.getByRole("tab", { name: "Colour" }).click(); const pressed = () => page.locator(".swatches[aria-pressed=true]").allInnerTexts().then((x) => x.join()), legend = () => page.locator("legend").first().innerText();
    ok(await pressed() === "Standard" && /1 of 7/.test(await legend()), "the starting palette is shown as selected"); await btn(page, "Citrus").click(); await btn(page, "Standard").click(); ok(await pressed() === "Citrus" && /1 of 7/.test(await legend()), "Citrus can be used alone");
    const gap = await page.evaluate(() => { const b = document.querySelector(".tools").getBoundingClientRect().bottom, r = document.createRange(); r.selectNodeContents(document.querySelector(".board-status")); return r.getBoundingClientRect().top - b; }); ok(gap >= 8, "the hint clears the board tools", gap);
    await home(); const tops = await page.evaluate(() => ["live", "sets", "contracts"].map((id) => document.getElementById(id).getBoundingClientRect().top)); ok(tops.every((t, i) => !i || t > tops[i - 1]), "home order: live, sets, contracts", tops.join());
    ok(!(await page.evaluate(() => /\b(earn\w*|yield|invest\w*|profit|payout|referrer|seller)\b/i.test(document.querySelector("main").innerText))), "home has no payout copy");
    ok(bad.length === 0, "no script errors", bad.join(" | "));
  },

  async chain() {
    await fork();
    const client = createPublicClient({ transport: http(node) }), read = (n, functionName, args = []) => client.readContract({ address: at(n), abi: abi(n), functionName, args });
    for (const x of [A, B, C]) { await rpc("anvil_impersonateAccount", [x]); await rpc("anvil_setBalance", [x, toHex(parseEther("50"))]); }
    wallet.chain = "0xaa36a7"; wallet.knows = false;
    const { page, bad } = await open({ withWallet: true, path: `?ref=${C}` });
    const said = async (re) => { await page.locator(".notice", { hasText: re }).waitFor(); ok(true, `notice: ${re}`); };
    const settle = async (hash) => { for (let i = 0; i < 80; i++) { const r = await rpc("eth_getTransactionReceipt", [hash]); if (r) { if (r.status !== "0x1") throw new Error("test transaction reverted"); return; } await new Promise((f) => setTimeout(f, 100)); } throw new Error("test transaction not mined"); };
    const tab = (n) => page.getByRole("tab", { name: n, exact: true }).click(), done = async (re) => { const s = page.locator(".action .ok", { hasText: re }); await s.first().waitFor({ timeout: 20000 }).catch(async () => { throw new Error(`${re}: ${await page.locator("dialog[open]").innerText()}`); }); ok(true, String(re)); return s.first().innerText(); };
    // Leave the browser's focus out of the way of React Query, then connect on the wrong network.
    await btn(page, "Mint this plane").click(); await page.locator(".wallet-line").getByRole("button", { name: "Connect wallet" }).click();
    ok(await page.locator(".sheet .wallet-row").allInnerTexts().then((t) => t[0] === "Test Wallet" && t[1] === "Coinbase Wallet" && !t.join().includes("Injected")), "sheet lists the announced wallet, then Coinbase"); await page.screenshot({ path: join(shots, "connect-390.png") }); await audit(page, "connect sheet");
    await btn(page, "Test Wallet").click(); const sw = page.locator(".action").getByRole("button", { name: "Switch to Ethereum" }); await sw.waitFor(); ok(await btn(page, /^Mint plane for/).count() === 0, "wrong network hides the mint button"); await page.screenshot({ path: join(shots, "wrong-network-390.png") });
    wallet.log = []; await sw.click(); const mint = btn(page, "Mint plane for 0.005 ETH"); await mint.waitFor();
    const net = wallet.log.filter((x) => /EthereumChain/.test(x.method)); ok(net.map((x) => x.method).join() === "wallet_switchEthereumChain,wallet_addEthereumChain,wallet_switchEthereumChain" && JSON.stringify(net[1].params[0]) === JSON.stringify(cfg.walletAddChain), "switch, then add with the exact chain, then switch", net.map((x) => x.method).join());
    await page.waitForFunction(() => /50/.test(document.querySelector(".wallet-line dl")?.textContent ?? "")); ok(true, "drawer shows live balances");
    // Rejection first.
    wallet.reject = true; await mint.click(); await page.getByText("You declined the request in your wallet. Nothing was sent.").waitFor(); ok(await mint.isEnabled(), "a declined request explains itself and unlocks the button"); wallet.reject = false;
    // Plane 1: the preview must equal the token's own drawing.
    const preview = async () => decodeURIComponent((await page.locator(".drawer .preview img").first().getAttribute("src")).split(",").slice(1).join(","));
    ok(/Referrer/.test(await page.locator(".shares").innerText()) && /15%/.test(await page.locator(".shares").innerText()), "the referral link fills in the referrer");
    const p1 = await preview(); await page.screenshot({ path: join(shots, "mint-390.png") }); await mint.click(); await done(/Plane 1 is yours, in the Hat set/); ok(p1 === await read("PlaneArtNFT", "svg", [1n]), "preview equals PlaneArtNFT.svg(1) byte for byte"); ok((await read("PlaneArtNFT", "originalBroker", [1n])).toLowerCase() === C, "referrer recorded");
    // A theme with everything switched on, then a plane wearing it.
    await page.keyboard.press("Escape"); ok(await btn(page, "Mint this plane").evaluate((e) => document.activeElement === e), "closing the drawer returns focus"); await page.getByRole("link", { name: "Open the studio" }).click(); await page.getByRole("tab", { name: "Colour" }).click();
    for (const n of ["Neon", "Ember"]) await btn(page, n).click(); await btn(page, "Relief").click(); await btn(page, "Cross").click(); await page.locator("#Drift-angle").fill("-37"); await page.locator("#Line-width").fill("2.25"); await btn(page, "Next epoch").click();
    await btn(page, "Mint this theme").click(); const tp = await preview(); await btn(page, "Mint theme for 0.005 ETH").click(); await done(/Theme 1 is yours/); ok(tp === await read("PlaneThemeNFT", "svg", [1n]), "theme preview equals PlaneThemeNFT.svg(1)");
    // A level from three hats, then fill it and mint from it.
    await page.keyboard.press("Escape"); await page.getByRole("tab", { name: "Play" }).click(); await btn(page, "Stepped").click(); await btn(page, "Start over").click(); await btn(page, "Next tile").click(); await page.getByRole("tab", { name: "Save" }).click(); await btn(page, "Mint as a level").click();
    const lp = await preview(); await btn(page, "Mint level for 0.005 ETH").click(); await done(/Level 1 is yours/); ok(lp === await read("PlaneLevelCascade", "svg", [1n]), "level preview equals PlaneLevelCascade.svg(1)");
    await btn(page, "Play level").click(); await page.getByRole("tab", { name: "Play" }).click(); await page.waitForFunction(() => /Level 1/.test(document.querySelector(".mode-bar")?.textContent ?? ""));
    // Solve it by trying placements: keyboard only, with undo.
    const covered = () => page.locator(".mode-bar p").first().innerText(); let solved = false;
    for (let turn = 0; turn < 12 && !solved; turn++) for (let first = 0; first < 14 && !solved; first++) {
      await page.locator("svg.board").focus(); for (let k = 0; k <= first; k++) await page.keyboard.press("ArrowRight"); if (!await page.locator(".ghost").count()) break; await page.keyboard.press("Enter");
      await page.keyboard.press("ArrowRight"); if (await page.locator(".ghost").count()) await page.keyboard.press("Enter"); solved = /Solved/.test(await covered());
      if (!solved) { while ((await count(page)) > 0) await btn(page, "Undo").click(); if (first === 13) await (turn % 2 ? btn(page, "Flip") : btn(page, "Rotate")).click(); }
    }
    ok(solved, "a minted level can be filled", await covered());
    await btn(page, "Mint plane").click(); await page.getByLabel("Theme number").fill("1"); await page.waitForFunction(() => /Level holder/.test(document.querySelector(".shares")?.textContent ?? "") && /Theme holder/.test(document.querySelector(".shares").textContent)); ok(/50%/.test(await page.locator(".shares").innerText()), "shares show level 25%, theme 10%, referrer 15%, owner 50%");
    const p2 = await preview(), owed = await read("PlaneArtNFT", "pendingWithdrawals", [A]); await mint.click(); await done(/Plane 2 is yours/); ok(p2 === await read("PlaneArtNFT", "svg", [2n]), "themed plane preview equals svg(2)"); const art = await read("PlaneArtNFT", "getArtwork", [2n]); ok(art.levelId === 1n && art.themeId === 1n, "level and theme recorded"); ok((await read("PlaneArtNFT", "pendingWithdrawals", [A])) - owed === parseEther("0.00175"), "level and theme holder credited 35%");
    ok(await page.locator(".facts.three dd").nth(2).innerText() === "1 of 43", "held sets read from holderSetMask"); ok(await page.locator(".wallet-line").getByText("Sets held: Hat", { exact: true }).isVisible(), "and named in the drawer");
    // Market: list, stale guard, buy, cancel, cancelTo, burn.
    await tab("Market"); await btn(page, "Yours").click(); const card = (n) => page.locator(".card", { hasText: `Plane ${n}` }); await card(1).getByText("Sell Plane 1").click(); await card(1).getByLabel("Price in ETH").fill("0.4"); ok(/0\.36 ETH after a sale/.test(await card(1).innerText()), "listing shows the seller's share"); await btn(page, "List for sale").click(); await said(/Plane 1 is for sale at 0.4 ETH/);
    await card(1).getByText(/Listed for 0.4 ETH/).waitFor(); await page.screenshot({ path: join(shots, "market-yours-390.png") });
    wallet.account = B; await page.evaluate((b) => window.__accounts([b]), B); await btn(page, "For sale").click(); await card(1).getByText("Buy Plane 1 for 0.4 ETH").click(); await page.screenshot({ path: join(shots, "market-buy-390.png") });
    const send = async (from, functionName, args, value = 0n) => settle(await rpc("eth_sendTransaction", [{ from, to: at("PlaneArtNFT"), value: toHex(value), data: encodeFunctionData({ abi: abi("PlaneArtNFT"), functionName, args }) }]));
    await send(A, "cancel", [1n]); await send(A, "list", [1n, parseEther("0.5")]); await btn(page, "Buy for 0.4 ETH").click(); await said(/The listing changed. The price is now 0.5 ETH/); await page.screenshot({ path: join(shots, "notice-390.png") });
    const buyNow = card(1).getByText("Buy Plane 1 for 0.5 ETH"); await buyNow.waitFor({ timeout: 20000 }); if (!await btn(page, "Buy for 0.5 ETH").isVisible()) await buyNow.click(); const before = await read("PlaneArtNFT", "pendingWithdrawals", [A]); await btn(page, "Buy for 0.5 ETH").click(); await said(/Plane 1 is yours for 0.5 ETH/); ok((await read("PlaneArtNFT", "ownerOf", [1n])).toLowerCase() === B, "buyer holds the plane"); ok((await read("PlaneArtNFT", "pendingWithdrawals", [A])) - before === parseEther("0.45"), "seller credited 90%");
    await btn(page, "Yours").click(); await card(1).getByText("Sell Plane 1").click(); await card(1).getByLabel("Price in ETH").fill("1"); await btn(page, "List for sale").click(); await said(/for sale at 1 ETH/); await card(1).getByText(/Listed for 1 ETH/).click(); await card(1).getByLabel(/Return it to another address/).fill("0x123"); ok(await btn(page, "Cancel listing").isDisabled(), "a bad address blocks the button"); await card(1).getByLabel(/Return it to another address/).fill(C); await btn(page, "Cancel listing").click(); await said(/Plane 1 went back to/); await page.waitForFunction(() => /No planes in this wallet/.test(document.querySelector("dialog[open]").innerText)); ok((await read("PlaneArtNFT", "ownerOf", [1n])).toLowerCase() === C, "cancelTo returns it to the chosen address");
    wallet.account = A; await page.evaluate((a) => window.__accounts([a]), A); await card(2).locator("summary", { hasText: "Burn" }).click(); ok(await btn(page, "Burn Plane 2").isDisabled(), "burning waits for the tick box"); await page.getByLabel(/I want to destroy/).check(); await btn(page, "Burn Plane 2").click(); await said(/Plane 2 was destroyed/); await page.waitForFunction(() => /No planes in this wallet/.test(document.querySelector("dialog[open]").innerText)); ok(await read("PlaneArtNFT", "ownerOf", [2n]).then(() => false, () => true), "burned");
    await btn(page, "Find by number").click(); await page.getByLabel("Plane number").fill("2"); await page.getByText("This plane was burned.").waitFor(); await page.getByLabel("Plane number").fill("99"); await page.getByText("No plane has that number.").waitFor(); ok(true, "lookup covers burned and missing planes");
    // Spotlight and earnings.
    await tab("Spotlight"); await btn(page, "Level").click(); await page.getByLabel("Level number").fill("1"); await page.getByLabel("Amount in ETH").fill("0.001"); await page.getByText("Enter at least 0.002 ETH.").waitFor(); await page.getByLabel("Amount in ETH").fill("0.01"); await btn(page, "Boost with 0.01 ETH").click(); await done(/Level 1 is on the board as boost 1, with 0.01 ETH/); await page.locator(".card", { hasText: "Level 1" }).waitFor(); await page.screenshot({ path: join(shots, "spotlight-390.png") });
    await tab("Earnings"); await page.getByText(/ready to withdraw/).waitFor(); const credit = await read("PlaneArtNFT", "pendingWithdrawals", [A]); ok((await page.locator(".drawer").innerText()).includes(`${formatEther(credit)} ETH ready`), "earnings match the contract", formatEther(credit)); await page.screenshot({ path: join(shots, "earnings-390.png") });
    const c0 = BigInt(await rpc("eth_getBalance", [C, "latest"])); await page.getByLabel(/Send to another address/).fill(C); await page.locator(".ledger li").first().getByRole("button", { name: "Withdraw" }).click(); await done(/ETH went to/); ok(BigInt(await rpc("eth_getBalance", [C, "latest"])) - c0 === credit, "withdrawTo pays the chosen address");
    wallet.account = C; await page.evaluate((a) => window.__accounts([a]), C); await page.getByLabel(/Send to another address/).fill(""); const own = await read("PlaneArtNFT", "pendingWithdrawals", [C]); await page.waitForFunction((v) => document.querySelector(".drawer").innerText.includes(`${v} ETH ready`), formatEther(own)); await page.locator(".ledger li").first().getByRole("button", { name: "Withdraw" }).click(); await page.waitForFunction(() => /0 ETH ready/.test(document.querySelector(".drawer").innerText)); ok(own > 0n && (await read("PlaneArtNFT", "pendingWithdrawals", [C])) === 0n, "withdraw pays the referrer");
    // Longest values at the narrowest width.
    await rpc("anvil_setBalance", [C, toHex(parseEther("123456789.123456"))]); await page.reload(); await page.waitForSelector("svg.board"); await btn(page, "Mint plane").click(); await page.waitForFunction(() => /123,?456,?789/.test(document.querySelector(".wallet-line")?.textContent ?? "")); ok(true, "a nine-digit balance is on screen, after a reload that kept the wallet"); await page.setViewportSize({ width: 320, height: 844 }); ok(await page.locator(".facts.three dd").first().evaluate((e) => e.offsetHeight < 30), "the balance stays on one line at 320");
    for (const w of [320, 390, 768, 1440]) { await page.setViewportSize({ width: w, height: 844 }); for (const t of ["Mint", "Market", "Spotlight", "Earnings", "Swap"]) { await tab(t); await page.waitForTimeout(250); const o = await wide(page); ok(!o, `drawer ${t} fits ${w}`, o); if (w === 390) await audit(page, `drawer ${t} with a wallet`); } if (w === 320) await page.screenshot({ path: join(shots, "drawer-320.png") }); if (w === 1440) { await tab("Mint"); await page.waitForTimeout(300); await page.screenshot({ path: join(shots, "drawer-1440.png") }); } }
    await page.keyboard.press("Escape"); await page.goto(site + "#/"); await page.setViewportSize({ width: 1440, height: 900 }); await page.waitForFunction(() => /Level 1/.test(document.querySelector(".live").innerText)); await page.locator(".live").screenshot({ path: join(shots, "home-live-1440.png") });
    await audit(page, "home with live tokens at 1440"); for (const w of [320, 390]) { await page.setViewportSize({ width: w, height: 844 }); await page.waitForTimeout(150); const o = await wide(page); ok(!o, `home with live tokens fits ${w}`, o); }
    await btn(page, /^Wallet 0x/).click(); await btn(page, "Disconnect").click(); await page.locator(".wallet-line").getByRole("button", { name: "Connect wallet" }).waitFor(); ok(true, "disconnect");
    ok(wallet.gas.every((g) => g.page === null), "the page never sets a gas limit"); console.log("  gas with the wallet's 1.1x estimate:", wallet.gas.map((g) => g.limit).join(", ")); ok(bad.length === 0, "no script errors", bad.join(" | "));
  },

  async swap() {
    await fork();
    const imd = cfg.network.pairToken.address, planes = at("LaunchToken"), v4 = cfg.network.uniswapV4, client = createPublicClient({ transport: http(node) }), bal = (t) => client.readContract({ address: t, abi: erc20Abi, functionName: "balanceOf", args: [A] });
    for (const x of [A, v4.poolManager]) { await rpc("anvil_impersonateAccount", [x]); await rpc("anvil_setBalance", [x, toHex(parseEther("50"))]); }
    await rpc("eth_sendTransaction", [{ from: v4.poolManager, to: imd, data: encodeFunctionData({ abi: erc20Abi, functionName: "transfer", args: [A, parseEther("20")] }) }]); ok((await bal(imd)) === parseEther("20"), "test wallet funded on the fork");
    const { page, bad } = await open({ withWallet: true, width: 1280, height: 900 });
    await btn(page, "Swap").click(); await page.getByText(/1 IMD buys [\d,.]+ PLANES/).waitFor(); ok(true, "live pool rate without a wallet"); const pay = page.getByLabel(/You pay in/); await pay.fill("2"); await page.waitForFunction(() => /You receive about\s*[\d,]+(\.\d+)? PLANES/.test(document.querySelector(".drawer").innerText)); ok(true, "live quote without a wallet"); await page.locator(".action").getByRole("button", { name: "Connect wallet" }).click(); await btn(page, "Test Wallet").click();
    await btn(page, "Approve 2 IMD").waitFor(); ok(await btn(page, /^Swap IMD/).count() === 0, "only the current step has a button"); await page.screenshot({ path: join(shots, "swap-steps-1280.png") }); await audit(page, "swap steps at 1280");
    await btn(page, "Approve 2 IMD").click(); await btn(page, "Allow the router").click({ timeout: 20000 }); const go = btn(page, "Swap IMD for PLANES"); await go.waitFor(); await page.waitForFunction(() => [...document.querySelectorAll(".action button")].some((b) => /^Swap IMD/.test(b.textContent) && !b.disabled));
    const p0 = await bal(planes); await go.click(); const line = page.locator(".action .ok"); await line.waitFor({ timeout: 20000 }); const got = (await bal(planes)) - p0; ok(got > 0n && (await bal(imd)) === parseEther("18"), "buy: 2 IMD spent, PLANES received", formatEther(got)); ok((await line.innerText()).includes(Number(formatEther(got)).toLocaleString("en-US", { maximumFractionDigits: 0 }).slice(0, 5)), "the receipt's amount is reported", await line.innerText());
    ok((await client.readContract({ address: imd, abi: erc20Abi, functionName: "allowance", args: [A, v4.permit2] })) === 0n, "approval was for exactly the amount");
    // Sell some back, with a rejected first attempt.
    await btn(page, "Switch to selling PLANES").click(); await page.getByLabel("You pay in PLANES").fill("1000"); wallet.reject = true; await btn(page, "Approve 1,000 PLANES").click(); await page.getByText(/You declined the request/).waitFor(); wallet.reject = false; await btn(page, "Approve 1,000 PLANES").click(); await btn(page, "Allow the router").click({ timeout: 20000 }); await page.waitForFunction(() => [...document.querySelectorAll(".action button")].some((b) => /^Swap PLANES/.test(b.textContent) && !b.disabled)); const i0 = await bal(imd); await btn(page, "Swap PLANES for IMD").click(); await page.locator(".action .ok", { hasText: "received" }).waitFor({ timeout: 20000 }); ok((await bal(imd)) > i0, "sell: IMD received", formatEther((await bal(imd)) - i0));
    await page.getByLabel("You pay in PLANES").fill("999999999999"); await page.getByText(/This wallet holds/).waitFor(); ok(true, "an amount over the balance is stopped"); await page.getByLabel("You pay in PLANES").fill("abc"); await page.getByText("Enter a number such as 12.5.").waitFor(); await page.getByLabel(/Slippage/).fill("90"); await page.getByText("Enter a number from 0.05 to 20.").waitFor(); ok(true, "bad amounts and slippage explain the fix");
    ok(wallet.gas.every((g) => g.page === null), "the page never sets a gas limit"); console.log("  swap gas limits:", wallet.gas.map((g) => g.limit).join(", ")); ok(bad.length === 0, "no script errors", bad.join(" | "));
  },

  async failure() {
    { const { page, browser } = await open({ chain: "down" }); await page.getByText(/Unable to read the contracts/).first().waitFor({ timeout: 30000 }); ok(true, "RPC down: sections say so and offer a retry"); const check = page.locator("[aria-labelledby=contracts] p"); await check.getByText(/The check failed/).waitFor({ timeout: 30000 }); ok(/The check failed: The public RPC did not answer\. Check your connection and try again\./.test(await check.innerText()) && !/https?:|viem|jsonrpc|Request body/i.test(await check.innerText()) && await check.getByRole("button", { name: "Check again" }).isVisible(), "the contract check fails in plain words, with a retry", await check.innerText()); await btn(page, "Connect").click(); await page.locator(".sheet").getByRole("button", { name: "Browser wallet" }).click(); await page.getByText(/No wallet extension was found/).waitFor(); ok(true, "no wallet installed: explained in place"); await browser.close(); }
    { wallet.chain = cfg.walletAddChain.chainId; const { page, browser } = await open({ chain: "down", withWallet: true }); await btn(page, "Connect").click(); await btn(page, "Test Wallet").click(); await btn(page, "Mint this plane").click(); const why = page.locator(".action .hint", { hasText: "Transactions are off" }); await why.waitFor({ timeout: 30000 }); ok(/^Transactions are off: The public RPC did not answer\. Check your connection and try again\. Check again$/.test((await why.innerText()).trim()), "a blocked transaction button says why in plain words", await why.innerText()); await browser.close(); }
    { tamper = { "imd-deployment.json": 404 }; const { page, browser, bad } = await open({ chain: "down" }); await page.getByText(/Minting and trading are off/).waitFor(); const s = await middle(page, "path.slot", 1); await page.mouse.click(s.x, s.y); ok((await count(page)) === 15 && !bad.length, "missing deployment file: game still plays"); await browser.close(); tamper = {}; }
    { const real = await canWebkit(), name = real ? "WebKit" : "Phone emulation in Chromium"; if (!real) console.log("  WebKit cannot start on this machine; using Chromium with phone emulation");
      const phone = { userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", hasTouch: true, isMobile: true, deviceScaleFactor: 2 };
      const { page, browser, bad } = await open({ chain: "down", engine: real ? webkit : chromium, opts: phone }); ok((await count(page)) === 14, `${name} renders the board`); const s = await middle(page, "path.slot", 2); await page.touchscreen.tap(s.x, s.y); ok((await count(page)) === 15, `${name}: touch lays a tile`); await page.screenshot({ path: join(shots, "phone-390.png") });
      await btn(page, "Connect").tap(); await page.waitForSelector(".sheet[open] .wallet-row"); const rows = await page.locator(".sheet .wallet-row").allInnerTexts(); ok(rows.join("|") === "Open in MetaMask|Open in Coinbase Wallet|Open in Phantom|Coinbase Smart Wallet", "phone sheet offers wallet browsers", rows.join("|")); ok((await page.locator(".sheet a.wallet-row").first().getAttribute("href")).startsWith("https://link.metamask.io/dapp/127.0.0.1"), "links carry this page's address"); await page.screenshot({ path: join(shots, "phone-sheet.png") }); ok(!(await wide(page)), "phone fits"); ok(!bad.length, `${name}: no script errors`, bad.join()); await browser.close(); }
    { const { page, browser } = await open({ chain: "down", opts: { reducedMotion: "reduce" } }); await page.goto(site + "#/studio"); await btn(page, "Fill").click(); await btn(page, "Fill to 128").click(); await page.waitForTimeout(100); ok((await count(page)) === 128, "reduced motion: fill lands at once"); await browser.close(); }
  },
};
/** After an unexpected stop, print what the page was showing. */
async function showStop() {
  if (!current) return;
  const text = await current.evaluate(() => (document.querySelector("dialog[open]") ?? document.body).innerText).catch(() => "");
  console.log("  ON SCREEN", text.slice(0, 1500));
}
const t0 = Date.now();
try { await runs[part](); } catch (e) { failed.push(`stopped: ${e.message.slice(0, 1500)}`); console.log("  STOPPED", e.stack.slice(0, 700)); await showStop(); }
console.log(`${part}: ${passed} passed, ${failed.length} failed, ${((Date.now() - t0) / 1000).toFixed(0)} s`);
process.exit(failed.length ? 1 : 0);
