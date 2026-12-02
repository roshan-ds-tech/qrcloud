import { Plus } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useState } from "react";

const FAQ = [
  ["Is it free?", "Yes. Make an account with an e-mail and password and start creating codes. No card is needed."],
  ["Will my codes stop working?", "The code itself never expires: it's just the text printed in the pattern, like a link or your Wi-Fi details. What expires is the copy in your library after 90 days, and any share link after the time you chose."],
  ["Who can see my codes?", "Only you, while you're logged in. Nobody can browse the storage, and a share link only works for the code you shared and only until it runs out."],
  ["Which phones can scan them?", "Any phone camera from the last several years. Wi-Fi and contact codes work in the built-in camera apps on iPhone and Android."],
  ["PNG or SVG?", "PNG works everywhere, including messaging apps. Choose SVG if you're putting the code in a design or printing it very large."],
  ["What does error correction do?", "It adds spare data so the code still scans when part of it is dirty or covered. Higher levels make the pattern denser. Medium suits most uses."],
];

export default function Faq() {
  const [open, setOpen] = useState(0);
  return (
    <section id="faq" className="mx-auto max-w-[880px] scroll-mt-24 px-5 pb-28">
      <h2 className="display text-center text-[clamp(2.4rem,5vw,4.2rem)]">Questions, answered.</h2>
      <div className="mt-12 space-y-3">
        {FAQ.map(([q, a], i) => {
          const isOpen = open === i;
          return (
            <div key={q} className={`rounded-3xl border transition-colors ${isOpen ? "border-line-strong bg-surface" : "border-line"}`}>
              <h3>
                <button type="button" onClick={() => setOpen(isOpen ? -1 : i)} aria-expanded={isOpen} className="flex w-full items-center justify-between gap-6 px-6 py-5 text-left text-lg font-semibold">
                  {q}
                  <motion.span animate={{ rotate: isOpen ? 45 : 0 }} className={`grid size-8 shrink-0 place-items-center rounded-full ${isOpen ? "bg-signal text-black" : "bg-surface-2"}`}>
                    <Plus className="size-4" />
                  </motion.span>
                </button>
              </h3>
              <AnimatePresence initial={false}>
                {isOpen && (
                  <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }} className="overflow-hidden">
                    <p className="max-w-[62ch] px-6 pb-6 text-muted">{a}</p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          );
        })}
      </div>
    </section>
  );
}
