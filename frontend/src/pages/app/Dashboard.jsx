import clsx from "clsx";
import { ArrowUpRight, Copy, Download, Lightbulb, Plus } from "lucide-react";
import { animate, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import QRMatrix from "../../components/QRMatrix";
import { useToast } from "../../components/Toast";
import { Button } from "../../components/ui";
import { api, fetchAllCodes, startDownload } from "../../lib/api";
import { QR_TYPES, typeLabel } from "../../lib/types";
import { displayName, LIBRARY_LIMIT } from "./AppShell";

const DAY = 86_400_000;
const dayKey = (d) => new Date(d).toLocaleDateString("en-CA"); // YYYY-MM-DD in local time

function greeting() {
  const h = new Date().getHours();
  return h < 5 ? "Working late" : h < 12 ? "Good morning" : h < 17 ? "Good afternoon" : "Good evening";
}

function relTime(iso) {
  const s = (Date.now() - new Date(iso).getTime()) / 1000;
  if (s < 60) return "just now";
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  const d = Math.floor(s / 86400);
  return d === 1 ? "yesterday" : `${d} days ago`;
}

function CountUp({ value, format = (n) => Math.round(n).toLocaleString() }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = animate(0, value, { duration: 1, ease: [0.22, 1, 0.36, 1], onUpdate: (v) => ref.current && (ref.current.textContent = format(v)) });
    return () => c.stop();
  }, [value, format]);
  return <span ref={ref} className="tabular-nums">{format(0)}</span>;
}

function Card({ className, accent = false, children }) {
  return (
    <section className={clsx("rounded-[26px] p-5 sm:p-6", accent ? "bg-signal text-black" : "border border-line bg-surface", className)}>
      {children}
    </section>
  );
}

function Kpi({ label, value, format, foot, accent }) {
  return (
    <Card accent={accent}>
      <p className={clsx("text-sm font-medium", accent ? "text-black/70" : "text-muted")}>{label}</p>
      <p className="display mt-3 text-4xl sm:text-5xl">{typeof value === "number" ? <CountUp value={value} format={format} /> : value}</p>
      <div className={clsx("mt-2 text-sm", accent ? "text-black/70" : "text-faint")}>{foot}</div>
    </Card>
  );
}

/* Single-series bar chart, one hue, hover tooltip per bar. */
function ActivityChart({ days }) {
  const [hover, setHover] = useState(null);
  const max = Math.max(1, ...days.map((d) => d.count));
  const total = days.reduce((s, d) => s + d.count, 0);
  return (
    <Card className="lg:col-span-2">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="font-semibold">Codes made, last 14 days</h2>
          <p className="text-sm text-muted">{total} in total</p>
        </div>
        <Link to="/app/library" className="flex items-center gap-1 text-sm text-muted hover:text-ink">Library <ArrowUpRight className="size-3.5" /></Link>
      </div>
      <div className="relative mt-6">
        {/* recessive gridlines */}
        <div className="pointer-events-none absolute inset-x-0 top-0 bottom-6 flex flex-col justify-between">
          {[0, 1, 2].map((i) => <span key={i} className="border-t border-dashed border-line" />)}
        </div>
        <div className="relative flex h-48 items-end gap-[2px] sm:gap-1.5" onPointerLeave={() => setHover(null)}>
          {days.map((d, i) => (
            <div key={d.key} className="group relative flex h-full flex-1 flex-col justify-end pb-6" onPointerEnter={() => setHover(i)}>
              <motion.div
                className={clsx("mx-auto w-full max-w-[28px] origin-bottom rounded-t-[4px] transition-colors", d.count ? (hover === i ? "bg-signal" : "bg-ink") : "bg-line")}
                style={{ height: d.count ? `${(d.count / max) * 100}%` : 3 }}
                initial={{ scaleY: 0 }}
                animate={{ scaleY: 1 }}
                transition={{ duration: 0.6, delay: i * 0.02, ease: [0.22, 1, 0.36, 1] }}
              />
              <span className={clsx("absolute bottom-0 left-1/2 -translate-x-1/2 text-[10px] whitespace-nowrap", i % 2 || i === days.length - 1 ? "text-faint" : "invisible sm:visible sm:text-faint")}>
                {i === days.length - 1 ? "Today" : d.short}
              </span>
              {hover === i && (
                <div role="tooltip" className="absolute bottom-[calc(100%-1rem)] left-1/2 z-10 -translate-x-1/2 rounded-xl bg-ink px-3 py-2 text-xs whitespace-nowrap text-bg shadow-lg">
                  <b className="block">{d.count} {d.count === 1 ? "code" : "codes"}</b>
                  <span className="opacity-70">{d.long}</span>
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </Card>
  );
}

/* Magnitude by type: one hue, sorted, numbers always visible. */
function TypeMix({ counts, total }) {
  const rows = Object.keys(QR_TYPES).map((t) => [t, counts[t] || 0]).sort((a, b) => b[1] - a[1]);
  const max = Math.max(1, rows[0][1]);
  return (
    <Card>
      <h2 className="font-semibold">By type</h2>
      <p className="text-sm text-muted">Share of your {total} codes</p>
      <ul className="mt-5 space-y-3.5">
        {rows.map(([t, n], i) => {
          const Icon = QR_TYPES[t].icon;
          return (
            <li key={t} className="text-sm">
              <div className="mb-1.5 flex items-center justify-between">
                <span className="flex items-center gap-2 font-medium"><Icon className="size-4 text-muted" /> {typeLabel(t)}</span>
                <span className="tabular-nums text-muted">{n}{total ? <span className="ml-1.5 text-faint">{Math.round((n / total) * 100)}%</span> : null}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-surface-2">
                <motion.div className="h-full origin-left rounded-full bg-ink" style={{ width: `${(n / max) * 100}%` }} initial={{ scaleX: 0 }} animate={{ scaleX: 1 }} transition={{ duration: 0.6, delay: 0.1 + i * 0.03, ease: [0.22, 1, 0.36, 1] }} />
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function Recent({ items }) {
  const toast = useToast();
  const share = async (item) => {
    try {
      const { shareUrl } = await api("POST", `/qr/${item.qrId}/share`, { minutes: 60 });
      await navigator.clipboard.writeText(shareUrl).catch(() => window.prompt("Copy this link:", shareUrl));
      toast("Share link copied. It works for 1 hour.");
    } catch (e) { toast(e.message, "error"); }
  };
  const download = async (item) => {
    try { startDownload((await api("GET", `/qr/${item.qrId}?download=1`)).url); } catch (e) { toast(e.message, "error"); }
  };
  return (
    <Card className="lg:col-span-2">
      <div className="flex items-center justify-between">
        <h2 className="font-semibold">Recent codes</h2>
        <Link to="/app/library" className="flex items-center gap-1 text-sm text-muted hover:text-ink">See all <ArrowUpRight className="size-3.5" /></Link>
      </div>
      <ul className="mt-4 divide-y divide-line">
        {items.slice(0, 5).map((item) => {
          const Icon = QR_TYPES[item.type]?.icon;
          return (
            <li key={item.qrId} className="flex items-center gap-4 py-3">
              <img src={item.thumbUrl} alt="" className="size-12 shrink-0 rounded-xl bg-white object-contain p-1 ring-1 ring-line" />
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{item.title || item.payloadPreview}</p>
                <p className="flex items-center gap-1.5 text-xs text-muted">{Icon && <Icon className="size-3.5" />}{typeLabel(item.type)}, {relTime(item.createdAt)}</p>
              </div>
              <div className="flex gap-1">
                <button onClick={() => share(item)} className="grid size-9 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink" aria-label="Copy share link" title="Copy share link"><Copy className="size-4" /></button>
                <button onClick={() => download(item)} className="grid size-9 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink" aria-label="Download" title="Download"><Download className="size-4" /></button>
              </div>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

function Onboarding() {
  const steps = [
    ["Pick a type", "Link, Wi-Fi, contact, text, e-mail, SMS or phone."],
    ["Fill it in and style it", "The preview updates as you type. Choose colours and size."],
    ["Save it", "It goes to your private library. Download or share it any time."],
  ];
  return (
    <section className="relative overflow-hidden rounded-[32px] bg-ink p-8 text-bg sm:p-12">
      <QRMatrix value="Welcome to QRCloud" fg="currentColor" border={0} className="pointer-events-none absolute -right-12 -bottom-16 w-72 rotate-12 opacity-10" title="" />
      <h2 className="display max-w-lg text-4xl sm:text-5xl">Your library is empty. Make the first code.</h2>
      <ol className="relative mt-8 grid gap-5 sm:grid-cols-3">
        {steps.map(([t, b], i) => (
          <li key={t} className="flex gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-signal font-display font-bold text-black">{i + 1}</span>
            <span><b className="block">{t}</b><span className="text-sm opacity-70">{b}</span></span>
          </li>
        ))}
      </ol>
      <Link to="/app/studio" className="relative mt-9 inline-block"><Button variant="primary" size="lg" icon={Plus}>Make a code</Button></Link>
    </section>
  );
}

export default function Dashboard() {
  const { session } = useOutletContext();
  const toast = useToast();
  const [items, setItems] = useState(null);
  useEffect(() => { fetchAllCodes().then(setItems).catch((e) => { setItems([]); toast(e.message, "error"); }); }, [toast]);

  const data = useMemo(() => {
    if (!items) return null;
    const now = Date.now();
    const byDay = {};
    const counts = {};
    let thisWeek = 0, lastWeek = 0, bytes = 0;
    for (const i of items) {
      const t = new Date(i.createdAt).getTime();
      byDay[dayKey(t)] = (byDay[dayKey(t)] || 0) + 1;
      counts[i.type] = (counts[i.type] || 0) + 1;
      bytes += i.sizeBytes;
      if (now - t < 7 * DAY) thisWeek++;
      else if (now - t < 14 * DAY) lastWeek++;
    }
    const days = Array.from({ length: 14 }, (_, k) => {
      const d = new Date(now - (13 - k) * DAY);
      return {
        key: dayKey(d),
        count: byDay[dayKey(d)] || 0,
        short: d.toLocaleDateString(undefined, { day: "numeric", month: "short" }),
        long: d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" }),
      };
    });
    const sorted = Object.entries(counts).sort((a, b) => b[1] - a[1]);
    const top = sorted[0] && (!sorted[1] || sorted[0][1] > sorted[1][1]) ? sorted[0][0] : null;
    return { days, counts, thisWeek, lastWeek, bytes, top };
  }, [items]);

  const name = displayName(session.email);

  return (
    <div className="space-y-6">
      {/* greeting + quick create */}
      <div className="flex flex-wrap items-end justify-between gap-6">
        <div>
          <p className="text-muted">{greeting()},</p>
          <h1 className="display mt-1 text-5xl sm:text-6xl">{name}.</h1>
          <p className="mt-3 text-muted">
            {items === null ? "Loading your library" : items.length === 0 ? "Nothing saved yet. Start with any type below." : `${items.length} ${items.length === 1 ? "code" : "codes"} in your library, ${data.thisWeek} made this week.`}
          </p>
        </div>
        <Link to="/app/studio" className="lg:hidden"><Button variant="primary" icon={Plus}>New code</Button></Link>
      </div>

      <Card className="p-3 sm:p-3">
        <div className="grid grid-cols-4 gap-1.5 sm:grid-cols-7">
          {Object.entries(QR_TYPES).map(([key, t]) => (
            <Link key={key} to={`/app/studio?type=${key}`} className="group flex flex-col items-center gap-2 rounded-2xl px-2 py-3.5 text-center transition-colors hover:bg-surface-2">
              <span className="grid size-11 place-items-center rounded-2xl bg-surface-2 transition-colors group-hover:bg-signal group-hover:text-black"><t.icon className="size-5" /></span>
              <span className="text-xs font-semibold sm:text-sm">{t.label}</span>
            </Link>
          ))}
        </div>
      </Card>

      {items === null ? (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[0, 1, 2, 3].map((i) => <div key={i} className="h-40 animate-pulse rounded-[26px] bg-surface-2" />)}</div>
      ) : items.length === 0 ? (
        <Onboarding />
      ) : (
        <>
          <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
            <Kpi accent label="Codes saved" value={items.length} foot={`${LIBRARY_LIMIT - items.length} spaces left`} />
            <Kpi
              label="Made this week"
              value={data.thisWeek}
              foot={data.lastWeek === 0 ? "None the week before" : `${data.thisWeek >= data.lastWeek ? "Up" : "Down"} from ${data.lastWeek} the week before`}
            />
            <Kpi label="Storage used" value={data.bytes} format={(n) => `${(n / 1024).toFixed(1)}`} foot="KB of images, stored privately" />
            <Kpi label="Made most often" value={data.top ? typeLabel(data.top) : "Mixed"} foot={data.top ? `${data.counts[data.top]} of ${items.length} codes` : "No single type leads yet"} />
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <ActivityChart days={data.days} />
            <TypeMix counts={data.counts} total={items.length} />
            <Recent items={items} />
            <Card className="flex flex-col">
              <Lightbulb className="size-5 text-muted" />
              <h2 className="mt-3 font-semibold">Printing a code?</h2>
              <p className="mt-1 text-sm text-muted">Choose SVG so it stays sharp at any size, and the highest damage tolerance so it still scans if it gets scuffed.</p>
              <Link to="/app/studio" className="mt-auto pt-5 text-sm font-semibold underline-offset-4 hover:underline">Open the studio</Link>
            </Card>
          </div>
        </>
      )}
    </div>
  );
}
