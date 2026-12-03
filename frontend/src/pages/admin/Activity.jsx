import clsx from "clsx";
import { Activity as ActivityIcon, ChevronDown, FileDown, Pause, Play, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useToast } from "../../components/Toast";
import { Button } from "../../components/ui";
import { api } from "../../lib/api";
import { ACTIONS, downloadCsv, EASE, Empty, EventRow, fullTime, GROUPS, Pill, regionName, Skeleton } from "./kit";

const dayLabel = (iso) => {
  const d = new Date(iso);
  const today = new Date();
  const diff = Math.round((new Date(today.toDateString()) - new Date(d.toDateString())) / 86_400_000);
  if (diff === 0) return "Today";
  if (diff === 1) return "Yesterday";
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" });
};

function Row({ e, fresh }) {
  const [open, setOpen] = useState(false);
  const d = e.detail || {};
  const facts = [
    ["When", fullTime(e.at)],
    ["Who", e.email || "System"],
    e.country && ["From", regionName(e.country)],
    d.device && ["Device", d.device],
    d.title && ["Code title", d.title],
    e.target && [e.action.includes("user") || e.action.startsWith("account") ? "Account id" : "Code id", e.target],
  ].filter(Boolean);
  return (
    <motion.li
      layout="position"
      initial={fresh ? { opacity: 0, y: -12 } : false}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.5, ease: EASE }}
      className="relative rounded-2xl"
    >
      {/* new rows glow yellow for a moment, then settle */}
      {fresh && <motion.span aria-hidden className="pointer-events-none absolute inset-0 rounded-2xl bg-signal-soft" initial={{ opacity: 1 }} animate={{ opacity: 0 }} transition={{ duration: 2.4, delay: 0.4 }} />}
      <button onClick={() => setOpen((o) => !o)} aria-expanded={open} className="relative flex w-full items-start gap-3 rounded-2xl px-3 py-3 text-left transition-colors hover:bg-surface-2">
        <div className="min-w-0 flex-1"><EventRow e={e} /></div>
        <Pill className="mt-1 hidden sm:inline-flex">{ACTIONS[e.action]?.label ?? e.action}</Pill>
        <ChevronDown className={clsx("mt-2 size-4 shrink-0 text-faint transition-transform", open && "rotate-180")} />
      </button>
      <div className={clsx("grid transition-[grid-template-rows] duration-300 ease-out", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")} inert={!open}>
        <div className="overflow-hidden">
          <dl className="mx-3 mb-3 ml-[60px] grid gap-x-6 gap-y-2 rounded-2xl border border-line bg-surface p-4 text-sm sm:grid-cols-2">
            {facts.map(([k, v]) => (
              <div key={k} className="min-w-0">
                <dt className="text-xs text-faint">{k}</dt>
                <dd className="truncate font-medium" title={v}>{k === "Who" && e.userId ? <Link className="hover:underline" to={`/admin/users?u=${e.userId}`}>{v}</Link> : v}</dd>
              </div>
            ))}
          </dl>
        </div>
      </div>
    </motion.li>
  );
}

export default function Activity() {
  const [params, setParams] = useSearchParams();
  const group = params.get("action") || "";
  const user = params.get("user") || "";
  const toast = useToast();
  const [items, setItems] = useState(null);
  const [next, setNext] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [live, setLive] = useState(true);
  const fresh = useRef(new Set());

  const query = useCallback((extra = {}) => {
    const qs = new URLSearchParams({ limit: "50", ...(group && { action: group }), ...(user && { user }), ...extra });
    return api("GET", `/admin/activity?${qs}`);
  }, [group, user]);

  useEffect(() => {
    setItems(null);
    query().then((r) => { setItems(r.items); setNext(r.nextToken); }).catch((e) => { setItems([]); toast(e.message, "error"); });
  }, [query, toast]);

  // Live mode: every 10 s, add anything newer than the top row.
  useEffect(() => {
    if (!live) return;
    const id = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      try {
        const r = await query({ limit: "20" });
        setItems((cur) => {
          if (!cur) return cur;
          const top = cur[0]?.id ?? 0;
          const add = r.items.filter((e) => e.id > top);
          add.forEach((e) => fresh.current.add(e.id));
          return add.length ? [...add, ...cur] : cur;
        });
      } catch { /* try again next tick */ }
    }, 10_000);
    return () => clearInterval(id);
  }, [live, query]);

  const more = async () => {
    setLoadingMore(true);
    try {
      const r = await query({ before: String(next) });
      setItems((cur) => [...cur, ...r.items]);
      setNext(r.nextToken);
    } catch (e) { toast(e.message, "error"); }
    setLoadingMore(false);
  };

  const days = useMemo(() => {
    const out = [];
    for (const e of items ?? []) {
      const label = dayLabel(e.at);
      if (out.at(-1)?.label !== label) out.push({ label, items: [] });
      out.at(-1).items.push(e);
    }
    return out;
  }, [items]);

  const setFilter = (key, value) => {
    const p = new URLSearchParams(params);
    if (value) p.set(key, value); else p.delete(key);
    setParams(p, { replace: true });
  };
  const userEmail = user && items?.find((e) => e.userId === user)?.email;

  const exportCsv = () => downloadCsv("qrcloud-activity.csv", [
    ["time", "email", "action", "target", "country", "detail"],
    ...(items ?? []).map((e) => [e.at, e.email, e.action, e.target, e.country, JSON.stringify(e.detail)]),
  ]);

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-5xl sm:text-6xl">Activity.</h1>
          <p className="mt-2 text-muted">Every sign-up, sign-in, code and admin action, newest first. Kept for 90 days.</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" icon={live ? Pause : Play} onClick={() => setLive((l) => !l)} aria-pressed={live}>
            {live ? "Pause live updates" : "Resume live updates"}
          </Button>
          <Button size="sm" variant="outline" icon={FileDown} onClick={exportCsv} disabled={!items?.length}>Export</Button>
        </div>
      </div>

      <div className="sticky top-16 z-30 -mx-4 mb-4 bg-bg/90 px-4 py-3 backdrop-blur-md sm:-mx-8 sm:px-8">
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1" role="radiogroup" aria-label="Filter by kind">
            {GROUPS.map(([value, label]) => (
              <button key={label} role="radio" aria-checked={group === value} onClick={() => setFilter("action", value)} className={clsx("relative rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors", group === value ? "text-bg" : "text-muted hover:text-ink")}>
                {group === value && <motion.span layoutId="act-filter" className="absolute inset-0 rounded-full bg-ink" transition={{ type: "spring", bounce: 0.2, duration: 0.4 }} />}
                <span className="relative">{label}</span>
              </button>
            ))}
          </div>
          {user && (
            <button onClick={() => setFilter("user", "")} className="flex items-center gap-1.5 rounded-full bg-signal py-1.5 pr-2.5 pl-3.5 text-sm font-semibold text-black">
              Only {userEmail || "this user"} <X className="size-3.5" />
            </button>
          )}
        </div>
      </div>

      {items === null ? (
        <div className="space-y-3">{Array.from({ length: 6 }, (_, i) => <Skeleton key={i} className="h-16 rounded-2xl" />)}</div>
      ) : items.length === 0 ? (
        <div className="rounded-[24px] border border-line bg-surface"><Empty icon={ActivityIcon} title="No activity here yet">Try another filter, or check back after people sign in and make codes.</Empty></div>
      ) : (
        <div className="space-y-8">
          {days.map((day) => (
            <section key={day.label}>
              <h2 className="mb-2 flex items-center gap-3 px-3 text-sm font-semibold">
                {day.label} <span className="font-normal text-faint">{day.items.length}</span>
                <span className="h-px flex-1 bg-line" />
              </h2>
              <ul className="space-y-0.5">
                <AnimatePresence initial={false}>
                  {day.items.map((e) => <Row key={e.id} e={e} fresh={fresh.current.has(e.id)} />)}
                </AnimatePresence>
              </ul>
            </section>
          ))}
          {next && (
            <div className="flex justify-center"><Button variant="outline" onClick={more} loading={loadingMore}>Load older activity</Button></div>
          )}
        </div>
      )}
    </div>
  );
}
