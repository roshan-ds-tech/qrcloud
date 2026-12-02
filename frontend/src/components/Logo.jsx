import { Link } from "react-router-dom";

export function LogoMark({ className = "size-8" }) {
  return (
    <svg viewBox="0 0 32 32" className={className} aria-hidden>
      <rect width="32" height="32" rx="9" fill="var(--signal)" />
      <path fill="#000" d="M7 7h8v8H7zm2.5 2.5v3h3v-3zM17 7h8v8h-8zm2.5 2.5v3h3v-3zM7 17h8v8H7zm2.5 2.5v3h3v-3zM17 17h3v3h-3zm3 3h2.5v2.5H20zm2.5-3H25v3h-2.5zm0 5.5H25V25h-2.5zM17 22.5h3V25h-3z" />
    </svg>
  );
}

export default function Logo({ to = "/" }) {
  return (
    <Link to={to} className="flex items-center gap-2.5 rounded-lg" aria-label="QRCloud home">
      <LogoMark />
      <span className="font-display text-xl font-bold tracking-tight [font-variation-settings:'wdth'_85]">QRCloud</span>
    </Link>
  );
}
