import clsx from "clsx";
import { AlertTriangle, Check, ChevronDown, Copy, Download, Link2, Minus, Plus, RotateCcw } from "lucide-react";
import { AnimatePresence, motion, useMotionValue, useSpring, useTransform } from "motion/react";
import { useDeferredValue, useMemo, useState } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import QRMatrix from "../../components/QRMatrix";
import { useToast } from "../../components/Toast";
import { Button, Checkbox, Field, Segmented } from "../../components/ui";
import { api, startDownload } from "../../lib/api";
import { buildPayload, contrastWarnings } from "../../lib/payloads";
import { QR_TYPES } from "../../lib/types";

const PRESETS = [
  { name: "Classic", fg: "#000000", bg: "#FFFFFF" },
  { name: "Signal", fg: "#000000", bg: "#FFD23F" },
  { name: "Cream", fg: "#1A1A1A", bg: "#FBF7EC" },
  { name: "Concrete", fg: "#000000", bg: "#D9D9D6" },
  { name: "Graphite", fg: "#2B2B2B", bg: "#FFFFFF" },
];
const DEFAULT_OPTIONS = { size: 512, ec: "M", fg: "#000000", bg: "#FFFFFF", format: "png", border: 4 };
const SHARE_TIMES = [["15", "15 min"], ["60", "1 hour"], ["1440", "1 day"], ["10080", "7 days"]];

function Panel({ title, children, aside }) {
  return (
    <section className="rounded-[26px] border border-line bg-surface p-5 sm:p-6">
      <div className="mb-5 flex items-center justify-between gap-4">
        <h2 className="text-base font-semibold">{title}</h2>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Preview card that tilts slightly toward the pointer (Aceternity-style 3D card). */
function TiltCard({ children }) {
  const x = useMotionValue(0), y = useMotionValue(0);
  const rx = useSpring(useTransform(y, [-0.5, 0.5], [7, -7]), { stiffness: 200, damping: 20 });
  const ry = useSpring(useTransform(x, [-0.5, 0.5], [-7, 7]), { stiffness: 200, damping: 20 });
  return (
    <motion.div
      style={{ rotateX: rx, rotateY: ry, transformPerspective: 900 }}
      onPointerMove={(e) => {
        if (e.pointerType !== "mouse") return;
        const r = e.currentTarget.getBoundingClientRect();
        x.set((e.clientX - r.left) / r.width - 0.5);
        y.set((e.clientY - r.top) / r.height - 0.5);
      }}
      onPointerLeave={() => { x.set(0); y.set(0); }}
    >
      {children}
    </motion.div>
  );
}

export default function Studio() {
  const toast = useToast();
  const { refreshStats } = useOutletContext();
  const [params] = useSearchParams();
  const [type, setType] = useState(() => (QR_TYPES[params.get("type")] ? params.get("type") : "url"));
  const [values, setValues] = useState(() => Object.fromEntries(Object.keys(QR_TYPES).map((t) => [t, t === "wifi" ? { security: "WPA" } : {}])));
  const [title, setTitle] = useState("");
  const [opt, setOpt] = useState(DEFAULT_OPTIONS);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(null);
  const [shareMinutes, setShareMinutes] = useState("60");
  const [sharing, setSharing] = useState(false);
  const [showPayload, setShowPayload] = useState(false);

  const def = QR_TYPES[type];
  const data = values[type];
  const setField = (name, v) => { setValues((all) => ({ ...all, [type]: { ...all[type], [name]: v } })); setSaved(null); };
  const setOption = (k, v) => { setOpt((o) => ({ ...o, [k]: v })); setSaved(null); };

  const missing = def.fields.filter((f) => f.required && !String(data[f.name] ?? "").trim()).map((f) => f.label);
  if (type === "vcard" && !data.first_name?.trim() && !data.last_name?.trim()) missing.push("a name");
  const hasContent = missing.length === 0;

  // Payload for the live preview; falls back to the type's sample while the form is empty.
  const clean = useMemo(() => Object.fromEntries(Object.entries(data).map(([k, v]) => [k, typeof v === "string" ? v.trim() : v]).filter(([, v]) => v !== "" && v !== undefined)), [data]);
  const payload = buildPayload(type, hasContent ? clean : def.sample);
  const deferredPayload = useDeferredValue(payload);
  const warnings = contrastWarnings(opt.fg, opt.bg);

  const save = async () => {
    setSaving(true);
    try {
      const result = await api("POST", "/qr", { type, title: title.trim(), data: clean, options: opt });
      setSaved(result);
      refreshStats();
      toast("Saved to your library");
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setSaving(false);
    }
  };

  const share = async () => {
    setSharing(true);
    try {
      const { shareUrl } = await api("POST", `/qr/${saved.qrId}/share`, { minutes: Number(shareMinutes) });
      await navigator.clipboard.writeText(shareUrl).catch(() => window.prompt("Copy this link:", shareUrl));
      toast(`Share link copied. It works for ${SHARE_TIMES.find(([m]) => m === shareMinutes)[1]}.`);
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setSharing(false);
    }
  };

  const download = async () => {
    try { startDownload((await api("GET", `/qr/${saved.qrId}?download=1`)).url); }
    catch (e) { toast(e.message, "error"); }
  };

  const reset = () => { setValues((all) => ({ ...all, [type]: type === "wifi" ? { security: "WPA" } : {} })); setTitle(""); setSaved(null); };
  const pct = ((opt.size - 128) / (1024 - 128)) * 100;

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-5xl sm:text-6xl">Studio</h1>
          <p className="mt-2 text-muted">Fill in the content, adjust the look, then save it to your library.</p>
        </div>
      </div>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_420px]">
        <div className="space-y-5">
          <Panel title="What should the code do?">
            <div className="grid grid-cols-4 gap-2 xl:grid-cols-7">
              {Object.entries(QR_TYPES).map(([key, t]) => {
                const active = key === type;
                return (
                  <button
                    key={key}
                    type="button"
                    onClick={() => { setType(key); setSaved(null); }}
                    aria-pressed={active}
                    className={clsx(
                      "flex flex-col items-center gap-1.5 rounded-2xl border px-1 py-3 text-xs font-semibold transition-colors sm:items-start sm:gap-2.5 sm:p-3.5 sm:text-left sm:text-sm",
                      active ? "border-ink bg-ink text-bg" : "border-line bg-surface-2 text-ink hover:border-line-strong",
                    )}
                  >
                    <t.icon className={clsx("size-5", active && "text-signal")} />
                    {t.label}
                  </button>
                );
              })}
            </div>

            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={type}
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -6 }}
                transition={{ duration: 0.18 }}
                className="mt-6 grid gap-4 sm:grid-cols-2"
              >
                <p className="text-sm text-muted sm:col-span-2">{def.blurb}.</p>
                {def.fields.map((f) =>
                  f.type === "checkbox" ? (
                    <div key={f.name} className="sm:col-span-2"><Checkbox label={f.label} checked={Boolean(data[f.name])} onChange={(v) => setField(f.name, v)} /></div>
                  ) : (
                    <Field
                      key={f.name}
                      className={f.half ? "" : "sm:col-span-2"}
                      label={f.required ? f.label : <>{f.label} <span className="font-normal text-faint">(optional)</span></>}
                      type={f.type || "text"}
                      multiline={f.multiline}
                      options={f.options}
                      placeholder={f.placeholder}
                      value={data[f.name] ?? ""}
                      onChange={(e) => setField(f.name, e.target.value)}
                    />
                  ),
                )}
                <Field
                  className="sm:col-span-2"
                  label={<>Title <span className="font-normal text-faint">(optional, shown in your library)</span></>}
                  maxLength={60}
                  value={title}
                  onChange={(e) => { setTitle(e.target.value); setSaved(null); }}
                  placeholder={`e.g. ${def.label === "Wi-Fi" ? "Office Wi-Fi" : `My ${def.label.toLowerCase()} code`}`}
                />
              </motion.div>
            </AnimatePresence>
          </Panel>

          <Panel title="Look" aside={<button onClick={() => { setOpt(DEFAULT_OPTIONS); setSaved(null); }} className="flex items-center gap-1.5 text-sm text-muted hover:text-ink"><RotateCcw className="size-3.5" /> Reset</button>}>
            <div className="space-y-7">
              <div>
                <p className="mb-3 text-sm font-medium">Colours</p>
                <div className="flex flex-wrap items-center gap-2.5">
                  {PRESETS.map((p) => {
                    const active = p.fg === opt.fg && p.bg === opt.bg;
                    return (
                      <button
                        key={p.name}
                        type="button"
                        onClick={() => { setOpt((o) => ({ ...o, fg: p.fg, bg: p.bg })); setSaved(null); }}
                        aria-pressed={active}
                        className={clsx("flex items-center gap-2 rounded-full border py-1.5 pr-3.5 pl-1.5 text-sm font-medium transition-colors", active ? "border-ink" : "border-line hover:border-line-strong")}
                      >
                        <span className="grid size-7 place-items-center rounded-full ring-1 ring-black/10" style={{ background: p.bg }}>
                          <span className="size-3 rounded-[3px]" style={{ background: p.fg }} />
                        </span>
                        {p.name}
                      </button>
                    );
                  })}
                </div>
                <div className="mt-2.5 flex flex-wrap items-center gap-2.5">
                  {[["fg", "Custom code colour"], ["bg", "Custom background"]].map(([k, label]) => (
                    <label key={k} className="flex cursor-pointer items-center gap-2 rounded-full border border-line py-1.5 pr-3.5 pl-1.5 text-sm font-medium hover:border-line-strong">
                      <span className="relative size-7 overflow-hidden rounded-full ring-1 ring-black/10" style={{ background: opt[k] }}>
                        <input type="color" value={opt[k].toLowerCase()} onChange={(e) => setOption(k, e.target.value.toUpperCase())} className="absolute inset-0 cursor-pointer opacity-0" aria-label={`${label} colour`} />
                      </span>
                      {label}
                    </label>
                  ))}
                </div>
              </div>

              <div className="grid gap-7 sm:grid-cols-2">
                <div>
                  <div className="mb-3 flex justify-between text-sm"><span className="font-medium">Size</span><span className="tabular-nums text-muted">{opt.size} px</span></div>
                  <input type="range" className="range" min={128} max={1024} step={32} value={opt.size} style={{ "--pct": `${pct}%` }} onChange={(e) => setOption("size", Number(e.target.value))} aria-label="Size in pixels" />
                </div>
                <div>
                  <p className="mb-2 text-sm font-medium">Quiet border</p>
                  <div className="inline-flex items-center rounded-full border border-line bg-surface-2">
                    <button type="button" className="grid size-9 place-items-center rounded-full hover:bg-surface disabled:opacity-40" disabled={opt.border <= 0} onClick={() => setOption("border", opt.border - 1)} aria-label="Smaller border"><Minus className="size-4" /></button>
                    <span className="w-16 text-center text-sm tabular-nums">{opt.border} {opt.border === 1 ? "block" : "blocks"}</span>
                    <button type="button" className="grid size-9 place-items-center rounded-full hover:bg-surface disabled:opacity-40" disabled={opt.border >= 10} onClick={() => setOption("border", opt.border + 1)} aria-label="Larger border"><Plus className="size-4" /></button>
                  </div>
                </div>
                <div>
                  <p className="mb-2 text-sm font-medium">Damage tolerance</p>
                  <Segmented size="sm" layoutId="ec" value={opt.ec} onChange={(v) => setOption("ec", v)} options={[["L", "7%"], ["M", "15%"], ["Q", "25%"], ["H", "30%"]]} />
                </div>
                <div>
                  <p className="mb-2 text-sm font-medium">File format</p>
                  <Segmented size="sm" layoutId="fmt" value={opt.format} onChange={(v) => setOption("format", v)} options={[["png", "PNG"], ["svg", "SVG"]]} />
                </div>
              </div>
            </div>
          </Panel>
        </div>

        {/* -------------------------------------------------- preview */}
        <aside className="lg:sticky lg:top-24">
          <TiltCard>
            <div className="rounded-[32px] border border-line bg-surface p-5 shadow-lift">
              <div className="mb-4 flex items-center justify-between text-sm">
                <span className="flex items-center gap-2 font-semibold"><def.icon className="size-4" /> {title.trim() || def.label}</span>
                <span className="rounded-full bg-surface-2 px-2.5 py-1 text-xs font-medium text-muted">{hasContent ? "Live preview" : "Example"}</span>
              </div>
              <div className="overflow-hidden rounded-[22px] ring-1 ring-line">
                <QRMatrix value={deferredPayload} ec={opt.ec} fg={opt.fg} bg={opt.bg} border={opt.border} rounded={false} animate="ripple" className="block w-full" title="Preview of your QR code" />
              </div>

              <button onClick={() => setShowPayload(!showPayload)} className="mt-4 flex w-full items-center justify-between text-sm text-muted hover:text-ink" aria-expanded={showPayload}>
                What's inside the code
                <ChevronDown className={clsx("size-4 transition-transform", showPayload && "rotate-180")} />
              </button>
              <AnimatePresence initial={false}>
                {showPayload && (
                  <motion.pre initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
                    <code className="mt-2 block max-h-40 overflow-auto rounded-xl bg-surface-2 p-3 font-mono text-xs whitespace-pre-wrap break-all">{payload}</code>
                  </motion.pre>
                )}
              </AnimatePresence>

              {warnings.length > 0 && (
                <ul className="mt-4 space-y-1.5 rounded-xl border border-signal-strong/50 bg-signal-soft p-3 text-sm">
                  {warnings.map((w) => <li key={w} className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" /> {w}</li>)}
                </ul>
              )}

              <AnimatePresence mode="wait" initial={false}>
                {saved ? (
                  <motion.div key="saved" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="mt-5 space-y-3">
                    <p className="flex items-center gap-2 font-semibold">
                      <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} transition={{ type: "spring", bounce: 0.5 }} className="grid size-6 place-items-center rounded-full bg-signal text-black"><Check className="size-3.5" strokeWidth={3} /></motion.span>
                      Saved to your library
                    </p>
                    <div className="grid grid-cols-2 gap-2">
                      <Button icon={Download} onClick={download}>Download</Button>
                      <Link to="/app/library"><Button className="w-full">Open library</Button></Link>
                    </div>
                    <div className="rounded-2xl border border-line p-3">
                      <p className="mb-2 flex items-center gap-2 text-sm font-medium"><Link2 className="size-4" /> Share link that expires after</p>
                      <div className="flex flex-wrap items-center gap-2">
                        <Segmented size="sm" layoutId="share" value={shareMinutes} onChange={setShareMinutes} options={SHARE_TIMES} />
                      </div>
                      <Button icon={Copy} variant="solid" size="sm" className="mt-3 w-full" loading={sharing} onClick={share}>Copy share link</Button>
                    </div>
                    <button onClick={reset} className="w-full py-1 text-sm text-muted hover:text-ink">Make another code</button>
                  </motion.div>
                ) : (
                  <motion.div key="save" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="mt-5">
                    <Button variant="primary" size="lg" className="w-full" loading={saving} disabled={!hasContent} onClick={save}>
                      Save to library
                    </Button>
                    <p className="mt-2.5 text-center text-xs text-faint">
                      {hasContent ? `${opt.format.toUpperCase()}, ${opt.size} px, stored privately for 90 days` : `Add ${missing.join(" and ").toLowerCase()} to save`}
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          </TiltCard>
        </aside>
      </div>
    </div>
  );
}
