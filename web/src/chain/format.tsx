import { formatUnits, getAddress, isAddress, parseUnits } from "viem";
import { useId } from "react";
import { CopyButton } from "../ui";
import type { Address } from "../config";
import { useChain } from "./context";

export function amount(v: bigint, decimals = 18, digits = 6) {
  const s = formatUnits(v, decimals), n = Number(s);
  if (v !== 0n && Math.abs(n) < 10 ** -digits) return `<${(10 ** -digits).toFixed(digits)}`;
  const [w, f = ""] = s.split("."), keep = n >= 1000 ? 2 : digits;
  return BigInt(w!).toLocaleString("en-US") + (f.slice(0, keep).replace(/0+$/, "") ? `.${f.slice(0, keep).replace(/0+$/, "")}` : "");
}
export const eth = (v: bigint) => `${amount(v)} ETH`;
export function parseAmount(s: string, decimals = 18): bigint | null {
  if (!/^\d*\.?\d*$/.test(s.trim()) || !/\d/.test(s) || (s.split(".")[1]?.length ?? 0) > decimals || s.length > 60) return null;
  try { return parseUnits(s.trim() as `${number}`, decimals); } catch { return null; }
}
export const short = (a: string) => { const x = getAddress(a); return `${x.slice(0, 6)}…${x.slice(-4)}`; };
export const Addr = ({ a, you }: { a: Address; you?: boolean }) => { const c = useChain(); return <span className="addr"><a href={`${c.dep.network.explorer}/address/${getAddress(a)}`} target="_blank" rel="noreferrer" title={getAddress(a)}>{you ? "You" : short(a)}</a><CopyButton text={getAddress(a)} label="Copy address" /></span>; };
export const same = (a?: string, b?: string) => !!a && !!b && a.toLowerCase() === b.toLowerCase();
export const ZERO = `0x${"0".repeat(40)}` as Address;
/** Empty is allowed and means "none". Mixed-case input must carry a valid checksum. */
export function addressInput(s: string): { value: Address | null; error: string } {
  const t = s.trim();
  if (!t) return { value: null, error: "" };
  if (!isAddress(t, { strict: false })) return { value: null, error: "Enter a full 0x address with 40 characters after 0x." };
  if (t !== t.toLowerCase() && !isAddress(t)) return { value: null, error: "The capital letters in this address do not match its checksum. Paste it again." };
  return { value: getAddress(t), error: "" };
}
export function Field({ label, value, onChange, error, hint, ...p }: { label: string; value: string; onChange: (v: string) => void; error?: string; hint?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value">) {
  const id = useId();
  return <div className="field"><label htmlFor={id}>{label}</label><input id={id} value={value} onChange={(e) => onChange(e.target.value)} aria-invalid={!!error} aria-describedby={error || hint ? `${id}-h` : undefined} autoComplete="off" spellCheck={false} {...p} />{(error || hint) && <p id={`${id}-h`} className={error ? "error" : "hint"}>{error || hint}</p>}</div>;
}
