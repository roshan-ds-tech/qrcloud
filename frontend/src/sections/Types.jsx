import { Wifi } from "lucide-react";
import QRMatrix from "../components/QRMatrix";
import { buildPayload } from "../lib/payloads";
import { QR_TYPES } from "../lib/types";

function Encoded({ type }) {
  const payload = buildPayload(type, QR_TYPES[type].sample);
  return (
    <p className="mt-3 line-clamp-2 font-mono text-xs break-all text-faint" title="The exact text inside the code">
      {payload.replace(/\r\n/g, " ↵ ")}
    </p>
  );
}

function SmallTile({ type }) {
  const t = QR_TYPES[type];
  return (
    <article className="group flex flex-col justify-between gap-6 rounded-[22px] border border-line bg-surface p-5 transition-colors hover:border-line-strong">
      <div className="flex items-start justify-between gap-4">
        <div>
          <t.icon className="size-5" />
          <h3 className="mt-3 text-lg font-semibold">{t.label}</h3>
          <p className="text-sm text-muted">{t.blurb}</p>
        </div>
        <div className="size-[72px] shrink-0 rounded-xl bg-white p-1.5 ring-1 ring-black/5 transition-transform duration-300 group-hover:-rotate-3 group-hover:scale-105">
          <QRMatrix value={buildPayload(type, t.sample)} fg="#000" border={0} className="size-full" />
        </div>
      </div>
      <Encoded type={type} />
    </article>
  );
}

export default function Types() {
  const wifi = QR_TYPES.wifi.sample;
  const card = QR_TYPES.vcard.sample;
  return (
    <section id="types" className="mx-auto max-w-[1240px] scroll-mt-24 px-5 py-24">
      <div className="mb-12 grid gap-6 lg:grid-cols-2 lg:items-end">
        <h2 className="display text-[clamp(2.4rem,5vw,4.2rem)]">Seven kinds of code, one simple form.</h2>
        <p className="max-w-lg text-lg text-muted lg:justify-self-end">
          Pick what the code should do when someone scans it. Every example below is a real code: point your
          phone camera at one to try it.
        </p>
      </div>

      <div className="grid gap-4 md:grid-cols-6">
        {/* Wi-Fi: the most useful one gets the most room */}
        <article className="relative overflow-hidden rounded-[30px] bg-ink p-7 text-bg md:col-span-4 md:row-span-2 md:p-9">
          <div className="flex h-full flex-col gap-8 sm:flex-row sm:items-end sm:justify-between">
            <div className="flex max-w-sm flex-col justify-between gap-10 self-stretch">
              <div>
                <Wifi className="size-6 text-signal" />
                <h3 className="display mt-5 text-4xl sm:text-5xl">Guests join your Wi-Fi in one scan.</h3>
                <p className="mt-4 opacity-70">No spelling out passwords. Put the code on the fridge, the counter or the front desk.</p>
              </div>
              <div className="w-full max-w-xs rounded-2xl bg-bg/10 p-4 backdrop-blur ring-1 ring-white/10 [[data-theme=dark]_&]:ring-black/10">
                <p className="text-xs opacity-60">What the phone shows</p>
                <p className="mt-1 font-semibold">Join “{wifi.ssid}”?</p>
                <div className="mt-3 flex gap-2 text-sm">
                  <span className="flex-1 rounded-lg bg-bg/10 py-1.5 text-center opacity-70">Cancel</span>
                  <span className="flex-1 rounded-lg bg-signal py-1.5 text-center font-semibold text-black">Join</span>
                </div>
              </div>
            </div>
            <div className="w-full max-w-[240px] shrink-0 self-center rounded-3xl bg-signal p-4 sm:self-end">
              <QRMatrix value={buildPayload("wifi", wifi)} fg="#000" border={0} className="w-full" title="Wi-Fi example code" />
            </div>
          </div>
        </article>

        {/* Contact card */}
        <article className="flex flex-col justify-between gap-6 rounded-[30px] border border-line bg-surface p-6 md:col-span-2 md:row-span-2">
          <div>
            <QR_TYPES.vcard.icon className="size-5" />
            <h3 className="mt-3 text-lg font-semibold">Contact card</h3>
            <p className="text-sm text-muted">Your name, number and e-mail land in their contacts.</p>
          </div>
          <div className="rounded-2xl border border-line bg-surface-2 p-4">
            <div className="flex items-center gap-3">
              <span className="grid size-11 place-items-center rounded-full bg-signal font-display text-lg font-bold text-black">{card.first_name[0]}{card.last_name[0]}</span>
              <div>
                <p className="font-semibold">{card.first_name} {card.last_name}</p>
                <p className="text-sm text-muted">{card.org}</p>
              </div>
            </div>
            <p className="mt-3 font-mono text-sm">{card.phone}</p>
          </div>
          <div className="mx-auto w-36 rounded-2xl bg-white p-2 ring-1 ring-black/5">
            <QRMatrix value={buildPayload("vcard", card)} fg="#000" border={0} className="w-full" title="Contact example code" />
          </div>
        </article>

        {["url", "text", "email"].map((t) => (
          <div key={t} className="md:col-span-2"><SmallTile type={t} /></div>
        ))}
        {["sms", "phone"].map((t) => (
          <div key={t} className="md:col-span-3"><SmallTile type={t} /></div>
        ))}
      </div>
    </section>
  );
}
