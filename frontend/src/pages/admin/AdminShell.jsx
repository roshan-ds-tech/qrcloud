import clsx from "clsx";
import {
  Activity, ArrowLeft, CornerDownLeft, LayoutDashboard, LogOut, QrCode, Search, Server, ShieldAlert,
  Users,
} from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Link, Navigate, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { LogoMark } from "../../components/Logo";
import ThemeToggle from "../../components/ThemeToggle";
import { api, getMe, getSession, logout, onSessionChange } from "../../lib/api";
import { prefetchAdminPages } from "../../lib/pages";
import { Avatar } from "../app/AppShell";
import { Skeleton } from "./kit";

const NAV = [
  { to: "/admin", label: "Overview", icon: LayoutDashboard, end: true, hint: "Totals, trends and live activity" },
  { to: "/admin/activity", label: "Activity", icon: Activity, hint: "Everything that happened, newest first" },
  { to: "/admin/users", label: "Users", icon: Users, hint: "Accounts, suspensions and admin rights" },
  { to: "/admin/codes", label: "Codes", icon: QrCode, hint: "Every code from every user" },
  { to: "/admin/system", label: "System", icon: Server, hint: "Limits, cleanup and exports" },
];

/* ---------------------------------------------------- command palette (⌘K) */

function CommandPalette({ open, onClose }) {
  const navigate = useNavigate();
  const [q, setQ] = useState("");
  const [users, setUsers] = useState([]);
  const [active, setActive] = useState(0);
  const listRef = useRef(null);

  useEffect(() => {
    if (!open) return;
    setQ(""); setActive(0);
    api("GET", "/admin/users").then((r) => setUsers(r.items)).catch(() => {});
  }, [open]);

  const items = useMemo(() => {
    const term = q.trim().toLowerCase();
    const pages = NAV.filter((n) => !term || n.label.toLowerCase().includes(term)).map((n) => ({ key: n.to, icon: n.icon, label: n.label, sub: n.hint, go: n.to, group: "Go to" }));
    const people = term ? users.filter((u) => u.email.includes(term)).slice(0, 6).map((u) => ({ key: u.id, email: u.email, label: u.email, sub: `${u.codes} codes${u.banned ? ", suspended" : ""}`, go: `/admin/users?u=${u.id}`, group: "Users" })) : [];
    const search = term ? [{ key: "codes-q", icon: Search, label: `Search codes for “${q.trim()}”`, go: `/admin/codes?q=${encodeURIComponent(q.trim())}`, group: "Search" }] : [];
    return [...pages, ...people, ...search];
  }, [q, users]);

  useEffect(() => setActive(0), [q]);
  useEffect(() => { listRef.current?.querySelector(`[data-i="${active}"]`)?.scrollIntoView({ block: "nearest" }); }, [active]);

  const choose = (item) => { onClose(); navigate(item.go); };
  const onKey = (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setActive((i) => Math.min(items.length - 1, i + 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(0, i - 1)); }
    else if (e.key === "Enter" && items[active]) choose(items[active]);
    else if (e.key === "Escape") onClose();
  };

  let lastGroup = null;
  return createPortal(
    <AnimatePresence>
      {open && (
        <div className="fixed inset-0 z-[95] flex items-start justify-center px-4 pt-[12vh]" role="dialog" aria-modal="true" aria-label="Command menu">
          <motion.div className="absolute inset-0 bg-black/50 backdrop-blur-[3px]" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
          <motion.div
            className="relative w-full max-w-[580px] overflow-hidden rounded-[24px] border border-line bg-surface shadow-2xl"
            initial={{ opacity: 0, scale: 0.97, y: -8 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.98 }}
            transition={{ type: "spring", bounce: 0.12, duration: 0.3 }}
          >
            <div className="flex items-center gap-3 border-b border-line px-5">
              <Search className="size-[18px] text-muted" />
              <input
                autoFocus value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={onKey}
                placeholder="Jump to a page, find a user by e-mail, search codes"
                className="h-14 flex-1 bg-transparent text-[15px] placeholder:text-faint focus:outline-none focus-visible:outline-none"
                role="combobox" aria-expanded="true" aria-controls="cmdk-list" aria-activedescendant={`cmdk-${active}`}
              />
              <kbd className="rounded-md border border-line px-1.5 py-0.5 font-mono text-[11px] text-faint">Esc</kbd>
            </div>
            <ul ref={listRef} id="cmdk-list" role="listbox" className="max-h-[50vh] overflow-y-auto p-2">
              {items.length === 0 && <li className="px-3 py-8 text-center text-sm text-muted">Nothing matches “{q}”.</li>}
              {items.map((item, i) => {
                const header = item.group !== lastGroup ? (lastGroup = item.group) : null;
                return (
                  <li key={item.key} role="presentation">
                    {header && <p className="px-3 pt-3 pb-1.5 text-xs font-medium text-faint">{header}</p>}
                    <button
                      id={`cmdk-${i}`} data-i={i} role="option" aria-selected={i === active}
                      onMouseMove={() => setActive(i)} onClick={() => choose(item)}
                      className="relative flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left"
                    >
                      {i === active && <motion.span layoutId="cmdk-hl" className="absolute inset-0 rounded-xl bg-surface-2" transition={{ type: "spring", bounce: 0, duration: 0.25 }} />}
                      <span className="relative grid size-8 shrink-0 place-items-center rounded-lg bg-surface-2 ring-1 ring-line">
                        {item.email ? <Avatar email={item.email} className="size-8 text-xs" /> : <item.icon className="size-4" />}
                      </span>
                      <span className="relative min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">{item.label}</span>
                        {item.sub && <span className="block truncate text-xs text-muted">{item.sub}</span>}
                      </span>
                      {i === active && <CornerDownLeft className="relative size-4 text-faint" />}
                    </button>
                  </li>
                );
              })}
            </ul>
          </motion.div>
        </div>
      )}
    </AnimatePresence>,
    document.body,
  );
}

/* ------------------------------------------------------------------ shell */

function NotAdmin() {
  return (
    <div className="grid min-h-dvh place-items-center px-6 text-center">
      <div className="max-w-sm">
        <span className="mx-auto grid size-16 place-items-center rounded-2xl bg-ink text-signal"><ShieldAlert className="size-7" /></span>
        <h1 className="display mt-6 text-4xl">Admins only.</h1>
        <p className="mt-3 text-muted">This account doesn't have admin rights. An existing admin can give them to you from the Users page.</p>
        <Link to="/app" className="mt-8 inline-flex h-11 items-center gap-2 rounded-full bg-signal px-5 font-semibold text-black"><ArrowLeft className="size-4" /> Back to my dashboard</Link>
      </div>
    </div>
  );
}

export default function AdminShell() {
  const [session, setSession] = useState(getSession);
  const [me, setMe] = useState(null);
  const [palette, setPalette] = useState(false);
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => onSessionChange(setSession), []);
  useEffect(() => { if (session) getMe().then(setMe).catch(() => setMe({ isAdmin: false })); }, [session]);
  useEffect(() => { if (me?.isAdmin) prefetchAdminPages(); }, [me]);
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette((o) => !o); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  if (!session) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  if (!me) return <div className="grid min-h-dvh place-items-center"><span className="size-8 animate-spin rounded-full border-2 border-line border-t-ink" aria-label="Loading" /></div>;
  if (!me.isAdmin) return <NotAdmin />;

  const current = NAV.find((n) => (n.end ? location.pathname === n.to : location.pathname.startsWith(n.to))) ?? NAV[0];
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);

  return (
    <div className="min-h-dvh lg:grid lg:grid-cols-[256px_1fr]">
      {/* Sidebar: black in both themes, so the admin area never feels like the user app. */}
      <aside className="sticky top-0 hidden h-dvh flex-col border-r border-white/10 bg-black px-4 py-5 text-white lg:flex">
        <Link to="/admin" className="flex items-center gap-2.5 px-2">
          <LogoMark />
          <span className="leading-tight">
            <span className="block font-display text-lg font-bold [font-variation-settings:'wdth'_85]">QRCloud</span>
            <span className="block text-xs text-white/50">Admin console</span>
          </span>
        </Link>

        <button onClick={() => setPalette(true)} className="mt-7 flex h-10 items-center gap-2.5 rounded-xl bg-white/[0.07] px-3 text-sm text-white/55 ring-1 ring-white/10 transition-colors hover:bg-white/10 hover:text-white">
          <Search className="size-4" /> Search
          <kbd className="ml-auto font-mono text-[11px] text-white/40">{isMac ? "⌘" : "Ctrl "}K</kbd>
        </button>

        <nav className="mt-5 space-y-1" aria-label="Admin">
          {NAV.map((n) => (
            <NavLink key={n.to} to={n.to} end={n.end} className="relative block rounded-xl">
              {({ isActive }) => (
                <>
                  {isActive && <motion.span layoutId="admin-nav" className="absolute inset-0 rounded-xl bg-white/[0.09] ring-1 ring-white/10" transition={{ type: "spring", bounce: 0.15, duration: 0.4 }} />}
                  {isActive && <motion.span layoutId="admin-nav-bar" className="absolute top-2 bottom-2 left-0 w-[3px] rounded-full bg-signal" transition={{ type: "spring", bounce: 0.15, duration: 0.4 }} />}
                  <span className={clsx("relative flex items-center gap-3 px-3.5 py-2.5 text-[15px] font-medium transition-colors", isActive ? "text-white" : "text-white/55 hover:text-white")}>
                    <n.icon className={clsx("size-[18px]", isActive && "text-signal")} /> {n.label}
                  </span>
                </>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto space-y-2">
          <Link to="/app" className="flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-sm text-white/55 transition-colors hover:bg-white/[0.07] hover:text-white">
            <ArrowLeft className="size-4" /> Back to my dashboard
          </Link>
          <div className="flex items-center gap-3 rounded-2xl bg-white/[0.05] p-2.5 ring-1 ring-white/10">
            <Avatar email={me.email} className="size-9 text-sm" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-semibold">{me.email.split("@")[0]}</p>
              <p className="text-xs text-signal">Admin</p>
            </div>
            <button onClick={() => { logout(); navigate("/"); }} className="grid size-8 place-items-center rounded-full text-white/50 hover:bg-white/10 hover:text-white" aria-label="Log out" title="Log out">
              <LogOut className="size-4" />
            </button>
          </div>
        </div>
      </aside>

      <div className="min-w-0">
        <header className="sticky top-0 z-40 border-b border-line bg-bg/85 backdrop-blur-md">
          <div className="flex h-16 items-center justify-between gap-3 px-4 sm:px-8">
            <div className="flex min-w-0 items-center gap-3">
              <Link to="/admin" className="lg:hidden" aria-label="Admin overview"><LogoMark /></Link>
              <p className="truncate text-sm text-muted">
                <span className="hidden sm:inline">Admin <span className="mx-1.5 text-faint">/</span></span>
                <span className="font-medium text-ink">{current.label}</span>
              </p>
              <span className="hidden items-center gap-1.5 rounded-full border border-line bg-surface px-2.5 py-1 text-xs font-medium text-muted sm:flex" title="Signed in as admin">
                <span className="relative flex size-2"><span className="absolute inset-0 animate-ping rounded-full bg-ok opacity-60" /><span className="relative size-2 rounded-full bg-ok" /></span>
                Live
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button onClick={() => setPalette(true)} className="grid size-10 place-items-center rounded-full border border-line bg-surface lg:hidden" aria-label="Search"><Search className="size-[18px]" /></button>
              <ThemeToggle />
            </div>
          </div>
        </header>

        <main className="mx-auto max-w-[1360px] px-4 pt-8 pb-28 sm:px-8 lg:pb-16">
          <Suspense fallback={<div className="space-y-4"><Skeleton className="h-12 w-64" /><div className="grid gap-4 md:grid-cols-4">{[0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-44" />)}</div></div>}>
            <motion.div key={location.pathname} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.18, ease: "easeOut" }}>
              <Outlet context={{ me }} />
            </motion.div>
          </Suspense>
        </main>
      </div>

      {/* bottom tabs on phones/tablets */}
      <nav aria-label="Admin" className="fixed inset-x-3 bottom-3 z-40 grid grid-cols-5 rounded-full bg-black p-1.5 shadow-lift ring-1 ring-white/10 lg:hidden">
        {NAV.map((n) => (
          <NavLink key={n.to} to={n.to} end={n.end} className={({ isActive }) => clsx("flex flex-col items-center gap-0.5 rounded-full py-1.5 text-[10px] font-semibold", isActive ? "bg-signal text-black" : "text-white/60")}>
            <n.icon className="size-[18px]" /> {n.label}
          </NavLink>
        ))}
      </nav>

      <CommandPalette open={palette} onClose={() => setPalette(false)} />
    </div>
  );
}
