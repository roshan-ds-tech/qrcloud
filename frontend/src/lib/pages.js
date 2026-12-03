// Code-split page loaders. The signed-in pages are downloaded in the background
// as soon as the dashboard opens, so switching between them is instant.
export const loadAuth = () => import("../pages/Auth");
export const loadAppShell = () => import("../pages/app/AppShell");
export const loadDashboard = () => import("../pages/app/Dashboard");
export const loadStudio = () => import("../pages/app/Studio");
export const loadLibrary = () => import("../pages/app/Library");
export const loadAccount = () => import("../pages/app/Account");

// Admin area (only downloaded by admins).
export const loadAdminShell = () => import("../pages/admin/AdminShell");
export const loadAdminOverview = () => import("../pages/admin/Overview");
export const loadAdminActivity = () => import("../pages/admin/Activity");
export const loadAdminUsers = () => import("../pages/admin/Users");
export const loadAdminCodes = () => import("../pages/admin/Codes");
export const loadAdminSystem = () => import("../pages/admin/System");

export function prefetchAdminPages() {
  const run = () => [loadAdminOverview, loadAdminActivity, loadAdminUsers, loadAdminCodes, loadAdminSystem].forEach((load) => load().catch(() => {}));
  if ("requestIdleCallback" in window) window.requestIdleCallback(run, { timeout: 2000 });
  else setTimeout(run, 300);
}

export function prefetchAppPages() {
  const run = () => [loadDashboard, loadStudio, loadLibrary, loadAccount].forEach((load) => load().catch(() => {}));
  if ("requestIdleCallback" in window) window.requestIdleCallback(run, { timeout: 2000 });
  else setTimeout(run, 300);
}
