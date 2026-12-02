import clsx from "clsx";
import { BatteryFull, ChevronLeft, Lock, Phone as PhoneIcon, Send, Signal, UserRound, Wifi } from "lucide-react";
import { AnimatePresence, motion, useReducedMotion } from "motion/react";
import { useEffect, useState } from "react";
import QRMatrix from "../components/QRMatrix";
import { buildPayload } from "../lib/payloads";
import { QR_TYPES } from "../lib/types";

const ORDER = ["url", "wifi", "vcard", "text", "email", "sms", "phone"];
const CYCLE_MS = 5200;

// What each type does on the phone after it's scanned.
const OUTCOME = {
  url: "Opens the page in the browser",
  wifi: "Offers to join the network",
  vcard: "Adds a new contact",
  text: "Shows the text on screen",
  email: "Starts a new e-mail",
  sms: "Opens a ready-to-send text",
  phone: "Starts a call",
};

/* ------------------------------------------------------------ phone screens */

function Screen({ type }) {
  const d = QR_TYPES[type].sample;
  switch (type) {
    case "url":
      return (
        <div className="flex h-full flex-col">
          <div className="mx-3 mt-1 flex items-center gap-1.5 rounded-xl bg-black/[0.06] px-3 py-2 text-[11px] text-black/70">
            <Lock className="size-3" /> qrcloud-six.vercel.app
          </div>
          <div className="mt-4 space-y-2.5 px-4">
            <div className="h-24 rounded-2xl bg-[#FFD23F]" />
            <div className="h-3 w-4/5 rounded-full bg-black/80" />
            <div className="h-3 w-3/5 rounded-full bg-black/80" />
            <div className="h-2 w-full rounded-full bg-black/10" />
            <div className="h-2 w-11/12 rounded-full bg-black/10" />
            <div className="h-2 w-2/3 rounded-full bg-black/10" />
            <div className="mt-4 h-8 w-28 rounded-full bg-black" />
          </div>
        </div>
      );
    case "wifi":
      return (
        <div className="flex h-full flex-col justify-end bg-black/[0.04] p-3">
          <div className="rounded-[22px] bg-white p-4 text-center shadow-xl">
            <span className="mx-auto grid size-11 place-items-center rounded-full bg-[#FFD23F]"><Wifi className="size-5" /></span>
            <p className="mt-3 text-[13px] font-semibold">Join “{d.ssid}”?</p>
            <p className="mt-1 text-[11px] text-black/55">Password found in QR code</p>
            <div className="mt-4 grid grid-cols-2 gap-2 text-[12px] font-semibold">
              <span className="rounded-xl bg-black/[0.06] py-2">Cancel</span>
              <span className="rounded-xl bg-black py-2 text-white">Join</span>
            </div>
          </div>
        </div>
      );
    case "vcard":
      return (
        <div className="flex h-full flex-col items-center px-4 pt-4 text-center">
          <p className="self-stretch text-left text-[11px] font-semibold text-black/50">New contact</p>
          <span className="mt-4 grid size-16 place-items-center rounded-full bg-[#FFD23F] font-display text-xl font-bold">{d.first_name[0]}{d.last_name[0]}</span>
          <p className="mt-2 text-sm font-semibold">{d.first_name} {d.last_name}</p>
          <p className="text-[11px] text-black/55">{d.org}</p>
          <div className="mt-4 w-full space-y-1.5 text-left text-[11px]">
            <div className="rounded-xl bg-black/[0.05] px-3 py-2"><span className="block text-black/50">mobile</span>{d.phone}</div>
          </div>
          <span className="mt-auto mb-4 w-full rounded-xl bg-black py-2.5 text-[12px] font-semibold text-white">Save contact</span>
        </div>
      );
    case "text":
      return (
        <div className="flex h-full flex-col justify-center px-5">
          <p className="text-[11px] font-semibold text-black/50">Text</p>
          <p className="mt-2 font-display text-[22px] leading-tight font-semibold [font-variation-settings:'wdth'_85]">{d.text}</p>
          <div className="mt-5 flex gap-2 text-[11px] font-semibold">
            <span className="rounded-full bg-black/[0.06] px-3 py-1.5">Copy</span>
            <span className="rounded-full bg-black/[0.06] px-3 py-1.5">Share</span>
          </div>
        </div>
      );
    case "email":
      return (
        <div className="flex h-full flex-col px-4 pt-1 text-[11px]">
          <div className="flex items-center justify-between border-b border-black/10 pb-2">
            <span className="text-black/50">Cancel</span>
            <span className="font-semibold">New message</span>
            <span className="grid size-6 place-items-center rounded-full bg-black text-white"><Send className="size-3" /></span>
          </div>
          <p className="border-b border-black/10 py-2"><span className="text-black/50">To: </span>{d.to}</p>
          <p className="border-b border-black/10 py-2"><span className="text-black/50">Subject: </span>{d.subject}</p>
          <div className="mt-3 space-y-1.5">
            <div className="h-2 w-full rounded-full bg-black/10" />
            <div className="h-2 w-3/4 rounded-full bg-black/10" />
          </div>
        </div>
      );
    case "sms":
      return (
        <div className="flex h-full flex-col px-3 pt-1">
          <div className="flex items-center gap-2 border-b border-black/10 pb-2 text-[11px]">
            <ChevronLeft className="size-4" />
            <span className="grid size-6 place-items-center rounded-full bg-black/10"><UserRound className="size-3.5" /></span>
            <span className="font-semibold">{d.number}</span>
          </div>
          <div className="mt-auto mb-3 space-y-2">
            <p className="ml-auto w-fit max-w-[80%] rounded-2xl rounded-br-md bg-[#FFD23F] px-3 py-2 text-[12px] font-medium">{d.message}</p>
            <div className="flex items-center gap-2 rounded-full border border-black/10 px-3 py-1.5 text-[11px] text-black/40">
              Ready to send <Send className="ml-auto size-3.5 text-black" />
            </div>
          </div>
        </div>
      );
    default:
      return (
        <div className="flex h-full flex-col items-center justify-center bg-black text-center text-white">
          <span className="grid size-14 place-items-center rounded-full bg-white/10"><UserRound className="size-7" /></span>
          <p className="mt-3 text-[15px] font-semibold">{d.number}</p>
          <p className="text-[11px] text-white/50">mobile</p>
          <span className="mt-8 grid size-12 place-items-center rounded-full bg-[#2EBD5F]"><PhoneIcon className="size-5" /></span>
        </div>
      );
  }
}

function PhoneFrame({ type }) {
  return (
    <div className="relative mx-auto aspect-[9/18.5] w-[210px] rounded-[38px] bg-black p-[7px] shadow-[0_40px_60px_-30px_rgb(0_0_0/0.6)] ring-1 ring-white/10 sm:w-[230px]">
      <div className="relative h-full overflow-hidden rounded-[31px] bg-white text-black">
        <div className="flex items-center justify-between px-5 pt-2.5 pb-1.5 text-[10px] font-semibold">
          <span>9:41</span>
          <span className="absolute left-1/2 top-2 h-[18px] w-[70px] -translate-x-1/2 rounded-full bg-black" />
          <span className="flex items-center gap-1"><Signal className="size-3" /><BatteryFull className="size-3.5" /></span>
        </div>
        <AnimatePresence mode="wait" initial={false}>
          <motion.div
            key={type}
            initial={{ opacity: 0, y: 14, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: -10 }}
            transition={{ duration: 0.32, ease: [0.22, 1, 0.36, 1] }}
            className="absolute inset-x-0 top-8 bottom-4"
          >
            <Screen type={type} />
          </motion.div>
        </AnimatePresence>
        <span className="absolute bottom-1.5 left-1/2 h-1 w-24 -translate-x-1/2 rounded-full bg-black/80" />
      </div>
    </div>
  );
}

/* ------------------------------------------------------------ section */

export default function Types() {
  const [active, setActive] = useState("url");
  const [paused, setPaused] = useState(false);
  const reduce = useReducedMotion();
  const auto = !paused && !reduce;

  useEffect(() => {
    if (!auto) return;
    const id = setTimeout(() => setActive((t) => ORDER[(ORDER.indexOf(t) + 1) % ORDER.length]), CYCLE_MS);
    return () => clearTimeout(id);
  }, [active, auto]);

  const t = QR_TYPES[active];
  const payload = buildPayload(active, t.sample);

  return (
    <section id="types" className="mx-auto max-w-[1240px] scroll-mt-24 px-5 py-24">
      <div className="mb-12 grid gap-6 lg:grid-cols-2 lg:items-end">
        <h2 className="display text-[clamp(2.4rem,5vw,4.2rem)]">Seven kinds of code, one simple form.</h2>
        <p className="max-w-lg text-lg text-muted lg:justify-self-end">
          Choose what should happen when someone scans it. Pick a type to see the code and what the phone does with it.
          Each code here is real: try it with your camera.
        </p>
      </div>

      <div
        className="grid overflow-hidden rounded-[36px] border border-line bg-surface lg:grid-cols-[340px_1fr]"
        onPointerEnter={() => setPaused(true)}
        onPointerLeave={() => setPaused(false)}
        onFocusCapture={() => setPaused(true)}
      >
        {/* Type list (tabs) */}
        <div role="tablist" aria-label="QR code types" aria-orientation="vertical" className="flex gap-1 overflow-x-auto border-b border-line p-3 lg:flex-col lg:overflow-visible lg:border-r lg:border-b-0">
          {ORDER.map((key) => {
            const item = QR_TYPES[key];
            const on = key === active;
            return (
              <button
                key={key}
                role="tab"
                aria-selected={on}
                aria-controls="type-stage"
                onClick={() => setActive(key)}
                className={clsx(
                  "relative flex shrink-0 items-center gap-3.5 overflow-hidden rounded-2xl px-3.5 py-3 text-left transition-colors lg:w-full",
                  on ? "bg-surface-2" : "hover:bg-surface-2/60",
                )}
              >
                <span className={clsx("grid size-10 shrink-0 place-items-center rounded-xl transition-colors", on ? "bg-signal text-black" : "bg-surface-2 text-muted")}>
                  <item.icon className="size-[18px]" />
                </span>
                <span className="min-w-0">
                  <span className={clsx("block font-semibold", on ? "text-ink" : "text-muted")}>{item.label}</span>
                  <span className="hidden truncate text-sm text-faint lg:block">{OUTCOME[key]}</span>
                </span>
                {on && auto && (
                  <motion.span
                    key={`${key}-progress`}
                    className="absolute bottom-0 left-0 h-[3px] bg-ink"
                    initial={{ width: "0%" }}
                    animate={{ width: "100%" }}
                    transition={{ duration: CYCLE_MS / 1000, ease: "linear" }}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Stage: the code, a scan beam, and the phone */}
        <div id="type-stage" role="tabpanel" className="relative overflow-hidden p-6 sm:p-10">
          <div className="dot-grid pointer-events-none absolute inset-0 opacity-50 [mask-image:radial-gradient(ellipse_at_center,black,transparent_75%)]" />
          <div className="relative grid items-center gap-10 md:grid-cols-[1fr_auto_1fr]">
            <div className="flex flex-col items-center gap-5">
              <div className="w-full max-w-[260px] rounded-[30px] bg-signal p-5 shadow-[0_30px_60px_-30px_rgb(120_90_0/0.6)]">
                <QRMatrix value={payload} fg="#000" border={0} animate="ripple" className="w-full" title={`${t.label} example QR code`} />
              </div>
              <div className="w-full max-w-[300px] text-center">
                <AnimatePresence mode="wait" initial={false}>
                  <motion.div key={active} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} transition={{ duration: 0.2 }}>
                    <p className="font-display text-2xl font-bold [font-variation-settings:'wdth'_85]">{OUTCOME[active]}</p>
                    <p className="mt-2 line-clamp-2 font-mono text-xs break-all text-faint" title="The exact text inside the code">
                      {payload.replace(/\r\n/g, " ↵ ")}
                    </p>
                  </motion.div>
                </AnimatePresence>
              </div>
            </div>

            {/* scan beam */}
            <div className="hidden h-px w-24 md:block" aria-hidden>
              <div className="relative h-px w-full bg-[repeating-linear-gradient(90deg,var(--line-strong)_0_6px,transparent_6px_12px)]">
                {!reduce && (
                  <motion.span
                    key={active}
                    className="absolute -top-[5px] size-[11px] rounded-full bg-signal ring-2 ring-ink"
                    initial={{ left: "0%", opacity: 0 }}
                    animate={{ left: ["0%", "90%"], opacity: [0, 1, 1, 0] }}
                    transition={{ duration: 1.1, ease: "easeInOut", repeat: Infinity, repeatDelay: 0.6 }}
                  />
                )}
              </div>
            </div>

            <PhoneFrame type={active} />
          </div>
        </div>
      </div>
    </section>
  );
}
