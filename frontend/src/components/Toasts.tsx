import { CheckCircle2, Info, AlertTriangle, X } from "lucide-react";
import type { ToastMessage } from "../types";
import { cn } from "../lib/utils";

export function ToastHost({
  toasts,
  onDismiss,
}: {
  toasts: ToastMessage[];
  onDismiss: (id: number) => void;
}) {
  return (
    <div className="pointer-events-none fixed right-3 top-[92px] z-[100] flex w-[320px] flex-col gap-2">
      {toasts.map((toast) => (
        <div
          key={toast.id}
          className={cn(
            "pointer-events-auto flex items-start gap-2.5 rounded border bg-ink-850 px-3 py-2 shadow-lg animate-slide-in",
            toast.kind === "success"
              ? "border-signal/30"
              : toast.kind === "error"
                ? "border-rose-500/35"
                : "border-ink-600",
          )}
        >
          <span
            className={cn(
              "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded border",
              toast.kind === "success"
                ? "border-signal/30 bg-signal/10 text-signal"
                : toast.kind === "error"
                  ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
                  : "border-sky-400/25 bg-sky-400/10 text-sky-300",
            )}
          >
            {toast.kind === "success" ? (
              <CheckCircle2 className="h-3 w-3" />
            ) : toast.kind === "error" ? (
              <AlertTriangle className="h-3 w-3" />
            ) : (
              <Info className="h-3 w-3" />
            )}
          </span>
          <div className="min-w-0 flex-1">
            <p className="text-[11px] font-semibold text-slate-200">{toast.title}</p>
            {toast.message ? (
              <p className="mt-0.5 text-[10px] leading-relaxed text-slate-500">{toast.message}</p>
            ) : null}
          </div>
          <button
            type="button"
            onClick={() => onDismiss(toast.id)}
            className="btn-icon -mr-1 -mt-1 h-5 w-5 shrink-0"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      ))}
    </div>
  );
}
