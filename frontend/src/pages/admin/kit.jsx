// Building blocks shared by the admin pages: data loading, formatting, the
// activity vocabulary, cards, sparklines, the side sheet and dialogs.
import { useGSAP } from "@gsap/react";
import clsx from "clsx";
import gsap from "gsap";
import {
  Ban, Download, KeyRound, Link2, LogIn, QrCode, ShieldMinus, ShieldPlus, Sparkles, Trash2,
  UserCheck, UserPlus, UserX, X,
} from "lucide-react";
import { animate, AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import { Button } from "../../components/ui";
import { api } from "../../lib/api";
import { typeLabel } from "../../lib/types";

export const EASE = [0.22, 1, 0.36, 1];
const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/* ------------------------------------------------------------------ data */

/** GET an admin endpoint. `reload()` refetches without blanking what is shown. */
export function useAdmin(path) {
  const [state, setState] = useState({ data: null, error: null });
  const reload = useCallback(
    () => api("GET", path).then((data) => setState({ data, error: null })).catch((error) => setState((s) => ({ ...s, error }))),
    [path],
  );
  useEffect(() => { reload(); }, [reload]);
  return { ...state, reload };
}

/* ------------------------------------------------------------ formatting */

export function relTime(iso) {
  if (!iso) return "never";
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 45) return "just now";
  if (s < 3600) return `${Math.max(1, Math.round(s / 60))} min ago`;
  if (s < 86400) return `${Math.round(s / 3600)} h ago`;
  const d = Math.round(s / 86400);
  if (d === 1) return "yesterday";
  if (d < 30) return `${d} days ago`;
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
}

export const fullTime = (iso) =>
  iso ? new Date(iso).toLocaleString(undefined, { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "";

export function fmtBytes(n = 0) {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(2)} MB`;
}

const duration = (m) => (m >= 1440 ? `${Math.round(m / 1440)} day${m >= 2880 ? "s" : ""}` : m >= 60 ? `${Math.round(m / 60)} h` : `${m} min`);
const a = (t) => (/^[aeiou]/i.test(typeLabel(t)) ? "an" : "a");

/* -------------------------------------------------- activity vocabulary
   group decides the icon bubble: codes = yellow, accounts = outlined,
   admin = inverted, system = dashed. Shape and icon also differ, so the
   group never depends on colour alone. */
export const ACTIONS = {
  "account.signup": { icon: UserPlus, group: "accounts", label: "Sign-up", text: () => "created an account" },
  "account.login": { icon: LogIn, group: "accounts", label: "Sign-in", text: (d) => `signed in${d.device ? ` on ${d.device}` : ""}` },
  "code.create": { icon: QrCode, group: "codes", label: "Code made", text: (d) => `made ${a(d.type)} ${typeLabel(d.type)} code` },
  "code.download": { icon: Download, group: "codes", label: "Download", text: (d) => `downloaded ${a(d.type)} ${typeLabel(d.type)} code` },
  "code.share": { icon: Link2, group: "codes", label: "Share link", text: (d) => `shared a code for ${duration(d.minutes || 60)}` },
  "code.delete": { icon: Trash2, group: "codes", label: "Code deleted", text: (d) => `deleted ${a(d.type)} ${typeLabel(d.type)} code` },
  "admin.user.create": { icon: UserPlus, group: "admin", label: "Account created", text: (d) => `created the account ${d.email}` },
  "admin.user.suspend": { icon: Ban, group: "admin", label: "Suspended", text: (d) => `suspended ${d.email}` },
  "admin.user.restore": { icon: UserCheck, group: "admin", label: "Restored", text: (d) => `restored ${d.email}` },
  "admin.user.promote": { icon: ShieldPlus, group: "admin", label: "Made admin", text: (d) => `made ${d.email} an admin` },
  "admin.user.demote": { icon: ShieldMinus, group: "admin", label: "Admin removed", text: (d) => `removed admin rights from ${d.email}` },
  "admin.user.password": { icon: KeyRound, group: "admin", label: "Password set", text: (d) => `set a new password for ${d.email}` },
  "admin.user.delete": { icon: UserX, group: "admin", label: "Account deleted", text: (d) => `deleted ${d.email} and ${d.codes ?? 0} codes` },
  "admin.code.delete": { icon: Trash2, group: "admin", label: "Code removed", text: (d) => `removed ${a(d.type)} ${typeLabel(d.type)} code` },
  "system.cleanup": { icon: Sparkles, group: "system", label: "Cleanup", text: (d) => `removed ${d.deleted ?? 0} expired codes` },
};
export const GROUPS = [
  ["", "Everything"],
  ["account.", "Accounts"],
  ["code.", "Codes"],
  ["admin.", "Admin actions"],
  ["system.", "System"],
];
const BUBBLE = {
  codes: "bg-signal text-black",
  accounts: "bg-surface text-ink ring-1 ring-line-strong",
  admin: "bg-black text-signal ring-1 ring-white/15",
  system: "bg-surface-2 text-muted outline-1 -outline-offset-1 outline-dashed outline-line-strong",
};

export function ActionIcon({ action, className = "size-9" }) {
  const meta = ACTIONS[action] ?? { icon: Sparkles, group: "system" };
  return (
    <span className={clsx("grid shrink-0 place-items-center rounded-full", BUBBLE[meta.group], className)}>
      <meta.icon className="size-[45%]" strokeWidth={2.2} />
    </span>
  );
}

const who = (email) => email?.split("@")[0] || "Someone";

/** One line of the activity log. */
export function EventRow({ e, compact = false, showWho = true }) {
  const meta = ACTIONS[e.action];
  const d = e.detail || {};
  const title = d.title && e.action.includes("code") ? d.title : null;
  return (
    <div className="flex gap-3">
      <ActionIcon action={e.action} className={compact ? "size-8" : "size-9"} />
      <div className="min-w-0 flex-1 pt-0.5">
        <p className={clsx("leading-snug", compact ? "text-sm" : "text-[15px]")}>
          {showWho && (e.userId ? (
            <Link to={`/admin/users?u=${e.userId}`} className="font-semibold hover:underline">{who(e.email)}</Link>
          ) : <b className="font-semibold">{e.email || "System"}</b>)}{" "}
          <span className="text-muted">{meta ? meta.text(d) : e.action}</span>
          {title && <> <span className="font-medium">“{title}”</span></>}
        </p>
        <p className="mt-0.5 text-xs text-faint" title={fullTime(e.at)}>
          {relTime(e.at)}
          {e.country && <span>, from {regionName(e.country)}</span>}
        </p>
      </div>
    </div>
  );
}

let regions;
export function regionName(code) {
  try {
    regions ??= new Intl.DisplayNames(undefined, { type: "region" });
    return regions.of(code) || code;
  } catch { return code; }
}

/* --------------------------------------------------------------- surfaces */

export function Panel({ title, sub, action, className, children, bodyClass }) {
  return (
    <section className={clsx("admin-in min-w-0 rounded-[24px] border border-line bg-surface", className)}>
      {(title || action) && (
        <header className="flex items-start justify-between gap-4 px-5 pt-5 sm:px-6">
          <div>
            {title && <h2 className="font-semibold">{title}</h2>}
            {sub && <p className="text-sm text-muted">{sub}</p>}
          </div>
          {action}
        </header>
      )}
      <div className={clsx("p-5 sm:p-6", bodyClass)}>{children}</div>
    </section>
  );
}

export function NumberTicker({ value, format = (n) => Math.round(n).toLocaleString() }) {
  const ref = useRef(null);
  const from = useRef(0);
  useEffect(() => {
    if (reduceMotion()) { ref.current.textContent = format(value); return; }
    const c = animate(from.current, value, { duration: 1.1, ease: EASE, onUpdate: (v) => ref.current && (ref.current.textContent = format(v)) });
    from.current = value;
    return () => c.stop();
  }, [value, format]);
  return <span ref={ref} className="tabular-nums">{format(0)}</span>;
}

/** Tiny trend line; GSAP wipes it in from the left once. */
export function Sparkline({ values, className = "h-10 w-full", tone = "ink" }) {
  const ref = useRef(null);
  const clip = useId().replaceAll(":", "");
  const w = 120, h = 36;
  const max = Math.max(1, ...values);
  const pts = values.map((v, i) => [(i / Math.max(1, values.length - 1)) * w, h - 3 - (v / max) * (h - 6)]);
  const line = pts.map(([x, y], i) => `${i ? "L" : "M"}${x.toFixed(1)} ${y.toFixed(1)}`).join("");
  useGSAP(() => {
    if (reduceMotion()) return;
    gsap.from(ref.current.querySelector(".spark-wipe"), { attr: { width: 0 }, duration: 1.3, ease: "power2.inOut", delay: 0.25 });
  }, { scope: ref, dependencies: [] });
  const stroke = tone === "black" ? "#000" : "var(--text)";
  return (
    <svg ref={ref} viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={className} aria-hidden>
      <defs><clipPath id={clip}><rect className="spark-wipe" x="-2" y="-2" width={w + 4} height={h + 4} /></clipPath></defs>
      <g clipPath={`url(#${clip})`}>
        <path d={`${line}L${w} ${h}L0 ${h}Z`} fill={stroke} opacity={0.08} />
        <path d={line} fill="none" stroke={stroke} strokeWidth={2} vectorEffect="non-scaling-stroke" strokeLinejoin="round" strokeLinecap="round" />
      </g>
    </svg>
  );
}

export function StatCard({ label, value, format, foot, spark, accent, icon: Icon }) {
  return (
    <div className={clsx("admin-in relative flex flex-col overflow-hidden rounded-[24px] p-5", accent ? "bg-signal text-black" : "border border-line bg-surface")}>
      <div className="flex items-center justify-between">
        <p className={clsx("text-sm font-medium", accent ? "text-black/70" : "text-muted")}>{label}</p>
        {Icon && <Icon className={clsx("size-4", accent ? "text-black/60" : "text-faint")} />}
      </div>
      <p className="display mt-3 text-[2.6rem] leading-none">{typeof value === "number" ? <NumberTicker value={value} format={format} /> : value}</p>
      {spark && <Sparkline values={spark} tone={accent ? "black" : "ink"} className="mt-4 h-10 w-full" />}
      <p className={clsx("mt-auto pt-3 text-sm", accent ? "text-black/70" : "text-faint")}>{foot}</p>
    </div>
  );
}

export function Pill({ children, tone = "plain", className }) {
  const tones = {
    plain: "bg-surface-2 text-muted",
    admin: "bg-black text-signal ring-1 ring-white/15",
    danger: "bg-danger/12 text-danger",
    ok: "bg-ok/12 text-ok",
    signal: "bg-signal text-black",
  };
  return <span className={clsx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", tones[tone], className)}>{children}</span>;
}

export function Empty({ icon: Icon, title, children }) {
  return (
    <div className="grid place-items-center px-6 py-16 text-center">
      {Icon && <span className="grid size-14 place-items-center rounded-2xl bg-surface-2 text-muted"><Icon className="size-6" /></span>}
      <p className="mt-4 font-semibold">{title}</p>
      {children && <div className="mt-1 max-w-sm text-sm text-muted">{children}</div>}
    </div>
  );
}

export function Skeleton({ className }) {
  return <div className={clsx("animate-pulse rounded-[24px] bg-surface-2", className)} />;
}

/* ------------------------------------------------------- overlays (portal) */

function useEscape(open, onClose) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [open, onClose]);
}

/** Panel that slides in from the right (a bottom sheet on phones). */
export function Sheet({ open, onClose, title, children, wide }) {
  useEscape(open, onClose);
  const id = useId();
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-labelledby={id}>
          <motion.div className="absolute inset-0 bg-black/45 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.aside
            className={clsx("absolute inset-x-0 bottom-0 flex max-h-[92dvh] flex-col rounded-t-[28px] border-line bg-bg shadow-2xl sm:inset-y-2 sm:right-2 sm:left-auto sm:max-h-none sm:w-full sm:rounded-[28px] sm:border", wide ? "sm:max-w-[640px]" : "sm:max-w-[520px]")}
            initial={{ x: "8%", opacity: 0 }}
            animate={{ x: 0, opacity: 1 }}
            exit={{ x: "8%", opacity: 0 }}
            transition={{ type: "spring", bounce: 0, duration: 0.4 }}
          >
            <header className="flex items-center justify-between gap-4 border-b border-line px-5 py-4 sm:px-6">
              <h2 id={id} className="truncate font-semibold">{title}</h2>
              <button onClick={onClose} className="grid size-9 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink" aria-label="Close" autoFocus><X className="size-4" /></button>
            </header>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

export function Dialog({ open, onClose, title, children }) {
  useEscape(open, onClose);
  const id = useId();
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[90] grid place-items-center p-4" role="dialog" aria-modal="true" aria-labelledby={id}>
          <motion.div className="absolute inset-0 bg-black/50 backdrop-blur-[2px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            className="relative w-full max-w-[440px] rounded-[26px] border border-line bg-surface p-6 shadow-2xl"
            initial={{ opacity: 0, scale: 0.96, y: 8 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97 }}
            transition={{ type: "spring", bounce: 0.15, duration: 0.35 }}
          >
            <h2 id={id} className="display text-2xl">{title}</h2>
            {children}
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/**
 * Confirmation for destructive actions. With `typeToConfirm`, the button stays
 * disabled until that exact text is typed (used for deleting accounts).
 */
export function ConfirmDialog({ open, onClose, onConfirm, title, body, confirmLabel, typeToConfirm, danger = true }) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => { if (open) { setTyped(""); setBusy(false); } }, [open]);
  const ready = !typeToConfirm || typed.trim().toLowerCase() === typeToConfirm.toLowerCase();
  const go = async () => {
    setBusy(true);
    try { await onConfirm(); onClose(); } catch { setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={busy ? () => {} : onClose} title={title}>
      <div className="mt-2 text-[15px] text-muted">{body}</div>
      {typeToConfirm && (
        <label className="mt-5 block text-sm">
          <span className="font-medium">Type <b className="font-mono text-ink">{typeToConfirm}</b> to confirm</span>
          <input value={typed} onChange={(e) => setTyped(e.target.value)} autoFocus className="mt-2 w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 font-mono text-sm focus:border-ink focus:outline-none" />
        </label>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
        <Button variant={danger ? "solid" : "primary"} className={danger ? "!bg-danger !text-white" : ""} onClick={go} loading={busy} disabled={!ready}>{confirmLabel}</Button>
      </div>
    </Dialog>
  );
}

/** Copies a CSV of rows ([header, ...rows]) to a download. */
export function downloadCsv(name, rows) {
  const esc = (v) => `"${String(v ?? "").replaceAll('"', '""')}"`;
  const blob = new Blob([rows.map((r) => r.map(esc).join(",")).join("\n")], { type: "text/csv" });
  const url = URL.createObjectURL(blob);
  const link = Object.assign(document.createElement("a"), { href: url, download: name });
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
