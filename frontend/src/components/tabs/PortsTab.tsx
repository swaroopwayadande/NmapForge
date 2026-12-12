import { ArrowDown, ArrowUp, ArrowUpDown, Network } from "lucide-react";
import { useMemo, useState } from "react";
import type { PortResult, ScanRecord } from "../../types";
import type { SidebarFilter } from "../HostSidebar";
import { cn } from "../../lib/utils";

interface PortsTabProps {
  scan: ScanRecord | null;
  filter: SidebarFilter;
  selectedHostKey: string | null;
  onSelectHost: (hostKey: string) => void;
}

type SortKey = "host" | "port" | "protocol" | "state" | "service" | "version" | "cpe";
type SortDir = "asc" | "desc";

interface PortRow {
  hostKey: string;
  ip: string;
  hostname: string;
  port: PortResult;
  version: string;
  cpe: string;
}

const COLUMNS: { key: SortKey; label: string; className?: string }[] = [
  { key: "host", label: "Host", className: "w-[190px]" },
  { key: "port", label: "Port", className: "w-[76px]" },
  { key: "protocol", label: "Protocol", className: "w-[70px]" },
  { key: "state", label: "State", className: "w-[72px]" },
  { key: "service", label: "Service", className: "w-[130px]" },
  { key: "version", label: "Version" },
  { key: "cpe", label: "CPE", className: "w-[260px]" },
];

function compareRows(a: PortRow, b: PortRow, key: SortKey): number {
  switch (key) {
    case "port":
      return a.port.port - b.port.port;
    case "protocol":
      return a.port.protocol.localeCompare(b.port.protocol);
    case "state":
      return a.port.state.localeCompare(b.port.state);
    case "service":
      return a.port.service.name.localeCompare(b.port.service.name);
    case "version":
      return a.version.localeCompare(b.version, undefined, { numeric: true });
    case "cpe":
      return a.cpe.localeCompare(b.cpe);
    case "host":
    default:
      return a.ip.localeCompare(b.ip, undefined, { numeric: true });
  }
}

export function PortsTab({ scan, filter, selectedHostKey, onSelectHost }: PortsTabProps) {
  const [sortKey, setSortKey] = useState<SortKey>("host");
  const [sortDir, setSortDir] = useState<SortDir>("asc");

  const rows = useMemo(() => {
    const hosts = scan?.hosts ?? [];
    const result: PortRow[] = [];
    for (const host of hosts) {
      if (filter.kind === "host" && host.host_key !== filter.hostKey) continue;
      for (const port of host.ports) {
        if (filter.kind === "service" && (port.service.name || "unknown") !== filter.service) continue;
        result.push({
          hostKey: host.host_key,
          ip: host.ip_address ?? host.host_key,
          hostname: host.hostnames[0]?.name ?? "",
          port,
          version: [port.service.product, port.service.version, port.service.extrainfo]
            .filter(Boolean)
            .join(" "),
          cpe: port.service.cpes.join(", "),
        });
      }
    }
    const direction = sortDir === "asc" ? 1 : -1;
    result.sort((a, b) => {
      const primary = compareRows(a, b, sortKey) * direction;
      if (primary !== 0) return primary;
      return a.port.port - b.port.port || a.ip.localeCompare(b.ip);
    });
    return result;
  }, [scan, filter, sortKey, sortDir]);

  const hostCount = new Set(rows.map((row) => row.hostKey)).size;

  const toggleSort = (key: SortKey) => {
    if (key === sortKey) {
      setSortDir((previous) => (previous === "asc" ? "desc" : "asc"));
    } else {
      setSortKey(key);
      setSortDir("asc");
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 items-center gap-3 border-b border-ink-700 bg-ink-850 px-3 py-1.5">
        <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-slate-300">
          <Network className="h-3.5 w-3.5 text-slate-500" />
          Ports / Hosts
        </div>
        <span className="font-mono text-[10px] text-slate-500">
          {rows.length} port{rows.length === 1 ? "" : "s"} · {hostCount} host{hostCount === 1 ? "" : "s"}
        </span>
        {filter.kind === "service" ? (
          <span className="rounded border border-forge-500/30 bg-forge-500/10 px-1.5 py-0.5 font-mono text-[9.5px] text-forge-300">
            service: {filter.service}
          </span>
        ) : null}
        {filter.kind === "host" ? (
          <span className="rounded border border-forge-500/30 bg-forge-500/10 px-1.5 py-0.5 font-mono text-[9.5px] text-forge-300">
            selected host only
          </span>
        ) : null}
        <span className="ml-auto font-mono text-[9.5px] text-slate-600">
          {sortKey} {sortDir}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {rows.length ? (
          <table className="w-full min-w-[900px] border-collapse text-left text-[11.5px]">
            <thead className="sticky top-0 z-10 bg-ink-800">
              <tr className="border-b border-ink-700 text-[10.5px] uppercase tracking-wide text-slate-500">
                {COLUMNS.map((column) => (
                  <th key={column.key} className={cn("px-2.5 py-1.5 font-medium", column.className)}>
                    <button
                      type="button"
                      onClick={() => toggleSort(column.key)}
                      className="flex items-center gap-1 hover:text-slate-300"
                    >
                      {column.label}
                      {sortKey === column.key ? (
                        sortDir === "asc" ? (
                          <ArrowUp className="h-3 w-3" />
                        ) : (
                          <ArrowDown className="h-3 w-3" />
                        )
                      ) : (
                        <ArrowUpDown className="h-3 w-3 opacity-30" />
                      )}
                    </button>
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => {
                const selected = row.hostKey === selectedHostKey;
                return (
                  <tr
                    key={`${row.hostKey}-${row.port.protocol}-${row.port.port}`}
                    onClick={() => onSelectHost(row.hostKey)}
                    className={cn(
                      "cursor-pointer border-b border-ink-800/80 transition-colors",
                      selected ? "bg-forge-500/[0.08]" : "hover:bg-ink-800/60",
                    )}
                  >
                    <td className="px-2.5 py-1.5">
                      <div className="flex flex-col">
                        <span className="font-mono text-[11.5px] text-slate-200">{row.ip}</span>
                        {row.hostname ? (
                          <span className="truncate text-[10px] text-slate-500">{row.hostname}</span>
                        ) : null}
                      </div>
                    </td>
                    <td className="px-2.5 py-1.5 font-mono text-[11.5px] text-slate-200">{row.port.port}</td>
                    <td className="px-2.5 py-1.5 font-mono text-[10.5px] uppercase text-slate-400">
                      {row.port.protocol}
                    </td>
                    <td className="px-2.5 py-1.5">
                      <span
                        className={cn(
                          "inline-flex items-center gap-1 font-mono text-[10.5px]",
                          row.port.state === "open"
                            ? "text-signal"
                            : row.port.state === "filtered"
                              ? "text-amber-300"
                              : "text-slate-500",
                        )}
                      >
                        <span
                          className={cn(
                            "h-1.5 w-1.5 rounded-full",
                            row.port.state === "open"
                              ? "bg-signal"
                              : row.port.state === "filtered"
                                ? "bg-amber-400"
                                : "bg-slate-600",
                          )}
                        />
                        {row.port.state}
                      </span>
                    </td>
                    <td className="px-2.5 py-1.5">
                      <span className="font-mono text-[11px] text-slate-300">
                        {row.port.service.name || "unknown"}
                      </span>
                      {row.port.service.tunnel ? (
                        <span className="ml-1 font-mono text-[9px] text-slate-500">
                          ({row.port.service.tunnel})
                        </span>
                      ) : null}
                    </td>
                    <td className="max-w-[300px] px-2.5 py-1.5 text-slate-400">
                      <span className="line-clamp-2 break-words">{row.version || "—"}</span>
                    </td>
                    <td className="px-2.5 py-1.5">
                      <span
                        className="block max-w-[260px] truncate font-mono text-[10px] text-slate-500"
                        title={row.cpe || undefined}
                      >
                        {row.cpe || "—"}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
            <Network className="h-6 w-6 text-slate-700" />
            <p className="text-[12px] text-slate-500">
              {scan ? "No ports match the current filter." : "Run a scan to populate the port table."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}
