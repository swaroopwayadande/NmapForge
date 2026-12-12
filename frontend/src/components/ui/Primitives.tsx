import { Check, Copy, Loader2, X } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { CATEGORY_STYLES } from "../../lib/constants";
import { categoryLabel, cn } from "../../lib/utils";

export function Spinner({ className = "h-4 w-4" }: { className?: string }) {
  return <Loader2 className={cn("animate-spin", className)} aria-hidden="true" />;
}

export function Toggle({
  checked,
  onChange,
  disabled = false,
  size = "md",
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
  size?: "sm" | "md";
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={cn(
        "toggle-track",
        size === "sm" ? "h-4 w-7" : "",
        checked
          ? "border-forge-400/40 bg-forge-400/90"
          : "border-slate-600/50 bg-ink-700",
        disabled && "cursor-not-allowed opacity-40",
      )}
    >
      <span
        className={cn(
          "toggle-thumb",
          size === "sm" ? "h-2.5 w-2.5" : "",
          checked
            ? size === "sm"
              ? "translate-x-3.5 bg-ink-950"
              : "translate-x-[18px] bg-ink-950"
            : "translate-x-[3px] bg-slate-400",
        )}
      />
    </button>
  );
}

export function CategoryBadge({ category, compact = false }: { category: string; compact?: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex items-center rounded border font-mono font-medium uppercase tracking-wide",
        compact ? "px-1.5 py-0.5 text-[8px]" : "px-2 py-0.5 text-[9px]",
        CATEGORY_STYLES[category] ?? CATEGORY_STYLES.uncategorized,
      )}
    >
      {categoryLabel(category)}
    </span>
  );
}

export function CopyButton({
  value,
  label = "Copy",
  className,
}: {
  value: string;
  label?: string;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1400);
    } catch {
      setCopied(false);
    }
  };
  return (
    <button type="button" onClick={copy} className={cn("btn-icon", className)} title={label}>
      {copied ? <Check className="h-3.5 w-3.5 text-signal" /> : <Copy className="h-3.5 w-3.5" />}
    </button>
  );
}

export function Modal({
  open,
  onClose,
  title,
  description,
  children,
  footer,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  size?: "sm" | "md" | "lg" | "xl";
}) {
  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;
  const widths = { sm: "max-w-md", md: "max-w-2xl", lg: "max-w-4xl", xl: "max-w-6xl" };
  return (
    <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-ink-950/80 backdrop-blur-sm" onClick={onClose} />
      <div
        className={cn(
          "relative flex max-h-[88vh] w-full flex-col overflow-hidden rounded-2xl border border-ink-700 bg-ink-850 shadow-2xl animate-fade-up",
          widths[size],
        )}
      >
        <div className="flex items-start justify-between gap-4 border-b border-ink-700/70 px-5 py-4">
          <div>
            <h2 className="text-base font-semibold tracking-tight text-slate-100">{title}</h2>
            {description ? <p className="mt-1 text-xs text-slate-500">{description}</p> : null}
          </div>
          <button type="button" className="btn-icon -mr-1 -mt-1" onClick={onClose}>
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer ? (
          <div className="flex items-center justify-end gap-2 border-t border-ink-700/70 bg-ink-900/50 px-5 py-3.5">
            {footer}
          </div>
        ) : null}
      </div>
    </div>
  );
}

export function Drawer({
  open,
  onClose,
  title,
  eyebrow,
  children,
  footer,
  width = "max-w-[620px]",
}: {
  open: boolean;
  onClose: () => void;
  title: ReactNode;
  eyebrow?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
  width?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[70]">
      <div
        className="absolute inset-0 bg-ink-950/65 backdrop-blur-[2px]"
        onClick={onClose}
      />
      <aside
        className={cn(
          "absolute bottom-0 right-0 top-0 flex w-full flex-col border-l border-ink-700 bg-ink-850 shadow-2xl animate-slide-in",
          width,
        )}
      >
        <div className="flex shrink-0 items-start justify-between gap-4 border-b border-ink-700/70 px-5 py-4">
          <div className="min-w-0">
            {eyebrow ? <div className="micro-label mb-1 text-forge-400/80">{eyebrow}</div> : null}
            <h2 className="truncate text-base font-semibold tracking-tight text-slate-100">{title}</h2>
          </div>
          <button type="button" className="btn-icon -mr-1" onClick={onClose}>
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-y-auto">{children}</div>
        {footer ? (
          <div className="flex shrink-0 items-center justify-end gap-2 border-t border-ink-700/70 bg-ink-900/60 px-5 py-3.5">
            {footer}
          </div>
        ) : null}
      </aside>
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
  compact = false,
}: {
  icon: ReactNode;
  title: string;
  description?: string;
  action?: ReactNode;
  compact?: boolean;
}) {
  return (
    <div
      className={cn(
        "flex flex-col items-center justify-center text-center",
        compact ? "gap-2 px-6 py-8" : "gap-3 px-8 py-14",
      )}
    >
      <div className="relative flex h-11 w-11 items-center justify-center rounded-xl border border-ink-700 bg-ink-800/80 text-slate-500">
        {icon}
        <span className="absolute -right-1 -top-1 h-2 w-2 rounded-full bg-forge-400/60" />
      </div>
      <div>
        <p className={cn("font-medium text-slate-300", compact ? "text-xs" : "text-sm")}>{title}</p>
        {description ? (
          <p className="mx-auto mt-1 max-w-[280px] text-[11px] leading-relaxed text-slate-500">
            {description}
          </p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

export function InlineError({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-lg border border-rose-500/20 bg-rose-500/[0.07] px-3 py-2 text-[11px] leading-relaxed text-rose-300">
      {children}
    </div>
  );
}
