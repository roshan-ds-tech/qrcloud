// Code-split page loaders. The signed-in pages are downloaded in the background
// as soon as the dashboard opens, so switching between them is instant.
export const loadAuth = () => import("../pages/Auth");
export const loadAppShell = () => import("../pages/app/AppShell");
export const loadDashboard = () => import("../pages/app/Dashboard");
export const loadStudio = () => import("../pages/app/Studio");
export const loadLibrary = () => import("../pages/app/Library");
export const loadAccount = () => import("../pages/app/Account");

export function prefetchAppPages() {
  const run = () => [loadDashboard, loadStudio, loadLibrary, loadAccount].forEach((load) => load().catch(() => {}));
  if ("requestIdleCallback" in window) window.requestIdleCallback(run, { timeout: 2000 });
  else setTimeout(run, 300);
}
