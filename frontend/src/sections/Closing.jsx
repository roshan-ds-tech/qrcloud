import { Link } from "react-router-dom";
import { LogoMark } from "../components/Logo";
import QRMatrix from "../components/QRMatrix";
import { Button } from "../components/ui";

export function Cta() {
  return (
    <section className="px-3 pb-6 sm:px-5">
      <div className="relative mx-auto max-w-[1280px] overflow-hidden rounded-[40px] bg-signal px-6 py-20 text-black sm:px-12 lg:py-28">
        <QRMatrix value="https://qrcloud-six.vercel.app/signup" fg="#000" border={0} className="pointer-events-none absolute -right-16 -bottom-24 w-[420px] rotate-12 opacity-[0.09] sm:w-[560px]" title="" />
        <div className="relative max-w-2xl">
          <h2 className="display text-[clamp(2.6rem,6vw,5.2rem)]">Your first code takes about ten seconds.</h2>
          <p className="mt-6 max-w-md text-lg text-black/70">Make an account, pick a type, type the content, save. It's in your library from then on.</p>
          <div className="mt-10 flex flex-wrap gap-3">
            <Link to="/signup"><Button size="lg" className="border-0 bg-black text-white hover:bg-black/85">Create free account</Button></Link>
            <Link to="/login"><Button size="lg" variant="ghost" className="text-black! hover:bg-black/5!">I already have one</Button></Link>
          </div>
        </div>
      </div>
    </section>
  );
}

export function Footer() {
  return (
    <footer className="mx-auto flex max-w-[1240px] flex-col gap-6 px-5 py-12 text-sm text-muted sm:flex-row sm:items-center sm:justify-between">
      <div className="flex items-center gap-3">
        <LogoMark className="size-7" />
        <p>QRCloud, a Cloud Computing mini project. Runs on Vercel and Supabase.</p>
      </div>
      <nav className="flex gap-5">
        <a href="#how" className="hover:text-ink">How it works</a>
        <a href="#privacy" className="hover:text-ink">Privacy</a>
        <a href="https://github.com/roshan-ds-tech/qrcloud" className="hover:text-ink" target="_blank" rel="noreferrer">Source code</a>
      </nav>
    </footer>
  );
}
