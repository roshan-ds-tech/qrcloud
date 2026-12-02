// Theme preference: "light", "dark" or "system". Stored per browser.
import { useSyncExternalStore } from "react";

const KEY = "qrcloud.theme";
const listeners = new Set();
const media = window.matchMedia("(prefers-color-scheme: dark)");

export function getPreference() {
  try {
    const v = localStorage.getItem(KEY);
    return v === "light" || v === "dark" ? v : "system";
  } catch {
    return "system";
  }
}

const resolve = (pref) => (pref === "system" ? (media.matches ? "dark" : "light") : pref);
const apply = () => {
  document.documentElement.dataset.theme = resolve(getPreference());
  listeners.forEach((fn) => fn());
};
media.addEventListener("change", apply);

export function setPreference(pref) {
  try {
    if (pref === "system") localStorage.removeItem(KEY);
    else localStorage.setItem(KEY, pref);
  } catch { /* private mode: still applies for this visit */ }
  apply();
}

const subscribe = (fn) => { listeners.add(fn); return () => listeners.delete(fn); };
export const useTheme = () => ({
  theme: useSyncExternalStore(subscribe, () => document.documentElement.dataset.theme || "light"),
  preference: useSyncExternalStore(subscribe, getPreference),
});
