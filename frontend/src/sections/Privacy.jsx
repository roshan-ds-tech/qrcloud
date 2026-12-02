import { EyeOff, KeyRound, Link2, ShieldCheck, Timer } from "lucide-react";
import { useEffect, useState } from "react";

const POINTS = [
  { icon: EyeOff, title: "No public files", body: "Images sit in a private storage bucket. There is no permanent public address to guess." },
  { icon: KeyRound, title: "Only your account", body: "Every request is checked against your login. Another account asking for your code gets “not found”." },
  { icon: Timer, title: "Links with a clock", body: "Share links stop working after the time you choose, from 5 minutes to 7 days." },
];

function Countdown() {
  const [left, setLeft] = useState(59 * 60 + 59);
  useEffect(() => {
    const id = setInterval(() => setLeft((s) => (s > 0 ? s - 1 : 59 * 60 + 59)), 1000);
    return () => clearInterval(id);
  }, []);
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");
  const pct = (left / 3599) * 100;
  return (
    <div className="rounded-[28px] bg-white p-6 text-black shadow-2xl sm:p-7">
      <div className="flex items-center justify-between">
        <span className="flex items-center gap-2 text-sm font-semibold"><Link2 className="size-4" /> Share link</span>
        <span className="flex items-center gap-1.5 rounded-full bg-[#E7F6EC] px-2.5 py-1 text-xs font-semibold text-[#1F7A3D]"><span className="size-1.5 rounded-full bg-[#1F7A3D]" /> Active</span>
      </div>
      <p className="mt-5 truncate rounded-xl bg-[#F4EFE1] px-3.5 py-3 font-mono text-[13px] text-[#605D55]">…/qr-codes/office-wifi.png?token=eyJhbGciOi…</p>
      <p className="mt-6 text-sm text-[#605D55]">Stops working in</p>
      <p className="display mt-1 text-6xl tabular-nums" aria-live="off">{mm}:{ss}</p>
      <div className="mt-5 h-2 overflow-hidden rounded-full bg-[#F4EFE1]">
        <div className="h-full rounded-full bg-[#FFD23F] transition-[width] duration-1000 ease-linear" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

export default function Privacy() {
  return (
    <section id="privacy" className="scroll-mt-20 px-3 sm:px-5">
      <div className="mx-auto max-w-[1280px] overflow-hidden rounded-[40px] bg-black px-6 py-16 text-white ring-1 ring-white/10 sm:px-12 lg:py-24">
        <div className="grid items-center gap-14 lg:grid-cols-[1.2fr_1fr]">
          <div>
            <ShieldCheck className="size-7 text-[#FFD23F]" />
            <h2 className="display mt-6 max-w-xl text-[clamp(2.4rem,5vw,4.2rem)]">Private until you decide to share.</h2>
            <p className="mt-5 max-w-lg text-lg text-white/65">
              A QR code can hold a Wi-Fi password or a home address. QRCloud treats every code as personal by default.
            </p>
            <ul className="mt-10 grid gap-6 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
              {POINTS.map((p) => (
                <li key={p.title}>
                  <p.icon className="size-5 text-[#FFD23F]" />
                  <h3 className="mt-3 font-semibold">{p.title}</h3>
                  <p className="mt-1 text-sm text-white/60">{p.body}</p>
                </li>
              ))}
            </ul>
          </div>
          <div className="mx-auto w-full max-w-sm lg:rotate-2"><Countdown /></div>
        </div>
      </div>
    </section>
  );
}
