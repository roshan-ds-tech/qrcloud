import clsx from "clsx";
import { Copy, Download, Search, Trash2, X } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { Link, useOutletContext } from "react-router-dom";
import QRMatrix from "../../components/QRMatrix";
import { useToast } from "../../components/Toast";
import { Button, Segmented } from "../../components/ui";
import { api, startDownload } from "../../lib/api";
import { QR_TYPES, typeLabel } from "../../lib/types";

const SHARE_TIMES = [["15", "15 min"], ["60", "1 hour"], ["1440", "1 day"], ["10080", "7 days"]];
const fmtDate = (iso) => new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" });
const fmtBytes = (n) => (n < 1024 ? `${n} B` : `${(n / 1024).toFixed(1)} KB`);

/** Image that refreshes its signed link if it has expired (links last 15 minutes). */
function QrImage({ item, className }) {
  const [src, setSrc] = useState(item.thumbUrl || item.url);
  const [retried, setRetried] = useState(false);
  return (
    <img
      src={src}
      alt={`QR code: ${item.title || item.payloadPreview}`}
      loading="lazy"
      className={className}
      onError={async () => {
        if (retried) return;
        setRetried(true);
        try { setSrc((await api("GET", `/qr/${item.qrId}`)).url); } catch { /* keep broken image */ }
      }}
    />
  );
}

function Drawer({ item, onClose, onDeleted }) {
  const toast = useToast();
  const [minutes, setMinutes] = useState("60");
  const [busy, setBusy] = useState("");
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  const run = async (what, fn) => {
    setBusy(what);
    try { await fn(); } catch (e) { toast(e.message, "error"); } finally { setBusy(""); }
  };
  const download = () => run("download", async () => startDownload((await api("GET", `/qr/${item.qrId}?download=1`)).url));
  const share = () => run("share", async () => {
    const { shareUrl } = await api("POST", `/qr/${item.qrId}/share`, { minutes: Number(minutes) });
    await navigator.clipboard.writeText(shareUrl).catch(() => window.prompt("Copy this link:", shareUrl));
    toast(`Share link copied. It works for ${SHARE_TIMES.find(([m]) => m === minutes)[1]}.`);
  });
  const remove = () => run("delete", async () => {
    await api("DELETE", `/qr/${item.qrId}`);
    toast("Deleted");
    onDeleted(item.qrId);
  });

  const Icon = QR_TYPES[item.type]?.icon;
  const details = [
    ["Type", typeLabel(item.type)],
    ["Created", fmtDate(item.createdAt)],
    ["Kept until", fmtDate(item.expiresAt)],
    ["File", `${item.options.format.toUpperCase()}, ${item.options.size} px, ${fmtBytes(item.sizeBytes)}`],
    ["Damage tolerance", { L: "7%", M: "15%", Q: "25%", H: "30%" }[item.options.ec]],
  ];

  return (
    <>
      <motion.div className="fixed inset-0 z-50 bg-black/40 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={onClose} />
      <motion.aside
        role="dialog"
        aria-modal="true"
        aria-label={item.title || "QR code details"}
        initial={{ x: "100%" }}
        animate={{ x: 0 }}
        exit={{ x: "100%" }}
        transition={{ type: "spring", bounce: 0, duration: 0.4 }}
        className="fixed inset-y-0 right-0 z-50 w-full max-w-[460px] overflow-y-auto border-l border-line bg-bg p-6"
      >
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="flex items-center gap-2 text-sm text-muted">{Icon && <Icon className="size-4" />} {typeLabel(item.type)}</p>
            <h2 className="mt-1 font-display text-3xl font-bold tracking-tight [font-variation-settings:'wdth'_85]">{item.title || item.payloadPreview}</h2>
          </div>
          <button onClick={onClose} className="grid size-10 shrink-0 place-items-center rounded-full border border-line hover:border-ink" aria-label="Close"><X className="size-4" /></button>
        </div>

        <div className="mt-6 overflow-hidden rounded-[26px] bg-white p-4 ring-1 ring-line">
          <QrImage item={item} className="mx-auto aspect-square w-full max-w-[340px] object-contain" />
        </div>
        <p className="mt-3 truncate font-mono text-xs text-faint" title={item.payloadPreview}>{item.payloadPreview}</p>

        <div className="mt-6 grid grid-cols-2 gap-2">
          <Button variant="solid" icon={Download} loading={busy === "download"} onClick={download}>Download</Button>
          {confirming ? (
            <Button variant="danger" icon={Trash2} loading={busy === "delete"} onClick={remove}>Yes, delete</Button>
          ) : (
            <Button variant="danger" icon={Trash2} onClick={() => setConfirming(true)}>Delete</Button>
          )}
        </div>
        {confirming && <p className="mt-2 text-sm text-muted">This removes the image and its details for good. <button className="font-medium text-ink underline" onClick={() => setConfirming(false)}>Keep it</button></p>}

        <div className="mt-6 rounded-[22px] border border-line bg-surface p-4">
          <p className="text-sm font-semibold">Share link</p>
          <p className="mt-1 text-sm text-muted">Anyone with the link can open the image until it expires.</p>
          <Segmented className="mt-3" size="sm" layoutId="drawer-share" value={minutes} onChange={setMinutes} options={SHARE_TIMES} />
          <Button icon={Copy} variant="primary" className="mt-3 w-full" loading={busy === "share"} onClick={share}>Copy share link</Button>
        </div>

        <dl className="mt-6 divide-y divide-line text-sm">
          {details.map(([k, v]) => (
            <div key={k} className="flex justify-between gap-4 py-3"><dt className="text-muted">{k}</dt><dd className="text-right font-medium">{v}</dd></div>
          ))}
        </dl>
      </motion.aside>
    </>
  );
}

export default function Library() {
  const toast = useToast();
  const { refreshStats } = useOutletContext();
  const [items, setItems] = useState(null);
  const [nextToken, setNextToken] = useState(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState(null);

  const load = useCallback(async (token) => {
    const qs = new URLSearchParams({ limit: "24", ...(token && { nextToken: token }) });
    const page = await api("GET", `/qr?${qs}`);
    setItems((prev) => (token ? [...(prev || []), ...page.items] : page.items));
    setNextToken(page.nextToken);
  }, []);

  useEffect(() => { load().catch((e) => { setItems([]); toast(e.message, "error"); }); }, [load, toast]);

  const counts = useMemo(() => {
    const c = {};
    for (const i of items || []) c[i.type] = (c[i.type] || 0) + 1;
    return c;
  }, [items]);

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (items || []).filter((i) => (filter === "all" || i.type === filter) && (!q || `${i.title} ${i.payloadPreview}`.toLowerCase().includes(q)));
  }, [items, filter, query]);

  const selectedItem = items?.find((i) => i.qrId === selected);

  return (
    <div>
      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display text-5xl sm:text-6xl">Library</h1>
          <p className="mt-2 text-muted">{items ? `${items.length}${nextToken ? "+" : ""} saved ${items.length === 1 ? "code" : "codes"}` : "Loading your codes"}</p>
        </div>
        <Link to="/app/studio"><Button variant="primary">New code</Button></Link>
      </div>

      {items?.length > 0 && (
        <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-center">
          <label className="relative block sm:w-72">
            <span className="sr-only">Search</span>
            <Search className="pointer-events-none absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-faint" />
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Search titles and content" className="h-11 w-full rounded-full border border-line bg-surface pr-4 pl-10 text-sm outline-none focus:border-ink" />
          </label>
          <div className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:px-0">
            {[["all", "All", items.length], ...Object.keys(QR_TYPES).filter((t) => counts[t]).map((t) => [t, typeLabel(t), counts[t]])].map(([key, label, n]) => (
              <button
                key={key}
                onClick={() => setFilter(key)}
                aria-pressed={filter === key}
                className={clsx("flex shrink-0 items-center gap-2 rounded-full border px-3.5 py-2 text-sm font-medium transition-colors", filter === key ? "border-ink bg-ink text-bg" : "border-line bg-surface hover:border-line-strong")}
              >
                {label} <span className={clsx("tabular-nums", filter === key ? "opacity-60" : "text-faint")}>{n}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {items === null ? (
        <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
          {Array.from({ length: 8 }, (_, i) => <div key={i} className="aspect-[4/5] animate-pulse rounded-[24px] bg-surface-2" />)}
        </div>
      ) : items.length === 0 ? (
        <div className="grid place-items-center rounded-[32px] border border-dashed border-line-strong px-6 py-20 text-center">
          <div className="w-28 rotate-6 rounded-2xl bg-signal p-3"><QRMatrix value="Your first code goes here" fg="#000" border={0} className="w-full" title="" /></div>
          <h2 className="display mt-8 text-4xl">Nothing saved yet.</h2>
          <p className="mt-3 max-w-sm text-muted">Codes you save in the studio appear here, ready to download or share.</p>
          <Link to="/app/studio" className="mt-7"><Button variant="primary" size="lg">Make your first code</Button></Link>
        </div>
      ) : (
        <>
          {visible.length === 0 && <p className="py-16 text-center text-muted">No codes match “{query}”. <button className="font-medium text-ink underline" onClick={() => { setQuery(""); setFilter("all"); }}>Clear search</button></p>}
          <motion.ul layout className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">
            <AnimatePresence>
              {visible.map((item) => {
                const Icon = QR_TYPES[item.type]?.icon;
                return (
                  <motion.li key={item.qrId} layout initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.9 }} transition={{ duration: 0.2 }}>
                    <button onClick={() => setSelected(item.qrId)} className="group block w-full rounded-[24px] border border-line bg-surface p-3 text-left transition-[border-color,box-shadow] hover:border-line-strong hover:shadow-lift">
                      <div className="overflow-hidden rounded-[18px] bg-white p-3">
                        <QrImage item={item} className="aspect-square w-full object-contain transition-transform duration-300 group-hover:scale-[1.03]" />
                      </div>
                      <div className="px-1.5 pt-3 pb-1">
                        <p className="flex items-center gap-1.5 text-xs text-muted">{Icon && <Icon className="size-3.5" />}{typeLabel(item.type)}</p>
                        <p className="mt-0.5 truncate font-semibold">{item.title || item.payloadPreview}</p>
                        <p className="text-xs text-faint">{fmtDate(item.createdAt)}</p>
                      </div>
                    </button>
                  </motion.li>
                );
              })}
            </AnimatePresence>
          </motion.ul>
          {nextToken && (
            <div className="mt-10 text-center">
              <Button loading={loadingMore} onClick={async () => { setLoadingMore(true); try { await load(nextToken); } catch (e) { toast(e.message, "error"); } finally { setLoadingMore(false); } }}>Load more</Button>
            </div>
          )}
        </>
      )}

      <AnimatePresence>
        {selectedItem && (
          <Drawer
            key={selectedItem.qrId}
            item={selectedItem}
            onClose={() => setSelected(null)}
            onDeleted={(id) => { setSelected(null); setItems((all) => all.filter((i) => i.qrId !== id)); refreshStats(); }}
          />
        )}
      </AnimatePresence>
    </div>
  );
}
