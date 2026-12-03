import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ToastProvider } from "./components/Toast";
import Landing from "./pages/Landing";

import {
  loadAccount, loadAdminActivity, loadAdminCodes, loadAdminOverview, loadAdminShell, loadAdminSystem,
  loadAdminUsers, loadAppShell, loadAuth, loadDashboard, loadLibrary, loadStudio,
} from "./lib/pages";

// The landing page loads first; the app pages download only when needed
// (and AppShell prefetches them all in the background after login).
const Auth = lazy(loadAuth);
const AppShell = lazy(loadAppShell);
const Dashboard = lazy(loadDashboard);
const Studio = lazy(loadStudio);
const Library = lazy(loadLibrary);
const Account = lazy(loadAccount);
const AdminShell = lazy(loadAdminShell);
const AdminOverview = lazy(loadAdminOverview);
const AdminActivity = lazy(loadAdminActivity);
const AdminUsers = lazy(loadAdminUsers);
const AdminCodes = lazy(loadAdminCodes);
const AdminSystem = lazy(loadAdminSystem);

export default function App() {
  return (
    <ToastProvider>
      <BrowserRouter>
        <Suspense fallback={<div className="min-h-dvh" />}>
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Auth mode="login" />} />
            <Route path="/signup" element={<Auth mode="signup" />} />
            <Route path="/app" element={<AppShell />}>
              <Route index element={<Dashboard />} />
              <Route path="studio" element={<Studio />} />
              <Route path="library" element={<Library />} />
              <Route path="account" element={<Account />} />
              <Route path="insights" element={<Navigate to="/app" replace />} />
            </Route>
            <Route path="/admin" element={<AdminShell />}>
              <Route index element={<AdminOverview />} />
              <Route path="activity" element={<AdminActivity />} />
              <Route path="users" element={<AdminUsers />} />
              <Route path="codes" element={<AdminCodes />} />
              <Route path="system" element={<AdminSystem />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ToastProvider>
  );
}
