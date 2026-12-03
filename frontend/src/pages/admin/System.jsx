import { Clock, Database, FileDown, LockKeyhole, ShieldCheck, Sparkles } from "lucide-react";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { useToast } from "../../components/Toast";
import { Button } from "../../components/ui";
import { api } from "../../lib/api";
import { Avatar } from "../app/AppShell";
import { downloadCsv, EventRow, Panel, Skeleton, useAdmin } from "./kit";

const TZ = new Date().getTimezoneOffset();
const minutes = (m) => (m >= 1440 ? `${m / 1440} days` : m >= 60 ? `${m / 60} hours` : `${m} minutes`);

export default function System() {
  const toast = useToast();
  const { data: overview } = useAdmin(`/admin/overview?tz=${TZ}`);
  const { data: users } = useAdmin("/admin/users");
  const [lastCleanup, setLastCleanup] = useState(undefined);
  const [running, setRunning] = useState(false);
  const [exporting, setExporting] = useState(false);

  const loadCleanup = () => api("GET", "/admin/activity?limit=1&action=system.cleanup").then((r) => setLastCleanup(r.items[0] ?? null)).catch(() => setLastCleanup(null));
  useEffect(() => { loadCleanup(); }, []);

  const runCleanup = async () => {
    setRunning(true);
    try {
      const { deleted } = await api("POST", "/admin/cleanup");
      toast(deleted ? `Cleanup removed ${deleted} expired codes.` : "Cleanup finished. Nothing had expired.");
      loadCleanup();
    } catch (e) { toast(e.message, "error"); }
    setRunning(false);
  };

  // Pages through the activity log (up to 1,000 rows) for a CSV.
  const exportActivity = async () => {
    setExporting(true);
    try {
      const rows = [];
      let before = null;
      do {
        const r = await api("GET", `/admin/activity?limit=100${before ? `&before=${before}` : ""}`);
        rows.push(...r.items);
        before = r.nextToken;
      } while (before && rows.length < 1000);
      downloadCsv("qrcloud-activity.csv", [["time", "email", "action", "target", "country", "detail"], ...rows.map((e) => [e.at, e.email, e.action, e.target, e.country, JSON.stringify(e.detail)])]);
    } catch (e) { toast(e.message, "error"); }
    setExporting(false);
  };
  const exportUsers = () => downloadCsv("qrcloud-users.csv", [
    ["email", "id", "admin", "suspended", "codes", "bytes", "joined", "last_sign_in"],
    ...users.items.map((u) => [u.email, u.id, u.isAdmin, u.banned, u.codes, u.bytes, u.createdAt, u.lastSignInAt]),
  ]);

  const c = overview?.config;
  const limits = c && [
    ["Codes per account", c.maxItemsPerUser.toLocaleString(), "MAX_ITEMS_PER_USER"],
    ["Codes are kept for", `${c.ttlDays} days`, "TTL_DAYS"],
    ["Image links last", minutes(c.signedUrlSeconds / 60), "SIGNED_URL_SECONDS"],
    ["Share links", `${minutes(c.shareMinutes[0])} to ${minutes(c.shareMinutes[1])}`, "fixed in app.py"],
    ["Longest content", `${c.maxPayloadChars.toLocaleString()} characters`, "MAX_PAYLOAD_CHARS"],
    ["Image bucket", c.bucket, "QR_BUCKET"],
  ];
  const admins = users?.items.filter((u) => u.isAdmin) ?? [];

  return (
    <div>
      <div className="mb-8">
        <h1 className="display text-5xl sm:text-6xl">System.</h1>
        <p className="mt-2 text-muted">Limits, scheduled cleanup, admin access and data exports.</p>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel className="lg:col-span-2" title="Limits" sub="Change these in Vercel, under Settings, Environment Variables, then redeploy.">
          {!limits ? <Skeleton className="h-64" /> : (
            <dl className="divide-y divide-line">
              {limits.map(([label, value, env]) => (
                <div key={label} className="grid grid-cols-[1fr_auto] items-baseline gap-x-4 gap-y-0.5 py-3 sm:grid-cols-[1fr_auto_200px]">
                  <dt className="text-muted">{label}</dt>
                  <dd className="font-display text-lg font-bold">{value}</dd>
                  <dd className="col-span-2 font-mono text-xs text-faint sm:col-span-1 sm:text-right">{env}</dd>
                </div>
              ))}
            </dl>
          )}
        </Panel>

        <section className="flex flex-col rounded-[24px] bg-signal p-6 text-black">
          <Sparkles className="size-6" />
          <h2 className="display mt-4 text-3xl">Cleanup</h2>
          <p className="mt-2 text-sm text-black/70">Runs by itself every day at 03:00 UTC. It deletes codes older than {c?.ttlDays ?? 90} days, with their images, and activity older than 90 days.</p>
          <div className="mt-5 rounded-2xl bg-black/[0.07] p-4 text-sm">
            {lastCleanup === undefined ? "Checking the last run" : lastCleanup ? (
              <div className="[&_*]:!text-black/80"><EventRow e={lastCleanup} compact /></div>
            ) : "No cleanup has been recorded yet."}
          </div>
          <div className="mt-auto pt-5"><Button variant="black" className="w-full" loading={running} onClick={runCleanup} icon={Clock}>Run cleanup now</Button></div>
        </section>

        <Panel title="Admins" sub="People with access to this console">
          {!users ? <Skeleton className="h-32" /> : (
            <ul className="space-y-2">
              {admins.map((u) => (
                <li key={u.id}>
                  <Link to={`/admin/users?u=${u.id}`} className="-mx-2 flex items-center gap-3 rounded-xl px-2 py-1.5 hover:bg-surface-2">
                    <Avatar email={u.email} className="size-9 text-sm" />
                    <span className="min-w-0 flex-1 truncate text-sm font-medium">{u.email}</span>
                    <ShieldCheck className="size-4 text-muted" />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <p className="mt-4 text-sm text-muted">To add an admin, open the person on the Users page and choose Make admin.</p>
        </Panel>

        <Panel title="Exports" sub="CSV files that open in Excel, Numbers or Google Sheets">
          <div className="space-y-2">
            <Button variant="outline" className="w-full justify-start" icon={FileDown} onClick={exportUsers} disabled={!users}>All users</Button>
            <Button variant="outline" className="w-full justify-start" icon={FileDown} onClick={exportActivity} loading={exporting}>Activity log (latest 1,000)</Button>
          </div>
        </Panel>

        <Panel title="How data is protected" sub="What keeps each account private">
          <ul className="space-y-3 text-sm">
            {[
              [LockKeyhole, "Admin rights live in the account's app_metadata, which only the server's secret key can change. Users can't make themselves admins."],
              [Database, "Both database tables have Row Level Security on with no policies, so the browser can't read them; only the API can."],
              [ShieldCheck, "Images sit in a private bucket. Everyone, admins included, sees them through links that expire."],
            ].map(([Icon, text]) => (
              <li key={text} className="flex gap-3"><Icon className="mt-0.5 size-4 shrink-0 text-muted" /><span className="text-muted">{text}</span></li>
            ))}
          </ul>
        </Panel>
      </div>
    </div>
  );
}
