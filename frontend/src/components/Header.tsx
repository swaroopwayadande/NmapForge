import {
  ChevronDown,
  History,
  LayoutGrid,
  Plus,
  Radar,
  Shield,
  ShieldAlert,
  TerminalSquare,
} from "lucide-react";
import type { ScanRecord, SystemInfo, Workspace } from "../types";
import { cn, isActiveStatus, statusColor, statusDot } from "../lib/utils";

interface HeaderProps {
  systemInfo: SystemInfo | null;
  workspaces: Workspace[];
  activeWorkspace: Workspace | null;
  onWorkspaceChange: (id: string) => void;
  onCreateWorkspace: () => void;
  onHistory: () => void;
  scan: ScanRecord | null;
  connectionState: "ready" | "connecting" | "offline";
}

export function Header({
  systemInfo,
  workspaces,
  activeWorkspace,
  onWorkspaceChange,
  onCreateWorkspace,
  onHistory,
  scan,
  connectionState,
}: HeaderProps) {
  return (
    <header className="relative z-30 flex h-[58px] shrink-0 items-center justify-between border-b border-ink-700/70 bg-ink-900/90 px-3.5 backdrop-blur-xl sm:px-5">
      <div className="flex min-w-0 items-center gap-3">
        <div className="group relative flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-forge-400/25 bg-gradient-to-br from-forge-400/15 to-ink-800 shadow-[inset_0_1px_0_rgba(255,255,255,.06)]">
          <Radar className="h-[19px] w-[19px] text-forge-300 transition group-hover:rotate-12" strokeWidth={1.8} />
          <span className="absolute -right-0.5 -top-0.5 h-1.5 w-1.5 rounded-full bg-signal shadow-[0_0_7px_rgba(74,222,128,.8)]" />
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <h1 className="truncate text-[15px] font-semibold leading-none tracking-tight text-slate-100">
              Nmap<span className="text-forge-300">Forge</span>
            </h1>
            <span className="hidden rounded border border-ink-700 bg-ink-800 px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-[0.14em] text-slate-500 sm:inline">
              Enumeration Studio
            </span>
          </div>
          <div className="mt-1 hidden items-center gap-1.5 font-mono text-[9px] uppercase tracking-[0.14em] text-slate-600 sm:flex">
            <TerminalSquare className="h-2.5 w-2.5" />
            <span>Nmap native</span>
            <span className="text-slate-700">/</span>
            <span>NSE orchestration</span>
            <span className="text-slate-700">/</span>
            <span>XML intelligence</span>
          </div>
        </div>
      </div>

      <div className="hidden items-center gap-2 lg:flex">
        {scan ? (
          <div
            className={cn(
              "flex items-center gap-2 rounded-full border border-ink-700 bg-ink-850 px-2.5 py-1 font-mono text-[9px] uppercase tracking-wider",
              statusColor(scan.status),
            )}
            title={scan.label}
          >
            <span
              className={cn(
                "h-1.5 w-1.5 rounded-full",
                statusDot(scan.status),
                isActiveStatus(scan.status) && "animate-soft-pulse",
              )}
            />
            <span className="max-w-[130px] truncate text-slate-400">{scan.status}</span>
            {scan.mode === "two-stage" ? (
              <span className="border-l border-ink-700 pl-2 text-slate-600">S{scan.stage || 1}/2</span>
            ) : null}
          </div>
        ) : (
          <div className="flex items-center gap-2 font-mono text-[9px] uppercase tracking-[0.14em] text-slate-600">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-signal/30" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-signal/70" />
            </span>
            Engine standby
          </div>
        )}
      </div>

      <div className="flex items-center gap-1.5">
        <div className="hidden items-center gap-1.5 rounded-lg border border-ink-700/80 bg-ink-850 px-2 py-1.5 xl:flex">
          {systemInfo?.nmap.available ? (
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_6px_rgba(74,222,128,.55)]" />
          ) : (
            <span className="h-1.5 w-1.5 rounded-full bg-rose-500" />
          )}
          <span className="font-mono text-[9px] uppercase tracking-wider text-slate-500">
            Nmap {systemInfo?.nmap.version ?? "—"}
          </span>
        </div>

        <div
          className={cn(
            "hidden items-center gap-1.5 rounded-lg border px-2 py-1.5 font-mono text-[9px] uppercase tracking-wider xl:flex",
            systemInfo?.elevated
              ? "border-emerald-400/20 bg-emerald-400/[0.06] text-emerald-300"
              : systemInfo?.can_elevate
                ? "border-sky-400/20 bg-sky-400/[0.06] text-sky-300"
                : "border-amber-400/20 bg-amber-400/[0.06] text-amber-300",
          )}
          title={
            systemInfo?.elevated
              ? "The backend is running with root / administrator privileges"
              : systemInfo?.can_elevate
                ? "Root-required scans will request administrator approval via pkexec"
                : "Raw sockets, OS detection, and UDP require root; pkexec was not found"
          }
        >
          {systemInfo?.elevated ? <Shield className="h-3 w-3" /> : <ShieldAlert className="h-3 w-3" />}
          {systemInfo?.elevated ? "Elevated" : systemInfo?.can_elevate ? "pkexec ready" : "Unprivileged"}
        </div>

        <div className="relative">
          <div className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-500">
            <LayoutGrid className="h-3.5 w-3.5" />
          </div>
          <select
            aria-label="Workspace"
            value={activeWorkspace?.id ?? ""}
            onChange={(event) => onWorkspaceChange(event.target.value)}
            className="h-8 max-w-[160px] appearance-none rounded-lg border border-ink-700 bg-ink-850 pl-8 pr-7 text-[11px] font-medium text-slate-300 outline-none transition hover:border-slate-600 focus:border-forge-400/50"
          >
            {workspaces.map((workspace) => (
              <option key={workspace.id} value={workspace.id}>
                {workspace.name}
              </option>
            ))}
          </select>
          <ChevronDown className="pointer-events-none absolute right-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-500" />
        </div>
        <button
          type="button"
          onClick={onCreateWorkspace}
          className="btn-icon h-8 w-8"
          title="New workspace"
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
        <button
          type="button"
          onClick={onHistory}
          className="btn-secondary h-8 px-2.5"
          title="Scan history and comparisons"
        >
          <History className="h-3.5 w-3.5" />
          <span className="hidden sm:inline">Sessions</span>
        </button>
        <div
          className={cn(
            "ml-0.5 h-2 w-2 rounded-full",
            connectionState === "ready"
              ? "bg-signal shadow-[0_0_6px_rgba(74,222,128,.6)]"
              : connectionState === "connecting"
                ? "bg-amber-400"
                : "bg-rose-500",
          )}
          title={
            connectionState === "ready"
              ? "API connected"
              : connectionState === "connecting"
                ? "Connecting to API"
                : "API offline"
          }
        />
      </div>
    </header>
  );
}
