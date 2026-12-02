const SPECS = [
  ["Formats", "PNG for printing and sharing, SVG for designers who need it sharp at any size."],
  ["Size", "128 to 1024 pixels wide."],
  ["Error correction", "Four levels, from 7% to 30% of the code recoverable if it gets scratched or covered."],
  ["Colours", "Any foreground and background. You'll get a warning if the contrast is too low to scan."],
  ["Library", "Up to 200 codes per account, each kept for 90 days, then cleaned up automatically."],
  ["Share links", "From 5 minutes to 7 days. Downloads keep the title you gave the code as the file name."],
];

export default function Specs() {
  return (
    <section className="mx-auto max-w-[1240px] px-5 py-28">
      <div className="grid gap-12 lg:grid-cols-[1fr_1.6fr]">
        <div>
          <h2 className="display text-[clamp(2.4rem,5vw,4.2rem)]">The details.</h2>
          <p className="mt-5 max-w-sm text-lg text-muted">Everything you can set when you make a code, and how long it stays.</p>
        </div>
        <dl className="divide-y divide-line border-y border-line">
          {SPECS.map(([k, v]) => (
            <div key={k} className="grid gap-1 py-5 sm:grid-cols-[180px_1fr] sm:gap-8">
              <dt className="font-semibold">{k}</dt>
              <dd className="text-muted">{v}</dd>
            </div>
          ))}
        </dl>
      </div>
    </section>
  );
}
