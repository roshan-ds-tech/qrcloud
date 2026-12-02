import { BarChart3, LayoutGrid, LogOut, PenTool } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useEffect, useRef, useState } from "react";
import { Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import Logo from "../../components/Logo";
import ThemeToggle from "../../components/ThemeToggle";
import { getSession, logout, onSessionChange } from "../../lib/api";

const TABS = [
  ["/app", "Studio", PenTool],
  ["/app/library", "Library", LayoutGrid],
  ["/app/insights", "Insights", BarChart3],
];

function AccountMenu({ email }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const navigate = useNavigate();
  useEffect(() => {
    const close = (e) => !ref.current?.contains(e.target) && setOpen(false);
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, []);
  return (
    <div ref={ref} className="relative">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-label="Account"
        className="grid size-10 place-items-center rounded-full bg-ink font-display text-base font-bold text-bg uppercase"
      >
        {email?.[0] ?? "?"}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: -6 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: -4 }}
            transition={{ duration: 0.16 }}
            className="absolute right-0 mt-2 w-64 origin-top-right rounded-2xl border border-line bg-surface p-2 shadow-lift"
          >
            <p className="px-3 pt-2 text-xs text-faint">Logged in as</p>
            <p className="truncate px-3 pb-2 font-medium">{email}</p>
            <div className="my-1 h-px bg-line" />
            <button
              onClick={() => { logout(); navigate("/"); }}
              className="flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-sm font-medium hover:bg-surface-2"
            >
              <LogOut className="size-4" /> Log out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export default function AppShell() {
  const [session, setSession] = useState(getSession);
  const location = useLocation();
  useEffect(() => onSessionChange(setSession), []);

  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-40 border-b border-line bg-bg/80 backdrop-blur-xl">
        <div className="mx-auto flex h-16 max-w-[1320px] items-center justify-between gap-4 px-4 sm:px-6">
          <Logo to="/app" />
          <nav className="hidden items-center gap-1 rounded-full border border-line bg-surface p-1 md:flex">
            {TABS.map(([to, label, Icon]) => (
              <NavLink key={to} to={to} end className="relative rounded-full px-4 py-1.5 text-sm font-medium">
                {({ isActive }) => (
                  <>
                    {isActive && <motion.span layoutId="app-tab" className="absolute inset-0 rounded-full bg-signal" transition={{ type: "spring", bounce: 0.2, duration: 0.45 }} />}
                    <span className={`relative flex items-center gap-2 ${isActive ? "text-black" : "text-muted hover:text-ink"}`}>
                      <Icon className="size-4" /> {label}
                    </span>
                  </>
                )}
              </NavLink>
            ))}
          </nav>
          <div className="flex items-center gap-2">
            <ThemeToggle />
            <AccountMenu email={session.email} />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-[1320px] px-4 pt-8 pb-28 sm:px-6 md:pb-16">
        <AnimatePresence mode="wait">
          <motion.div
            key={location.pathname}
            initial={{ opacity: 0, y: 8 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            transition={{ duration: 0.22 }}
          >
            <Outlet />
          </motion.div>
        </AnimatePresence>
      </main>

      {/* Phone: bottom tab bar (thumb-friendly, like native apps) */}
      <nav className="fixed inset-x-3 bottom-3 z-40 flex justify-around rounded-full border border-line bg-surface/90 p-1.5 shadow-lift backdrop-blur-xl md:hidden">
        {TABS.map(([to, label, Icon]) => (
          <NavLink key={to} to={to} end className={({ isActive }) => `flex flex-1 flex-col items-center gap-0.5 rounded-full py-1.5 text-[11px] font-semibold ${isActive ? "bg-signal text-black" : "text-muted"}`}>
            <Icon className="size-5" /> {label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
