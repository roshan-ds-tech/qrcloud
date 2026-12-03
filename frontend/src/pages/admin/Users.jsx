import clsx from "clsx";
import {
  ArrowDown, ArrowUp, Ban, ChevronRight, Dices, FileDown, KeyRound, QrCode, Search, ShieldMinus,
  ShieldPlus, UserCheck, UserPlus, Users as UsersIcon, UserX,
} from "lucide-react";
import { motion } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import { Link, useOutletContext, useSearchParams } from "react-router-dom";
import { useToast } from "../../components/Toast";
import { Button, Checkbox, Field } from "../../components/ui";
import { api } from "../../lib/api";
import { QR_TYPES, typeLabel } from "../../lib/types";
import { Avatar } from "../app/AppShell";
import {
  ConfirmDialog, Dialog, downloadCsv, EASE, Empty, EventRow, fmtBytes, fullTime, Pill, relTime, Sheet,
  Skeleton, useAdmin,
} from "./kit";

const FILTERS = [
  ["all", "All", () => true],
  ["admins", "Admins", (u) => u.isAdmin],
  ["suspended", "Suspended", (u) => u.banned],
  ["active", "Active this week", (u) => u.lastSignInAt && Date.now() - new Date(u.lastSignInAt) < 7 * 86_400_000],
];
const COLUMNS = [
  ["email", "User"],
  ["codes", "Codes"],
  ["bytes", "Storage"],
  ["createdAt", "Joined"],
  ["lastSignInAt", "Last sign-in"],
];

function randomPassword() {
  const chars = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(crypto.getRandomValues(new Uint32Array(14)), (n) => chars[n % chars.length]).join("");
}

function Badges({ u, me }) {
  return (
    <>
      {u.id === me.id && <Pill tone="signal">You</Pill>}
      {u.isAdmin && <Pill tone="admin">Admin</Pill>}
      {u.banned && <Pill tone="danger"><Ban className="size-3" /> Suspended</Pill>}
    </>
  );
}

/* ---------------------------------------------------------------- dialogs */

function PasswordDialog({ open, onClose, title, intro, withEmail, withAdmin, onSubmit, submitLabel }) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [admin, setAdmin] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  useEffect(() => { if (open) { setEmail(""); setPassword(""); setAdmin(false); setError(""); setBusy(false); } }, [open]);
  const submit = async (e) => {
    e.preventDefault();
    setBusy(true); setError("");
    try { await onSubmit({ email, password, admin }); onClose(); } catch (err) { setError(err.message); setBusy(false); }
  };
  return (
    <Dialog open={open} onClose={onClose} title={title}>
      <p className="mt-2 text-[15px] text-muted">{intro}</p>
      <form onSubmit={submit} className="mt-5 space-y-4">
        {withEmail && <Field label="E-mail" type="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@example.com" autoFocus />}
        <div className="flex items-end gap-2">
          <Field className="flex-1" label="Password" required minLength={8} maxLength={72} value={password} onChange={(e) => setPassword(e.target.value)} hint="8 to 72 characters. Share it with the person privately." autoFocus={!withEmail} />
          <Button type="button" variant="outline" className="mb-6" icon={Dices} onClick={() => setPassword(randomPassword())} aria-label="Generate a password" />
        </div>
        {withAdmin && <Checkbox label="Give this account admin rights" checked={admin} onChange={setAdmin} />}
        {error && <p className="text-sm text-danger">{error}</p>}
        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="ghost" onClick={onClose}>Cancel</Button>
          <Button type="submit" variant="primary" loading={busy}>{submitLabel}</Button>
        </div>
      </form>
    </Dialog>
  );
}

/* ------------------------------------------------------------- user sheet */

function UserSheet({ userId, me, onClose, onChanged }) {
  const toast = useToast();
  const [data, setData] = useState(null);
  const [tab, setTab] = useState("codes");
  const [confirm, setConfirm] = useState(null);
  const [pwOpen, setPwOpen] = useState(false);

  const load = () => api("GET", `/admin/users/${userId}`).then(setData).catch((e) => { toast(e.message, "error"); onClose(); });
  useEffect(() => { if (userId) { setData(null); setTab("codes"); load(); } }, [userId]); // eslint-disable-line react-hooks/exhaustive-deps

  const u = data?.user;
  const isMe = u?.id === me.id;
  const patch = async (body, message) => {
    try {
      await api("PATCH", `/admin/users/${userId}`, body);
      toast(message);
      await load();
      onChanged();
    } catch (e) { toast(e.message, "error"); throw e; }
  };
  const remove = async () => {
    try {
      await api("DELETE", `/admin/users/${userId}`);
      toast(`Deleted ${u.email} and ${u.codes} codes.`);
      onChanged();
      onClose();
    } catch (e) { toast(e.message, "error"); throw e; }
  };

  const actions = u && [
    u.banned
      ? { icon: UserCheck, label: "Restore account", hint: "They can sign in again", run: () => setConfirm({ title: "Restore this account?", body: <>{u.email} will be able to sign in and use QRCloud again.</>, label: "Restore", danger: false, go: () => patch({ banned: false }, `${u.email} restored.`) }) }
      : { icon: Ban, label: "Suspend account", hint: "Blocks sign-in and the API", run: () => setConfirm({ title: "Suspend this account?", body: <>{u.email} won't be able to sign in or use their codes until you restore the account. Their codes are kept.</>, label: "Suspend", go: () => patch({ banned: true }, `${u.email} suspended.`) }), disabled: isMe },
    u.isAdmin
      ? { icon: ShieldMinus, label: "Remove admin", hint: "Back to a normal account", run: () => setConfirm({ title: "Remove admin rights?", body: <>{u.email} will lose access to this console.</>, label: "Remove admin", go: () => patch({ admin: false }, `${u.email} is no longer an admin.`) }), disabled: isMe }
      : { icon: ShieldPlus, label: "Make admin", hint: "Full access to this console", run: () => setConfirm({ title: "Make this user an admin?", body: <>{u.email} will be able to see every account and code, and suspend or delete accounts.</>, label: "Make admin", danger: false, go: () => patch({ admin: true }, `${u.email} is now an admin.`) }) },
    { icon: KeyRound, label: "Set password", hint: "For locked-out users", run: () => setPwOpen(true) },
    { icon: UserX, label: "Delete account", hint: "Codes and images too", run: () => setConfirm({ title: "Delete this account?", body: <>This permanently deletes <b className="text-ink">{u.email}</b>, their {u.codes} codes and the images. It can't be undone.</>, label: "Delete forever", type: u.email, go: remove }), disabled: isMe, danger: true },
  ];

  return (
    <Sheet open={!!userId} onClose={onClose} title={u ? u.email : "Loading account"} wide>
      {!u ? (
        <div className="space-y-4 p-6"><Skeleton className="h-28" /><Skeleton className="h-40" /></div>
      ) : (
        <div className="p-5 sm:p-6">
          {/* profile */}
          <div className="relative overflow-hidden rounded-[24px] bg-ink p-5 text-bg">
            <QrCode className="pointer-events-none absolute -top-6 -right-6 size-40 opacity-[0.06]" />
            <div className="flex items-center gap-4">
              <Avatar email={u.email} className="size-14 text-2xl" />
              <div className="min-w-0">
                <p className="truncate font-display text-xl font-bold">{u.email}</p>
                <div className="mt-1 flex flex-wrap gap-1.5"><Badges u={u} me={me} />{!u.isAdmin && !u.banned && !isMe && <Pill className="!bg-white/10 !text-bg/70">Member</Pill>}</div>
              </div>
            </div>
            <dl className="mt-5 grid grid-cols-3 gap-2 text-sm">
              {[["Codes", u.codes], ["Storage", fmtBytes(u.bytes)], ["Last code", u.lastCodeAt ? relTime(u.lastCodeAt) : "none"]].map(([k, v]) => (
                <div key={k} className="rounded-2xl bg-white/[0.07] p-3 ring-1 ring-white/10 dark:bg-black/[0.06] dark:ring-black/10">
                  <dt className="text-xs opacity-60">{k}</dt><dd className="mt-0.5 font-display text-lg font-bold">{v}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-4 text-xs opacity-60">Joined {fullTime(u.createdAt)}. Last signed in {relTime(u.lastSignInAt)}.</p>
          </div>

          {/* privileges */}
          <div className="mt-4 grid grid-cols-2 gap-2">
            {actions.map((act) => (
              <button
                key={act.label} onClick={act.run} disabled={act.disabled}
                title={act.disabled ? "You can't do this to your own account" : undefined}
                className={clsx("group flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 text-left transition-colors enabled:hover:border-ink disabled:cursor-not-allowed disabled:opacity-45", act.danger && "enabled:hover:border-danger")}
              >
                <span className={clsx("grid size-9 shrink-0 place-items-center rounded-xl bg-surface-2 transition-colors", act.danger ? "text-danger group-enabled:group-hover:bg-danger group-enabled:group-hover:text-white" : "group-enabled:group-hover:bg-signal group-enabled:group-hover:text-black")}><act.icon className="size-4" /></span>
                <span className="min-w-0"><span className={clsx("block text-sm font-semibold", act.danger && "text-danger")}>{act.label}</span><span className="block truncate text-xs text-muted">{act.hint}</span></span>
              </button>
            ))}
          </div>

          {/* tabs */}
          <div className="mt-6 flex gap-1 border-b border-line" role="tablist">
            {[["codes", `Codes (${data.codes.length})`], ["activity", "Activity"]].map(([k, l]) => (
              <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={clsx("relative px-3 pb-3 text-sm font-semibold transition-colors", tab === k ? "text-ink" : "text-muted hover:text-ink")}>
                {l}
                {tab === k && <motion.span layoutId="user-tab" className="absolute inset-x-1 -bottom-px h-[2px] rounded-full bg-ink" />}
              </button>
            ))}
          </div>
          <div className="pt-4">
            {tab === "codes" ? (
              data.codes.length === 0 ? <Empty icon={QrCode} title="No codes">This account hasn't saved any codes.</Empty> : (
                <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {data.codes.map((c, i) => {
                    const Icon = QR_TYPES[c.type]?.icon;
                    return (
                      <motion.li key={c.qrId} initial={{ opacity: 0, scale: 0.94 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: Math.min(i, 12) * 0.025, duration: 0.3, ease: EASE }}>
                        <a href={c.thumbUrl} target="_blank" rel="noreferrer" className="group block rounded-2xl border border-line bg-surface p-2 transition-colors hover:border-ink" title={`${c.title || c.payloadPreview}\n${fullTime(c.createdAt)}`}>
                          <img src={c.thumbUrl} alt="" loading="lazy" className="aspect-square w-full rounded-xl bg-white object-contain p-1" />
                          <p className="mt-1.5 flex items-center gap-1 truncate text-xs font-medium">{Icon && <Icon className="size-3 shrink-0 text-muted" />}<span className="truncate">{c.title || typeLabel(c.type)}</span></p>
                        </a>
                      </motion.li>
                    );
                  })}
                </ul>
              )
            ) : data.activity.length === 0 ? <Empty title="No activity recorded" /> : (
              <>
                <ul className="space-y-4">{data.activity.map((e) => <li key={e.id}><EventRow e={e} compact showWho={e.email !== u.email} /></li>)}</ul>
                <Link to={`/admin/activity?user=${u.id}`} className="mt-5 inline-block text-sm font-semibold underline-offset-4 hover:underline">See all of their activity</Link>
              </>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} onConfirm={confirm?.go} title={confirm?.title} body={confirm?.body} confirmLabel={confirm?.label} typeToConfirm={confirm?.type} danger={confirm?.danger !== false} />
      <PasswordDialog
        open={pwOpen} onClose={() => setPwOpen(false)} title="Set a new password" submitLabel="Set password"
        intro={u ? `${u.email} will sign in with this password from now on.` : ""}
        onSubmit={({ password }) => patch({ password }, "Password updated.")}
      />
    </Sheet>
  );
}

/* ------------------------------------------------------------------ page */

export default function Users() {
  const { me } = useOutletContext();
  const toast = useToast();
  const { data, error, reload } = useAdmin("/admin/users");
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState("");
  const [filter, setFilter] = useState("all");
  const [sort, setSort] = useState(["createdAt", "desc"]);
  const [adding, setAdding] = useState(false);
  const openId = params.get("u");

  const rows = useMemo(() => {
    if (!data) return [];
    const test = FILTERS.find((f) => f[0] === filter)[2];
    const term = q.trim().toLowerCase();
    const [key, dir] = sort;
    return data.items
      .filter((u) => test(u) && (!term || u.email.includes(term)))
      .sort((a, b) => {
        const x = a[key] ?? "", y = b[key] ?? "";
        return (x < y ? -1 : x > y ? 1 : 0) * (dir === "asc" ? 1 : -1);
      });
  }, [data, filter, q, sort]);
  const maxCodes = Math.max(1, ...(data?.items ?? []).map((u) => u.codes));

  const open = (id) => { const p = new URLSearchParams(params); p.set("u", id); setParams(p); };
  const close = () => { const p = new URLSearchParams(params); p.delete("u"); setParams(p, { replace: true }); };
  const toggleSort = (key) => setSort(([k, d]) => [key, k === key && d === "desc" ? "asc" : "desc"]);

  const createUser = async ({ email, password, admin }) => {
    const u = await api("POST", "/admin/users", { email, password, admin });
    toast(`Account created for ${u.email}.`);
    reload();
  };
  const exportCsv = () => downloadCsv("qrcloud-users.csv", [
    ["email", "id", "admin", "suspended", "codes", "bytes", "joined", "last_sign_in"],
    ...rows.map((u) => [u.email, u.id, u.isAdmin, u.banned, u.codes, u.bytes, u.createdAt, u.lastSignInAt]),
  ]);

  if (error && !data) return <Empty title="Couldn't load users">{error.message}</Empty>;

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-5xl sm:text-6xl">Users.</h1>
          <p className="mt-2 text-muted">{data ? `${data.items.length} accounts. Open one to see their codes, suspend it, or change its rights.` : "Loading accounts"}</p>
        </div>
        <div className="flex gap-2">
          <Button size="sm" variant="outline" icon={FileDown} onClick={exportCsv} disabled={!rows.length}>Export</Button>
          <Button size="sm" variant="primary" icon={UserPlus} onClick={() => setAdding(true)}>Add user</Button>
        </div>
      </div>

      <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center">
        <label className="relative flex-1 sm:max-w-sm">
          <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-faint" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search by e-mail" aria-label="Search users" className="h-11 w-full rounded-full border border-line bg-surface pr-4 pl-10 text-[15px] placeholder:text-faint focus:border-ink focus:outline-none" />
        </label>
        <div className="flex gap-1 overflow-x-auto rounded-full border border-line bg-surface p-1" role="radiogroup" aria-label="Filter users">
          {FILTERS.map(([key, label]) => {
            const count = data ? data.items.filter(FILTERS.find((f) => f[0] === key)[2]).length : 0;
            return (
              <button key={key} role="radio" aria-checked={filter === key} onClick={() => setFilter(key)} className={clsx("relative flex items-center gap-1.5 rounded-full px-3.5 py-1.5 text-sm font-medium whitespace-nowrap transition-colors", filter === key ? "text-bg" : "text-muted hover:text-ink")}>
                {filter === key && <motion.span layoutId="users-filter" className="absolute inset-0 rounded-full bg-ink" transition={{ type: "spring", bounce: 0.2, duration: 0.4 }} />}
                <span className="relative">{label}</span>
                <span className={clsx("relative text-xs tabular-nums", filter === key ? "text-bg/60" : "text-faint")}>{count}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div className="overflow-hidden rounded-[24px] border border-line bg-surface">
        {!data ? (
          <div className="space-y-2 p-4">{Array.from({ length: 5 }, (_, i) => <Skeleton key={i} className="h-14 rounded-2xl" />)}</div>
        ) : rows.length === 0 ? (
          <Empty icon={UsersIcon} title="No users match">Clear the search or pick another filter.</Empty>
        ) : (
          <>
            {/* table on wide screens */}
            <table className="hidden w-full text-left text-sm md:table">
              <thead className="border-b border-line bg-surface-2/60 text-xs text-muted">
                <tr>
                  {COLUMNS.map(([key, label]) => (
                    <th key={key} scope="col" className="px-5 py-3 font-medium" aria-sort={sort[0] === key ? (sort[1] === "asc" ? "ascending" : "descending") : "none"}>
                      <button onClick={() => toggleSort(key)} className="flex items-center gap-1 hover:text-ink">
                        {label}
                        {sort[0] === key && (sort[1] === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
                      </button>
                    </th>
                  ))}
                  <th className="w-10" aria-label="Open" />
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((u, i) => (
                  <motion.tr
                    key={u.id} onClick={() => open(u.id)}
                    initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i, 15) * 0.025, duration: 0.3, ease: EASE }}
                    className={clsx("group cursor-pointer transition-colors hover:bg-surface-2/70", openId === u.id && "bg-surface-2")}
                  >
                    <td className="px-5 py-3">
                      <button onClick={(e) => { e.stopPropagation(); open(u.id); }} className="flex items-center gap-3 text-left">
                        <Avatar email={u.email} className={clsx("size-9 text-sm", u.banned && "grayscale opacity-50")} />
                        <span className="min-w-0">
                          <span className="block max-w-[280px] truncate font-medium">{u.email}</span>
                          <span className="mt-0.5 flex gap-1"><Badges u={u} me={me} /></span>
                        </span>
                      </button>
                    </td>
                    <td className="px-5 py-3">
                      <span className="flex items-center gap-2.5">
                        <span className="w-7 text-right tabular-nums">{u.codes}</span>
                        <span className="h-1.5 w-16 overflow-hidden rounded-full bg-surface-2"><span className="block h-full rounded-full bg-ink" style={{ width: `${(u.codes / maxCodes) * 100}%` }} /></span>
                      </span>
                    </td>
                    <td className="px-5 py-3 tabular-nums text-muted">{fmtBytes(u.bytes)}</td>
                    <td className="px-5 py-3 text-muted" title={fullTime(u.createdAt)}>{relTime(u.createdAt)}</td>
                    <td className="px-5 py-3 text-muted" title={fullTime(u.lastSignInAt)}>{relTime(u.lastSignInAt)}</td>
                    <td className="pr-4"><ChevronRight className="size-4 text-faint transition-transform group-hover:translate-x-0.5 group-hover:text-ink" /></td>
                  </motion.tr>
                ))}
              </tbody>
            </table>

            {/* cards on phones */}
            <ul className="divide-y divide-line md:hidden">
              {rows.map((u) => (
                <li key={u.id}>
                  <button onClick={() => open(u.id)} className="flex w-full items-center gap-3 px-4 py-3.5 text-left">
                    <Avatar email={u.email} className={clsx("size-10", u.banned && "grayscale opacity-50")} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{u.email}</span>
                      <span className="mt-0.5 flex flex-wrap items-center gap-1 text-xs text-muted"><Badges u={u} me={me} /> {u.codes} codes, joined {relTime(u.createdAt)}</span>
                    </span>
                    <ChevronRight className="size-4 text-faint" />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>

      <UserSheet userId={openId} me={me} onClose={close} onChanged={reload} />
      <PasswordDialog
        open={adding} onClose={() => setAdding(false)} title="Add a user" submitLabel="Create account" withEmail withAdmin
        intro="The account is ready to use straight away; no confirmation e-mail is sent."
        onSubmit={createUser}
      />
    </div>
  );
}
