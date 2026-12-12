import { AlertTriangle, Check, RotateCcw, ShieldAlert, SlidersHorizontal, Wrench } from "lucide-react";
import type { CommandPreview, ScanConfig } from "../types";
import { cn } from "../lib/utils";
import { CopyButton, Spinner } from "./ui/Primitives";

interface CommandLineProps {
  config: ScanConfig;
  cli: string;
  dirty: boolean;
  onCliChange: (value: string) => void;
  onApply: () => void;
  onReset: () => void;
  applying: boolean;
  applyError: string | null;
  preview: CommandPreview | null;
  previewError: string | null;
  onOpenOptions: () => void;
}

export function CommandLine({
  config,
  cli,
  dirty,
  onCliChange,
  onApply,
  onReset,
  applying,
  applyError,
  preview,
  previewError,
  onOpenOptions,
}: CommandLineProps) {
  const warnings = dirty || !config.target.trim() ? [] : (preview?.warnings ?? []);

  return (
    <div className="shrink-0 border-b border-ink-700 bg-ink-900">
      <div className="flex items-center gap-2 px-3 py-1.5">
        <label htmlFor="scan-command" className="shrink-0 text-[12px] text-slate-400">
          Command:
        </label>
        <div
          className={cn(
            "flex h-8 min-w-0 flex-1 items-center gap-1.5 rounded border bg-ink-950 px-2 transition-colors",
            dirty ? "border-forge-500/60" : "border-ink-700",
            applyError ? "border-rose-500/60" : "",
          )}
        >
          <span className="select-none font-mono text-[11px] text-slate-600">$</span>
          <input
            id="scan-command"
            value={cli}
            onChange={(event) => onCliChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                if (dirty) onApply();
              }
            }}
            spellCheck={false}
            placeholder="Configure the scan to build a command…"
            className="min-w-0 flex-1 bg-transparent font-mono text-[11.5px] text-slate-300 outline-none placeholder:text-slate-600"
          />
          {dirty ? (
            <>
              <span className="hidden shrink-0 items-center gap-1 rounded border border-forge-500/40 bg-forge-500/10 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-wide text-forge-300 sm:flex">
                <span className="h-1 w-1 rounded-full bg-forge-400" />
                edited
              </span>
              <button
                type="button"
                onClick={onApply}
                disabled={applying}
                className="btn-primary h-6 shrink-0 px-2 text-[10.5px]"
                title="Parse this command back into the scan controls"
              >
                {applying ? <Spinner className="h-3 w-3" /> : <Wrench className="h-3 w-3" />}
                Apply
              </button>
              <button
                type="button"
                onClick={onReset}
                className="btn-icon h-6 w-6 shrink-0"
                title="Discard edits and rebuild from the controls"
              >
                <RotateCcw className="h-3 w-3" />
              </button>
            </>
          ) : (
            <>
              <span className="hidden shrink-0 items-center gap-1 font-mono text-[9px] uppercase tracking-wide text-slate-500 sm:flex">
                <Check className="h-2.5 w-2.5 text-signal" />
                synced
              </span>
              <CopyButton value={cli} className="h-6 w-6 shrink-0" />
            </>
          )}
        </div>

        <button
          type="button"
          onClick={onOpenOptions}
          className="btn-secondary h-8 shrink-0 px-2.5"
          title="Scan flags, NSE scripts, timing, and auto-enum rules"
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Options / NSE
        </button>
      </div>

      {applyError ? (
        <div className="flex items-start gap-1.5 border-t border-rose-500/20 bg-rose-500/[0.06] px-3 py-1 text-[11px] text-rose-300">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          <span>{applyError}</span>
        </div>
      ) : null}

      {previewError && !applyError ? (
        <p className="border-t border-ink-800 px-3 py-1 font-mono text-[10px] text-rose-400">
          Preview unavailable · {previewError}
        </p>
      ) : null}

      {!applyError && !previewError && (warnings.length > 0 || (preview?.requires_root && !preview.elevated)) ? (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-0.5 border-t border-amber-500/15 bg-amber-500/[0.04] px-3 py-1 text-[10.5px] text-amber-300/90">
          {preview?.requires_root && !preview.elevated ? (
            <span className="flex items-center gap-1.5">
              <ShieldAlert className="h-3 w-3 shrink-0" />
              {preview.can_elevate ? "Administrator approval will be requested via pkexec." : "This scan needs root."}
            </span>
          ) : null}
          {warnings.map((warning) => (
            <span key={warning} className="flex items-center gap-1.5">
              <AlertTriangle className="h-3 w-3 shrink-0" />
              {warning}
            </span>
          ))}
        </div>
      ) : null}

      {preview && !preview.nmap_found ? (
        <p className="border-t border-rose-500/20 bg-rose-500/[0.05] px-3 py-1 font-mono text-[10px] text-rose-400">
          Nmap was not found on the backend host.
        </p>
      ) : null}

      {config.mode === "two-stage" ? (
        <p className="border-t border-ink-800 px-3 py-1 font-mono text-[9.5px] text-slate-500">
          Two-stage · Stage 1 builds a port surface, Stage 2 re-enumerates each responding host.
        </p>
      ) : null}
    </div>
  );
}
