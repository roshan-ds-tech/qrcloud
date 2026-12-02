import clsx from "clsx";
import { Loader2 } from "lucide-react";
import { motion } from "motion/react";
import { forwardRef, useId } from "react";

const BUTTON = {
  // Signal yellow fill, black text, hard black edge: the one "do it" action per screen.
  primary:
    "bg-signal text-signal-ink shadow-[inset_0_-2px_0_rgb(0_0_0/0.18)] hover:bg-signal-strong active:translate-y-px disabled:bg-surface-2 disabled:text-faint disabled:opacity-100 disabled:shadow-none",
  // Black in light mode, white in dark mode.
  solid: "bg-ink text-bg hover:opacity-90 active:translate-y-px",
  // Always black, for use on yellow surfaces in either theme.
  black: "bg-black text-white hover:bg-black/80 active:translate-y-px",
  outline: "border border-line-strong bg-surface text-ink hover:border-ink",
  ghost: "text-muted hover:text-ink hover:bg-surface-2",
  danger: "border border-line-strong bg-surface text-danger hover:border-danger",
};
const SIZE = { sm: "h-9 px-3.5 text-sm gap-1.5", md: "h-11 px-5 text-[15px] gap-2", lg: "h-13 px-6 text-base gap-2.5" };

export const Button = forwardRef(function Button(
  { variant = "outline", size = "md", loading = false, icon: Icon, className, children, disabled, ...props },
  ref,
) {
  return (
    <button
      ref={ref}
      disabled={disabled || loading}
      className={clsx(
        "inline-flex items-center justify-center whitespace-nowrap rounded-full font-semibold transition-[background-color,border-color,opacity,transform] duration-150 disabled:cursor-not-allowed disabled:opacity-55",
        BUTTON[variant],
        SIZE[size],
        className,
      )}
      {...props}
    >
      {loading ? <Loader2 className="size-4 animate-spin" aria-hidden /> : Icon && <Icon className="size-4" aria-hidden />}
      {children}
    </button>
  );
});

export function Field({ label, hint, error, multiline, options, className, half: _half, ...props }) {
  const id = useId();
  const base =
    "w-full rounded-xl border border-line bg-surface-2 px-3.5 py-2.5 text-[15px] text-ink placeholder:text-faint transition-colors focus:border-ink focus:bg-surface focus:outline-none";
  let control;
  if (options) {
    control = (
      <select id={id} className={clsx(base, "appearance-none bg-[url('data:image/svg+xml;utf8,<svg xmlns=%22http://www.w3.org/2000/svg%22 viewBox=%220 0 24 24%22 fill=%22none%22 stroke=%22%23888%22 stroke-width=%222%22><path d=%22m6 9 6 6 6-6%22/></svg>')] bg-[length:18px] bg-[right_12px_center] bg-no-repeat pr-10")} {...props}>
        {options.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
      </select>
    );
  } else if (multiline) {
    control = <textarea id={id} rows={3} className={clsx(base, "resize-y")} {...props} />;
  } else {
    control = <input id={id} className={base} {...props} />;
  }
  return (
    <div className={clsx("flex flex-col gap-1.5", className)}>
      <label htmlFor={id} className="text-sm font-medium text-ink">{label}</label>
      {control}
      {(error || hint) && <p className={clsx("text-xs", error ? "text-danger" : "text-faint")}>{error || hint}</p>}
    </div>
  );
}

export function Checkbox({ label, checked, onChange }) {
  return (
    <label className="flex cursor-pointer items-center gap-3 text-sm font-medium select-none">
      <span className={clsx("grid size-5 place-items-center rounded-md border transition-colors", checked ? "border-ink bg-ink" : "border-line-strong bg-surface-2")}>
        <motion.svg viewBox="0 0 16 16" className="size-3.5 text-bg" initial={false} animate={{ opacity: checked ? 1 : 0, scale: checked ? 1 : 0.5 }}>
          <path d="M3 8.5 6.5 12 13 4.5" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        </motion.svg>
      </span>
      <input type="checkbox" className="sr-only" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      {label}
    </label>
  );
}

/** Segmented control with a sliding highlight (shared layout animation). */
export function Segmented({ value, onChange, options, layoutId, size = "md", className }) {
  return (
    <div role="radiogroup" className={clsx("inline-flex rounded-full border border-line bg-surface-2 p-1", className)}>
      {options.map(([v, label]) => {
        const active = v === value;
        return (
          <button
            key={v}
            role="radio"
            aria-checked={active}
            type="button"
            onClick={() => onChange(v)}
            className={clsx("relative rounded-full font-medium transition-colors", size === "sm" ? "px-3 py-1 text-sm" : "px-4 py-1.5 text-sm", active ? "text-bg" : "text-muted hover:text-ink")}
          >
            {active && <motion.span layoutId={layoutId} className="absolute inset-0 rounded-full bg-ink" transition={{ type: "spring", bounce: 0.2, duration: 0.45 }} />}
            <span className="relative">{label}</span>
          </button>
        );
      })}
    </div>
  );
}
