import clsx from "clsx";
import { AlertTriangle, CheckCircle2 } from "lucide-react";
import { motion, useInView } from "motion/react";
import QRCode from "qrcode";
import { useEffect, useMemo, useRef, useState } from "react";
import QRMatrix from "../components/QRMatrix";
import { Segmented } from "../components/ui";

const SAMPLE = "https://qrcloud-six.vercel.app";

function Widget({ title, note, className, children }) {
  return (
    <article className={clsx("flex flex-col rounded-[28px] border border-line bg-surface p-6", className)}>
      <h3 className="text-lg font-semibold">{title}</h3>
      <p className="mt-1 text-sm text-muted">{note}</p>
      <div className="mt-6 flex flex-1 flex-col">{children}</div>
    </article>
  );
}

/* Damage tolerance: a sticker covers as much as each level can recover from. */
const EC = { L: 7, M: 15, Q: 25, H: 30 };
function DamageWidget() {
  const [ec, setEc] = useState("H");
  const side = Math.sqrt(EC[ec] / 100) * 100; // sticker area = that share of the code
  return (
    <Widget className="lg:col-span-3 lg:row-span-2" title="Damage tolerance" note="Extra data lets a code scan even when part of it is scratched, dirty or covered. Higher levels make the pattern denser.">
      <Segmented size="sm" layoutId="spec-ec" value={ec} onChange={setEc} options={[["L", "Low"], ["M", "Medium"], ["Q", "High"], ["H", "Highest"]]} className="self-start" />
      <div className="relative mx-auto mt-8 w-full max-w-[340px]">
        <div className="rounded-[26px] bg-white p-5 ring-1 ring-black/5">
          <QRMatrix value={SAMPLE} ec={ec} fg="#000" border={0} animate="pulse" className="w-full" title={`QR code at ${EC[ec]}% error correction`} />
        </div>
        <motion.div
          className="absolute top-1/2 left-1/2 grid place-items-center rounded-2xl bg-signal text-center font-display font-bold text-black shadow-lg ring-1 ring-black/10"
          animate={{ width: `${side * 0.86}%`, height: `${side * 0.86}%`, rotate: -8, x: "-50%", y: "-50%" }}
          transition={{ type: "spring", bounce: 0.3, duration: 0.6 }}
        >
          <span className="px-2 text-sm leading-tight sm:text-base">{EC[ec]}% covered</span>
        </motion.div>
      </div>
      <p className="mt-6 text-center text-sm text-muted">
        At <b className="text-ink">{EC[ec]}%</b>, the code still scans with a sticker this size on it.
      </p>
    </Widget>
  );
}

/* Size: pixel width and what it prints at. */
function SizeWidget() {
  const [size, setSize] = useState(512);
  const pct = ((size - 128) / (1024 - 128)) * 100;
  const cm = ((size / 300) * 2.54).toFixed(1);
  return (
    <Widget className="lg:col-span-3" title="Size" note="From 128 to 1024 pixels wide. Bigger is better for print.">
      <div className="flex items-end gap-6">
        <div className="grid size-28 shrink-0 place-items-center rounded-2xl border border-dashed border-line-strong p-1">
          <motion.div animate={{ scale: 0.2 + (pct / 100) * 0.8 }} transition={{ type: "spring", bounce: 0, duration: 0.3 }} className="aspect-square w-full rounded-md bg-white p-[4%] ring-1 ring-black/5">
            <QRMatrix value={SAMPLE} fg="#000" border={0} className="size-full" title="" />
          </motion.div>
        </div>
        <div className="flex-1">
          <p className="display text-5xl tabular-nums">{size}<span className="ml-1 text-2xl text-faint">px</span></p>
          <p className="mt-1 text-sm text-muted">Prints about {cm} cm wide at 300 dpi</p>
        </div>
      </div>
      <input type="range" className="range mt-6" min={128} max={1024} step={32} value={size} style={{ "--pct": `${pct}%` }} onChange={(e) => setSize(Number(e.target.value))} aria-label="Size in pixels" />
    </Widget>
  );
}

/* Colours: live contrast check, same rule as the app. */
const PAIRS = [
  { name: "Classic", fg: "#000000", bg: "#FFFFFF" },
  { name: "Signal", fg: "#000000", bg: "#FFD23F" },
  { name: "Soft grey", fg: "#8A8A8A", bg: "#D9D9D6" },
  { name: "Inverted", fg: "#FFFFFF", bg: "#000000" },
];
function lum(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function ColourWidget() {
  const [i, setI] = useState(1);
  const p = PAIRS[i];
  const [a, b] = [lum(p.fg), lum(p.bg)];
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const verdict = ratio < 3 ? "Too faint to scan reliably" : a > b ? "Some camera apps can't read light-on-dark" : "Scans well";
  const ok = verdict === "Scans well";
  return (
    <Widget className="lg:col-span-3" title="Colours" note="Any two colours you like. QRCloud checks the contrast before you save.">
      <div className="flex items-center gap-5">
        <motion.div animate={{ backgroundColor: p.bg }} className="size-28 shrink-0 rounded-2xl p-3 ring-1 ring-black/10">
          <QRMatrix value={SAMPLE} fg={p.fg} border={0} className="size-full" title="" />
        </motion.div>
        <div className="min-w-0 flex-1">
          <p className="display text-5xl tabular-nums">{ratio.toFixed(1)}<span className="ml-1 text-2xl text-faint">:1</span></p>
          <p className={clsx("mt-2 flex items-start gap-1.5 text-sm font-medium", ok ? "text-ok" : "text-danger")}>
            {ok ? <CheckCircle2 className="mt-0.5 size-4 shrink-0" /> : <AlertTriangle className="mt-0.5 size-4 shrink-0" />} {verdict}
          </p>
        </div>
      </div>
      <div className="mt-6 flex flex-wrap gap-2">
        {PAIRS.map((pair, idx) => (
          <button key={pair.name} onClick={() => setI(idx)} aria-pressed={idx === i} className={clsx("flex items-center gap-2 rounded-full border py-1 pr-3 pl-1 text-sm font-medium transition-colors", idx === i ? "border-ink" : "border-line hover:border-line-strong")}>
            <span className="grid size-6 place-items-center rounded-full ring-1 ring-black/10" style={{ background: pair.bg }}><span className="size-2.5 rounded-[2px]" style={{ background: pair.fg }} /></span>
            {pair.name}
          </button>
        ))}
      </div>
    </Widget>
  );
}

/* Formats: a real low-res PNG blown up next to the SVG. */
function FormatWidget() {
  const [png, setPng] = useState("");
  useEffect(() => { QRCode.toDataURL(SAMPLE, { width: 64, margin: 0 }).then(setPng); }, []);
  const lens = "relative size-full overflow-hidden rounded-full bg-white ring-1 ring-black/10";
  return (
    <Widget className="lg:col-span-2" title="PNG or SVG" note="PNG works everywhere. SVG stays sharp at any size, for posters and print.">
      <div className="mt-auto grid grid-cols-2 gap-4">
        {[["PNG", "Enlarged: soft edges"], ["SVG", "Enlarged: still sharp"]].map(([fmt, cap]) => (
          <figure key={fmt} className="text-center">
            <div className="mx-auto aspect-square w-full max-w-[130px]">
              <div className={lens}>
                <div className="absolute top-0 left-0 w-[340%]">
                  {fmt === "PNG"
                    ? png && <img src={png} alt="" className="w-full" style={{ imageRendering: "auto" }} />
                    : <QRMatrix value={SAMPLE} fg="#000" border={0} rounded={false} className="w-full" title="" />}
                </div>
              </div>
            </div>
            <figcaption className="mt-3 text-sm"><b>{fmt}</b><span className="block text-xs text-muted">{cap}</span></figcaption>
          </figure>
        ))}
      </div>
    </Widget>
  );
}

/* Library: 200 codes, kept 90 days. */
function LibraryWidget() {
  const ref = useRef(null);
  const inView = useInView(ref, { once: true, margin: "-80px" });
  return (
    <Widget className="lg:col-span-2" title="Your library" note="Up to 200 codes per account. Each one is kept for 90 days, then cleaned up for you.">
      <div ref={ref} className="mt-auto">
        <div className="relative h-2 rounded-full bg-surface-2">
          <motion.div className="absolute inset-0 origin-left rounded-full bg-ink" initial={{ scaleX: 0 }} animate={{ scaleX: inView ? 1 : 0 }} transition={{ duration: 1.4, ease: [0.22, 1, 0.36, 1] }} />
          {[0, 50, 100].map((x) => <span key={x} className="absolute top-1/2 size-4 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink bg-signal" style={{ left: `${x}%` }} />)}
        </div>
        <div className="mt-4 grid grid-cols-3 text-sm">
          <p><b className="block">Day 0</b><span className="text-muted">Saved</span></p>
          <p className="text-center"><b className="block">Any time</b><span className="text-muted">Download, share</span></p>
          <p className="text-right"><b className="block">Day 90</b><span className="text-muted">Removed</span></p>
        </div>
      </div>
    </Widget>
  );
}

/* Share links: pick a duration, see when it stops working. */
const DURATIONS = [["5", "5 min"], ["60", "1 hour"], ["1440", "1 day"], ["10080", "7 days"]];
function ShareWidget() {
  const [m, setM] = useState("60");
  const until = useMemo(() => {
    const d = new Date(Date.now() + Number(m) * 60_000);
    return d.toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit" });
  }, [m]);
  return (
    <Widget className="lg:col-span-2" title="Share links" note="Anyone with the link can open the image, until it runs out.">
      <div className="mt-auto">
        <Segmented size="sm" layoutId="spec-share" value={m} onChange={setM} options={DURATIONS} />
        <p className="mt-5 text-sm text-muted">If you shared it now, it would stop working on</p>
        <p className="display mt-1 text-3xl">{until}</p>
      </div>
    </Widget>
  );
}

export default function Specs() {
  return (
    <section className="mx-auto max-w-[1240px] px-5 py-28">
      <div className="mb-12 grid gap-6 lg:grid-cols-2 lg:items-end">
        <h2 className="display text-[clamp(2.4rem,5vw,4.2rem)]">The details.</h2>
        <p className="max-w-md text-lg text-muted lg:justify-self-end">Everything you can set when you make a code, and how long it stays. Try the controls.</p>
      </div>
      <div className="grid gap-4 lg:grid-cols-6">
        <DamageWidget />
        <SizeWidget />
        <ColourWidget />
        <FormatWidget />
        <LibraryWidget />
        <ShareWidget />
      </div>
    </section>
  );
}
