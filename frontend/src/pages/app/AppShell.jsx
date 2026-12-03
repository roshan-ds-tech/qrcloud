import clsx from "clsx";
import { LayoutDashboard, LayoutGrid, LogOut, PenTool, Plus, ShieldCheck, UserRound } from "lucide-react";
import { motion } from "motion/react";
import { Suspense, useCallback, useEffect, useState } from "react";
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import Logo from "../../components/Logo";
import ThemeToggle from "../../components/ThemeToggle";
import { api, getMe, getSession, logout, onSessionChange } from "../../lib/api";
import { prefetchAppPages } from "../../lib/pages";

export const LIBRARY_LIMIT = 200; // MAX_ITEMS_PER_USER on the server

const NAV = [
  { to: "/app", label: "Dashboard", icon: LayoutDashboard, end: true },
  { to: "/app/studio", label: "Studio", icon: PenTool },
  { to: "/app/library", label: "Library", icon: LayoutGrid },
  { to: "/app/account", label: "Account", icon: UserRound },
];

export const displayName = (email = "") => {
  const name = email.split("@")[0].split(/[._-]/)[0] || "there";
  return name.charAt(0).toUpperCase() + name.slice(1);
};

export function Avatar({ email, className = "size-10 text-base" }) {
  return (
    <span className={clsx("grid shrink-0 place-items-center rounded-full bg-signal font-display font-bold text-black uppercase", className)}>
      {email?.[0] ?? "?"}
    </span>
  );
}

function StorageMeter({ stats }) {
  const used = stats ? stats.total / LIBRARY_LIMIT : 0;
  return (
    <div className="rounded-2xl border border-line bg-surface-2 p-4">
      <div className="flex items-baseline justify-between text-sm">
        <span className="font-semibold">Library space</span>
        <span className="tabular-nums text-muted">{stats ? `${stats.total}/${LIBRARY_LIMIT}` : "–"}</span>
      </div>
      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
        <motion.div className="h-full origin-left rounded-full bg-ink" initial={false} animate={{ scaleX: Math.max(used, stats?.total ? 0.02 : 0) }} transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }} />
      </div>
      <p className="mt-2 text-xs text-faint">{stats ? `${(stats.bytes / 1024).toFixed(1)} KB of images stored` : "Loading"}</p>
    </div>
  );
}

function PageSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading">
      <div className="h-12 w-56 animate-pulse rounded-2xl bg-surface-2" />
      <div className="grid gap-4 md:grid-cols-3">
        {[0, 1, 2].map((i) => <div key={i} className="h-40 animate-pulse rounded-[26px] bg-surface-2" />)}
      </div>
    </div>
  );
}

export default function AppShell() {
  const [session, setSession] = useState(getSession);
  const [stats, setStats] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();
  useEffect(() => onSessionChange(setSession), []);

  // Sidebar numbers; pages call refreshStats() after saving or deleting.
  const refreshStats = useCallback(() => api("GET", "/stats").then(setStats).catch(() => {}), []);
  useEffect(() => { if (session) refreshStats(); }, [session, refreshStats]);
  useEffect(prefetchAppPages, []);
  useEffect(() => { if (session) getMe().then((me) => setIsAdmin(me.isAdmin)).catch(() => {}); }, [session]);

  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  const current = NAV.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to))) ?? NAV[0];

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[272px_1fr]">
      {/* ------------------------------------------------ sidebar (desktop) */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-line bg-surface px-4 py-5 lg:flex">
        <div className="px-2"><Logo to="/app" /></div>
        <Link to="/app/studio" className="mt-7">
          <span className="flex h-11 items-center justify-center gap-2 rounded-full bg-signal font-semibold text-black shadow-[inset_0_-2px_0_rgb(0_0_0/0.18)] transition-colors hover:bg-signal-strong">
            <Plus className="size-4" strokeWidth={2.5} /> New code
          </span>
        </Link>
        <nav className="mt-6 space-y-1" aria-label="Main">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="relative block rounded-xl">
              {({ isActive }) => (
                <>
                  {isActive && <motion.span layoutId="side-nav" className="absolute inset-0 rounded-xl bg-surface-2 ring-1 ring-line" transition={{ type: "spring", bounce: 0.15, duration: 0.4 }} />}
                  <span className={clsx("relative flex items-center gap-3 px-3 py-2.5 text-[15px] font-medium transition-colors", isActive ? "text-ink" : "text-muted hover:text-ink")}>
                    <n.icon className={clsx("size-[18px]", isActive && "text-ink")} />
                    {n.label}
                    {isActive && <span className="ml-auto size-1.5 rounded-full bg-signal ring-2 ring-signal/30" />}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </nav>
        <div className="mt-auto space-y-3">
          {isAdmin && (
            <Link to="/admin" className="group flex items-center gap-3 rounded-2xl bg-black p-3 text-white transition-transform hover:-translate-y-0.5">
              <span className="grid size-9 place-items-center rounded-xl bg-signal text-black"><ShieldCheck className="size-[18px]" /></span>
              <span className="min-w-0 flex-1"><span className="block text-sm font-semibold">Admin console</span><span className="block text-xs text-white/55">Users, codes, activity</span></span>
            </Link>
          )}
          <StorageMeter stats={stats} />
          <div className="flex items-center gap-3 rounded-2xl p-2">
            <Avatar email={session.email} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{displayName(session.email)}</p>
              <p className="truncate text-xs text-muted">{session.email}</p>
            </div>
            <button onClick={() => { logout(); navigate("/"); }} className="grid size-9 place-items-center rounded-full text-muted hover:bg-surface-2 hover:text-ink" aria-label="Log out" title="Log out">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* ------------------------------------------------ main column */}
      <div className="min-w-0">
        <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-md">
          <div className="flex h-16 items-center justify-between gap-4 px-4 sm:px-8">
            <div className="flex items-center gap-3">
              <span className="lg:hidden"><Logo to="/app" /></span>
              <p className="hidden text-sm text-muted lg:block">
                QRCloud <span className="mx-1.5 text-faint">/</span> <span className="font-medium text-ink">{current.label}</span>
              </p>
            </div>
            <div className="flex items-center gap-2">
              {isAdmin && <Link to="/admin" className="grid size-10 place-items-center rounded-full bg-black text-signal lg:hidden" aria-label="Admin console"><ShieldCheck className="size-[18px]" /></Link>}
              <ThemeToggle />
              <Link to="/app/account" className="lg:hidden" aria-label="Account"><Avatar email={session.email} /></Link>
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1280px] px-4 pt-8 pb-28 sm:px-8 lg:pb-16">
          {/* Pages fade in; no exit animation, so a page change never waits on the
              old page. A page that is still downloading shows a skeleton here,
              so the sidebar and header always stay on screen. */}
          <Suspense fallback={<PageSkeleton />}>
            <motion.div key={location.pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18, ease: "easeOut" }}>
              <Outlet context={{ session, stats, refreshStats }} />
            </motion.div>
          </Suspense>
        </main>
      </div>

      {/* ------------------------------------------------ bottom tabs (phone/tablet) */}
      <nav aria-label="Main" className="fixed inset-x-3 bottom-3 z-40 grid grid-cols-4 rounded-full border border-line bg-surface/95 p-1.5 shadow-lift backdrop-blur-md lg:hidden">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => clsx("flex flex-col items-center gap-0.5 rounded-full py-1.5 text-[11px] font-semibold", isActive ? "bg-signal text-black" : "text-muted")}>
            <n.icon className="size-5" /> {n.label}
          </NavLink>
        ))}
      </nav>
    </div>
  );
}
