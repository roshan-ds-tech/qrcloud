import clsx from "clsx";
import { Check, KeyRound, LogOut, Monitor, Moon, Sun, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useState } from "react";
import { useNavigate, useOutletContext } from "react-router-dom";
import { useToast } from "../../components/Toast";
import { Button, Field } from "../../components/ui";
import { api, changePassword, fetchAllCodes, getUser, logout } from "../../lib/api";
import { setPreference, useTheme } from "../../lib/theme";
import { Avatar, displayName, LIBRARY_LIMIT } from "./AppShell";

function Section({ title, note, children, className }) {
  return (
    <section className={clsx("grid gap-6 border-t border-line py-8 md:grid-cols-[280px_1fr]", className)}>
      <div>
        <h2 className="font-semibold">{title}</h2>
        <p className="mt-1 text-sm text-muted">{note}</p>
      </div>
      <div>{children}</div>
    </section>
  );
}

const THEMES = [
  { key: "light", label: "Light", icon: Sun, bg: "#FBF7EC", fg: "#000000", card: "#FFFFFF" },
  { key: "dark", label: "Dark", icon: Moon, bg: "#000000", fg: "#FFFFFF", card: "#1B1B1B" },
  { key: "system", label: "Match device", icon: Monitor },
];

function ThemePreview({ t }) {
  if (t.key === "system") {
    return (
      <div className="grid h-full grid-cols-2 overflow-hidden rounded-xl">
        <ThemePreview t={THEMES[0]} />
        <ThemePreview t={THEMES[1]} />
      </div>
    );
  }
  return (
    <div className="h-full p-2.5" style={{ background: t.bg }}>
      <div className="h-1.5 w-8 rounded-full" style={{ background: t.fg, opacity: 0.8 }} />
      <div className="mt-2 rounded-md p-1.5" style={{ background: t.card }}>
        <div className="h-1 w-10 rounded-full" style={{ background: t.fg, opacity: 0.5 }} />
        <div className="mt-1 h-1 w-6 rounded-full" style={{ background: t.fg, opacity: 0.3 }} />
      </div>
      <div className="mt-2 h-2.5 w-12 rounded-full bg-[#FFD23F]" />
    </div>
  );
}

export default function Account() {
  const { session, stats, refreshStats } = useOutletContext();
  const toast = useToast();
  const navigate = useNavigate();
  const { preference } = useTheme();
  const [user, setUser] = useState(null);
  const [pw, setPw] = useState({ next: "", confirm: "" });
  const [pwError, setPwError] = useState("");
  const [saving, setSaving] = useState(false);
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wiping, setWiping] = useState(null); // null | {done, total}

  useEffect(() => { getUser().then(setUser).catch(() => {}); }, []);

  const memberSince = user ? new Date(user.created_at).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "…";
  const lastSignIn = user?.last_sign_in_at ? new Date(user.last_sign_in_at).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" }) : "…";

  const submitPassword = async (e) => {
    e.preventDefault();
    setPwError("");
    if (pw.next.length < 8) return setPwError("Use at least 8 characters.");
    if (pw.next !== pw.confirm) return setPwError("The two passwords don't match.");
    setSaving(true);
    try {
      await changePassword(pw.next);
      setPw({ next: "", confirm: "" });
      toast("Password changed");
    } catch (err) {
      setPwError(err.message);
    } finally {
      setSaving(false);
    }
  };

  const wipe = async () => {
    try {
      const all = await fetchAllCodes();
      setWiping({ done: 0, total: all.length });
      for (const [i, item] of all.entries()) {
        await api("DELETE", `/qr/${item.qrId}`);
        setWiping({ done: i + 1, total: all.length });
      }
      toast(`Deleted ${all.length} ${all.length === 1 ? "code" : "codes"}`);
      refreshStats();
    } catch (e) {
      toast(e.message, "error");
    } finally {
      setWiping(null);
      setConfirmWipe(false);
    }
  };

  return (
    <div>
      {/* profile header */}
      <div className="relative overflow-hidden rounded-[32px] border border-line bg-surface">
        <div className="h-28 bg-signal [background-image:radial-gradient(rgb(0_0_0/0.16)_1px,transparent_1px)] [background-size:18px_18px] sm:h-36" />
        <div className="px-6 pb-6 sm:px-8">
          <div className="-mt-12 flex flex-wrap items-end justify-between gap-4">
            <Avatar email={session.email} className="size-24 text-4xl ring-[6px] ring-surface" />
            <Button variant="outline" icon={LogOut} onClick={() => { logout(); navigate("/"); }}>Log out</Button>
          </div>
          <h1 className="display mt-4 text-4xl sm:text-5xl">{displayName(session.email)}</h1>
          <p className="mt-1 text-muted">{session.email}</p>
          <dl className="mt-6 grid grid-cols-2 gap-4 border-t border-line pt-5 text-sm sm:grid-cols-4">
            {[
              ["Member since", memberSince],
              ["Last login", lastSignIn],
              ["Codes saved", stats ? `${stats.total} of ${LIBRARY_LIMIT}` : "…"],
              ["Storage used", stats ? `${(stats.bytes / 1024).toFixed(1)} KB` : "…"],
            ].map(([k, v]) => (
              <div key={k}><dt className="text-muted">{k}</dt><dd className="mt-0.5 font-semibold">{v}</dd></div>
            ))}
          </dl>
        </div>
      </div>

      <div className="mt-4">
        <Section title="Password" note="Use at least 8 characters. You stay logged in on this device.">
          <form onSubmit={submitPassword} className="grid max-w-xl gap-4 sm:grid-cols-2" noValidate>
            <Field label="New password" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} />
            <Field label="Repeat new password" type="password" autoComplete="new-password" value={pw.confirm} onChange={(e) => setPw({ ...pw, confirm: e.target.value })} />
            {pwError && <p role="alert" className="text-sm text-danger sm:col-span-2">{pwError}</p>}
            <div className="sm:col-span-2"><Button type="submit" variant="solid" icon={KeyRound} loading={saving} disabled={!pw.next}>Change password</Button></div>
          </form>
        </Section>

        <Section title="Appearance" note="Saved in this browser.">
          <div role="radiogroup" aria-label="Theme" className="grid max-w-xl grid-cols-3 gap-3">
            {THEMES.map((t) => {
              const on = preference === t.key;
              return (
                <button key={t.key} role="radio" aria-checked={on} onClick={() => setPreference(t.key)} className={clsx("rounded-2xl border p-2 text-left transition-colors", on ? "border-ink" : "border-line hover:border-line-strong")}>
                  <div className="h-20 overflow-hidden rounded-xl ring-1 ring-line"><ThemePreview t={t} /></div>
                  <div className="mt-2 flex items-center justify-between px-1 pb-0.5 text-sm font-medium">
                    <span className="flex items-center gap-1.5"><t.icon className="size-4" /> {t.label}</span>
                    {on && <motion.span initial={{ scale: 0 }} animate={{ scale: 1 }} className="grid size-5 place-items-center rounded-full bg-signal text-black"><Check className="size-3" strokeWidth={3} /></motion.span>}
                  </div>
                </button>
              );
            })}
          </div>
        </Section>

        <Section title="Delete all codes" note="Removes every image and its details from the cloud. Your account stays.">
          <div className="max-w-xl rounded-2xl border border-danger/30 bg-danger/5 p-5">
            {wiping ? (
              <div>
                <p className="text-sm font-medium">Deleting {wiping.done} of {wiping.total}…</p>
                <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line">
                  <div className="h-full rounded-full bg-danger transition-[width]" style={{ width: `${wiping.total ? (wiping.done / wiping.total) * 100 : 0}%` }} />
                </div>
              </div>
            ) : confirmWipe ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="w-full text-sm">This can't be undone. Delete {stats?.total ?? "all"} codes?</p>
                <Button variant="danger" icon={Trash2} onClick={wipe}>Yes, delete everything</Button>
                <Button variant="ghost" onClick={() => setConfirmWipe(false)}>Keep my codes</Button>
              </div>
            ) : (
              <Button variant="danger" icon={Trash2} disabled={!stats?.total} onClick={() => setConfirmWipe(true)}>Delete all codes</Button>
            )}
          </div>
        </Section>
      </div>
    </div>
  );
}
