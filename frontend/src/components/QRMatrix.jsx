import { useGSAP } from "@gsap/react";
import gsap from "gsap";
import QRCode from "qrcode";
import { memo, useMemo, useRef, useState } from "react";

gsap.registerPlugin(useGSAP);

const reduceMotion = () =>
  typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** Rounded square as an SVG sub-path (one module of the code). */
const roundRect = (x, y, s, r) =>
  `M${x + r} ${y}h${s - 2 * r}a${r} ${r} 0 0 1 ${r} ${r}v${s - 2 * r}a${r} ${r} 0 0 1 -${r} ${r}h-${s - 2 * r}a${r} ${r} 0 0 1 -${r} -${r}v-${s - 2 * r}a${r} ${r} 0 0 1 ${r} -${r}z`;

/**
 * A real, scannable QR code drawn as SVG.
 *
 * For speed, all modules are drawn as ONE <path> (a single DOM node), so changing
 * the content is cheap. Only the first-load "assemble" animation draws modules as
 * separate <rect>s so GSAP can fly them in; afterwards it switches to the path.
 *
 *   animate="assemble"  modules fly in on first load, then a quick pulse on changes
 *   animate="pulse"     a quick pulse when the content changes
 */
function QRMatrix({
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
  const [assembling, setAssembling] = useState(() => animate === "assemble" && !reduceMotion());
  const firstValue = useRef(true);

  const matrix = useMemo(() => {
    try {
      const { modules } = QRCode.create(value || " ", { errorCorrectionLevel: ec });
      return { size: modules.size, data: modules.data };
    } catch {
      return null; // too long for this error-correction level
    }
  }, [value, ec]);

  const { cells, path, finders } = useMemo(() => {
    if (!matrix) return { cells: [], path: "", finders: [] };
    const n = matrix.size;
    const inFinder = (r, c) => (r < 7 && c < 7) || (r < 7 && c >= n - 7) || (r >= n - 7 && c < 7);
    const out = [];
    let d = "";
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++)
        if (matrix.data[r * n + c] && !inFinder(r, c)) {
          const x = c + border, y = r + border;
          out.push([x, y]);
          d += rounded ? roundRect(x + 0.02, y + 0.02, 0.96, 0.2) : `M${x} ${y}h1v1h-1z`;
        }
    return { cells: out, path: d, finders: [[border, border], [n - 7 + border, border], [border, n - 7 + border]] };
  }, [matrix, border, rounded]);

  // First load: fly the modules in, then swap to the single-path version.
  useGSAP(
    () => {
      if (!assembling || !ref.current) return;
      const tl = gsap.timeline({ onComplete: () => setAssembling(false) });
      tl.from(ref.current.querySelectorAll(".f"), { scale: 0, rotate: -90, transformOrigin: "50% 50%", duration: 0.6, ease: "back.out(1.6)", stagger: 0.07 });
      tl.from(
        ref.current.querySelectorAll(".m"),
        {
          opacity: 0,
          x: () => gsap.utils.random(-12, 12),
          y: () => gsap.utils.random(-12, 12),
          scale: 0.2,
          transformOrigin: "50% 50%",
          duration: 0.8,
          ease: "expo.out",
          stagger: { amount: 0.6, from: "random" },
        },
        0.1,
      );
    },
    { scope: ref, dependencies: [] },
  );

  // Content changed: one quick pulse on the whole code (a single element, cheap).
  useGSAP(
    () => {
      if (firstValue.current) { firstValue.current = false; return; }
      if (!animate || assembling || reduceMotion() || !ref.current) return;
      gsap.fromTo(ref.current, { opacity: 0.45, scale: 0.97 }, { opacity: 1, scale: 1, duration: 0.25, ease: "power2.out", overwrite: true, transformOrigin: "50% 50%" });
    },
    { dependencies: [path] },
  );

  if (!matrix) {
    return (
      <div className={`grid place-items-center text-center text-sm text-muted ${className}`} role="img" aria-label="Content too long">
        <p className="max-w-[16ch]">Too long for a QR code at this setting.</p>
      </div>
    );
  }

  const total = matrix.size + border * 2;
  const finderColor = finder ?? fg;

  return (
    <svg ref={ref} viewBox={`0 0 ${total} ${total}`} className={className} role="img" aria-label={title} shapeRendering={rounded ? "geometricPrecision" : "crispEdges"}>
      {bg !== "transparent" && <rect width={total} height={total} fill={bg} />}
      {assembling ? (
        <g fill={fg}>
          {cells.map(([x, y]) => (
            <rect key={`${x}-${y}`} className="m" x={x + 0.02} y={y + 0.02} width={0.96} height={0.96} rx={0.2} />
          ))}
        </g>
      ) : (
        <path d={path} fill={fg} />
      )}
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

// Many codes on a page never change; skip re-rendering them when the parent does.
export default memo(QRMatrix);
