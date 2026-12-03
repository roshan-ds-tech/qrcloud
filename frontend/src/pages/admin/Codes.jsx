import clsx from "clsx";
import { Check, Download, ExternalLink, FileDown, LayoutGrid, QrCode, Rows3, Search, Trash2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { useToast } from "../../components/Toast";
import { Button } from "../../components/ui";
import { api, startDownload } from "../../lib/api";
import { QR_TYPES, typeLabel } from "../../lib/types";
import { Avatar } from "../app/AppShell";
import { ConfirmDialog, downloadCsv, EASE, Empty, fmtBytes, fullTime, relTime, Sheet, Skeleton } from "./kit";

function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value);
  useEffect(() => { const t = setTimeout(() => setV(value), ms); return () => clearTimeout(t); }, [value, ms]);
  return v;
}

function SelectBox({ checked, onChange, className }) {
  return (
    <button
      type="button" role="checkbox" aria-checked={checked} aria-label={checked ? "Deselect" : "Select"}
      onClick={(e) => { e.stopPropagation(); onChange(); }}
      className={clsx("grid size-6 place-items-center rounded-lg border-2 transition-all", checked ? "border-black bg-signal text-black" : "border-line-strong bg-surface/90 text-transparent hover:border-ink", className)}
    >
      <Check className="size-3.5" strokeWidth={3} />
    </button>
  );
}

function CodeSheet({ code, onClose, onDelete }) {
  const toast = useToast();
  const download = async () => {
    try { startDownload((await api("GET", `/admin/codes/${code.qrId}?download=1`)).url); } catch (e) { toast(e.message, "error"); }
  };
  const o = code?.options || {};
  const facts = code && [
    ["Type", typeLabel(code.type)],
    ["Content", code.payloadPreview],
    ["Format", `${(o.format || "png").toUpperCase()}, ${o.size ?? 512} px`],
    ["Damage tolerance", { L: "Low", M: "Medium", Q: "High", H: "Highest" }[o.ec] ?? "Medium"],
    ["File size", fmtBytes(code.sizeBytes)],
    ["Made", fullTime(code.createdAt)],
    ["Removed automatically", fullTime(code.expiresAt)],
    ["Code id", code.qrId],
  ];
  return (
    <Sheet open={!!code} onClose={onClose} title={code ? code.title || typeLabel(code.type) : ""}>
      {code && (
        <div className="p-5 sm:p-6">
          <motion.div initial={{ scale: 0.94, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ type: "spring", bounce: 0.25, duration: 0.5 }} className="mx-auto max-w-[300px] rounded-[26px] bg-white p-5 shadow-lift ring-1 ring-black/5">
            <img src={code.thumbUrl} alt={`QR code: ${code.payloadPreview}`} className="aspect-square w-full object-contain" />
          </motion.div>
          <Link to={`/admin/users?u=${code.userId}`} className="mt-6 flex items-center gap-3 rounded-2xl border border-line bg-surface p-3 transition-colors hover:border-ink">
            <Avatar email={code.ownerEmail} className="size-9 text-sm" />
            <span className="min-w-0 flex-1"><span className="block text-xs text-muted">Owner</span><span className="block truncate font-medium">{code.ownerEmail || "Deleted account"}</span></span>
          </Link>
          <dl className="mt-4 divide-y divide-line rounded-2xl border border-line bg-surface px-4 text-sm">
            {facts.map(([k, v]) => (
              <div key={k} className="flex justify-between gap-6 py-2.5">
                <dt className="shrink-0 text-muted">{k}</dt><dd className="min-w-0 text-right font-medium break-words">{v}</dd>
              </div>
            ))}
          </dl>
          <div className="mt-5 grid grid-cols-3 gap-2">
            <a href={code.thumbUrl} target="_blank" rel="noreferrer"><Button variant="outline" className="w-full" icon={ExternalLink}>Open</Button></a>
            <Button variant="outline" icon={Download} onClick={download}>Download</Button>
            <Button variant="danger" icon={Trash2} onClick={() => onDelete([code.qrId])}>Delete</Button>
          </div>
        </div>
      )}
    </Sheet>
  );
}

export default function Codes() {
  const toast = useToast();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") || "");
  const search = useDebounced(q);
  const type = params.get("type") || "";
  const user = params.get("user") || "";
  const [items, setItems] = useState(null);
  const [next, setNext] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [view, setView] = useState("grid");
  const [selected, setSelected] = useState(() => new Set());
  const [preview, setPreview] = useState(null);
  const [confirm, setConfirm] = useState(null);

  const fetchPage = useCallback((token) => {
    const qs = new URLSearchParams({ limit: "30", ...(token && { nextToken: token }), ...(type && { type }), ...(user && { user }), ...(search.trim() && { q: search.trim() }) });
    return api("GET", `/admin/codes?${qs}`);
  }, [type, user, search]);

  useEffect(() => {
    setItems(null); setSelected(new Set());
    fetchPage().then((r) => { setItems(r.items); setNext(r.nextToken); }).catch((e) => { setItems([]); toast(e.message, "error"); });
  }, [fetchPage, toast]);

  const more = async () => {
    setLoadingMore(true);
    try { const r = await fetchPage(next); setItems((c) => [...c, ...r.items]); setNext(r.nextToken); } catch (e) { toast(e.message, "error"); }
    setLoadingMore(false);
  };
  const setParam = (k, v) => { const p = new URLSearchParams(params); if (v) p.set(k, v); else p.delete(k); setParams(p, { replace: true }); };
  const toggle = (id) => setSelected((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allSelected = items?.length > 0 && items.every((i) => selected.has(i.qrId));

  const askDelete = (ids) => setConfirm({
    ids,
    title: ids.length === 1 ? "Delete this code?" : `Delete ${ids.length} codes?`,
    body: "The image and its record are deleted for good. The owner will no longer see it in their library, and any share links stop working.",
  });
  const doDelete = async () => {
    const { ids } = confirm;
    try {
      const { deleted } = await api("POST", "/admin/codes/delete", { ids });
      setItems((c) => c.filter((i) => !ids.includes(i.qrId)));
      setSelected(new Set());
      if (preview && ids.includes(preview.qrId)) setPreview(null);
      toast(deleted === 1 ? "Code deleted." : `${deleted} codes deleted.`);
    } catch (e) { toast(e.message, "error"); throw e; }
  };
  const ownerEmail = user && items?.find((i) => i.userId === user)?.ownerEmail;
  const exportCsv = () => downloadCsv("qrcloud-codes.csv", [
    ["id", "owner", "type", "title", "content", "bytes", "created", "expires"],
    ...(items ?? []).map((c) => [c.qrId, c.ownerEmail, c.type, c.title, c.payloadPreview, c.sizeBytes, c.createdAt, c.expiresAt]),
  ]);

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-5xl sm:text-6xl">Codes.</h1>
          <p className="mt-2 text-muted">Every code saved by every user. Select several to delete them together.</p>
        </div>
        <Button size="sm" variant="outline" icon={FileDown} onClick={exportCsv} disabled={!items?.length}>Export loaded</Button>
      </div>

      <div className="sticky top-16 z-30 -mx-4 mb-5 space-y-3 bg-bg/90 px-4 py-3 backdrop-blur-md sm:-mx-8 sm:px-8">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-[220px] flex-1 sm:max-w-sm">
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-faint" />
            <input value={q} onChange={(e) => { setQ(e.target.value); setParam("q", e.target.value); }} placeholder="Search titles and content" aria-label="Search codes" className="h-11 w-full rounded-full border border-line bg-surface pr-4 pl-10 text-[15px] placeholder:text-faint focus:border-ink focus:outline-none" />
          </label>
          {user && (
            <button onClick={() => setParam("user", "")} className="flex h-11 items-center gap-1.5 rounded-full bg-signal pr-3 pl-4 text-sm font-semibold text-black">
              Owner: {ownerEmail || "selected user"} <X className="size-3.5" />
            </button>
          )}
          <div className="ml-auto flex rounded-full border border-line bg-surface p-1" role="radiogroup" aria-label="View">
            {[["grid", LayoutGrid, "Grid"], ["list", Rows3, "List"]].map(([v, Icon, label]) => (
              <button key={v} role="radio" aria-checked={view === v} aria-label={label} onClick={() => setView(v)} className={clsx("relative grid size-9 place-items-center rounded-full transition-colors", view === v ? "text-bg" : "text-muted hover:text-ink")}>
                {view === v && <motion.span layoutId="codes-view" className="absolute inset-0 rounded-full bg-ink" transition={{ type: "spring", bounce: 0.2, duration: 0.35 }} />}
                <Icon className="relative size-4" />
              </button>
            ))}
          </div>
        </div>
        <div className="-mx-1 flex gap-1.5 overflow-x-auto px-1 pb-0.5">
          {[["", "All types", QrCode], ...Object.entries(QR_TYPES).map(([k, t]) => [k, t.label, t.icon])].map(([k, label, Icon]) => (
            <button key={k || "all"} onClick={() => setParam("type", k)} aria-pressed={type === k} className={clsx("flex shrink-0 items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition-colors", type === k ? "border-ink bg-ink text-bg" : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink")}>
              <Icon className="size-3.5" /> {label}
            </button>
          ))}
        </div>
      </div>

      {items === null ? (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">{Array.from({ length: 10 }, (_, i) => <Skeleton key={i} className="aspect-[4/5]" />)}</div>
      ) : items.length === 0 ? (
        <div className="rounded-[24px] border border-line bg-surface"><Empty icon={QrCode} title="No codes found">{search || type || user ? "Nothing matches these filters. Clear them to see every code." : "Nobody has saved a code yet."}</Empty></div>
      ) : (
        <>
          <div className="mb-3 flex items-center gap-3 text-sm text-muted">
            <SelectBox checked={allSelected} onChange={() => setSelected(allSelected ? new Set() : new Set(items.map((i) => i.qrId)))} />
            {allSelected ? "Deselect all" : `Select all ${items.length} shown`}
          </div>
          {view === "grid" ? (
            <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
              {items.map((c, i) => {
                const Icon = QR_TYPES[c.type]?.icon ?? QrCode;
                const on = selected.has(c.qrId);
                return (
                  <motion.li key={c.qrId} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: Math.min(i % 30, 15) * 0.03, duration: 0.35, ease: EASE }}>
                    <div
                      role="button" tabIndex={0} onClick={() => setPreview(c)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), setPreview(c))}
                      className={clsx("group relative cursor-pointer rounded-[22px] border bg-surface p-2.5 transition-[border-color,box-shadow,transform] duration-200 hover:-translate-y-0.5 hover:shadow-lift", on ? "border-ink ring-2 ring-signal" : "border-line hover:border-line-strong")}
                    >
                      <SelectBox checked={on} onChange={() => toggle(c.qrId)} className={clsx("absolute top-4 left-4 z-10", !on && "opacity-0 group-hover:opacity-100 focus-visible:opacity-100")} />
                      <span className="absolute top-4 right-4 z-10 grid size-7 place-items-center rounded-full bg-black text-signal" title={typeLabel(c.type)}><Icon className="size-3.5" /></span>
                      <img src={c.thumbUrl} alt="" loading="lazy" className="aspect-square w-full rounded-2xl bg-white object-contain p-2 ring-1 ring-black/5" />
                      <div className="px-1 pt-2.5 pb-1">
                        <p className="truncate text-sm font-semibold">{c.title || c.payloadPreview}</p>
                        <p className="mt-1 flex items-center gap-1.5 truncate text-xs text-muted"><Avatar email={c.ownerEmail} className="size-4 text-[9px]" /><span className="truncate">{c.ownerEmail?.split("@")[0] || "deleted"}</span><span className="text-faint">{relTime(c.createdAt)}</span></p>
                      </div>
                    </div>
                  </motion.li>
                );
              })}
            </ul>
          ) : (
            <ul className="divide-y divide-line overflow-hidden rounded-[24px] border border-line bg-surface">
              {items.map((c) => {
                const on = selected.has(c.qrId);
                return (
                  <li key={c.qrId} className={clsx("flex items-center gap-3 px-4 py-2.5 transition-colors", on ? "bg-signal-soft" : "hover:bg-surface-2/60")}>
                    <SelectBox checked={on} onChange={() => toggle(c.qrId)} />
                    <button onClick={() => setPreview(c)} className="flex min-w-0 flex-1 items-center gap-3 text-left">
                      <img src={c.thumbUrl} alt="" loading="lazy" className="size-11 shrink-0 rounded-xl bg-white object-contain p-1 ring-1 ring-line" />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-semibold">{c.title || c.payloadPreview}</span>
                        <span className="block truncate text-xs text-muted">{typeLabel(c.type)}, {c.payloadPreview}</span>
                      </span>
                      <span className="hidden w-48 truncate text-sm text-muted md:block">{c.ownerEmail}</span>
                      <span className="hidden w-20 text-right text-xs text-faint sm:block">{fmtBytes(c.sizeBytes)}</span>
                      <span className="w-24 text-right text-xs text-faint">{relTime(c.createdAt)}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
          {next && <div className="mt-6 flex justify-center"><Button variant="outline" onClick={more} loading={loadingMore}>Load more codes</Button></div>}
        </>
      )}

      {/* bulk action bar */}
      <AnimatePresence>
        {selected.size > 0 && (
          <motion.div
            initial={{ y: 80, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 80, opacity: 0 }} transition={{ type: "spring", bounce: 0.2, duration: 0.45 }}
            className="fixed inset-x-0 bottom-24 z-50 flex justify-center px-4 lg:bottom-8 lg:pl-[256px]"
          >
            <div className="flex items-center gap-2 rounded-full bg-black py-2 pr-2 pl-5 text-white shadow-2xl ring-1 ring-white/10">
              <span className="text-sm font-semibold tabular-nums"><motion.span key={selected.size} initial={{ y: -6, opacity: 0 }} animate={{ y: 0, opacity: 1 }} className="inline-block">{selected.size}</motion.span> selected</span>
              <button onClick={() => setSelected(new Set())} className="rounded-full px-3 py-1.5 text-sm text-white/60 hover:text-white">Clear</button>
              <button onClick={() => askDelete([...selected])} className="flex items-center gap-1.5 rounded-full bg-signal px-4 py-2 text-sm font-semibold text-black hover:bg-signal-strong"><Trash2 className="size-4" /> Delete</button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <CodeSheet code={preview} onClose={() => setPreview(null)} onDelete={askDelete} />
      <ConfirmDialog open={!!confirm} onClose={() => setConfirm(null)} onConfirm={doDelete} title={confirm?.title} body={confirm?.body} confirmLabel="Delete" />
    </div>
  );
}
