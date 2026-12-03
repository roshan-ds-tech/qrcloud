import { useGSAP } from "@gsap/react";
import clsx from "clsx";
import gsap from "gsap";
import { Activity, ArrowUpRight, HardDrive, QrCode, RefreshCw, Users } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { Segmented } from "../../components/ui";
import { api } from "../../lib/api";
import { QR_TYPES, typeLabel } from "../../lib/types";
import { Avatar } from "../app/AppShell";
import { EASE, Empty, EventRow, fmtBytes, Panel, Skeleton, StatCard, useAdmin } from "./kit";

const reduceMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const TZ = new Date().getTimezoneOffset();

/* Monotone cubic curve through the points (never overshoots below zero). */
function smoothPath(pts) {
  if (pts.length < 2) return "";
  const n = pts.length;
  const dx = [], m = [], t = new Array(n);
  for (let i = 0; i < n - 1; i++) { dx[i] = pts[i + 1][0] - pts[i][0]; m[i] = (pts[i + 1][1] - pts[i][1]) / dx[i]; }
  t[0] = m[0]; t[n - 1] = m[n - 2];
  for (let i = 1; i < n - 1; i++) t[i] = m[i - 1] * m[i] <= 0 ? 0 : (3 * (dx[i - 1] + dx[i])) / ((2 * dx[i] + dx[i - 1]) / m[i - 1] + (dx[i] + 2 * dx[i - 1]) / m[i]);
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const h = dx[i] / 3;
    d += `C${pts[i][0] + h} ${pts[i][1] + t[i] * h} ${pts[i + 1][0] - h} ${pts[i + 1][1] - t[i + 1] * h} ${pts[i + 1][0]} ${pts[i + 1][1]}`;
  }
  return d;
}

const METRICS = { codes: ["Codes made", "codes"], signups: ["Sign-ups", "sign-ups"], events: ["Activity", "events"] };

/* Area chart, one series at a time, crosshair + tooltip on hover. */
function TrendChart({ days }) {
  const [metric, setMetric] = useState("codes");
  const [hover, setHover] = useState(null);
  const W = 600, H = 300, PAD = 8;
  const values = days.map((d) => d[metric]);
  const max = Math.max(4, ...values);
  const nice = Math.ceil(max / 4) * 4;
  const pts = values.map((v, i) => [(i / (values.length - 1)) * W, H - PAD - (v / nice) * (H - PAD * 2)]);
  const line = smoothPath(pts);
  const area = `${line}L${W} ${H}L0 ${H}Z`;
  const total = values.reduce((s, v) => s + v, 0);
  const label = (iso, opts) => new Date(`${iso}T12:00:00`).toLocaleDateString(undefined, opts);

  return (
    <Panel
      className="lg:col-span-2"
      title={`${METRICS[metric][0]}, last 30 days`}
      sub={`${total.toLocaleString()} ${METRICS[metric][1]} in total`}
      action={<Segmented size="sm" layoutId="ov-metric" value={metric} onChange={setMetric} options={Object.entries(METRICS).map(([k, [l]]) => [k, l])} className="hidden sm:inline-flex" />}
    >
      <Segmented size="sm" layoutId="ov-metric-m" value={metric} onChange={setMetric} options={Object.entries(METRICS).map(([k, [l]]) => [k, l])} className="mb-4 sm:hidden" />
      <div className="grid grid-cols-[auto_1fr] gap-3">
        <div className="flex h-[300px] flex-col justify-between pb-0 text-right text-[11px] text-faint tabular-nums">
          {[nice, nice * 0.75, nice / 2, nice / 4, 0].map((v) => <span key={v} className="-translate-y-1.5 first:translate-y-0 last:-translate-y-3">{v}</span>)}
        </div>
        <div>
          <div className="relative h-[300px]" onPointerLeave={() => setHover(null)}>
            <div className="pointer-events-none absolute inset-0 flex flex-col justify-between">
              {[0, 1, 2, 3, 4].map((i) => <span key={i} className={clsx("border-t", i === 4 ? "border-line-strong" : "border-dashed border-line")} />)}
            </div>
            <svg viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" className="absolute inset-0 size-full overflow-visible" aria-hidden>
              <defs>
                <linearGradient id="ov-fill" x1="0" x2="0" y1="0" y2="1">
                  <stop offset="0%" stopColor="var(--signal)" stopOpacity="0.55" />
                  <stop offset="100%" stopColor="var(--signal)" stopOpacity="0.02" />
                </linearGradient>
              </defs>
              <motion.path initial={false} animate={{ d: area }} transition={{ duration: 0.5, ease: EASE }} fill="url(#ov-fill)" />
              <motion.path
                initial={reduceMotion() ? false : { pathLength: 0 }} animate={{ d: line, pathLength: 1 }}
                transition={{ d: { duration: 0.5, ease: EASE }, pathLength: { duration: 1.4, ease: EASE, delay: 0.25 } }}
                fill="none" stroke="var(--text)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round"
              />
            </svg>
            {hover !== null && (
              <>
                <span className="pointer-events-none absolute inset-y-0 w-px bg-ink/30" style={{ left: `${(hover / (days.length - 1)) * 100}%` }} />
                <span className="pointer-events-none absolute size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-surface bg-ink" style={{ left: `${(hover / (days.length - 1)) * 100}%`, top: `${(pts[hover][1] / H) * 100}%` }} />
                <div role="tooltip" className={clsx("pointer-events-none absolute top-2 z-10 rounded-xl bg-ink px-3 py-2 text-xs whitespace-nowrap text-bg shadow-lg", hover > days.length / 2 ? "-translate-x-[calc(100%+12px)]" : "translate-x-3")} style={{ left: `${(hover / (days.length - 1)) * 100}%` }}>
                  <b className="block text-sm">{values[hover]} {METRICS[metric][1]}</b>
                  <span className="opacity-70">{label(days[hover].date, { weekday: "short", day: "numeric", month: "short" })}</span>
                </div>
              </>
            )}
            <div className="absolute inset-0 flex">
              {days.map((d, i) => <span key={d.date} className="h-full flex-1" onPointerEnter={() => setHover(i)} />)}
            </div>
          </div>
          <div className="mt-2 flex justify-between text-[11px] text-faint">
            {[0, 10, 20].map((i) => <span key={i}>{label(days[i].date, { day: "numeric", month: "short" })}</span>)}
            <span>Today</span>
          </div>
        </div>
      </div>
    </Panel>
  );
}

/* Newest events, refreshed every 10 seconds while the tab is visible. */
function LiveFeed() {
  const [items, setItems] = useState(null);
  useEffect(() => {
    let alive = true;
    const load = () => document.visibilityState === "visible" && api("GET", "/admin/activity?limit=5").then((r) => alive && setItems(r.items)).catch(() => {});
    load();
    const id = setInterval(load, 10_000);
    return () => { alive = false; clearInterval(id); };
  }, []);
  return (
    <Panel
      title={<span className="flex items-center gap-2">Live activity <span className="relative flex size-2"><span className="absolute inset-0 animate-ping rounded-full bg-ok opacity-60" /><span className="relative size-2 rounded-full bg-ok" /></span></span>}
      sub="Updates every 10 seconds"
      action={<Link to="/admin/activity" className="flex items-center gap-1 text-sm text-muted hover:text-ink">All <ArrowUpRight className="size-3.5" /></Link>}
      bodyClass="pt-4"
    >
      {items === null ? (
        <div className="space-y-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-10 rounded-xl" />)}</div>
      ) : items.length === 0 ? (
        <Empty icon={Activity} title="Nothing yet">Sign-ins, new codes and admin actions will appear here as they happen.</Empty>
      ) : (
        <ul className="relative space-y-4 before:absolute before:top-2 before:bottom-2 before:left-[15.5px] before:w-px before:bg-line">
          <AnimatePresence initial={false}>
            {items.map((e) => (
              <motion.li key={e.id} layout="position" initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.35, ease: EASE }} className="relative">
                <EventRow e={e} compact />
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
    </Panel>
  );
}

/* Weekday x hour grid. One hue (yellow), light to strong; GSAP ripples it in from the centre. */
const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
function Heatmap({ grid }) {
  const ref = useRef(null);
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...grid.flat());
  const level = (v) => (v === 0 ? 0 : Math.min(4, Math.ceil((v / max) * 4)));
  const SHADE = ["var(--surface-2)", "color-mix(in oklab, var(--signal) 30%, var(--surface-2))", "color-mix(in oklab, var(--signal) 60%, var(--surface-2))", "var(--signal)", "var(--signal-strong)"];
  const peak = useMemo(() => {
    let best = null;
    grid.forEach((row, d) => row.forEach((v, h) => { if (v && (!best || v > best.v)) best = { v, d, h }; }));
    return best;
  }, [grid]);
  const hourLabel = (h) => new Date(2000, 0, 1, h).toLocaleTimeString(undefined, { hour: "numeric" });

  useGSAP(() => {
    if (reduceMotion()) return;
    gsap.from(".hm-cell", { scale: 0, opacity: 0, duration: 0.5, ease: "back.out(2)", stagger: { grid: [7, 24], from: "center", amount: 0.7 } });
  }, { scope: ref, dependencies: [] });

  return (
    <Panel
      className="lg:col-span-2"
      title="Busiest hours"
      sub={peak ? `Most activity on ${WEEKDAYS[peak.d]}s around ${hourLabel(peak.h)} (your time), last 30 days` : "Activity by day and hour, last 30 days"}
    >
      <div ref={ref} className="-mx-1 overflow-x-auto px-1 pb-1">
        <div className="min-w-[560px]">
          <div className="grid grid-cols-[36px_repeat(24,minmax(0,1fr))] gap-[3px]" onPointerLeave={() => setHover(null)}>
            {grid.map((row, d) => [
              <span key={`l${d}`} className="self-center text-[11px] text-faint">{WEEKDAYS[d]}</span>,
              ...row.map((v, h) => (
                <span
                  key={`${d}-${h}`}
                  className={clsx("hm-cell aspect-square rounded-[4px] transition-[outline-color] outline-2 outline-offset-1 outline-transparent", hover?.d === d && hover?.h === h && "outline-ink")}
                  style={{ background: SHADE[level(v)] }}
                  onPointerEnter={() => setHover({ d, h, v })}
                />
              )),
            ])}
            <span />
            {Array.from({ length: 24 }, (_, h) => <span key={h} className="pt-1 text-center text-[10px] text-faint">{h % 6 === 0 ? hourLabel(h) : ""}</span>)}
          </div>
          <div className="mt-4 flex items-center justify-between text-xs text-muted">
            <p className="h-4">{hover ? <><b className="text-ink">{hover.v} {hover.v === 1 ? "event" : "events"}</b> on {WEEKDAYS[hover.d]}s, {hourLabel(hover.h)} to {hourLabel((hover.h + 1) % 24)}</> : "Hover a square for details"}</p>
            <span className="flex items-center gap-1.5">Less {SHADE.map((c) => <span key={c} className="size-3 rounded-[3px] ring-1 ring-line" style={{ background: c }} />)} More</span>
          </div>
        </div>
      </div>
    </Panel>
  );
}

function TypeMix({ byType, total }) {
  const rows = Object.keys(QR_TYPES).map((t) => [t, byType[t] || 0]).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, rows[0][1]);
  return (
    <Panel title="Codes by type" sub={`All ${total} live codes`}>
      <ul className="space-y-3">
        {rows.map(([t, n], i) => {
          const Icon = QR_TYPES[t].icon;
          return (
            <li key={t} className="grid grid-cols-[92px_1fr_44px] items-center gap-3 text-sm">
              <span className="flex items-center gap-2 font-medium"><Icon className="size-4 text-muted" />{typeLabel(t)}</span>
              <span className="h-2 overflow-hidden rounded-full bg-surface-2">
                <motion.span className="block h-full origin-left rounded-full bg-ink" style={{ width: `${(n / max) * 100}%` }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.8, delay: 0.3 + i * 0.05, ease: EASE }} />
              </span>
              <span className="text-right tabular-nums text-muted">{n}</span>
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}

function TopUsers({ users, totalCodes }) {
  return (
    <Panel title="Most active makers" sub="By codes in their library" action={<Link to="/admin/users" className="flex items-center gap-1 text-sm text-muted hover:text-ink">Users <ArrowUpRight className="size-3.5" /></Link>}>
      {users.length === 0 ? <Empty icon={Users} title="No codes yet" /> : (
        <ol className="space-y-1">
          {users.map((u, i) => (
            <li key={u.id}>
              <Link to={`/admin/users?u=${u.id}`} className="group -mx-2 flex items-center gap-3 rounded-xl px-2 py-2 transition-colors hover:bg-surface-2">
                <span className={clsx("w-4 text-center font-display text-sm font-bold", i === 0 ? "text-ink" : "text-faint")}>{i + 1}</span>
                <Avatar email={u.email} className="size-9 text-sm" />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{u.email}</span>
                  <span className="block text-xs text-muted">{Math.round((u.codes / Math.max(1, totalCodes)) * 100)}% of all codes</span>
                </span>
                <span className="font-display text-lg font-bold tabular-nums">{u.codes}</span>
              </Link>
            </li>
          ))}
        </ol>
      )}
    </Panel>
  );
}

function Health({ t }) {
  const rows = [
    ["Signed in this week", t.activeUsers7d, t.users],
    ["New this week", t.newUsers7d, t.users],
    ["Admins", t.admins, t.users],
    ["Suspended", t.suspended, t.users],
  ];
  return (
    <Panel title="Accounts" sub={`${t.users} in total`}>
      <dl className="grid grid-cols-2 gap-3">
        {rows.map(([label, n, of]) => (
          <div key={label} className="rounded-2xl bg-surface-2 p-4">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="mt-1 flex items-baseline gap-1.5"><span className="display text-3xl tabular-nums">{n}</span><span className="text-xs text-faint">of {of}</span></dd>
          </div>
        ))}
      </dl>
    </Panel>
  );
}

export default function Overview() {
  const { data, error, reload } = useAdmin(`/admin/overview?tz=${TZ}`);
  const [spinning, setSpinning] = useState(false);
  const scope = useRef(null);

  // The page's one orchestrated moment: cards rise in, in reading order.
  useGSAP(() => {
    if (!data || reduceMotion()) return;
    gsap.from(".admin-in", { y: 18, opacity: 0, duration: 0.7, ease: "power3.out", stagger: 0.06, clearProps: "transform,opacity" });
  }, { scope, dependencies: [!!data] });

  const refresh = async () => { setSpinning(true); await reload(); setSpinning(false); };

  if (error && !data) return <Empty title="Couldn't load the overview">{error.message}</Empty>;
  const t = data?.totals;
  const spark = (k) => data.days.slice(-14).map((d) => d[k]);

  return (
    <div ref={scope} className="space-y-4">
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-5xl sm:text-6xl">Overview.</h1>
          <p className="mt-2 text-muted">Everything happening on QRCloud, across every account.</p>
        </div>
        <button onClick={refresh} className="flex h-10 items-center gap-2 rounded-full border border-line bg-surface px-4 text-sm font-medium hover:border-ink">
          <RefreshCw className={clsx("size-4", spinning && "animate-spin")} /> Refresh
        </button>
      </div>

      {!data ? (
        <>
          <div className="grid grid-cols-2 gap-4 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-52" />)}</div>
          <div className="grid gap-4 lg:grid-cols-3"><Skeleton className="h-80 lg:col-span-2" /><Skeleton className="h-80" /></div>
        </>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <StatCard accent icon={Users} label="Accounts" value={t.users} spark={spark("signups")} foot={`${t.newUsers7d} new in the last 7 days`} />
            <StatCard icon={QrCode} label="Live codes" value={t.codes} spark={spark("codes")} foot={`${t.codes7d} made in the last 7 days`} />
            <StatCard icon={HardDrive} label="Image storage" value={t.bytes} format={(n) => fmtBytes(Math.round(n))} foot={`Across ${t.codes} private files`} />
            <StatCard icon={Activity} label="Activity, 24 h" value={t.events24h} spark={spark("events")} foot="Sign-ins, codes, admin actions" />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <TrendChart days={data.days} />
            <LiveFeed />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Heatmap grid={data.heatmap} />
            <TypeMix byType={data.byType} total={t.codes} />
          </div>
          <div className="grid gap-4 lg:grid-cols-2">
            <TopUsers users={data.topUsers} totalCodes={t.codes} />
            <Health t={t} />
          </div>
        </>
      )}
    </div>
  );
}
