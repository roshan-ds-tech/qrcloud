// Browser copy of common/payloads.py, used only for the LIVE preview while typing.
// The server rebuilds the payload itself when you save, so it stays the source of truth.

const BACKSLASH = "\\";
const wifiEscape = (v = "") => v.replace(/[\\;,:"]/g, (ch) => BACKSLASH + ch);
const vcardEscape = (v = "") =>
  v
    .replaceAll(BACKSLASH, BACKSLASH + BACKSLASH)
    .replaceAll(",", BACKSLASH + ",")
    .replaceAll(";", BACKSLASH + ";")
    .replace(/\r?\n/g, BACKSLASH + "n");

const BUILDERS = {
  text: (d) => d.text || "",
  url: (d) => d.url || "",
  wifi: (d) => {
    const sec = d.security || "WPA";
    const parts = [`T:${sec}`, `S:${wifiEscape(d.ssid)}`];
    if (sec !== "nopass") parts.push(`P:${wifiEscape(d.password)}`);
    parts.push(`H:${d.hidden ? "true" : "false"}`);
    return `WIFI:${parts.join(";")};;`;
  },
  email: (d) => {
    const q = [];
    if (d.subject) q.push(`subject=${encodeURIComponent(d.subject)}`);
    if (d.body) q.push(`body=${encodeURIComponent(d.body)}`);
    return `mailto:${d.to || ""}${q.length ? `?${q.join("&")}` : ""}`;
  },
  phone: (d) => `tel:${d.number || ""}`,
  sms: (d) => `SMSTO:${d.number || ""}:${d.message || ""}`,
  vcard: (d) => {
    const full = [d.first_name, d.last_name].filter(Boolean).join(" ");
    const lines = ["BEGIN:VCARD", "VERSION:3.0", `N:${vcardEscape(d.last_name)};${vcardEscape(d.first_name)};;;`, `FN:${vcardEscape(full)}`];
    for (const [k, p] of [["org", "ORG"], ["job_title", "TITLE"], ["phone", "TEL;TYPE=CELL"], ["email", "EMAIL"], ["url", "URL"]])
      if (d[k]) lines.push(`${p}:${vcardEscape(d[k])}`);
    lines.push("END:VCARD");
    return lines.join("\r\n");
  },
};

export const buildPayload = (type, data) => BUILDERS[type](data);

// Same WCAG contrast check as common/qr_render.py
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
export function contrastWarnings(fg, bg) {
  const [a, b] = [luminance(fg), luminance(bg)];
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const out = [];
  if (ratio < 3) out.push(`Low contrast (${ratio.toFixed(1)}:1). Many scanners need at least 3:1.`);
  if (a > b) out.push("Light-on-dark codes don't scan in some camera apps.");
  return out;
}
