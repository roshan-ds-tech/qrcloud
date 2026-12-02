import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { Cloud, Database, HardDrive, Link2, Monitor } from "lucide-react";
import { motion } from "motion/react";
import { useRef, useState } from "react";

gsap.registerPlugin(ScrollTrigger, useGSAP);

// A real sequence (what happens when you press "Save"), so the steps are numbered.
const STEPS = [
  { title: "You fill in the details", body: "Choose a type, type the content, pick colours. The preview updates as you type.", nodes: ["browser"] },
  { title: "A serverless function draws it", body: "Your request goes over HTTPS to a function that starts on demand, checks your login and renders the code as PNG or SVG.", nodes: ["browser", "fn"] },
  { title: "It's stored in private cloud storage", body: "The image goes into a private bucket and its details into a Postgres database, filed under your account only.", nodes: ["fn", "storage", "db"] },
  { title: "You get a link that expires", body: "To view, download or share, the app creates a signed link that stops working after the time you choose.", nodes: ["storage", "link"] },
];

const NODES = {
  browser: { icon: Monitor, label: "Your browser", x: 18, y: 45 },
  fn: { icon: Cloud, label: "Serverless function", x: 50, y: 45 },
  storage: { icon: HardDrive, label: "Private storage", x: 80, y: 18 },
  db: { icon: Database, label: "Database", x: 80, y: 72 },
  link: { icon: Link2, label: "Signed link", x: 50, y: 86 },
};
const EDGES = [
  ["browser", "fn", 1],
  ["fn", "storage", 2],
  ["fn", "db", 2],
  ["storage", "link", 3],
];

function Diagram({ step }) {
  const active = new Set(STEPS[step].nodes);
  return (
    <div className="relative aspect-[5/4] w-full overflow-hidden rounded-[32px] border border-line bg-surface">
      <div className="dot-grid absolute inset-0 opacity-60" />
      <svg className="absolute inset-0 size-full" viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden>
        {EDGES.map(([a, b, s]) => {
          const A = NODES[a], B = NODES[b];
          const on = step >= s;
          return (
            <g key={`${a}-${b}`}>
              <line x1={A.x} y1={A.y} x2={B.x} y2={B.y} stroke="var(--line-strong)" strokeWidth="1.5" strokeDasharray="4 5" vectorEffect="non-scaling-stroke" />
              <motion.line
                x1={A.x} y1={A.y} x2={B.x} y2={B.y}
                stroke="var(--text)" strokeWidth="2.5" vectorEffect="non-scaling-stroke"
                initial={false}
                animate={{ pathLength: on ? 1 : 0, opacity: on ? 1 : 0 }}
                transition={{ duration: 0.6, ease: "easeInOut" }}
              />
            </g>
          );
        })}
      </svg>
      {Object.entries(NODES).map(([key, n]) => {
        const on = active.has(key);
        return (
          <motion.div
            key={key}
            className={`absolute flex -translate-x-1/2 -translate-y-1/2 items-center whitespace-nowrap gap-2 rounded-2xl border px-3 py-2 text-xs font-semibold transition-colors duration-300 sm:text-sm ${
              on ? "border-black bg-signal text-black" : "border-line bg-surface text-muted"
            }`}
            style={{ left: `${n.x}%`, top: `${n.y}%` }}
            initial={false}
            animate={{ scale: on ? 1.06 : 1 }}
            transition={{ duration: 0.35 }}
          >
            <n.icon className="size-4 shrink-0" />
            <span className="hidden sm:inline">{n.label}</span>
          </motion.div>
        );
      })}
    </div>
  );
}

export default function HowItWorks() {
  const [step, setStep] = useState(0);
  const root = useRef(null);

  useGSAP(
    () => {
      const mm = gsap.matchMedia();
      // Desktop with motion allowed: pin the section and step through as you scroll.
      mm.add("(min-width: 1024px) and (prefers-reduced-motion: no-preference)", () => {
        ScrollTrigger.create({
          trigger: root.current,
          start: "top top",
          end: "+=1800",
          pin: true,
          scrub: true,
          onUpdate: (self) => setStep(Math.min(STEPS.length - 1, Math.floor(self.progress * STEPS.length))),
        });
      });
      return () => mm.revert();
    },
    { scope: root },
  );

  return (
    <section id="how" ref={root} className="scroll-mt-0 bg-bg">
      <div className="mx-auto grid min-h-screen max-w-[1240px] items-center gap-12 px-5 py-24 lg:grid-cols-[1fr_1.15fr]">
        <div>
          <h2 className="display text-[clamp(2.4rem,5vw,4.2rem)]">What happens when you press save.</h2>
          <ol className="mt-10 space-y-2">
            {STEPS.map((s, i) => {
              const on = i === step;
              return (
                <li key={s.title}>
                  <button
                    type="button"
                    onClick={() => setStep(i)}
                    className={`flex w-full gap-5 rounded-3xl p-5 text-left transition-colors ${on ? "bg-surface shadow-lift ring-1 ring-line" : "hover:bg-surface/60"}`}
                  >
                    <span className={`grid size-9 shrink-0 place-items-center rounded-full font-display text-base font-bold transition-colors ${on ? "bg-signal text-black" : "border border-line-strong text-muted"}`}>{i + 1}</span>
                    <span>
                      <span className={`block text-lg font-semibold transition-colors ${on ? "text-ink" : "text-muted"}`}>{s.title}</span>
                      <motion.span
                        initial={false}
                        animate={{ height: on ? "auto" : 0, opacity: on ? 1 : 0 }}
                        className="block overflow-hidden text-muted"
                      >
                        <span className="block pt-1.5">{s.body}</span>
                      </motion.span>
                    </span>
                  </button>
                </li>
              );
            })}
          </ol>
        </div>
        <Diagram step={step} />
      </div>
    </section>
  );
}
