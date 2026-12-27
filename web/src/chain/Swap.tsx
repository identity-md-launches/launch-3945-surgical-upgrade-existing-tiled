/** PLANES against its pair token in the launch's own Uniswap v4 pool. All addresses come from the deployment file. */
import { useState } from "react";
import { encodeAbiParameters, erc20Abi, maxUint128, parseAbi, parseEventLogs } from "viem";
import type { Address } from "../config";
import { useChain, useNet, useRead, type Chain } from "./context";
import { explain } from "./errors";
import { Field, amount, parseAmount, same, ZERO } from "./format";
import { Action, type Call } from "./tx";
import { Icon } from "../ui";

const quoterAbi = parseAbi(["struct PoolKey { address currency0; address currency1; uint24 fee; int24 tickSpacing; address hooks; }", "struct QuoteExactSingleParams { PoolKey poolKey; bool zeroForOne; uint128 exactAmount; bytes hookData; }", "function quoteExactInputSingle(QuoteExactSingleParams params) returns (uint256 amountOut, uint256 gasEstimate)"]);
const permitAbi = parseAbi(["function allowance(address owner, address token, address spender) view returns (uint160 amount, uint48 expiration, uint48 nonce)", "function approve(address token, address spender, uint160 amount, uint48 expiration)"]);
const routerAbi = parseAbi(["function execute(bytes commands, bytes[] inputs, uint256 deadline) payable", "error V4TooLittleReceived(uint256 minAmountOutReceived, uint256 amountReceived)", "error TransactionDeadlinePassed()", "error ExecutionFailed(uint256 commandIndex, bytes message)"]);
const keyType = { type: "tuple", components: [{ name: "currency0", type: "address" }, { name: "currency1", type: "address" }, { name: "fee", type: "uint24" }, { name: "tickSpacing", type: "int24" }, { name: "hooks", type: "address" }] } as const;

export function encodeSwap(c: Chain, zeroForOne: boolean, amountIn: bigint, minOut: bigint): { commands: `0x${string}`; inputs: `0x${string}`[] } {
  const k = c.dep.poolKey!, input = zeroForOne ? k.currency0 : k.currency1, output = zeroForOne ? k.currency1 : k.currency0;
  const six = c.dep.network.uniswapV4.extendedSwapParams === true;
  const single = six
    ? encodeAbiParameters([{ type: "tuple", components: [{ name: "poolKey", ...keyType }, { name: "zeroForOne", type: "bool" }, { name: "amountIn", type: "uint128" }, { name: "amountOutMinimum", type: "uint128" }, { name: "extra", type: "uint256" }, { name: "hookData", type: "bytes" }] }], [{ poolKey: k, zeroForOne, amountIn, amountOutMinimum: minOut, extra: 0n, hookData: "0x" }])
    : encodeAbiParameters([{ type: "tuple", components: [{ name: "poolKey", ...keyType }, { name: "zeroForOne", type: "bool" }, { name: "amountIn", type: "uint128" }, { name: "amountOutMinimum", type: "uint128" }, { name: "hookData", type: "bytes" }] }], [{ poolKey: k, zeroForOne, amountIn, amountOutMinimum: minOut, hookData: "0x" }]);
  const pair = [{ type: "address" }, { type: "uint256" }] as const;
  return { commands: "0x10", inputs: [encodeAbiParameters([{ type: "bytes" }, { type: "bytes[]" }], ["0x060c0f", [single, encodeAbiParameters(pair, [input, amountIn]), encodeAbiParameters(pair, [output, minOut])]])] };
}
export const quote = async (c: Chain, zeroForOne: boolean, exactAmount: bigint) => (await c.client.simulateContract({ address: c.dep.network.uniswapV4.quoter, abi: quoterAbi, functionName: "quoteExactInputSingle", args: [{ poolKey: c.dep.poolKey!, zeroForOne, exactAmount, hookData: "0x" }] })).result[0];

export function SwapPanel() {
  const c = useChain(), net = useNet(), [buying, setBuying] = useState(true), [text, setText] = useState(""), [slip, setSlip] = useState("1");
  const pair = c.dep.network.pairToken, token = { address: c.address.LaunchToken, symbol: "PLANES", decimals: 18 }, k = c.dep.poolKey, uni = c.dep.network.uniswapV4;
  const from = buying ? pair : token, to = buying ? token : pair, usable = !!k && [k.currency0, k.currency1].every((x) => same(x, pair.address) || same(x, token.address)) && !same(from.address, ZERO);
  const zeroForOne = !!k && same(k.currency0, from.address), amt = parseAmount(text, from.decimals), valid = amt !== null && amt > 0n && amt <= maxUint128;
  const slipBps = /^\d{1,2}(\.\d{1,2})?$/.test(slip) ? Math.round(Number(slip) * 100) : NaN, slipOk = slipBps >= 5 && slipBps <= 2000;
  const q = useRead(["quote", zeroForOne, String(amt)], async (x) => {
    const probe = amt! > 1000n ? amt! / 1000n : 1n, [out, small] = await Promise.all([quote(x, zeroForOne, amt!), quote(x, zeroForOne, probe).catch(() => 0n)]);
    return { out, impact: small > 0n ? Math.max(0, 1 - Number(out) / (Number(small) * (Number(amt!) / Number(probe)))) : null };
  }, { enabled: usable && valid, every: 15_000 });
  const rate = useRead(["rate"], (x) => quote(x, same(k!.currency0, pair.address), 10n ** BigInt(pair.decimals)), { enabled: usable, every: 30_000 });
  const w = useRead(["swap-wallet", net.address, from.address], async (x) => {
    const [balance, toPermit, [allowed, expires], out] = await Promise.all([
      x.client.readContract({ address: from.address, abi: erc20Abi, functionName: "balanceOf", args: [net.address!] }), x.client.readContract({ address: from.address, abi: erc20Abi, functionName: "allowance", args: [net.address!, uni.permit2] }),
      x.client.readContract({ address: uni.permit2, abi: permitAbi, functionName: "allowance", args: [net.address!, from.address, uni.universalRouter] }), x.client.readContract({ address: to.address, abi: erc20Abi, functionName: "balanceOf", args: [net.address!] })]);
    return { balance, toPermit, allowed, expires, out };
  }, { enabled: usable && !!net.address, every: 15_000 });
  if (!usable) return <p className="hint">Swapping is off because the deployment file has no pool for PLANES.</p>;
  const minOut = q.data && slipOk ? (q.data.out * BigInt(10_000 - slipBps)) / 10_000n : 0n;
  const now = Math.floor(Date.now() / 1000), short = !!w.data && valid && w.data.balance < amt!;
  const step = !w.data || !valid ? 3 : w.data.toPermit < amt! ? 1 : w.data.allowed < amt! || w.data.expires < now + 120 ? 2 : 3;
  const blocked = !valid ? "Enter an amount." : short ? `This wallet holds ${amount(w.data!.balance, from.decimals)} ${from.symbol}.` : !w.data ? "Reading your balance" : false;
  const quoteWhy = q.isPending ? "Getting a quote" : q.error ? `No quote: ${explain(q.error)}` : !slipOk ? "Set slippage between 0.05% and 20%." : false;
  const steps = [`Approve ${from.symbol} for Permit2`, "Let the Uniswap router spend it for one hour", `Swap for ${to.symbol}`];
  return (
    <div className="stack">
      <p>Trade {token.symbol} against {pair.symbol} in the launch pool on Uniswap v4. Pool fee {(k!.fee / 10_000).toString()}%.</p>
      <div className="swap-box">
        <Field label={`You pay in ${from.symbol}`} value={text} onChange={setText} inputMode="decimal" placeholder="0.0" error={text && amt === null ? "Enter a number such as 12.5." : ""} hint={net.connected && w.data ? `Balance ${amount(w.data.balance, from.decimals)} ${from.symbol}` : ""} />
        {w.data && w.data.balance > 0n && <button type="button" className="link" onClick={() => { const b = w.data!.balance, s = b.toString().padStart(from.decimals + 1, "0"); setText(`${s.slice(0, -from.decimals)}.${s.slice(-from.decimals)}`.replace(/\.?0+$/, "")); }}>Use full balance</button>}
        <button type="button" className="btn" onClick={() => { setBuying(!buying); setText(""); }}><Icon name="turn" />Switch to {buying ? "selling" : "buying"} {token.symbol}</button>
        <dl className="facts">
          <div><dt>You receive about</dt><dd>{valid && q.data ? `${amount(q.data.out, to.decimals)} ${to.symbol}` : valid && q.isPending ? "Getting a quote" : `0 ${to.symbol}`}</dd></div>
          <div><dt>At least, after slippage</dt><dd>{valid && minOut ? `${amount(minOut, to.decimals)} ${to.symbol}` : `0 ${to.symbol}`}</dd></div>
          <div><dt>Price impact</dt><dd>{valid && q.data?.impact != null ? `${(q.data.impact * 100).toFixed(2)}%` : "None yet"}</dd></div>
          <div><dt>Rate</dt><dd>{rate.data ? `1 ${pair.symbol} buys ${amount(rate.data, token.decimals)} ${token.symbol}` : rate.error ? "Unavailable" : "Reading the pool"}</dd></div>
        </dl>
        {valid && q.data?.impact != null && q.data.impact > 0.05 && <p className="error" role="alert">This trade moves the price by {(q.data.impact * 100).toFixed(1)}%. A smaller amount gets a better rate.</p>}
        <Field label="Slippage limit in percent" value={slip} onChange={setSlip} inputMode="decimal" error={slipOk ? "" : "Enter a number from 0.05 to 20."} />
      </div>
      {net.connected && !net.wrong && valid && w.data && !short && <ol className="steps">{steps.map((s, i) => <li key={s} aria-current={step === i + 1 ? "step" : undefined} className={i + 1 < step ? "done" : ""}>{s}{i + 1 < step ? ", done" : ""}</li>)}</ol>}
      {step === 1 && <Action key="a" label={`Approve ${amount(amt!, from.decimals)} ${from.symbol}`} busyLabel="Approving" blocked={blocked} prepare={(): Call => ({ address: from.address, abi: erc20Abi, functionName: "approve", args: [uni.permit2, amt!] })}
        outcome={(_, r) => { const e = parseEventLogs({ abi: erc20Abi, logs: r.logs, eventName: "Approval" })[0]; return e ? `Permit2 may now move ${amount(e.args.value, from.decimals)} ${from.symbol}.` : null; }} />}
      {step === 2 && <Action key="b" label="Allow the router" busyLabel="Allowing" blocked={blocked} prepare={(): Call => ({ address: uni.permit2, abi: permitAbi, functionName: "approve", args: [from.address, uni.universalRouter, amt!, now + 3600] })}
        outcome={(_, r) => (r.logs.some((l) => same(l.address, uni.permit2)) ? `The router may spend ${amount(amt!, from.decimals)} ${from.symbol} for one hour.` : null)} />}
      {step === 3 && <Action key="c" label={`Swap ${from.symbol} for ${to.symbol}`} busyLabel="Swapping" blocked={blocked || quoteWhy} onDone={() => setText("")} prepare={(): Call => { const s = encodeSwap(c, zeroForOne, amt!, minOut); return { address: uni.universalRouter, abi: routerAbi, functionName: "execute", args: [s.commands, s.inputs, BigInt(Math.floor(Date.now() / 1000) + 1200)] }; }}
        outcome={(_, r, me) => {
          const moves = parseEventLogs({ abi: erc20Abi, logs: r.logs, eventName: "Transfer" }), sum = (t: Address, dir: "from" | "to") => moves.filter((m) => same(m.address, t) && same(m.args[dir], me)).reduce((n, m) => n + m.args.value, 0n);
          const got = sum(to.address, "to"), paid = sum(from.address, "from");
          return got > 0n ? `You paid ${amount(paid, from.decimals)} ${from.symbol} and received ${amount(got, to.decimals)} ${to.symbol}.` : null;
        }} />}
      <p className="hint">Dollar values are not shown because this site reads no dollar price on chain.</p>
    </div>
  );
}
