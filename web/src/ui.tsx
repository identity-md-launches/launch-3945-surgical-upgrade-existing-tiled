/** Small shared pieces: icons, buttons, fields, dialog, hash routing and the drawer switch. */
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from "react";

const paths = {
  undo: "M9 7 4 12l5 5M4 12h10a6 6 0 0 1 0 12", redo: "m15 7 5 5-5 5M20 12H10a6 6 0 0 0 0 12", fit: "M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5", plus: "M12 5v14M5 12h14", minus: "M5 12h14",
  sound: "M4 10v4h4l5 4V6L8 10H4ZM17 9a4 4 0 0 1 0 6M19.5 6.5a8 8 0 0 1 0 11", mute: "M4 10v4h4l5 4V6L8 10H4ZM17 10l4 4M21 10l-4 4", close: "M6 6l12 12M18 6 6 18", copy: "M9 9h11v11H9zM5 15H4V4h11v1", out: "M14 4h6v6M20 4l-9 9M18 14v6H4V6h6",
  turn: "M20 12a8 8 0 1 1-3-6.2M20 3v5h-5", flip: "M12 3v18M8 7 3 17h5V7ZM16 7l5 10h-5V7Z", prev: "m14 6-6 6 6 6", next: "m10 6 6 6-6 6", trash: "M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13", check: "m5 12 5 5 9-11", again: "M4 12a8 8 0 1 0 3-6.2M4 3v5h5",
} as const;
export type IconName = keyof typeof paths;
export const Icon = ({ name, size = 20 }: { name: IconName; size?: number }) => <svg className="icon" width={size} height={size} viewBox={name === "undo" || name === "redo" ? "0 3 24 24" : "0 0 24 24"} aria-hidden="true"><path d={paths[name]} /></svg>;
export const IconButton = ({ name, label, ...p }: { name: IconName; label: string } & React.ButtonHTMLAttributes<HTMLButtonElement>) => <button type="button" className="icon-btn" aria-label={label} title={label} {...p}><Icon name={name} /></button>;

export function Segments<T extends string>({ legend, options, value, onPick, hideLegend }: { legend: string; options: readonly T[]; value: T; onPick: (v: T) => void; hideLegend?: boolean }) {
  return (
    <fieldset className="segments">
      <legend className={hideLegend ? "sr" : undefined}>{legend}</legend>
      <div className="chips">{options.map((o) => <button key={o} type="button" className="chip" aria-pressed={o === value} onClick={() => onPick(o)}>{o}</button>)}</div>
    </fieldset>
  );
}
export function Tabs<T extends string>({ label, tabs, value, onPick, id }: { label: string; tabs: readonly T[]; value: T; onPick: (v: T) => void; id: string }) {
  const refs = useRef<Record<string, HTMLButtonElement | null>>({});
  const go = (d: number) => { const t = tabs[(tabs.indexOf(value) + d + tabs.length) % tabs.length]!; onPick(t); refs.current[t]?.focus(); };
  return (
    <div className="tabs" role="tablist" aria-label={label} onKeyDown={(e) => { if (e.key === "ArrowRight") { e.preventDefault(); go(1); } if (e.key === "ArrowLeft") { e.preventDefault(); go(-1); } }}>
      {tabs.map((t) => <button key={t} ref={(n) => { refs.current[t] = n; }} type="button" role="tab" id={`${id}-${t}`} aria-controls={`${id}-panel`} aria-selected={t === value} tabIndex={t === value ? 0 : -1} onClick={() => onPick(t)}>{t}</button>)}
    </div>
  );
}
/** Native modal dialog: the browser keeps focus inside, closes on Escape and returns focus to the opener. */
export function Dialog({ open, onClose, title, className, children }: { open: boolean; onClose: () => void; title: string; className: string; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} className={className} aria-label={title} onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {open && <div className="dialog-body"><div className="dialog-head"><h2>{title}</h2><IconButton name="close" label="Close" onClick={onClose} /></div>{children}</div>}
    </dialog>
  );
}
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, setDone] = useState(false);
  return <button type="button" className="icon-btn small" aria-label={done ? "Copied" : label} title={label} onClick={() => { void navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 1500); }, () => window.prompt("Copy this text", text)); }}><Icon name={done ? "check" : "copy"} size={16} /></button>;
}

/* Hash routes: two pages, no server rewrites. A referral travels as ?ref=0x… before or after the hash. */
export type Route = "home" | "studio";
const readRoute = (): Route => (/^#\/studio/.test(location.hash) ? "studio" : "home");
export const useRoute = () => useSyncExternalStore((f) => { addEventListener("hashchange", f); return () => removeEventListener("hashchange", f); }, readRoute);
export const referrer = () => { const m = /[?&]ref=(0x[0-9a-fA-F]{40})\b/.exec(location.search + location.hash); return m?.[1] ?? ""; };

export const DRAWER_TABS = ["Mint", "Market", "Spotlight", "Earnings", "Swap"] as const;
export type DrawerTab = (typeof DRAWER_TABS)[number];
export type MintKind = "Plane" | "Level" | "Theme";
interface Panel { tab: DrawerTab | null; mint: MintKind; focus: { kind: 0 | 1 | 2; id: string } | null; connect: boolean }
let panel: Panel = { tab: null, mint: "Plane", focus: null, connect: false };
const subs = new Set<() => void>();
export const openPanel = (p: Partial<Panel>) => { panel = { ...panel, ...p }; subs.forEach((f) => f()); };
export const usePanel = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => panel);
export function download(name: string, text: string, type: string) {
  const a = document.createElement("a"), url = URL.createObjectURL(new Blob([text], { type }));
  a.href = url; a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
}
