// Talks to Supabase Auth (sign-in) and to our own API at /api (everything else).
// The login token is kept in localStorage and sent as "Authorization: Bearer ...".

const SESSION_KEY = "qrcloud.session";
let configPromise = null;
const listeners = new Set();

export function onSessionChange(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
const notify = () => listeners.forEach((fn) => fn(getSession()));

function loadConfig() {
  configPromise ??= fetch("/api/config").then((r) => {
    if (!r.ok) throw new Error("The service is starting up. Try again in a moment.");
    return r.json();
  });
  return configPromise;
}

export function getSession() {
  try {
    return JSON.parse(localStorage.getItem(SESSION_KEY));
  } catch {
    return null;
  }
}

function saveSession(s) {
  localStorage.setItem(
    SESSION_KEY,
    JSON.stringify({
      access_token: s.access_token,
      refresh_token: s.refresh_token,
      expires_at: Date.now() + s.expires_in * 1000,
      email: s.user?.email,
    }),
  );
  notify();
}

export function logout() {
  localStorage.removeItem(SESSION_KEY);
  mePromise = null;
  notify();
}

async function authToken(grantType, body) {
  const { supabaseUrl, supabaseKey } = await loadConfig();
  const res = await fetch(`${supabaseUrl}/auth/v1/token?grant_type=${grantType}`, {
    method: "POST",
    headers: { apikey: supabaseKey, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const msg = data.error_description || data.msg || "";
    if (/banned/i.test(msg)) throw new Error("This account has been suspended. Contact the site admin.");
    throw new Error(/invalid/i.test(msg) ? "That e-mail and password don't match an account." : msg || "Couldn't log in. Try again.");
  }
  saveSession(data);
}

export async function login(email, password) {
  await authToken("password", { email, password });
  mePromise = null;
  // Shows up in the admin activity log; a failure here must not block signing in.
  api("POST", "/session").catch(() => {});
}

/** Who am I, and am I an admin? Asked once per session. */
let mePromise = null;
export function getMe() {
  mePromise ??= api("GET", "/me").catch((e) => { mePromise = null; throw e; });
  return mePromise;
}

export async function signup(email, password) {
  await api("POST", "/signup", { email, password });
  await login(email, password);
}

async function refresh() {
  const s = getSession();
  if (!s?.refresh_token) throw new Error("Your session ended. Log in again.");
  await authToken("refresh_token", { refresh_token: s.refresh_token });
}

async function accessToken() {
  const s = getSession();
  if (!s) return null;
  if (Date.now() > s.expires_at - 60_000) await refresh();
  return getSession().access_token;
}

export async function api(method, path, body, retried = false) {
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
    try {
      await refresh();
      return api(method, path, body, true);
    } catch {
      /* fall through to logout */
    }
  }
  if (res.status === 401 && token) {
    logout();
    throw new Error("Your session ended. Log in again.");
  }
  if (res.status === 204) return null;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = data.error || {};
    const detail = err.details?.map((d) => `${d.field.replace("data.", "")} ${d.message}`).join("; ");
    throw new Error(detail || err.message || `Request failed (${res.status})`);
  }
  return data;
}

export function startDownload(url) {
  const a = Object.assign(document.createElement("a"), { href: url, rel: "noopener" });
  document.body.append(a);
  a.click();
  a.remove();
}

// ---------------------------------------------------------------- account

/** The signed-in user's profile from Supabase Auth (id, email, created_at, ...). */
export async function getUser() {
  const { supabaseUrl, supabaseKey } = await loadConfig();
  const token = await accessToken();
  const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
    headers: { apikey: supabaseKey, Authorization: `Bearer ${token}` },
  });
  if (!res.ok) throw new Error("Couldn't load your account.");
  return res.json();
}

export async function changePassword(password) {
  const { supabaseUrl, supabaseKey } = await loadConfig();
  const token = await accessToken();
  const res = await fetch(`${supabaseUrl}/auth/v1/user`, {
    method: "PUT",
    headers: { apikey: supabaseKey, Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ password }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.msg || data.error_description || "Couldn't change the password.");
}

/** Every saved code (the library holds at most 200), newest first. */
export async function fetchAllCodes() {
  const all = [];
  let token = null;
  do {
    const qs = new URLSearchParams({ limit: "50", ...(token && { nextToken: token }) });
    const page = await api("GET", `/qr?${qs}`);
    all.push(...page.items);
    token = page.nextToken;
  } while (token && all.length < 400);
  return all;
}
