import clsx from "clsx";
import { Code2, Link2, Search, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { useToast } from "../components/Toast";
import { Button } from "../components/ui";

const CATEGORIES = ["Basics", "Privacy", "Scanning", "Formats"];

const FAQ = [
  { id: "free", cat: "Basics", q: "Is it free?", a: "Yes. Make an account with an e-mail and password and start creating codes. No card is needed, and there are no paid features." },
  { id: "account", cat: "Basics", q: "Why do I need an account?", a: "So your codes can be saved to a library only you can open. You can try the generator at the top of this page without one, but nothing is stored until you sign up." },
  { id: "limit", cat: "Basics", q: "How many codes can I keep?", a: "Up to 200 at a time. Each one stays in your library for 90 days and is then removed automatically. Delete old ones to make room sooner." },
  { id: "who", cat: "Privacy", q: "Who can see my codes?", a: "Only you, while you're logged in. Images sit in a private storage bucket with no public address, and another account asking for your code is told it doesn't exist." },
  { id: "share", cat: "Privacy", q: "How do share links work?", a: "When you share a code, QRCloud creates a signed link to that one image. Anyone with the link can open it until it expires, after 5 minutes, 1 hour, 1 day or 7 days, whichever you chose." },
  { id: "delete", cat: "Privacy", q: "What happens when I delete a code?", a: "The image is removed from cloud storage and its details from the database, straight away. Share links you made for it stop working." },
  { id: "expire", cat: "Scanning", q: "Will a printed code ever stop working?", a: "No. A QR code is just the content printed as a pattern: a link, your Wi-Fi details, a contact. It keeps working even after the copy in your library is removed. Only share links expire." },
  { id: "phones", cat: "Scanning", q: "Which phones can scan them?", a: "Any phone camera from the last several years. Wi-Fi and contact codes work in the built-in camera apps on iPhone and Android, with no extra app." },
  { id: "ec", cat: "Scanning", q: "What does damage tolerance do?", a: "It adds spare data so the code still scans when part of it is dirty, scratched or covered: up to 7%, 15%, 25% or 30%. Higher levels make the pattern denser. Medium suits most uses." },
  { id: "colours", cat: "Scanning", q: "Why won't my coloured code scan?", a: "Scanners need strong contrast between the code and its background, and most expect a dark code on a light background. The studio warns you about both before you save." },
  { id: "format", cat: "Formats", q: "Should I download PNG or SVG?", a: "PNG works everywhere, including messaging apps and documents. Choose SVG for design tools or very large prints: it stays perfectly sharp at any size." },
  { id: "print", cat: "Formats", q: "What size should I use for print?", a: "Pick 1024 px for anything printed. At 300 dpi that's about 8.7 cm wide. For posters or signs, download SVG and scale it as large as you need." },
];

/** Wraps parts of `text` that match `query` in a highlight. */
function Highlight({ text, query }) {
  if (!query) return text;
  const parts = text.split(new RegExp(`(${query.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")})`, "gi"));
  return parts.map((p, i) => (p.toLowerCase() === query.toLowerCase() ? <mark key={i} className="rounded bg-signal px-0.5 text-black">{p}</mark> : p));
}

function Item({ item, open, onToggle, query, onKeyNav, buttonRef }) {
  const toast = useToast();
  const copyLink = async () => {
    const url = `${location.origin}/#faq-${item.id}`;
    await navigator.clipboard.writeText(url).catch(() => window.prompt("Copy this link:", url));
    toast("Link to this question copied");
  };
  return (
    <motion.div
      layout="position"
      initial={{ opacity: 0, y: 8 }}
      animate={{ opacity: 1, y: 0 }}
      exit={{ opacity: 0, transition: { duration: 0.12 } }}
      transition={{ duration: 0.22 }}
      id={`faq-${item.id}`}
      className={clsx(
        "scroll-mt-28 rounded-[22px] border transition-[background-color,border-color,box-shadow] duration-300",
        open ? "border-line-strong bg-surface shadow-lift" : "border-line hover:border-line-strong hover:bg-surface/50",
      )}
    >
      <h3>
        <button
          ref={buttonRef}
          type="button"
          id={`faq-q-${item.id}`}
          aria-expanded={open}
          aria-controls={`faq-a-${item.id}`}
          onClick={onToggle}
          onKeyDown={onKeyNav}
          className="flex w-full items-center gap-4 rounded-[22px] px-5 py-4 text-left sm:px-6 sm:py-5"
        >
          <span className="flex-1">
            <span className="block text-[17px] font-semibold leading-snug"><Highlight text={item.q} query={query} /></span>
          </span>
          <span className="hidden shrink-0 rounded-full border border-line px-2.5 py-0.5 text-xs text-muted sm:inline">{item.cat}</span>
          {/* plus that turns into a minus */}
          <span className={clsx("relative grid size-8 shrink-0 place-items-center rounded-full transition-colors duration-300", open ? "bg-signal text-black" : "bg-surface-2 text-ink")}>
            <span className="absolute h-[2px] w-3 rounded-full bg-current" />
            <span className={clsx("absolute h-3 w-[2px] rounded-full bg-current transition-transform duration-300", open && "scale-y-0")} />
          </span>
        </button>
      </h3>
      {/* grid-rows 0fr -> 1fr animates to the content's natural height, in CSS */}
      <div
        id={`faq-a-${item.id}`}
        role="region"
        aria-labelledby={`faq-q-${item.id}`}
        className={clsx("grid transition-[grid-template-rows] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]", open ? "grid-rows-[1fr]" : "grid-rows-[0fr]")}
      >
        <div className="overflow-hidden" inert={!open}>
          <div className={clsx("px-5 pb-5 transition-opacity duration-300 sm:px-6", open ? "opacity-100" : "opacity-0")}>
            <p className="max-w-[62ch] text-muted"><Highlight text={item.a} query={query} /></p>
            <button onClick={copyLink} className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-faint hover:text-ink">
              <Link2 className="size-3.5" /> Copy link to this answer
            </button>
          </div>
        </div>
      </div>
    </motion.div>
  );
}

export default function Faq() {
  const [query, setQuery] = useState("");
  const [cat, setCat] = useState("All");
  const [open, setOpen] = useState("free");
  const buttons = useRef({});

  // Open the question named in the address (#faq-share) when arriving from a copied link.
  useEffect(() => {
    const openFromHash = () => {
      const id = location.hash.startsWith("#faq-") ? location.hash.slice(5) : null;
      if (!id || !FAQ.some((f) => f.id === id)) return;
      setQuery("");
      setCat("All");
      setOpen(id);
      requestAnimationFrame(() => document.getElementById(`faq-${id}`)?.scrollIntoView({ block: "center" }));
    };
    openFromHash();
    window.addEventListener("hashchange", openFromHash);
    return () => window.removeEventListener("hashchange", openFromHash);
  }, []);

  const q = query.trim();
  const visible = useMemo(
    () => FAQ.filter((f) => (cat === "All" || f.cat === cat) && (!q || `${f.q} ${f.a}`.toLowerCase().includes(q.toLowerCase()))),
    [cat, q],
  );
  // While searching, show the first match's answer unless the user picked one that's visible.
  const openId = q && !visible.some((v) => v.id === open) ? visible[0]?.id : open;
  const counts = useMemo(() => Object.fromEntries(CATEGORIES.map((c) => [c, FAQ.filter((f) => f.cat === c).length])), []);

  // Arrow keys move between questions (WAI-ARIA accordion pattern).
  const keyNav = (index) => (e) => {
    const keys = { ArrowDown: index + 1, ArrowUp: index - 1, Home: 0, End: visible.length - 1 };
    if (!(e.key in keys)) return;
    e.preventDefault();
    const next = visible[(keys[e.key] + visible.length) % visible.length];
    buttons.current[next.id]?.focus();
  };

  return (
    <section id="faq" className="mx-auto max-w-[1240px] scroll-mt-24 px-5 pb-28">
      <div className="grid gap-12 lg:grid-cols-[minmax(0,470px)_1fr] lg:gap-14">
        {/* ------------------------------------------------ left: intro, search, filters */}
        <div className="lg:sticky lg:top-28 lg:self-start">
          <h2 className="display text-[clamp(2.4rem,5vw,4.2rem)]">Questions, answered.</h2>
          <p className="mt-4 max-w-sm text-lg text-muted">Everything people usually ask before making their first code.</p>

          <label className="relative mt-8 block">
            <span className="sr-only">Search questions</span>
            <Search className="pointer-events-none absolute top-1/2 left-4 size-4 -translate-y-1/2 text-faint" />
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search, e.g. “share” or “print”"
              className="h-12 w-full rounded-full border border-line bg-surface pr-11 pl-11 text-[15px] outline-none transition-colors placeholder:text-faint focus:border-ink"
            />
            {query && (
              <button onClick={() => setQuery("")} className="absolute top-1/2 right-2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink" aria-label="Clear search">
                <X className="size-4" />
              </button>
            )}
          </label>

          <div className="mt-4 flex flex-wrap gap-1.5" role="group" aria-label="Filter by topic">
            {[["All", FAQ.length], ...CATEGORIES.map((c) => [c, counts[c]])].map(([c, n]) => (
              <button
                key={c}
                onClick={() => setCat(c)}
                aria-pressed={cat === c}
                className={clsx("relative rounded-full border px-3 py-1.5 text-sm font-medium transition-colors", cat === c ? "border-ink text-bg" : "border-line text-muted hover:border-line-strong hover:text-ink")}
              >
                {cat === c && <motion.span layoutId="faq-cat" className="absolute inset-0 -m-px rounded-full bg-ink" transition={{ type: "spring", bounce: 0.2, duration: 0.4 }} />}
                <span className="relative">{c} <span className="tabular-nums opacity-60">{n}</span></span>
              </button>
            ))}
          </div>

          <div className="mt-10 hidden rounded-[26px] bg-signal p-6 text-black lg:block">
            <p className="font-display text-2xl leading-tight font-bold [font-variation-settings:'wdth'_85]">Still have a question?</p>
            <p className="mt-2 text-sm text-black/70">The quickest answer is often to try it: the studio shows exactly what goes inside a code before you save.</p>
            <div className="mt-5 flex flex-wrap items-center gap-3">
              <Link to="/signup"><Button variant="black" size="sm">Create free account</Button></Link>
              <a href="https://github.com/roshan-ds-tech/qrcloud" target="_blank" rel="noreferrer" className="inline-flex items-center gap-1.5 text-sm font-semibold hover:underline">
                <Code2 className="size-4" /> Source code
              </a>
            </div>
          </div>
        </div>

        {/* ------------------------------------------------ right: accordion */}
        <div>
          <p className="mb-4 text-sm text-faint" aria-live="polite">
            {q || cat !== "All" ? `${visible.length} of ${FAQ.length} questions` : `${FAQ.length} questions`}
          </p>
          <div className="space-y-3">
            <AnimatePresence mode="popLayout" initial={false}>
              {visible.map((item, i) => (
                <Item
                  key={item.id}
                  item={item}
                  open={openId === item.id}
                  onToggle={() => setOpen(openId === item.id ? null : item.id)}
                  query={q}
                  onKeyNav={keyNav(i)}
                  buttonRef={(el) => (buttons.current[item.id] = el)}
                />
              ))}
            </AnimatePresence>
          </div>
          {visible.length === 0 && (
            <div className="rounded-[22px] border border-dashed border-line-strong px-6 py-12 text-center">
              <p className="font-semibold">No questions match “{q}”.</p>
              <p className="mt-1 text-sm text-muted">Try a shorter word, or look through all topics.</p>
              <button onClick={() => { setQuery(""); setCat("All"); }} className="mt-4 text-sm font-semibold underline underline-offset-4">Show all questions</button>
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
