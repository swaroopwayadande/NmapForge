import {
  ArrowLeft,
  ArrowUpRight,
  ChevronRight,
  Clock3,
  Download,
  FileCode2,
  FileText,
  GitCompareArrows,
  History,
  Layers,
  Loader2,
  RefreshCw,
  Search,
  Server,
  Trash2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { api, ApiError } from "../api";
import type { CompareResult, ScanRecord } from "../types";
import {
  cn,
  downloadUrl,
  formatDate,
  formatDuration,
  isActiveStatus,
  statusColor,
  statusDot,
  timeAgo,
} from "../lib/utils";
import { Drawer, EmptyState, Spinner } from "./ui/Primitives";

interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  workspaceId: string;
  workspaceName: string;
  currentScanId: string | null;
  onLoadScan: (scanId: string) => void;
  onToast: (title: string, message?: string, kind?: "success" | "error" | "info") => void;
  refreshToken: number;
}

export function HistoryDrawer({
  open,
  onClose,
  workspaceId,
  workspaceName,
  currentScanId,
  onLoadScan,
  onToast,
  refreshToken,
}: HistoryDrawerProps) {
  const [scans, setScans] = useState<ScanRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scopeAll, setScopeAll] = useState(false);
  const [query, setQuery] = useState("");
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [comparison, setComparison] = useState<CompareResult | null>(null);
  const [comparing, setComparing] = useState(false);

  const load = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.scans(scopeAll ? undefined : workspaceId, 200, 0);
      setScans(response.scans);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load scan history.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (!open) return;
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, scopeAll, workspaceId, refreshToken]);

  useEffect(() => {
    if (!open) {
      setComparison(null);
      setCompareIds([]);
      setQuery("");
    }
  }, [open]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return scans;
    return scans.filter(
      (scan) =>
        scan.label.toLowerCase().includes(needle) ||
        scan.target.toLowerCase().includes(needle) ||
        (scan.workspace_name ?? "").toLowerCase().includes(needle) ||
        scan.status.toLowerCase().includes(needle),
    );
  }, [scans, query]);

  const toggleCompare = (id: string) => {
    setCompareIds((previous) => {
      if (previous.includes(id)) return previous.filter((item) => item !== id);
      if (previous.length >= 2) return [previous[1], id];
      return [...previous, id];
    });
  };

  const runCompare = async () => {
    if (compareIds.length !== 2) return;
    setComparing(true);
    setError(null);
    try {
      const result = await api.compareScans(compareIds[0], compareIds[1]);
      setComparison(result);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not compare those scans.");
    } finally {
      setComparing(false);
    }
  };

  const removeScan = async (scan: ScanRecord) => {
    if (!window.confirm(`Delete "${scan.label}" and all of its results?`)) return;
    try {
      await api.deleteScan(scan.id);
      setScans((previous) => previous.filter((item) => item.id !== scan.id));
      setCompareIds((previous) => previous.filter((id) => id !== scan.id));
      onToast("Scan deleted", `${scan.label} was removed from the workspace.`, "success");
    } catch (err) {
      onToast("Delete failed", err instanceof ApiError ? err.message : "Could not delete the scan.", "error");
    }
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      width="max-w-[900px]"
      eyebrow="Sessions & intelligence"
      title={comparison ? "Scan comparison" : "Scan history"}
      footer={
        comparison ? (
          <button type="button" onClick={() => setComparison(null)} className="btn-secondary">
            <ArrowLeft className="h-3.5 w-3.5" /> Back to history
          </button>
        ) : compareIds.length ? (
          <div className="flex w-full items-center gap-3">
            <div className="min-w-0 flex-1 space-y-1">
              {compareIds.map((id, index) => {
                const scan = scans.find((item) => item.id === id);
                return (
                  <div key={id} className="flex items-center gap-1.5 font-mono text-[9px]">
                    <span
                      className={cn(
                        "rounded px-1 py-px text-[7.5px] uppercase tracking-wider",
                        index === 0 ? "bg-sky-400/10 text-sky-300" : "bg-forge-400/10 text-forge-300",
                      )}
                    >
                      {index === 0 ? "base" : "compare"}
                    </span>
                    <span className="truncate text-slate-400">{scan?.label ?? id}</span>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="btn-ghost h-8 px-2 text-[10px]"
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => void runCompare()}
              disabled={compareIds.length !== 2 || comparing}
              className="btn-primary h-8"
            >
              {comparing ? <Spinner className="h-3 w-3" /> : <GitCompareArrows className="h-3.5 w-3.5" />}
              Compare {compareIds.length}/2
            </button>
          </div>
        ) : (
          <div className="flex w-full items-center justify-between">
            <span className="font-mono text-[9px] uppercase tracking-wider text-slate-600">
              {filtered.length} session{filtered.length === 1 ? "" : "s"}
            </span>
            <button type="button" onClick={() => void load()} disabled={loading} className="btn-secondary">
              <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
              Refresh
            </button>
          </div>
        )
      }
    >
      {comparison ? (
        <CompareView comparison={comparison} onLoadScan={onLoadScan} onClose={onClose} />
      ) : (
        <div className="flex min-h-full flex-col">
          <div className="sticky top-0 z-10 space-y-2 border-b border-ink-700/60 bg-ink-850/95 px-5 py-3 backdrop-blur">
            <div className="flex items-center gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-600" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search sessions, targets, workspaces…"
                  className="field h-8 pl-8 text-[11px]"
                />
                {query ? (
                  <button
                    type="button"
                    onClick={() => setQuery("")}
                    className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-300"
                  >
                    <X className="h-3 w-3" />
                  </button>
                ) : null}
              </div>
              <div className="flex shrink-0 items-center rounded-lg border border-ink-700 bg-ink-900 p-0.5">
                <button
                  type="button"
                  onClick={() => setScopeAll(false)}
                  className={cn(
                    "rounded-md px-2 py-1 text-[9.5px] font-medium transition",
                    !scopeAll ? "bg-ink-700 text-slate-200" : "text-slate-500 hover:text-slate-300",
                  )}
                >
                  <Layers className="mr-1 inline h-2.5 w-2.5" />
                  {workspaceName}
                </button>
                <button
                  type="button"
                  onClick={() => setScopeAll(true)}
                  className={cn(
                    "rounded-md px-2 py-1 text-[9.5px] font-medium transition",
                    scopeAll ? "bg-ink-700 text-slate-200" : "text-slate-500 hover:text-slate-300",
                  )}
                >
                  All workspaces
                </button>
              </div>
            </div>
            <p className="text-[9px] leading-relaxed text-slate-600">
              Click a session to hydrate the workspace. Select two scans with the compare icon to diff hosts,
              ports, and service fingerprints.
            </p>
          </div>

          {error ? (
            <div className="border-b border-rose-500/20 bg-rose-500/[0.05] px-5 py-2 text-[10px] text-rose-300">
              {error}
            </div>
          ) : null}

          <div className="flex-1">
            {loading && scans.length === 0 ? (
              <div className="flex items-center justify-center gap-2 py-20 text-[11px] text-slate-500">
                <Spinner /> Loading sessions…
              </div>
            ) : null}

            {!loading && filtered.length === 0 ? (
              <EmptyState
                icon={<History className="h-4 w-4" />}
                title={query ? "No sessions match" : "No scans yet"}
                description={
                  query
                    ? "Try another label, target, or workspace name."
                    : "Run your first scan and it will appear here with full export and comparison support."
                }
              />
            ) : null}

            <div className="divide-y divide-ink-700/40">
              {filtered.map((scan) => {
                const active = isActiveStatus(scan.status);
                const compareA = compareIds[0] === scan.id;
                const compareB = compareIds[1] === scan.id;
                const counts = scan.summary?.counts;
                const hosts = counts?.hosts ?? scan.hosts_up ?? 0;
                const ports = counts?.ports ?? scan.open_ports ?? 0;
                const scripts = counts?.scripts ?? 0;
                return (
                  <div
                    key={scan.id}
                    className={cn(
                      "group px-5 py-3 transition",
                      currentScanId === scan.id
                        ? "bg-forge-400/[0.04]"
                        : "hover:bg-ink-800/40",
                    )}
                  >
                    <div className="flex items-start gap-3">
                      <div
                        className={cn(
                          "mt-1 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border",
                          scan.status === "completed"
                            ? "border-signal/20 bg-signal/[0.06] text-signal/80"
                            : scan.status === "failed"
                              ? "border-rose-500/20 bg-rose-500/[0.06] text-rose-300"
                              : "border-ink-700 bg-ink-800 text-slate-500",
                        )}
                      >
                        <Server className="h-3.5 w-3.5" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                          <button
                            type="button"
                            onClick={() => {
                              onLoadScan(scan.id);
                              onClose();
                            }}
                            className="truncate text-left text-[12px] font-semibold text-slate-200 hover:text-forge-200"
                          >
                            {scan.label}
                          </button>
                          <span
                            className={cn(
                              "flex items-center gap-1 font-mono text-[8px] uppercase tracking-wider",
                              statusColor(scan.status),
                            )}
                          >
                            <span className={cn("h-1.5 w-1.5 rounded-full", statusDot(scan.status))} />
                            {scan.status}
                          </span>
                          <span className="pill">{scan.mode === "two-stage" ? "two-stage" : "single"}</span>
                          {scopeAll && scan.workspace_name ? (
                            <span className="pill text-slate-500">{scan.workspace_name}</span>
                          ) : null}
                          {currentScanId === scan.id ? (
                            <span className="pill border-forge-400/20 bg-forge-400/10 text-forge-300">loaded</span>
                          ) : null}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 font-mono text-[9px] text-slate-600">
                          <span className="truncate text-slate-500">{scan.target || "—"}</span>
                          <span className="flex items-center gap-1">
                            <Clock3 className="h-2.5 w-2.5" />
                            {formatDate(scan.created_at)}
                          </span>
                          <span>{timeAgo(scan.created_at)}</span>
                          <span className="text-slate-700">·</span>
                          <span>
                            {hosts}h / {ports}p / {scripts}nse
                          </span>
                          {scan.summary?.stage2?.elapsed != null ? (
                            <span>{formatDuration(scan.summary.stage2.elapsed)}</span>
                          ) : null}
                        </div>
                        {active ? (
                          <div className="mt-1.5 flex items-center gap-2">
                            <div className="h-1 flex-1 overflow-hidden rounded-full bg-ink-700">
                              <div
                                className="h-full rounded-full bg-forge-400/70 transition-[width]"
                                style={{ width: `${Math.max(2, scan.progress || 0)}%` }}
                              />
                            </div>
                            <span className="font-mono text-[8px] tabular-nums text-slate-500">
                              {Math.round(scan.progress || 0)}%
                            </span>
                          </div>
                        ) : null}
                      </div>
                      <div className="flex shrink-0 items-center gap-0.5 opacity-70 transition group-hover:opacity-100">
                        <button
                          type="button"
                          onClick={() => {
                            onLoadScan(scan.id);
                            onClose();
                          }}
                          className="btn-icon h-7 w-7"
                          title="Load this session"
                        >
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCompare(scan.id)}
                          className={cn(
                            "btn-icon h-7 w-7",
                            (compareA || compareB) && "border-forge-400/30 bg-forge-400/10 text-forge-300",
                          )}
                          title="Add to comparison"
                        >
                          <GitCompareArrows className="h-3.5 w-3.5" />
                          {compareA || compareB ? (
                            <span className="absolute -right-0.5 -top-0.5 flex h-3 w-3 items-center justify-center rounded-full bg-forge-400 font-mono text-[7px] font-bold text-ink-950">
                              {compareA ? "A" : "B"}
                            </span>
                          ) : null}
                        </button>
                        <div className="group/export relative">
                          <button
                            type="button"
                            className="btn-icon h-7 w-7"
                            title="Export"
                          >
                            <Download className="h-3.5 w-3.5" />
                          </button>
                          <div className="absolute right-0 top-7 z-20 hidden w-40 overflow-hidden rounded-lg border border-ink-700 bg-ink-800 py-1 shadow-2xl group-hover/export:block">
                            {[
                              { format: "json" as const, label: "JSON report", icon: <FileText className="h-3 w-3" /> },
                              {
                                format: "markdown" as const,
                                label: "Markdown report",
                                icon: <FileText className="h-3 w-3" />,
                              },
                              { format: "xml" as const, label: "Nmap XML", icon: <FileCode2 className="h-3 w-3" /> },
                            ].map((item) => (
                              <button
                                key={item.format}
                                type="button"
                                onClick={() => {
                                  downloadUrl(api.exportUrl(scan.id, item.format));
                                  onToast("Export started", item.label, "success");
                                }}
                                className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[10px] text-slate-400 hover:bg-ink-750 hover:text-slate-100"
                              >
                                {item.icon}
                                {item.label}
                              </button>
                            ))}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => void removeScan(scan)}
                          disabled={active}
                          className="btn-icon h-7 w-7 hover:text-rose-300 disabled:opacity-30"
                          title={active ? "Stop the scan before deleting" : "Delete scan"}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}
    </Drawer>
  );
}

function CompareView({
  comparison,
  onLoadScan,
  onClose,
}: {
  comparison: CompareResult;
  onLoadScan: (scanId: string) => void;
  onClose: () => void;
}) {
  const summary = comparison.summary;
  return (
    <div className="p-5">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <div className="flex-1 rounded-lg border border-sky-400/15 bg-sky-400/[0.03] p-3">
          <div className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-wider text-sky-300/70">
            <span className="rounded bg-sky-400/10 px-1 py-px">base</span>
            {formatDate(comparison.base.created_at)}
          </div>
          <button
            type="button"
            onClick={() => {
              onLoadScan(comparison.base.id);
              onClose();
            }}
            className="mt-1 truncate text-left text-[12px] font-semibold text-slate-200 hover:text-sky-200"
          >
            {comparison.base.label}
          </button>
          <div className="mt-1 font-mono text-[9px] text-slate-600">
            {comparison.base.summary?.counts?.hosts ?? "—"} hosts ·{" "}
            {comparison.base.summary?.counts?.ports ?? "—"} ports
          </div>
        </div>
        <ChevronRight className="mx-auto hidden h-4 w-4 text-slate-700 sm:block" />
        <div className="flex-1 rounded-lg border border-forge-400/15 bg-forge-400/[0.03] p-3">
          <div className="flex items-center gap-1.5 font-mono text-[8px] uppercase tracking-wider text-forge-300/70">
            <span className="rounded bg-forge-400/10 px-1 py-px">compare</span>
            {formatDate(comparison.compare.created_at)}
          </div>
          <button
            type="button"
            onClick={() => {
              onLoadScan(comparison.compare.id);
              onClose();
            }}
            className="mt-1 truncate text-left text-[12px] font-semibold text-slate-200 hover:text-forge-200"
          >
            {comparison.compare.label}
          </button>
          <div className="mt-1 font-mono text-[9px] text-slate-600">
            {comparison.compare.summary?.counts?.hosts ?? "—"} hosts ·{" "}
            {comparison.compare.summary?.counts?.ports ?? "—"} ports
          </div>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-3 gap-2 sm:grid-cols-6">
        <DiffStat label="Hosts +" value={summary.hosts_added} tone="green" />
        <DiffStat label="Hosts −" value={summary.hosts_removed} tone="rose" />
        <DiffStat label="Hosts ±" value={summary.hosts_changed} tone="amber" />
        <DiffStat label="Ports +" value={summary.ports_added} tone="green" />
        <DiffStat label="Ports −" value={summary.ports_removed} tone="rose" />
        <DiffStat label="Services ±" value={summary.services_changed} tone="amber" />
      </div>

      <div className="mt-4">
        <div className="mb-2 flex items-center justify-between">
          <div className="micro-label">Host differences · {comparison.hosts.length}</div>
          <div className="flex items-center gap-3 font-mono text-[8px] uppercase tracking-wider text-slate-600">
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-signal" /> added
            </span>
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-rose-400" /> removed
            </span>
            <span className="flex items-center gap-1">
              <span className="h-1.5 w-1.5 rounded-full bg-amber-400" /> changed
            </span>
          </div>
        </div>
        <div className="space-y-2">
          {comparison.hosts.map((host) => {
            const statusStyle =
              host.status === "added"
                ? "border-signal/20 bg-signal/[0.03]"
                : host.status === "removed"
                  ? "border-rose-500/20 bg-rose-500/[0.03]"
                  : host.status === "changed"
                    ? "border-amber-400/20 bg-amber-400/[0.03]"
                    : "border-ink-700/60 bg-ink-900/30";
            const statusText =
              host.status === "added"
                ? "text-signal"
                : host.status === "removed"
                  ? "text-rose-300"
                  : host.status === "changed"
                    ? "text-amber-300"
                    : "text-slate-600";
            return (
              <div key={host.host_key} className={cn("rounded-lg border p-2.5", statusStyle)}>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-mono text-[11px] font-semibold text-slate-200">
                    {host.ip_address || host.host_key}
                  </span>
                  {host.hostnames?.[0] ? (
                    <span className="font-mono text-[9px] text-slate-500">{host.hostnames[0].name}</span>
                  ) : null}
                  <span className={cn("ml-auto rounded px-1.5 py-0.5 font-mono text-[7.5px] uppercase tracking-wider", statusText, "bg-ink-900/60")}>
                    {host.status}
                  </span>
                </div>
                {host.added_ports.length ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    <span className="font-mono text-[8px] uppercase tracking-wider text-signal/70">added</span>
                    {host.added_ports.map((port) => (
                      <span key={port} className="rounded border border-signal/25 bg-signal/[0.07] px-1 py-px font-mono text-[8px] text-signal">
                        {port}
                      </span>
                    ))}
                  </div>
                ) : null}
                {host.removed_ports.length ? (
                  <div className="mt-1.5 flex flex-wrap items-center gap-1">
                    <span className="font-mono text-[8px] uppercase tracking-wider text-rose-300/70">removed</span>
                    {host.removed_ports.map((port) => (
                      <span key={port} className="rounded border border-rose-400/25 bg-rose-400/[0.07] px-1 py-px font-mono text-[8px] text-rose-300 line-through">
                        {port}
                      </span>
                    ))}
                  </div>
                ) : null}
                {host.changed_ports.length ? (
                  <div className="mt-1.5 space-y-1">
                    {host.changed_ports.map((change) => (
                      <div key={change.port} className="rounded border border-ink-700/50 bg-ink-900/40 px-2 py-1">
                        <div className="font-mono text-[9px] text-slate-400">{change.port}</div>
                        <div className="mt-0.5 flex flex-wrap gap-x-3 gap-y-0.5">
                          {change.changes.map((field) => (
                            <span key={field.field} className="font-mono text-[8.5px] text-slate-600">
                              {field.field.replace(/_/g, " ")}:{" "}
                              <span className="text-rose-300/70 line-through">{field.before || "∅"}</span>
                              <span className="mx-1 text-slate-700">→</span>
                              <span className="text-signal/80">{field.after || "∅"}</span>
                            </span>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                ) : null}
                {host.status === "unchanged" ? (
                  <div className="mt-1 font-mono text-[8.5px] text-slate-700">No drift detected.</div>
                ) : null}
                {host.status === "added" || host.status === "removed" ? (
                  <div className="mt-1 font-mono text-[8.5px] text-slate-600">
                    Host {host.status === "added" ? "appeared in" : "disappeared from"} the compare scan.
                  </div>
                ) : null}
              </div>
            );
          })}
          {!comparison.hosts.length ? (
            <EmptyState compact icon={<Loader2 className="h-4 w-4" />} title="Both scans are empty" />
          ) : null}
        </div>
      </div>
    </div>
  );
}

function DiffStat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: "green" | "rose" | "amber";
}) {
  return (
    <div className="rounded-lg border border-ink-700/60 bg-ink-900/40 px-2.5 py-2">
      <div className="font-mono text-[7.5px] uppercase tracking-wider text-slate-600">{label}</div>
      <div
        className={cn(
          "font-mono text-[15px] font-semibold tabular-nums",
          tone === "green" ? "text-signal" : tone === "rose" ? "text-rose-300" : "text-amber-300",
        )}
      >
        {value}
      </div>
    </div>
  );
}
