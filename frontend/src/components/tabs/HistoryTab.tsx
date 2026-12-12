import {
  ArrowLeft,
  Clock3,
  Download,
  FileCode2,
  FileText,
  GitCompareArrows,
  History,
  RefreshCw,
  Search,
  Server,
  X,
} from "lucide-react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, ApiError } from "../../api";
import type { CompareResult, ScanRecord } from "../../types";
import {
  cn,
  downloadUrl,
  formatDate,
  formatDuration,
  isActiveStatus,
  statusColor,
  statusDot,
  timeAgo,
} from "../../lib/utils";
import { Spinner } from "../ui/Primitives";

interface HistoryTabProps {
  workspaceId: string;
  workspaceName: string;
  currentScanId: string | null;
  onLoadScan: (scanId: string) => void;
  refreshToken: number;
  onToast: (title: string, message?: string, kind?: "success" | "error" | "info") => void;
}

export function HistoryTab({
  workspaceId,
  workspaceName,
  currentScanId,
  onLoadScan,
  refreshToken,
  onToast,
}: HistoryTabProps) {
  const [scans, setScans] = useState<ScanRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [scopeAll, setScopeAll] = useState(false);
  const [query, setQuery] = useState("");
  const [compareIds, setCompareIds] = useState<string[]>([]);
  const [comparison, setComparison] = useState<CompareResult | null>(null);
  const [comparing, setComparing] = useState(false);

  const load = useCallback(async () => {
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
  }, [scopeAll, workspaceId]);

  useEffect(() => {
    void load();
  }, [load, refreshToken]);

  useEffect(() => {
    setComparison(null);
    setCompareIds([]);
  }, [workspaceId]);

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

  if (comparison) {
    return (
      <ComparePanel
        comparison={comparison}
        onBack={() => setComparison(null)}
        onLoadScan={onLoadScan}
      />
    );
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ink-700 bg-ink-850 px-3 py-1.5">
        <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-slate-300">
          <History className="h-3.5 w-3.5 text-slate-500" />
          Scans &amp; History
        </div>

        <div className="relative ml-1">
          <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-600" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search scans"
            className="field h-7 w-[170px] pl-6 pr-6 text-[11px]"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
            >
              <X className="h-3 w-3" />
            </button>
          ) : null}
        </div>

        <div className="flex items-center rounded border border-ink-700 bg-ink-900 p-0.5">
          <button
            type="button"
            onClick={() => setScopeAll(false)}
            className={cn(
              "rounded px-1.5 py-0.5 text-[10px]",
              !scopeAll ? "bg-ink-700 text-slate-200" : "text-slate-500 hover:text-slate-300",
            )}
          >
            {workspaceName}
          </button>
          <button
            type="button"
            onClick={() => setScopeAll(true)}
            className={cn(
              "rounded px-1.5 py-0.5 text-[10px]",
              scopeAll ? "bg-ink-700 text-slate-200" : "text-slate-500 hover:text-slate-300",
            )}
          >
            All workspaces
          </button>
        </div>

        <span className="font-mono text-[9.5px] text-slate-600">{filtered.length} scans</span>

        <div className="ml-auto flex items-center gap-1.5">
          {compareIds.length ? (
            <button
              type="button"
              onClick={() => setCompareIds([])}
              className="btn-ghost h-7 px-2 text-[10.5px]"
            >
              Clear
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => void runCompare()}
            disabled={compareIds.length !== 2 || comparing}
            className="btn-secondary h-7 px-2 text-[10.5px]"
            title="Select two scans, then compare hosts, ports, and services"
          >
            {comparing ? <Spinner className="h-3 w-3" /> : <GitCompareArrows className="h-3.5 w-3.5" />}
            Compare Diff {compareIds.length}/2
          </button>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="btn-icon h-7 w-7"
            title="Refresh history"
          >
            <RefreshCw className={cn("h-3.5 w-3.5", loading && "animate-spin")} />
          </button>
        </div>
      </div>

      {error ? (
        <div className="border-b border-rose-500/20 bg-rose-500/[0.06] px-3 py-1 text-[10.5px] text-rose-300">
          {error}
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-auto">
        {loading && !scans.length ? (
          <div className="flex items-center justify-center gap-2 py-16 text-[11px] text-slate-500">
            <Spinner className="h-4 w-4" /> Loading scan history…
          </div>
        ) : null}

        {!loading && !filtered.length ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
            <History className="h-6 w-6 text-slate-700" />
            <p className="text-[12px] text-slate-500">
              {query ? "No scans match that search." : "No saved scans yet."}
            </p>
          </div>
        ) : null}

        {filtered.length ? (
          <table className="w-full min-w-[980px] border-collapse text-left text-[11.5px]">
            <thead className="sticky top-0 z-10 bg-ink-800">
              <tr className="border-b border-ink-700 text-[10px] uppercase tracking-wide text-slate-500">
                <th className="w-8 px-2 py-1.5" />
                <th className="px-2 py-1.5 font-medium">Scan</th>
                <th className="w-[92px] px-2 py-1.5 font-medium">Status</th>
                <th className="w-[82px] px-2 py-1.5 font-medium">Mode</th>
                <th className="w-[64px] px-2 py-1.5 font-medium">Hosts</th>
                <th className="w-[64px] px-2 py-1.5 font-medium">Ports</th>
                <th className="w-[64px] px-2 py-1.5 font-medium">NSE</th>
                <th className="w-[118px] px-2 py-1.5 font-medium">Created</th>
                <th className="w-[250px] px-2 py-1.5 font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((scan) => {
                const compareIndex = compareIds.indexOf(scan.id);
                const selected = currentScanId === scan.id;
                const counts = scan.summary?.counts;
                const hosts = counts?.hosts ?? scan.hosts_up ?? 0;
                const ports = counts?.ports ?? scan.open_ports ?? 0;
                const scripts = counts?.scripts ?? 0;
                const active = isActiveStatus(scan.status);
                return (
                  <tr
                    key={scan.id}
                    className={cn(
                      "border-b border-ink-800/80 transition-colors",
                      selected ? "bg-forge-500/[0.07]" : "hover:bg-ink-800/50",
                    )}
                  >
                    <td className="px-2 py-1.5">
                      <button
                        type="button"
                        onClick={() => toggleCompare(scan.id)}
                        className={cn(
                          "flex h-4 w-4 items-center justify-center rounded-sm border font-mono text-[8px]",
                          compareIndex >= 0
                            ? "border-forge-500 bg-forge-500 text-white"
                            : "border-ink-600 text-transparent hover:border-slate-400",
                        )}
                        title="Select for comparison"
                      >
                        {compareIndex === 0 ? "A" : compareIndex === 1 ? "B" : ""}
                      </button>
                    </td>
                    <td className="px-2 py-1.5">
                      <div className="flex min-w-0 items-center gap-1.5">
                        <Server className="h-3 w-3 shrink-0 text-slate-600" />
                        <span className="max-w-[300px] truncate font-medium text-slate-200" title={scan.label}>
                          {scan.label}
                        </span>
                        {selected ? (
                          <span className="rounded bg-forge-500/15 px-1 font-mono text-[8.5px] uppercase tracking-wide text-forge-300">
                            loaded
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex min-w-0 items-center gap-2 pl-[18px] font-mono text-[9.5px] text-slate-500">
                        <span className="truncate">{scan.target || "—"}</span>
                        {active ? (
                          <span className="shrink-0 text-forge-300">{Math.round(scan.progress || 0)}%</span>
                        ) : scan.summary?.stage2?.elapsed != null ? (
                          <span className="shrink-0">{formatDuration(scan.summary.stage2.elapsed)}</span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-2 py-1.5">
                      <span className={cn("flex items-center gap-1 font-mono text-[9.5px] uppercase", statusColor(scan.status))}>
                        <span className={cn("h-1.5 w-1.5 rounded-full", statusDot(scan.status))} />
                        {scan.status}
                      </span>
                    </td>
                    <td className="px-2 py-1.5 font-mono text-[9.5px] text-slate-500">
                      {scan.mode === "two-stage" ? "two-stage" : "single"}
                    </td>
                    <td className="px-2 py-1.5 font-mono text-[10.5px] text-slate-400">{hosts}</td>
                    <td className="px-2 py-1.5 font-mono text-[10.5px] text-slate-400">{ports}</td>
                    <td className="px-2 py-1.5 font-mono text-[10.5px] text-slate-400">{scripts}</td>
                    <td className="px-2 py-1.5">
                      <span className="flex items-center gap-1 text-[10px] text-slate-500" title={formatDate(scan.created_at)}>
                        <Clock3 className="h-3 w-3" />
                        {timeAgo(scan.created_at)}
                      </span>
                    </td>
                    <td className="px-2 py-1.5">
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onLoadScan(scan.id)}
                          className="btn-secondary h-6 px-1.5 text-[10px]"
                          title="Load this scan into the workspace"
                        >
                          Load
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCompare(scan.id)}
                          className="btn-icon h-6 w-6"
                          title="Select for comparison"
                        >
                          <GitCompareArrows className="h-3 w-3" />
                        </button>
                        {(
                          [
                            { format: "xml" as const, label: "XML", icon: <FileCode2 className="h-2.5 w-2.5" /> },
                            { format: "json" as const, label: "JSON", icon: <FileText className="h-2.5 w-2.5" /> },
                            { format: "markdown" as const, label: "MD", icon: <Download className="h-2.5 w-2.5" /> },
                          ]
                        ).map((item) => (
                          <button
                            key={item.format}
                            type="button"
                            onClick={() => {
                              downloadUrl(api.exportUrl(scan.id, item.format));
                              onToast("Export started", `${item.label} report for ${scan.label}`, "success");
                            }}
                            className="btn-ghost h-6 px-1 font-mono text-[9px]"
                            title={`Export ${item.label}`}
                          >
                            {item.icon}
                            {item.label}
                          </button>
                        ))}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : null}
      </div>

      <div className="flex h-6 shrink-0 items-center justify-between border-t border-ink-800 bg-ink-850 px-3 font-mono text-[9.5px] text-slate-600">
        <span>Select two scans to diff hosts, ports, and services.</span>
        <span>{scopeAll ? "all workspaces" : workspaceName}</span>
      </div>
    </div>
  );
}

function ComparePanel({
  comparison,
  onBack,
  onLoadScan,
}: {
  comparison: CompareResult;
  onBack: () => void;
  onLoadScan: (scanId: string) => void;
}) {
  const summary = comparison.summary;
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-ink-700 bg-ink-850 px-3 py-1.5">
        <button type="button" onClick={onBack} className="btn-secondary h-7 px-2 text-[10.5px]">
          <ArrowLeft className="h-3.5 w-3.5" /> Back to history
        </button>
        <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-slate-300">
          <GitCompareArrows className="h-3.5 w-3.5 text-slate-500" />
          Compare Diff
        </div>
        <span className="font-mono text-[9.5px] text-slate-600">
          {formatDate(comparison.base.created_at)} → {formatDate(comparison.compare.created_at)}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl space-y-3 px-3 py-3">
          <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
            <div className="rounded border border-ink-700 bg-ink-900/40 px-3 py-2">
              <div className="font-mono text-[9px] uppercase tracking-wide text-sky-400">Base</div>
              <button
                type="button"
                onClick={() => onLoadScan(comparison.base.id)}
                className="mt-0.5 block max-w-full truncate text-left text-[11.5px] font-medium text-slate-200 hover:text-forge-300"
              >
                {comparison.base.label}
              </button>
              <div className="font-mono text-[9.5px] text-slate-500">
                {comparison.base.summary?.counts?.hosts ?? "—"} hosts ·{" "}
                {comparison.base.summary?.counts?.ports ?? "—"} ports
              </div>
            </div>
            <div className="rounded border border-ink-700 bg-ink-900/40 px-3 py-2">
              <div className="font-mono text-[9px] uppercase tracking-wide text-forge-400">Compare</div>
              <button
                type="button"
                onClick={() => onLoadScan(comparison.compare.id)}
                className="mt-0.5 block max-w-full truncate text-left text-[11.5px] font-medium text-slate-200 hover:text-forge-300"
              >
                {comparison.compare.label}
              </button>
              <div className="font-mono text-[9.5px] text-slate-500">
                {comparison.compare.summary?.counts?.hosts ?? "—"} hosts ·{" "}
                {comparison.compare.summary?.counts?.ports ?? "—"} ports
              </div>
            </div>
          </div>

          <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
            <DiffStat label="Hosts +" value={summary.hosts_added} tone="green" />
            <DiffStat label="Hosts −" value={summary.hosts_removed} tone="rose" />
            <DiffStat label="Hosts ±" value={summary.hosts_changed} tone="amber" />
            <DiffStat label="Ports +" value={summary.ports_added} tone="green" />
            <DiffStat label="Ports −" value={summary.ports_removed} tone="rose" />
            <DiffStat label="Services ±" value={summary.services_changed} tone="amber" />
          </div>

          <div className="overflow-hidden rounded border border-ink-700">
            <div className="flex items-center gap-2 border-b border-ink-700 bg-ink-800 px-3 py-1.5">
              <span className="text-[10.5px] font-medium uppercase tracking-wide text-slate-500">
                Host differences
              </span>
              <span className="font-mono text-[9.5px] text-slate-600">{comparison.hosts.length}</span>
              <div className="ml-auto flex items-center gap-3 font-mono text-[9px] uppercase tracking-wide text-slate-500">
                <span className="flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-signal" /> added</span>
                <span className="flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-rose-400" /> removed</span>
                <span className="flex items-center gap-1"><i className="h-1.5 w-1.5 rounded-full bg-amber-400" /> changed</span>
              </div>
            </div>
            {comparison.hosts.length ? (
              comparison.hosts.map((host) => (
                <div key={host.host_key} className="border-b border-ink-800 px-3 py-1.5 last:border-b-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono text-[11.5px] text-slate-200">
                      {host.ip_address || host.host_key}
                    </span>
                    {host.hostnames[0] ? (
                      <span className="truncate font-mono text-[9.5px] text-slate-500">
                        {host.hostnames[0].name}
                      </span>
                    ) : null}
                    <span
                      className={cn(
                        "ml-auto rounded px-1 font-mono text-[8.5px] uppercase tracking-wide",
                        host.status === "added"
                          ? "bg-signal/10 text-signal"
                          : host.status === "removed"
                            ? "bg-rose-500/10 text-rose-300"
                            : host.status === "changed"
                              ? "bg-amber-400/10 text-amber-300"
                              : "bg-ink-750 text-slate-500",
                      )}
                    >
                      {host.status}
                    </span>
                  </div>
                  {host.added_ports.length ? (
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      <span className="font-mono text-[8.5px] uppercase tracking-wide text-signal/80">added</span>
                      {host.added_ports.map((port) => (
                        <span key={port} className="rounded border border-signal/25 bg-signal/[0.06] px-1 font-mono text-[8.5px] text-signal">
                          {port}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {host.removed_ports.length ? (
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      <span className="font-mono text-[8.5px] uppercase tracking-wide text-rose-300/80">removed</span>
                      {host.removed_ports.map((port) => (
                        <span key={port} className="rounded border border-rose-400/25 bg-rose-400/[0.06] px-1 font-mono text-[8.5px] text-rose-300 line-through">
                          {port}
                        </span>
                      ))}
                    </div>
                  ) : null}
                  {host.changed_ports.length ? (
                    <div className="mt-1 space-y-0.5">
                      {host.changed_ports.map((change) => (
                        <div key={change.port} className="font-mono text-[9px] text-slate-500">
                          <span className="text-slate-400">{change.port}</span>{" "}
                          {change.changes.map((field) => (
                            <span key={field.field} className="mr-2">
                              {field.field.replace(/_/g, " ")}:{" "}
                              <span className="text-rose-300/80 line-through">{field.before || "∅"}</span>
                              <span className="mx-1 text-slate-700">→</span>
                              <span className="text-signal/90">{field.after || "∅"}</span>
                            </span>
                          ))}
                        </div>
                      ))}
                    </div>
                  ) : null}
                </div>
              ))
            ) : (
              <p className="px-3 py-6 text-center text-[11px] text-slate-500">Both scans are empty.</p>
            )}
          </div>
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
    <div className="rounded border border-ink-700 bg-ink-900/40 px-2 py-1.5">
      <div className="font-mono text-[8.5px] uppercase tracking-wide text-slate-500">{label}</div>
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
