// QRCloud frontend: plain JavaScript, no build step.
//
//   Sign-in  -> Supabase Auth (directly from the browser, gives us a login token)
//   Data     -> our API at /api/... (Vercel serverless function), token in the header
//
// Security note: user-provided text is only ever put on the page with textContent,
// never innerHTML, so it can't inject scripts.

const $ = (sel) => document.querySelector(sel);
const SESSION_KEY = "qrcloud.session";

// ---------------------------------------------------------------- auth

let config = null; // { supabaseUrl, supabaseKey } from /api/config

async function loadConfig() {
  if (!config) config = await (await fetch("/api/config")).json();
  return config;
}

function getSession() {
  try { return JSON.parse(localStorage.getItem(SESSION_KEY)); } catch { return null; }
}
function saveSession(s) {
  localStorage.setItem(SESSION_KEY, JSON.stringify({
    access_token: s.access_token,
    refresh_token: s.refresh_token,
    expires_at: Date.now() + s.expires_in * 1000,
    email: s.user?.email,
  }));
}
function clearSession() { localStorage.removeItem(SESSION_KEY); }

// Supabase Auth token endpoint: password login or refresh.
async function authToken(grantType, body) {
  const { supabaseUrl, supabaseKey } = await loadConfig();
  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=${grantType}`, {
    method: "POST",
    headers: { apikey: supabaseKey, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error_description || data.msg || "Login failed");
  saveSession(data);
}

const login = (email, password) => authToken("password", { email, password });

async function refresh() {
  const s = getSession();
  if (!s?.refresh_token) throw new Error("Please log in again");
  await authToken("refresh_token", { refresh_token: s.refresh_token });
}

async function accessToken() {
  const s = getSession();
  if (!s) return null;
  if (Date.now() > s.expires_at - 60_000) await refresh(); // renew a minute early
  return getSession().access_token;
}

// ---------------------------------------------------------------- API

async function api(method, path, body, retried = false) {
  const token = await accessToken();
  const res = await fetch(`/api${path}`, {
    method,
    headers: {
      ...(token && { Authorization: `Bearer ${token}` }),
      ...(body && { "Content-Type": "application/json" }),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (res.status === 401 && token && !retried) {
    try { await refresh(); return api(method, path, body, true); } catch { /* fall through */ }
  }
  if (res.status === 401) { clearSession(); route(); throw new Error("Please log in again"); }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = data.error || {};
    const detail = err.details?.map((d) => `${d.field} ${d.message}`).join("; ");
    throw new Error(detail || err.message || `Request failed (${res.status})`);
  }
  return data;
}

// ---------------------------------------------------------------- UI helpers

let toastTimer;
function toast(message, isError = false) {
  const el = $("#toast");
  el.textContent = message;
  el.className = `show${isError ? " error" : ""}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => (el.className = ""), isError ? 5000 : 2500);
}

async function busy(button, label, work) {
  const original = button.textContent;
  button.disabled = true;
  button.textContent = label;
  try { return await work(); }
  catch (e) { toast(e.message, true); }
  finally { button.disabled = false; button.textContent = original; }
}

function el(tag, props = {}, text = "") {
  const node = Object.assign(document.createElement(tag), props);
  if (text) node.textContent = text;
  return node;
}

const formatBytes = (n) => (n < 1024 ? `${n} B` : n < 1048576 ? `${(n / 1024).toFixed(1)} KB` : `${(n / 1048576).toFixed(2)} MB`);
const formatDate = (iso) => new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });

function startDownload(url) {
  const a = el("a", { href: url, rel: "noopener" });
  document.body.append(a);
  a.click();
  a.remove();
}

async function copyShareLink(qrId) {
  const { shareUrl } = await api("POST", `/qr/${qrId}/share`, { minutes: 60 });
  try {
    await navigator.clipboard.writeText(shareUrl);
    toast("Share link copied. It works for 60 minutes.");
  } catch {
    window.prompt("Copy this link (valid for 60 minutes):", shareUrl);
  }
}

// ---------------------------------------------------------------- router

const VIEWS = ["auth", "generate", "gallery", "stats"];

function route() {
  const loggedIn = Boolean(getSession());
  let view = location.hash.slice(1) || "generate";
  if (!VIEWS.includes(view)) view = "generate";
  if (!loggedIn) view = "auth";
  if (loggedIn && view === "auth") view = "generate";

  for (const v of VIEWS) $(`#view-${v}`).hidden = v !== view;
  $("#nav").hidden = !loggedIn;
  for (const a of document.querySelectorAll("nav a")) {
    a.toggleAttribute("aria-current", a.getAttribute("href") === `#${view}`);
    if (a.hasAttribute("aria-current")) a.setAttribute("aria-current", "page");
  }
  if (view === "gallery") loadGallery(true);
  if (view === "stats") loadStats();
}

// ---------------------------------------------------------------- auth view

let authMode = "login";
function setAuthMode(mode) {
  authMode = mode;
  $("#tab-login").setAttribute("aria-selected", mode === "login");
  $("#tab-signup").setAttribute("aria-selected", mode === "signup");
  $("#auth-submit").textContent = mode === "login" ? "Log in" : "Create account";
  $("#pw-hint").hidden = mode === "login";
  $("#auth-form").password.autocomplete = mode === "login" ? "current-password" : "new-password";
}
$("#tab-login").onclick = () => setAuthMode("login");
$("#tab-signup").onclick = () => setAuthMode("signup");

$("#auth-form").onsubmit = (e) => {
  e.preventDefault();
  const email = e.target.email.value.trim();
  const password = e.target.password.value;
  busy($("#auth-submit"), authMode === "login" ? "Logging in…" : "Creating account…", async () => {
    if (authMode === "signup") await api("POST", "/signup", { email, password });
    await login(email, password);
    e.target.reset();
    location.hash = "#generate";
    route();
    toast(authMode === "signup" ? "Account created. Welcome!" : "Logged in");
  });
};

$("#logout").onclick = () => { clearSession(); location.hash = ""; route(); };

// ---------------------------------------------------------------- generate view

// Form fields for each QR type. Names match the API (common/validators.py).
const TYPES = {
  text: { label: "Text", fields: [["text", "Text", "textarea", true]] },
  url: { label: "Link", fields: [["url", "Web address", "url", true, "https://"]] },
  wifi: {
    label: "Wi-Fi",
    fields: [
      ["ssid", "Network name (SSID)", "text", true],
      ["password", "Password", "text"],
      ["security", "Security", ["WPA", "WEP", "nopass"]],
      ["hidden", "Hidden network", "checkbox"],
    ],
  },
  email: {
    label: "E-mail",
    fields: [["to", "To", "email", true], ["subject", "Subject", "text"], ["body", "Message", "textarea"]],
  },
  phone: { label: "Phone", fields: [["number", "Phone number", "tel", true, "+919876543210"]] },
  sms: { label: "SMS", fields: [["number", "Phone number", "tel", true, "+919876543210"], ["message", "Message", "textarea"]] },
  vcard: {
    label: "Contact",
    fields: [
      ["first_name", "First name", "text"], ["last_name", "Last name", "text"],
      ["phone", "Phone", "tel"], ["email", "E-mail", "email"],
      ["org", "Organisation", "text"], ["job_title", "Job title", "text"], ["url", "Website", "url"],
    ],
  },
};

let currentType = "text";

function renderTypeFields() {
  const box = $("#type-fields");
  box.replaceChildren();
  for (const [name, label, kind, required, placeholder] of TYPES[currentType].fields) {
    let input;
    if (kind === "textarea") input = el("textarea", { name, required });
    else if (Array.isArray(kind)) {
      input = el("select", { name });
      for (const v of kind) input.append(el("option", { value: v }, v === "nopass" ? "None (open)" : v));
    } else input = el("input", { name, type: kind, required: Boolean(required), placeholder: placeholder || "" });

    if (kind === "checkbox") {
      const lab = el("label", { className: "check" });
      lab.append(input, label);
      box.append(lab);
    } else {
      const lab = el("label", {}, label);
      lab.append(input);
      box.append(lab);
    }
  }
}

function renderChips() {
  const box = $("#type-chips");
  for (const [type, { label }] of Object.entries(TYPES)) {
    const chip = el("button", { type: "button" }, label);
    chip.setAttribute("aria-pressed", type === currentType);
    chip.onclick = () => {
      currentType = type;
      for (const c of box.children) c.setAttribute("aria-pressed", c === chip);
      renderTypeFields();
    };
    box.append(chip);
  }
}

// Same contrast formula as the server (WCAG), so the warning shows before generating.
function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function checkContrast() {
  const f = $("#gen-form");
  const [a, b] = [luminance(f.fg.value), luminance(f.bg.value)];
  const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  $("#contrast-warn").hidden = ratio >= 3 && a < b;
}

const genForm = $("#gen-form");
genForm.size.oninput = () => ($("#size-out").textContent = `${genForm.size.value} px`);
genForm.fg.oninput = checkContrast;
genForm.bg.oninput = checkContrast;

let lastResult = null;

genForm.onsubmit = (e) => {
  e.preventDefault();
  const data = {};
  for (const [name, , kind] of TYPES[currentType].fields) {
    const input = genForm.querySelector(`#type-fields [name="${name}"]`);
    if (kind === "checkbox") data[name] = input.checked;
    else if (input.value.trim() !== "") data[name] = input.value.trim();
  }
  const body = {
    type: currentType,
    title: genForm.title.value.trim(),
    data,
    options: {
      size: Number(genForm.size.value),
      ec: genForm.ec.value,
      fg: genForm.fg.value.toUpperCase(),
      bg: genForm.bg.value.toUpperCase(),
      format: genForm.format.value,
      border: Number(genForm.border.value),
    },
  };
  busy($("#gen-submit"), "Generating…", async () => {
    lastResult = await api("POST", "/qr", body);
    showResult(lastResult);
    toast("Saved to cloud storage");
  });
};

function showResult(r) {
  $("#result-empty").hidden = true;
  $("#result-body").hidden = false;
  $("#result-img").src = r.url;
  $("#result-title").textContent = r.title || TYPES[r.type].label;
  $("#result-preview").textContent = r.payloadPreview;
  const list = $("#result-warnings");
  list.replaceChildren(...(r.warnings || []).map((w) => el("li", {}, w)));
}

$("#result-download").onclick = (e) =>
  busy(e.target, "Preparing…", async () =>
    startDownload((await api("GET", `/qr/${lastResult.qrId}?download=1`)).url));
$("#result-share").onclick = (e) => busy(e.target, "Creating link…", () => copyShareLink(lastResult.qrId));

// ---------------------------------------------------------------- gallery view

let nextToken = null;

async function loadGallery(reset) {
  const grid = $("#gallery");
  if (reset) {
    nextToken = null;
    grid.replaceChildren(...Array.from({ length: 4 }, () => el("div", { className: "skeleton" })));
    $("#gallery-empty").hidden = true;
  }
  try {
    const qs = new URLSearchParams({ limit: "12", ...(nextToken && { nextToken }) });
    const page = await api("GET", `/qr?${qs}`);
    if (reset) grid.replaceChildren();
    for (const item of page.items) grid.append(galleryCard(item));
    nextToken = page.nextToken;
    $("#load-more").hidden = !nextToken;
    $("#gallery-empty").hidden = grid.children.length > 0;
  } catch (e) {
    if (reset) grid.replaceChildren();
    toast(e.message, true);
  }
}

function galleryCard(item) {
  const card = $("#card-template").content.firstElementChild.cloneNode(true);
  const img = card.querySelector("img");
  img.src = item.thumbUrl;
  img.alt = `QR code: ${item.title || item.payloadPreview}`;
  // Signed links expire after 15 minutes; fetch a fresh one if the image fails.
  img.onerror = async () => {
    img.onerror = null;
    try { img.src = (await api("GET", `/qr/${item.qrId}`)).url; } catch { /* leave broken */ }
  };
  card.querySelector(".badge").textContent = TYPES[item.type]?.label || item.type;
  card.querySelector(".qr-title").textContent = item.title || item.payloadPreview;
  card.querySelector(".qr-date").textContent = formatDate(item.createdAt);

  card.querySelector('[data-act="download"]').onclick = (e) =>
    busy(e.target, "…", async () => startDownload((await api("GET", `/qr/${item.qrId}?download=1`)).url));
  card.querySelector('[data-act="share"]').onclick = (e) => busy(e.target, "…", () => copyShareLink(item.qrId));
  card.querySelector('[data-act="delete"]').onclick = (e) => {
    if (!confirm("Delete this QR code? This can't be undone.")) return;
    busy(e.target, "…", async () => {
      await api("DELETE", `/qr/${item.qrId}`);
      card.remove();
      $("#gallery-empty").hidden = $("#gallery").children.length > 0;
      toast("Deleted");
    });
  };
  return card;
}

$("#load-more").onclick = (e) => busy(e.target, "Loading…", () => loadGallery(false));

// ---------------------------------------------------------------- stats view

async function loadStats() {
  try {
    const s = await api("GET", "/stats");
    $("#stat-total").textContent = s.total;
    $("#stat-bytes").textContent = formatBytes(s.bytes);
    const max = Math.max(1, ...Object.values(s.byType));
    $("#stat-bars").replaceChildren(
      ...Object.entries(s.byType).map(([type, count]) => {
        const row = el("div", { className: "bar" });
        const track = el("div", { className: "bar-track" });
        const fill = el("div", { className: "bar-fill" });
        fill.style.width = `${(count / max) * 100}%`;
        track.append(fill);
        row.append(el("span", {}, TYPES[type]?.label || type), track, el("span", { className: "bar-num" }, String(count)));
        return row;
      }),
    );
  } catch (e) {
    toast(e.message, true);
  }
}

// ---------------------------------------------------------------- start

renderChips();
renderTypeFields();
window.addEventListener("hashchange", route);
route();
