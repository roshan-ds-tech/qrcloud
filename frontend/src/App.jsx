import { lazy, Suspense } from "react";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import { ToastProvider } from "./components/Toast";
import Landing from "./pages/Landing";

// The landing page loads first; the app pages download only when someone opens them.
const Auth = lazy(() => import("./pages/Auth"));
const AppShell = lazy(() => import("./pages/app/AppShell"));
const Studio = lazy(() => import("./pages/app/Studio"));
const Library = lazy(() => import("./pages/app/Library"));
const Insights = lazy(() => import("./pages/app/Insights"));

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
              <Route index element={<Studio />} />
              <Route path="library" element={<Library />} />
              <Route path="insights" element={<Insights />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        </Suspense>
      </BrowserRouter>
    </ToastProvider>
  );
}
