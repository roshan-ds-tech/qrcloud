import { Menu, X } from "lucide-react";
import { AnimatePresence, motion, useMotionValueEvent, useScroll } from "motion/react";
import { useState } from "react";
import { Link } from "react-router-dom";
import Logo from "../components/Logo";
import ThemeToggle from "../components/ThemeToggle";
import { Button } from "../components/ui";
import { getSession } from "../lib/api";

const LINKS = [["#types", "What you can make"], ["#how", "How it works"], ["#privacy", "Privacy"], ["#faq", "FAQ"]];

export default function Navbar() {
  const [scrolled, setScrolled] = useState(false);
  const [open, setOpen] = useState(false);
  const { scrollY } = useScroll();
  useMotionValueEvent(scrollY, "change", (y) => setScrolled(y > 12));
  const loggedIn = Boolean(getSession());

  return (
    <header className="fixed inset-x-0 top-0 z-50 px-3 pt-3 sm:px-5">
      <motion.nav
        animate={{ maxWidth: scrolled ? 980 : 1240 }}
        transition={{ type: "spring", bounce: 0, duration: 0.5 }}
        className={`mx-auto flex h-16 items-center justify-between gap-4 rounded-full px-3 pl-5 transition-[background-color,border-color,box-shadow] duration-300 ${
          scrolled ? "border border-line bg-surface/80 shadow-lift backdrop-blur-xl" : "border border-transparent"
        }`}
      >
        <Logo />
        <ul className="hidden items-center gap-1 md:flex">
          {LINKS.map(([href, label]) => (
            <li key={href}>
              <a href={href} className="rounded-full px-3.5 py-2 text-sm font-medium text-muted transition-colors hover:bg-surface-2 hover:text-ink">{label}</a>
            </li>
          ))}
        </ul>
        <div className="flex items-center gap-2">
          <ThemeToggle />
          {loggedIn ? (
            <Link to="/app"><Button variant="solid" size="sm" className="h-10 px-4">Open dashboard</Button></Link>
          ) : (
            <>
              <Link to="/login" className="hidden sm:block"><Button variant="ghost" size="sm" className="h-10">Log in</Button></Link>
              <Link to="/signup"><Button variant="solid" size="sm" className="h-10 px-4">Get started</Button></Link>
            </>
          )}
          <button className="grid size-10 place-items-center rounded-full md:hidden" onClick={() => setOpen(!open)} aria-label="Menu" aria-expanded={open}>
            {open ? <X className="size-5" /> : <Menu className="size-5" />}
          </button>
        </div>
      </motion.nav>
      <AnimatePresence>
        {open && (
          <motion.ul
            initial={{ opacity: 0, y: -8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }}
            className="mx-auto mt-2 flex max-w-sm flex-col rounded-3xl border border-line bg-surface p-2 shadow-lift md:hidden"
          >
            {LINKS.map(([href, label]) => (
              <li key={href}><a href={href} onClick={() => setOpen(false)} className="block rounded-2xl px-4 py-3 font-medium hover:bg-surface-2">{label}</a></li>
            ))}
            {!loggedIn && <li><Link to="/login" className="block rounded-2xl px-4 py-3 font-medium hover:bg-surface-2">Log in</Link></li>}
          </motion.ul>
        )}
      </AnimatePresence>
    </header>
  );
}
