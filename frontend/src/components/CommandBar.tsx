import {
  AlertTriangle,
  Check,
  ChevronRight,
  CirclePause,
  CirclePlay,
  Crosshair,
  FileUp,
  Pause,
  Play,
  RotateCcw,
  ShieldAlert,
  Square,
  TerminalSquare,
  Wrench,
  Zap,
} from "lucide-react";
import { useRef, useState, type ReactNode } from "react";import type { CommandPreview, ScanConfig, ScanRecord } from "../types";
import { cn, isActiveStatus } from "../lib/utils";
import { CopyButton, Spinner } from "./ui/Primitives";

interface CommandBarProps {
  config: ScanConfig;
  onConfigChange: (patch: Partial<ScanConfig>) => void;
  cli: string;
  dirty: boolean;
  onCliChange: (value: string) => void;
  onApply: () => void;
  onReset: () => void;
  applying: boolean;
  applyError: string | null;
  preview: CommandPreview | null;
  previewError: string | null;
  scan: ScanRecord | null;
  liveStatus: string;
  busy: boolean;
  canRun: boolean;
  onRun: () => void;
  onPause: () => void;
  onResume: () => void;
  onStop: () => void;
  stageLabel: string | null;
}

export function CommandBar({
  config,
  onConfigChange,
  cli,
  dirty,
  onCliChange,
  onApply,
  onReset,
  applying,
  applyError,
  preview,
  previewError,
  scan,
  liveStatus,
  busy,
  canRun,
  onRun,
  onPause,
  onResume,
  onStop,
  stageLabel,
}: CommandBarProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const status = liveStatus || scan?.status || "idle";
  const active = isActiveStatus(status) || busy;
  const running = status === "running";
  const paused = status === "paused";
  const stopping = status === "stopping";
  const warnings = preview?.warnings ?? [];

  const targetCount = config.target.trim() ? config.target.trim().split(/\s+/).length : 0;

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError(null);
    try {
      const text = await file.text();
      const values = text
        .split(/[\r\n,;]+/)
        .map((line) => line.replace(/#.*$/, "").trim())
        .filter(Boolean);
      if (!values.length) {
        setFileError("That file did not contain any targets.");
        return;
      }
      if (values.length > 4096) {
        setFileError("Target files are limited to 4096 entries.");
        return;
      }
      onConfigChange({ target: values.join(" ") });
    } catch {
      setFileError("Could not read that file.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="relative z-20 shrink-0 border-b border-ink-700/70 bg-ink-900/70 px-3.5 py-2.5 backdrop-blur-xl">
      <div className="flex flex-wrap items-center gap-2 xl:flex-nowrap">
        <div className="min-w-[240px] flex-1">
          <div className="flex items-center gap-2">
            <div className="relative flex-1">
              <Crosshair className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-forge-400/70" />
              <input
                aria-label="Scan target"
                value={config.target}
                onChange={(event) => onConfigChange({ target: event.target.value })}
                placeholder="10.10.0.0/24, scanme.nmap.org, 192.168.1.10"
                spellCheck={false}
                className="field-mono h-9 w-full pl-9 pr-[86px] text-[12px]"
              />
              <div className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-1">
                {targetCount > 1 ? (
                  <span className="pill border-forge-400/20 bg-forge-400/10 text-forge-300">
                    {targetCount} targets
                  </span>
                ) : null}
                <button
                  type="button"
                  onClick={() => fileRef.current?.click()}
                  className="btn-icon h-7 w-7"
                  title="Load targets from a file"
                >
                  <FileUp className="h-3.5 w-3.5" />
                </button>
                <input
                  ref={fileRef}
                  type="file"
                  accept=".txt,.list,.csv,text/plain"
                  className="hidden"
                  onChange={(event) => void handleFile(event.target.files?.[0])}
                />
              </div>
            </div>
            <div className="hidden items-center rounded-lg border border-ink-700 bg-ink-850 p-0.5 sm:flex">
              <ModeButton
                active={config.mode === "single"}
                onClick={() => onConfigChange({ mode: "single" })}
                icon={<Zap className="h-3 w-3" />}
                label="Single"
                hint="One enumerated pass against every target"
              />
              <ModeButton
                active={config.mode === "two-stage"}
                onClick={() => onConfigChange({ mode: "two-stage" })}
                icon={<ChevronRight className="h-3 w-3" />}
                label="Two-stage"
                hint="Fast discovery, then deep per-host enumeration"
              />
            </div>
          </div>
          {fileError ? (
            <p className="mt-1 font-mono text-[10px] text-rose-400">{fileError}</p>
          ) : null}
        </div>

        <div className="flex items-center gap-1.5">
          {scan && active ? (
            <div className="hidden max-w-[200px] items-center gap-1.5 rounded-lg border border-ink-700 bg-ink-850 px-2.5 py-1.5 lg:flex">
              <span className="h-1.5 w-1.5 rounded-full bg-signal" />
              <span className="truncate font-mono text-[10px] text-slate-400" title={scan.label}>
                {scan.label}
              </span>
            </div>
          ) : null}

          {active ? (
            <>
              {running ? (
                <button type="button" onClick={onPause} className="btn-secondary h-9" disabled={stopping}>
                  <Pause className="h-3.5 w-3.5" />
                  Pause
                </button>
              ) : paused ? (
                <button type="button" onClick={onResume} className="btn-secondary h-9">
                  <CirclePlay className="h-3.5 w-3.5 text-signal" />
                  Resume
                </button>
              ) : (
                <button type="button" className="btn-secondary h-9" disabled>
                  <Spinner className="h-3.5 w-3.5" />
                  {status === "queued" ? "Queued" : "Stopping"}
                </button>
              )}
              <button
                type="button"
                onClick={onStop}
                disabled={stopping}
                className="btn-danger h-9"
                title="Stop the running scan"
              >
                <Square className="h-3 w-3 fill-current" />
                Stop
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onRun}
              disabled={!canRun}
              className="btn-primary h-9 min-w-[112px] px-4"
              title={
                !config.target.trim()
                  ? "Enter at least one target"
                  : !preview?.nmap_found
                    ? "Nmap is not available on the backend"
                    : "Start this scan"
              }
            >
              {busy ? <Spinner className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
              {busy ? "Starting" : "Run scan"}
            </button>
          )}
        </div>
      </div>

      <div className="mt-2 flex items-center gap-2">
        <div
          className={cn(
            "flex min-w-0 flex-1 items-center gap-2 rounded-lg border bg-[#070b11] px-2.5 py-1.5 transition",
            dirty ? "border-forge-400/40" : "border-ink-700/80",
            applyError && "border-rose-500/40",
          )}
        >
          <TerminalSquare className="h-3.5 w-3.5 shrink-0 text-slate-600" />
          <span className="select-none font-mono text-[11px] text-forge-400/70">$</span>
          <input
            aria-label="Editable Nmap command"
            value={cli}
            onChange={(event) => onCliChange(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                onApply();
              }
            }}
            spellCheck={false}
            placeholder="Configure the scan to build a command…"
            className="min-w-0 flex-1 bg-transparent font-mono text-[11px] text-slate-300 outline-none placeholder:text-slate-700"
          />
          <span
            className={cn(
              "hidden shrink-0 items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-widest sm:flex",
              dirty
                ? "border-forge-400/30 bg-forge-400/10 text-forge-300"
                : "border-ink-700 bg-ink-800 text-slate-600",
            )}
          >
            <span className={cn("h-1 w-1 rounded-full", dirty ? "bg-forge-400 animate-pulse" : "bg-signal")} />
            {dirty ? "edited" : "synced"}
          </span>
          {dirty ? (
            <>
              <button
                type="button"
                onClick={onApply}
                disabled={applying}
                className="btn-primary h-6 shrink-0 px-2 text-[10px]"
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
            <CopyButton value={cli} className="h-6 w-6 shrink-0" />
          )}
        </div>

        {preview?.requires_root && !preview.elevated ? (
          <div
            className="hidden shrink-0 items-center gap-1.5 rounded-lg border border-amber-400/20 bg-amber-400/[0.06] px-2 py-1.5 font-mono text-[9px] uppercase tracking-wider text-amber-300 md:flex"
            title={
              preview.can_elevate
                ? "Administrator approval will be requested via pkexec"
                : "Install pkexec or run NmapForge as root"
            }
          >
            <ShieldAlert className="h-3 w-3" />
            {preview.can_elevate ? "pkexec elevation" : "Needs root"}
          </div>
        ) : null}
      </div>

      {applyError ? (
        <div className="mt-2 flex items-start gap-2 rounded-lg border border-rose-500/25 bg-rose-500/[0.06] px-2.5 py-1.5 text-[11px] leading-relaxed text-rose-300">
          <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
          <span>{applyError}</span>
        </div>
      ) : null}

      {!dirty && warnings.length ? (
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 rounded-lg border border-amber-400/20 bg-amber-400/[0.05] px-2.5 py-1.5">
          {warnings.map((warning) => (
            <span key={warning} className="flex items-start gap-1.5 text-[10px] leading-relaxed text-amber-200/80">
              <ShieldAlert className="mt-0.5 h-2.5 w-2.5 shrink-0 text-amber-400" />
              {warning}
            </span>
          ))}
        </div>
      ) : null}

      {previewError ? (
        <p className="mt-1.5 font-mono text-[10px] text-rose-400/90">Preview unavailable · {previewError}</p>
      ) : null}

      {scan && isActiveStatus(scan.status) ? (
        <div className="mt-2 flex flex-col gap-1.5">
          <div className="flex items-center gap-3">
            <div className="relative h-1 flex-1 overflow-hidden rounded-full bg-ink-700">
              <div
                className="scan-shimmer absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-forge-500 via-forge-300 to-signal transition-[width] duration-500"
                style={{ width: `${Math.max(2, Math.min(100, scan.progress || 0))}%` }}
              />
            </div>
            <div className="flex shrink-0 items-center gap-2 font-mono text-[9px] uppercase tracking-wider text-slate-500">
              {stageLabel ? <span className="text-forge-300/80">{stageLabel}</span> : null}
              <span className="tabular-nums text-slate-400">{Math.round(scan.progress || 0)}%</span>
              <span className="text-slate-700">·</span>
              <span>{scan.hosts_up} hosts</span>
              <span className="text-slate-700">·</span>
              <span>{scan.open_ports} ports</span>
            </div>
          </div>
        </div>
      ) : null}

      {!preview?.nmap_found && preview ? (
        <p className="mt-1.5 flex items-center gap-1.5 font-mono text-[10px] text-rose-400">
          <AlertTriangle className="h-3 w-3" />
          Nmap was not found on the backend host.
        </p>
      ) : null}

      {!active && status === "paused" ? (
        <div className="mt-2 flex items-center gap-2 text-[10px] text-amber-300">
          <CirclePause className="h-3 w-3" /> Scan paused — the Nmap process is held.
        </div>
      ) : null}
    </div>
  );
}

function ModeButton({
  active,
  onClick,
  icon,
  label,
  hint,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
  hint: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      title={hint}
      className={cn(
        "flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-[10px] font-semibold transition",
        active
          ? "bg-forge-400/15 text-forge-200 shadow-[inset_0_0_0_1px_rgba(251,191,36,.22)]"
          : "text-slate-500 hover:text-slate-300",
      )}
    >
      {icon}
      {label}
    </button>
  );
}
