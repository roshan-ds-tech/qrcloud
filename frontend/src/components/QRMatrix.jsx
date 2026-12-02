import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import QRCode from "qrcode";
import { useMemo, useRef } from "react";

gsap.registerPlugin(useGSAP);

const reduceMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/**
 * Draws a real, scannable QR code as SVG, one <rect> per dark module, so GSAP can
 * animate the modules individually.
 *
 *   animate="assemble"  modules fly in from scattered positions (first load)
 *   animate="ripple"    modules pop in when the content changes (typing)
 */
export default function QRMatrix({
  value,
  ec = "M",
  fg = "#000000",
  bg = "transparent",
  finder,              // colour of the three corner markers (defaults to fg)
  border = 2,          // quiet zone, in modules
  rounded = true,
  animate = false,
  className = "",
  title = "QR code",
}) {
  const ref = useRef(null);
  const firstRun = useRef(true);

  const matrix = useMemo(() => {
    try {
      const { modules } = QRCode.create(value || " ", { errorCorrectionLevel: ec });
      return { size: modules.size, data: modules.data };
    } catch {
      return null; // too long for this error-correction level
    }
  }, [value, ec]);

  const { cells, finders } = useMemo(() => {
    if (!matrix) return { cells: [], finders: [] };
    const n = matrix.size;
    const inFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    const out = [];
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++)
        if (matrix.data[r * n + c] && !inFinder(r, c)) out.push([c + border, r + border]);
    return { cells: out, finders: [[border, border], [n - 7 + border, border], [border, n - 7 + border]] };
  }, [matrix, border]);

  useGSAP(
    () => {
      if (!animate || reduceMotion() || !ref.current) return;
      const mods = ref.current.querySelectorAll(".m");
      const corners = ref.current.querySelectorAll(".f");
      if (animate === "assemble" && firstRun.current) {
        const tl = gsap.timeline();
        tl.from(corners, { scale: 0, rotate: -90, transformOrigin: "50% 50%", duration: 0.7, ease: "back.out(1.6)", stagger: 0.08 });
        tl.from(
          mods,
          {
            opacity: 0,
            x: () => gsap.utils.random(-14, 14),
            y: () => gsap.utils.random(-14, 14),
            scale: 0.2,
            transformOrigin: "50% 50%",
            duration: 0.9,
            ease: "expo.out",
            stagger: { amount: 0.9, from: "random" },
          },
          0.15,
        );
      } else if (!firstRun.current) {
        gsap.from(mods, {
          scale: 0,
          transformOrigin: "50% 50%",
          duration: 0.45,
          ease: "back.out(2)",
          stagger: { amount: 0.35, from: "center" },
        });
      }
      firstRun.current = false;
    },
    { scope: ref, dependencies: [cells] },
  );

  if (!matrix) {
    return (
      <div className={`grid place-items-center text-center text-sm text-muted ${className}`} role="img" aria-label="Content too long">
        <p className="max-w-[16ch]">Too long for a QR code at this setting.</p>
      </div>
    );
  }

  const total = matrix.size + border * 2;
  const r = rounded ? 0.2 : 0;
  const finderColor = finder ?? fg;

  return (
    <svg ref={ref} viewBox={`0 0 ${total} ${total}`} className={className} role="img" aria-label={title} shapeRendering={rounded ? "geometricPrecision" : "crispEdges"}>
      {bg !== "transparent" && <rect width={total} height={total} fill={bg} />}
      <g fill={fg}>
        {cells.map(([x, y]) => (
          <rect key={`${x}-${y}`} className="m" x={rounded ? x + 0.02 : x} y={rounded ? y + 0.02 : y} width={rounded ? 0.96 : 1} height={rounded ? 0.96 : 1} rx={r} />
        ))}
      </g>
      {finders.map(([x, y]) => (
        <g key={`${x}-${y}`} className="f" fill={finderColor}>
          <path
            fillRule="evenodd"
            d={rounded
              ? `M${x + 1.6} ${y}h3.8a1.6 1.6 0 0 1 1.6 1.6v3.8a1.6 1.6 0 0 1-1.6 1.6h-3.8a1.6 1.6 0 0 1-1.6-1.6v-3.8a1.6 1.6 0 0 1 1.6-1.6zM${x + 1.9} ${y + 1}a.9.9 0 0 0-.9.9v3.2a.9.9 0 0 0 .9.9h3.2a.9.9 0 0 0 .9-.9v-3.2a.9.9 0 0 0-.9-.9z`
              : `M${x} ${y}h7v7h-7zM${x + 1} ${y + 1}v5h5v-5z`}
          />
          <rect x={x + 2} y={y + 2} width={3} height={3} rx={rounded ? 0.8 : 0} />
        </g>
      ))}
    </svg>
  );
}
