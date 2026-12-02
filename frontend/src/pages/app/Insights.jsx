import { animate, motion, useInView } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import QRMatrix from "../../components/QRMatrix";
import { useToast } from "../../components/Toast";
import { Button } from "../../components/ui";
import { api } from "../../lib/api";
import { QR_TYPES, typeLabel } from "../../lib/types";

const LIMIT = 200; // MAX_ITEMS_PER_USER on the server

function CountUp({ value, format = (n) => Math.round(n).toLocaleString() }) {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true });
  useEffect(() => {
    if (!inView) return;
    const controls = animate(0, value, { duration: 1.1, ease: [0.22, 1, 0.36, 1], onUpdate: (v) => { if (ref.current) ref.current.textContent = format(v); } });
    return () => controls.stop();
  }, [inView, value, format]);
  return <span ref={ref} className="tabular-nums">{format(0)}</span>;
}

const kb = (n) => `${(n / 1024).toFixed(1)} KB`;

export default function Insights() {
  const toast = useToast();
  const [stats, setStats] = useState(null);
  useEffect(() => { api("GET", "/stats").then(setStats).catch((e) => toast(e.message, "error")); }, [toast]);

  if (!stats) {
    return (
      <div>
        <h1 className="display text-5xl sm:text-6xl">Insights</h1>
        <div className="mt-8 grid gap-4 md:grid-cols-3">{[0, 1, 2].map((i) => <div key={i} className="h-40 animate-pulse rounded-[26px] bg-surface-2" />)}</div>
      </div>
    );
  }

  const entries = Object.entries(stats.byType).sort((a, b) => b[1] - a[1]);
  const top = entries[0]?.[1] > 0 && entries[0][1] > (entries[1]?.[1] ?? 0) ? entries[0][0] : null;
  const max = Math.max(1, ...entries.map(([, n]) => n));
  const used = Math.min(1, stats.total / LIMIT);
  const R = 52, C = 2 * Math.PI * R;

  return (
    <div>
      <div className="mb-8">
        <h1 className="display text-5xl sm:text-6xl">Insights</h1>
        <p className="mt-2 text-muted">What you've made and how much space it takes.</p>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <div className="relative overflow-hidden rounded-[26px] bg-signal p-6 text-black md:row-span-2 md:p-8">
          <QRMatrix value="QRCloud insights" fg="#000" border={0} className="pointer-events-none absolute -right-10 -bottom-10 w-56 rotate-12 opacity-10" title="" />
          <p className="font-medium">Codes in your library</p>
          <p className="display mt-4 text-[6.5rem] leading-none sm:text-[8rem]"><CountUp value={stats.total} /></p>
          <p className="mt-4 text-black/70">{stats.total === 0 ? "Make one in the studio to get started." : top ? `You make ${typeLabel(top).toLowerCase()} codes most often.` : "A mix of types so far."}</p>
          {stats.total === 0 && <Link to="/app"><Button className="mt-6 border-0 bg-black text-white hover:bg-black/85">Open studio</Button></Link>}
        </div>

        <div className="rounded-[26px] border border-line bg-surface p-6">
          <p className="text-sm text-muted">Cloud storage used</p>
          <p className="display mt-3 text-5xl"><CountUp value={stats.bytes} format={kb} /></p>
          <p className="mt-2 text-sm text-faint">Across {stats.total} {stats.total === 1 ? "image" : "images"}, stored privately</p>
        </div>

        <div className="flex items-center gap-6 rounded-[26px] border border-line bg-surface p-6">
          <svg viewBox="0 0 120 120" className="size-28 shrink-0 -rotate-90" aria-hidden>
            <circle cx="60" cy="60" r={R} fill="none" stroke="var(--line)" strokeWidth="12" />
            <motion.circle cx="60" cy="60" r={R} fill="none" stroke="var(--text)" strokeWidth="12" strokeLinecap="round" strokeDasharray={C} initial={{ strokeDashoffset: C }} animate={{ strokeDashoffset: C * (1 - used) }} transition={{ duration: 1.1, ease: [0.22, 1, 0.36, 1] }} />
          </svg>
          <div>
            <p className="text-sm text-muted">Library space</p>
            <p className="display mt-1 text-4xl">{stats.total}<span className="text-faint">/{LIMIT}</span></p>
            <p className="mt-1 text-sm text-faint">{LIMIT - stats.total} codes left</p>
          </div>
        </div>

        <div className="rounded-[26px] border border-line bg-surface p-6 md:col-span-2">
          <p className="mb-5 font-semibold">By type</p>
          <ul className="space-y-3">
            {entries.map(([type, n], i) => {
              const Icon = QR_TYPES[type]?.icon;
              return (
                <li key={type} className="grid grid-cols-[110px_1fr_40px] items-center gap-4 text-sm">
                  <span className="flex items-center gap-2 font-medium">{Icon && <Icon className="size-4 text-muted" />}{typeLabel(type)}</span>
                  <span className="h-3 overflow-hidden rounded-full bg-surface-2">
                    <motion.span className={`block h-full rounded-full ${type === top ? "bg-signal" : "bg-ink"}`} initial={{ width: 0 }} animate={{ width: `${(n / max) * 100}%` }} transition={{ duration: 0.8, delay: 0.1 + i * 0.05, ease: [0.22, 1, 0.36, 1] }} />
                  </span>
                  <span className="text-right tabular-nums text-muted">{n}</span>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
    </div>
  );
}
