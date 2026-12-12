import { CirclePause, CirclePlay, Plus } from "lucide-react";
import type { ScanRecord, Workspace } from "../types";
import { cn, formatDuration, isActiveStatus } from "../lib/utils";
import { Spinner } from "./ui/Primitives";

interface StatusBarProps {
  scan: ScanRecord | null;
  liveStatus: string;
  elapsedSeconds: number | null;
  connectionState: "connecting" | "ready" | "offline";
  workspaces: Workspace[];
  activeWorkspaceId: string;
  onWorkspaceChange: (workspaceId: string) => void;
  onCreateWorkspace: () => void;
  onPause: () => void;
  onResume: () => void;
}

export function StatusBar({
  scan,
  liveStatus,
  elapsedSeconds,
  connectionState,
  workspaces,
  activeWorkspaceId,
  onWorkspaceChange,
  onCreateWorkspace,
  onPause,
  onResume,
}: StatusBarProps) {
  const status = scan?.status ?? liveStatus;
  const active = isActiveStatus(status);
  const paused = status === "paused";
  const running = status === "running";

  const statusText = (() => {
    if (!scan) return "Idle";
    if (status === "paused") return "Paused";
    if (status === "stopping") return "Stopping...";
    if (status === "queued") return "Queued";
    if (status === "completed") return "Completed";
    if (status === "failed") return "Failed";
    if (status === "stopped") return "Stopped";
    if (active) {
      if (scan.mode === "two-stage") {
        return scan.stage >= 2 ? "Stage 2: NSE Enum..." : "Stage 1: Port Sweep...";
      }
      return "Scanning...";
    }
    return "Idle";
  })();

  const progress = Math.max(0, Math.min(100, scan?.progress ?? 0));

  return (
    <footer className="flex h-7 shrink-0 items-center gap-3 border-t border-ink-700 bg-ink-850 px-3 text-[10.5px] text-slate-500">
      <div className="flex min-w-0 items-center gap-1.5">
        <span
          className={cn(
            "h-1.5 w-1.5 shrink-0 rounded-full",
            active && !paused ? "animate-pulse bg-signal" : paused ? "bg-amber-400" : "bg-slate-600",
          )}
        />
        {status === "stopping" ? (
          <Spinner className="h-2.5 w-2.5" />
        ) : null}
        <span className={cn("truncate", active || scan ? "text-slate-300" : "text-slate-500")}>
          {statusText}
        </span>
      </div>

      <div className="hidden h-1 w-28 shrink-0 overflow-hidden rounded-full bg-ink-750 sm:block">
        <div
          className={cn(
            "h-full rounded-full transition-[width] duration-500",
            paused ? "bg-amber-400" : "bg-forge-500",
          )}
          style={{ width: `${Math.max(active ? 2 : 0, progress)}%` }}
        />
      </div>
      <span className="hidden w-8 shrink-0 font-mono tabular-nums text-slate-500 sm:inline">
        {Math.round(progress)}%
      </span>

      <span className="shrink-0 font-mono text-[10px] text-slate-500">
        Hosts up: <span className="text-slate-300">{scan?.hosts_up ?? 0}</span>
      </span>

      <span className="shrink-0 font-mono text-[10px] text-slate-500">
        Elapsed: <span className="text-slate-300">{formatDuration(elapsedSeconds)}</span>
      </span>

      {scan ? (
        <span className="hidden shrink-0 font-mono text-[10px] text-slate-600 md:inline">
          {scan.open_ports} ports
        </span>
      ) : null}

      <div className="ml-auto flex shrink-0 items-center gap-2">
        {running ? (
          <button
            type="button"
            onClick={onPause}
            className="btn-ghost h-6 gap-1 px-1.5 text-[10px]"
            title="Pause the scan"
          >
            <CirclePause className="h-3 w-3" /> Pause
          </button>
        ) : paused ? (
          <button
            type="button"
            onClick={onResume}
            className="btn-ghost h-6 gap-1 px-1.5 text-[10px]"
            title="Resume the scan"
          >
            <CirclePlay className="h-3 w-3" /> Resume
          </button>
        ) : null}

        <div className="h-3 w-px bg-ink-700" />

        <label className="flex items-center gap-1 text-[10px] text-slate-500">
          <span className="hidden lg:inline">Workspace:</span>
          <select
            value={activeWorkspaceId}
            onChange={(event) => onWorkspaceChange(event.target.value)}
            className="h-5 max-w-[150px] rounded border border-ink-700 bg-ink-800 px-1 text-[10px] text-slate-300 outline-none focus:border-forge-500"
            aria-label="Workspace"
          >
            {workspaces.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>
                {workspace.name}
              </option>
            ))}
          </select>
        </label>
        <button
          type="button"
          onClick={onCreateWorkspace}
          className="btn-icon h-5 w-5"
          title="New workspace"
        >
          <Plus className="h-3 w-3" />
        </button>

        <span className="h-3 w-px bg-ink-700" />

        <div className="flex items-center gap-1.5" title={connectionState === "ready" ? "API connected" : connectionState === "offline" ? "API offline" : "Connecting"}>
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              connectionState === "ready"
                ? "bg-signal"
                : connectionState === "connecting"
                  ? "bg-amber-400"
                  : "bg-rose-500",
            )}
          />
          <span className="hidden font-mono text-[9px] uppercase tracking-wide text-slate-600 xl:inline">
            {connectionState}
          </span>
        </div>
      </div>
    </footer>
  );
}
