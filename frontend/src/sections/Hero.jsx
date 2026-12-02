import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { Clock3, LockKeyhole, Sparkles } from "lucide-react";
import { motion, useMotionTemplate, useMotionValue, useSpring } from "motion/react";
import { useDeferredValue, useRef, useState } from "react";
import { Link } from "react-router-dom";
import QRMatrix from "../components/QRMatrix";
import { Button } from "../components/ui";

const EASE = [0.22, 1, 0.36, 1];
const line = (i) => ({
  initial: { y: "105%" },
  animate: { y: "0%" },
  transition: { duration: 0.9, ease: EASE, delay: 0.1 + i * 0.09 },
});

export default function Hero() {
  const [text, setText] = useState("https://qrcloud-six.vercel.app");
  const deferred = useDeferredValue(text);
  const stage = useRef(null);

  // Spotlight that follows the pointer across the hero (user-driven, subtle).
  const mx = useMotionValue(70), my = useMotionValue(40);
  const sx = useSpring(mx, { stiffness: 80, damping: 20 }), sy = useSpring(my, { stiffness: 80, damping: 20 });
  const spotlight = useMotionTemplate`radial-gradient(520px circle at ${sx}% ${sy}%, color-mix(in oklab, var(--signal) 32%, transparent), transparent 70%)`;
  const onMove = (e) => {
    const r = e.currentTarget.getBoundingClientRect();
    mx.set(((e.clientX - r.left) / r.width) * 100);
    my.set(((e.clientY - r.top) / r.height) * 100);
  };

  // One scan sweep across the code once it has assembled.
  useGSAP(() => {
    if (matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    gsap.fromTo(".scanline", { yPercent: -10, opacity: 0 }, { yPercent: 1000, opacity: 1, duration: 1.4, ease: "power2.inOut", delay: 1.35 });
    gsap.from(".float-chip", { y: 16, opacity: 0, duration: 0.7, ease: "expo.out", stagger: 0.12, delay: 1.6 });
  }, { scope: stage });

  return (
    <section onPointerMove={onMove} className="relative overflow-hidden pt-32 pb-20 sm:pt-40 lg:pb-28">
      <div className="dot-grid pointer-events-none absolute inset-0 [mask-image:radial-gradient(ellipse_70%_60%_at_60%_40%,black,transparent)]" />
      <motion.div className="pointer-events-none absolute inset-0" style={{ background: spotlight }} />

      <div className="relative mx-auto grid max-w-[1240px] items-center gap-14 px-5 lg:grid-cols-[1.1fr_1fr] lg:gap-10">
        <div>
          <motion.p
            initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }}
            className="mb-7 inline-flex items-center gap-2 rounded-full border border-line bg-surface py-1 pr-3.5 pl-1 text-sm text-muted"
          >
            <span className="inline-flex items-center gap-1 rounded-full bg-signal px-2.5 py-0.5 text-xs font-semibold text-signal-ink"><Sparkles className="size-3" /> New</span>
            Share links now expire on their own
          </motion.p>

          <h1 className="display text-[clamp(3.2rem,8.2vw,7.4rem)]">
            {["QR codes that", "live in the", "cloud."].map((t, i) => (
              <span key={t} className="block overflow-hidden pb-[0.06em]"><motion.span className="block" {...line(i)}>{t}</motion.span></span>
            ))}
          </h1>

          <motion.p
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.55, duration: 0.8 }}
            className="mt-7 max-w-[34rem] text-lg text-muted sm:text-xl"
          >
            Make a code for a link, your Wi-Fi, a contact card or a message. Each one is saved to your private
            cloud library, so you can download it again or share it whenever you need it.
          </motion.p>

          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.7, duration: 0.7, ease: EASE }} className="mt-9 max-w-[34rem]">
            <label htmlFor="hero-input" className="mb-2 block text-sm font-medium">Try it: type anything and watch the code change</label>
            <div className="flex flex-col gap-2 rounded-[22px] border border-line-strong bg-surface p-2 shadow-lift sm:flex-row">
              <input
                id="hero-input"
                value={text}
                onChange={(e) => setText(e.target.value.slice(0, 300))}
                spellCheck={false}
                className="min-w-0 flex-1 rounded-2xl bg-transparent px-3.5 py-3 font-mono text-[15px] outline-none placeholder:text-faint"
                placeholder="Paste a link or type a note"
              />
              <Link to="/signup"><Button variant="primary" size="lg" className="w-full">Save it to the cloud</Button></Link>
            </div>
            <p className="mt-3 text-sm text-faint">Free account. No card. Your codes stay private until you share them.</p>
          </motion.div>
        </div>

        {/* The code itself: yellow tile, black modules (14:1 contrast, scans fine). */}
        <div ref={stage} className="relative mx-auto w-full max-w-[520px]">
          <motion.div
            initial={{ opacity: 0, scale: 0.92, rotate: -3 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            transition={{ duration: 1, ease: EASE }}
            className="relative aspect-square overflow-hidden rounded-[44px] bg-signal p-[6%] shadow-[0_40px_80px_-30px_rgb(120_90_0/0.55)] ring-1 ring-black/10"
          >
            <QRMatrix value={deferred || " "} ec="Q" fg="#000" border={0} animate="assemble" className="size-full" title={`QR code for ${deferred}`} />
            <div className="scanline pointer-events-none absolute inset-x-0 top-0 h-[10%] bg-gradient-to-b from-transparent via-white/70 to-transparent opacity-0 mix-blend-overlay" />
          </motion.div>

          <div className="float-chip absolute -top-6 left-[12%] flex items-center gap-2.5 rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-sm shadow-lift ">
            <span className="grid size-8 place-items-center rounded-xl bg-ink text-bg"><LockKeyhole className="size-4" /></span>
            <span><b className="block font-semibold leading-tight">Saved privately</b><span className="text-xs text-muted">Only you can open it</span></span>
          </div>
          <div className="float-chip absolute -bottom-6 right-[8%] flex items-center gap-2.5 rounded-2xl border border-line bg-surface px-3.5 py-2.5 text-sm shadow-lift ">
            <span className="grid size-8 place-items-center rounded-xl bg-signal text-signal-ink"><Clock3 className="size-4" /></span>
            <span><b className="block font-semibold leading-tight">Share link</b><span className="text-xs text-muted">Stops working in 60 min</span></span>
          </div>
        </div>
      </div>
    </section>
  );
}
