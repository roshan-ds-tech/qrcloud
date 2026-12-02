import { ArrowLeft, Eye, EyeOff } from "lucide-react";
import { motion } from "motion/react";
import { useDeferredValue, useState } from "react";
import { Link, useLocation, useNavigate } from "react-router-dom";
import Logo from "../components/Logo";
import QRMatrix from "../components/QRMatrix";
import ThemeToggle from "../components/ThemeToggle";
import { useToast } from "../components/Toast";
import { Button, Field } from "../components/ui";
import { login, signup } from "../lib/api";

export default function Auth({ mode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const deferredEmail = useDeferredValue(email);
  const isSignup = mode === "signup";

  const submit = async (e) => {
    e.preventDefault();
    setError("");
    if (isSignup && password.length < 8) return setError("Use at least 8 characters for the password.");
    setBusy(true);
    try {
      if (isSignup) await signup(email.trim(), password);
      else await login(email.trim(), password);
      toast(isSignup ? "Account created. Welcome to QRCloud." : "Logged in");
      navigate(location.state?.from || "/app", { replace: true });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="grid min-h-dvh lg:grid-cols-2">
      <div className="flex flex-col px-5 py-6 sm:px-10">
        <div className="flex items-center justify-between">
          <Logo />
          <ThemeToggle />
        </div>

        <div className="mx-auto flex w-full max-w-[400px] flex-1 flex-col justify-center py-12">
          <Link to="/" className="mb-10 inline-flex w-fit items-center gap-1.5 text-sm text-muted hover:text-ink"><ArrowLeft className="size-4" /> Back to home</Link>
          <h1 className="display text-5xl">{isSignup ? "Create your account" : "Welcome back"}</h1>
          <p className="mt-3 text-muted">{isSignup ? "Free, and no card needed. Your codes are saved to your private library." : "Log in to open your library and make new codes."}</p>

          <div className="mt-8 grid grid-cols-2 rounded-full border border-line bg-surface-2 p-1" role="tablist">
            {[["login", "Log in"], ["signup", "Sign up"]].map(([m, label]) => (
              <Link key={m} to={`/${m}`} replace role="tab" aria-selected={mode === m} className={`relative rounded-full py-2 text-center text-sm font-semibold transition-colors ${mode === m ? "text-bg" : "text-muted hover:text-ink"}`}>
                {mode === m && <motion.span layoutId="auth-tab" className="absolute inset-0 rounded-full bg-ink" transition={{ type: "spring", bounce: 0.2, duration: 0.45 }} />}
                <span className="relative">{label}</span>
              </Link>
            ))}
          </div>

          <form onSubmit={submit} className="mt-7 space-y-5" noValidate>
            <Field label="E-mail" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
            <div className="relative">
              <Field
                label="Password"
                type={show ? "text" : "password"}
                autoComplete={isSignup ? "new-password" : "current-password"}
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                hint={isSignup ? "At least 8 characters." : undefined}
              />
              <button type="button" onClick={() => setShow(!show)} className="absolute top-[34px] right-2 grid size-8 place-items-center rounded-lg text-muted hover:text-ink" aria-label={show ? "Hide password" : "Show password"}>
                {show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
            {error && (
              <motion.p initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} role="alert" className="rounded-xl border border-danger/30 bg-danger/10 px-3.5 py-2.5 text-sm text-danger">
                {error}
              </motion.p>
            )}
            <Button type="submit" variant="primary" size="lg" loading={busy} className="w-full">
              {isSignup ? "Create account" : "Log in"}
            </Button>
          </form>
        </div>
      </div>

      <aside className="relative hidden overflow-hidden bg-signal p-12 text-black lg:flex lg:flex-col lg:justify-between">
        <div className="absolute inset-0 [background-image:radial-gradient(rgb(0_0_0/0.14)_1px,transparent_1px)] [background-size:22px_22px]" />
        <p className="relative max-w-sm font-display text-2xl font-semibold leading-snug [font-variation-settings:'wdth'_85]">
          Everything you type becomes a code. Try it: your e-mail is on the right.
        </p>
        <div className="relative mx-auto w-full max-w-[440px] rounded-[40px] bg-white/55 p-8 shadow-[0_40px_80px_-30px_rgb(0_0_0/0.35)] ring-1 ring-black/10 backdrop-blur">
          <QRMatrix value={deferredEmail || "Welcome to QRCloud"} ec="M" fg="#000" border={0} animate="assemble" className="w-full" title="QR code of your e-mail" />
        </div>
        <p className="relative font-mono text-sm text-black/60 truncate">{deferredEmail || "Welcome to QRCloud"}</p>
      </aside>
    </div>
  );
}
