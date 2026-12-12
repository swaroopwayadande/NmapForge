import {
  Activity,
  Boxes,
  ChevronDown,
  ChevronRight,
  CircleSlash,
  Clock,
  Cpu,
  Crosshair,
  FileSearch,
  Fingerprint,
  Gauge,
  Globe2,
  Layers,
  ListFilter,
  Network,
  Radar,
  ScanLine,
  Search,
  Server,
  ShieldQuestion,
  Terminal,
  Wifi,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState, type ReactNode } from "react";
import type { HostResult, PortResult, ScanRecord } from "../types";
import { cn, formatDuration, isActiveStatus, statusColor, statusDot } from "../lib/utils";
import { familyStyle, portTileStyle, serviceFamily } from "../lib/service";
import { EmptyState, Spinner } from "./ui/Primitives";

export interface PortSelection {
  hostKey: string;
  protocol?: "tcp" | "udp";
  port?: number;
}

interface HostMatrixProps {
  scan: ScanRecord | null;
  loading: boolean;
  selection: PortSelection | null;
  onSelect: (selection: PortSelection) => void;
  stageLabel: string | null;
  elapsedSeconds: number | null;
  onOpenHistory: () => void;
}

export function HostMatrix({
  scan,
  loading,
  selection,
  onSelect,
  stageLabel,
  elapsedSeconds,
  onOpenHistory,
}: HostMatrixProps) {
  const [query, setQuery] = useState("");
  const [openOnly, setOpenOnly] = useState(true);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  const hosts = scan?.hosts ?? [];

  useEffect(() => {
    if (selection?.hostKey) {
      setExpanded((previous) => {
        if (previous.has(selection.hostKey)) return previous;
        const next = new Set(previous);
        next.add(selection.hostKey);
        return next;
      });
    }
  }, [selection?.hostKey]);

  useEffect(() => {
    // Collapse everything when switching scans.
    setExpanded(new Set());
    setQuery("");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [scan?.id]);

  const stats = useMemo(() => {
    let ports = 0;
    let open = 0;
    let scripts = 0;
    let services = 0;
    for (const host of hosts) {
      scripts += host.scripts.length;
      for (const port of host.ports) {
        ports += 1;
        if (port.state === "open") {
          open += 1;
          services += 1;
          scripts += port.scripts.length;
        }
      }
    }
    return { hosts: hosts.length, ports, open, scripts, services };
  }, [hosts]);

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return hosts
      .map((host) => {
        const hostMatch =
          !needle ||
          host.host_key.toLowerCase().includes(needle) ||
          (host.ip_address ?? "").toLowerCase().includes(needle) ||
          (host.ipv6_address ?? "").toLowerCase().includes(needle) ||
          host.hostnames.some((name) => name.name.toLowerCase().includes(needle)) ||
          host.os.some((match) => match.name.toLowerCase().includes(needle));

        const ports = host.ports
          .filter((port) => (openOnly ? port.state === "open" : true))
          .filter((port) => {
            if (hostMatch) return true;
            if (!needle) return true;
            return (
              String(port.port).includes(needle) ||
              port.protocol.includes(needle) ||
              port.service.name.toLowerCase().includes(needle) ||
              port.service.product.toLowerCase().includes(needle) ||
              port.service.version.toLowerCase().includes(needle) ||
              port.scripts.some((script) => script.id.toLowerCase().includes(needle)) ||
              host.scripts.some((script) => script.id.toLowerCase().includes(needle))
            );
          })
          .sort((a, b) => {
            if (a.state !== b.state) return a.state === "open" ? -1 : 1;
            if (a.protocol !== b.protocol) return a.protocol === "tcp" ? -1 : 1;
            return a.port - b.port;
          });

        return { host, ports, hostMatch };
      })
      .filter(({ host, ports, hostMatch }) => {
        if (!needle) return true;
        return hostMatch || ports.length > 0;
      });
  }, [hosts, query, openOnly]);

  const active = scan ? isActiveStatus(scan.status) : false;

  return (
    <div className="flex h-full flex-col bg-ink-900/30">
      <div className="shrink-0 border-b border-ink-700/70 bg-ink-850/60 px-4 py-3">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <Crosshair className="h-3.5 w-3.5 text-forge-400" />
              <h2 className="text-[11px] font-semibold uppercase tracking-[0.15em] text-slate-300">
                Attack surface
              </h2>
              {scan ? (
                <span
                  className={cn(
                    "flex items-center gap-1.5 rounded-full border border-ink-700 bg-ink-800 px-2 py-0.5 font-mono text-[8px] uppercase tracking-wider",
                    statusColor(scan.status),
                  )}
                >
                  <span className={cn("h-1.5 w-1.5 rounded-full", statusDot(scan.status), active && "animate-soft-pulse")} />
                  {scan.status}
                </span>
              ) : null}
            </div>
            <p className="mt-1 truncate font-mono text-[10px] text-slate-500">
              {scan ? (
                <>
                  <Globe2 className="mr-1 inline h-2.5 w-2.5" />
                  {scan.target}
                </>
              ) : (
                "Live host and port intelligence"
              )}
            </p>
          </div>
          {scan ? (
            <button
              type="button"
              onClick={onOpenHistory}
              className="btn-icon h-7 w-7 shrink-0"
              title="Scan history"
            >
              <Clock className="h-3.5 w-3.5" />
            </button>
          ) : null}
        </div>

        {scan ? (
          <>
            <div className="mt-3 grid grid-cols-4 gap-2">
              <Metric icon={<Server className="h-3 w-3" />} label="Hosts" value={stats.hosts} tone="slate" />
              <Metric icon={<Network className="h-3 w-3" />} label="Open" value={stats.open} tone="forge" />
              <Metric icon={<Fingerprint className="h-3 w-3" />} label="Services" value={stats.services} tone="cyan" />
              <Metric icon={<Terminal className="h-3 w-3" />} label="NSE" value={stats.scripts} tone="green" />
            </div>

            {scan.mode === "two-stage" ? (
              <div className="mt-3 flex items-center gap-1.5">
                <StageStep
                  label="Discovery"
                  detail={scan.summary?.stage1 ? `${scan.summary.stage1.hosts_up ?? 0} hosts` : "fast sweep"}
                  state={
                    scan.status === "completed" || scan.stage >= 2
                      ? "done"
                      : scan.stage === 1 && active
                        ? "active"
                        : "idle"
                  }
                />
                <div
                  className={cn(
                    "h-px flex-1",
                    scan.stage >= 2 || scan.status === "completed"
                      ? "bg-forge-400/40"
                      : "bg-ink-700",
                  )}
                />
                <StageStep
                  label="Deep enumeration"
                  detail={
                    scan.summary?.stage2?.elapsed != null
                      ? formatDuration(scan.summary.stage2.elapsed)
                      : "version + NSE"
                  }
                  state={
                    scan.status === "completed" && scan.stage >= 2
                      ? "done"
                      : scan.stage >= 2 && active
                        ? "active"
                        : "idle"
                  }
                  align="right"
                />
              </div>
            ) : null}

            {stageLabel && active ? (
              <div className="mt-2 flex items-center gap-1.5 rounded-md border border-forge-400/15 bg-forge-400/[0.04] px-2 py-1 font-mono text-[9px] text-forge-200/80">
                <ScanLine className="h-3 w-3 animate-pulse" />
                <span className="truncate">{stageLabel}</span>
                {elapsedSeconds != null ? (
                  <span className="ml-auto shrink-0 tabular-nums text-slate-500">
                    {formatDuration(elapsedSeconds)}
                  </span>
                ) : null}
              </div>
            ) : null}
          </>
        ) : null}
      </div>

      {scan ? (
        <div className="flex shrink-0 items-center gap-2 border-b border-ink-700/60 bg-ink-850/30 px-3 py-2">
          <div className="relative min-w-0 flex-1">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-600" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Filter hosts, ports, services, scripts…"
              spellCheck={false}
              className="field h-7 pl-7 pr-7 text-[10.5px]"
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
          <button
            type="button"
            onClick={() => setOpenOnly(!openOnly)}
            className={cn(
              "flex h-7 shrink-0 items-center gap-1.5 rounded-md border px-2 font-mono text-[9px] uppercase tracking-wider transition",
              openOnly
                ? "border-signal/25 bg-signal/[0.07] text-signal/90"
                : "border-ink-700 text-slate-500 hover:text-slate-300",
            )}
            title="Toggle visibility of closed and filtered ports"
          >
            <ListFilter className="h-3 w-3" />
            {openOnly ? "open only" : "all states"}
          </button>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {loading && !scan ? <LoadingMatrix /> : null}

        {!loading && !scan ? (
          <div className="flex h-full flex-col items-center justify-center gap-6 px-6 py-10">
            <RadarHero />
            <div className="max-w-[340px] text-center">
              <h3 className="text-base font-semibold tracking-tight text-slate-200">
                Turn a target into a surface map
              </h3>
              <p className="mt-1.5 text-[11px] leading-relaxed text-slate-500">
                Configure the scan on the left, then press <span className="text-forge-300">Run scan</span>.
                Hosts, open ports, services, and NSE output will populate this workspace live.
              </p>
            </div>
            <div className="grid w-full max-w-[400px] grid-cols-3 gap-2">
              {[
                { icon: <Crosshair className="h-3.5 w-3.5" />, title: "Target", detail: "IP, CIDR, or host list" },
                { icon: <Layers className="h-3.5 w-3.5" />, title: "Enumerate", detail: "Version + NSE rules" },
                { icon: <Boxes className="h-3.5 w-3.5" />, title: "Analyze", detail: "Structured XML truth" },
              ].map((item) => (
                <div
                  key={item.title}
                  className="rounded-lg border border-ink-700/60 bg-ink-850/50 px-2.5 py-2.5 text-center"
                >
                  <div className="mx-auto flex h-6 w-6 items-center justify-center rounded-md border border-forge-400/15 bg-forge-400/[0.06] text-forge-300/80">
                    {item.icon}
                  </div>
                  <div className="mt-1.5 text-[10px] font-semibold text-slate-300">{item.title}</div>
                  <div className="mt-0.5 text-[8.5px] leading-snug text-slate-600">{item.detail}</div>
                </div>
              ))}
            </div>
            <button type="button" onClick={onOpenHistory} className="btn-ghost text-[10px]">
              <Clock className="h-3 w-3" /> Browse previous sessions
            </button>
          </div>
        ) : null}

        {scan && !hosts.length && active ? (
          <div className="flex h-full flex-col items-center justify-center gap-4 px-6 py-12">
            <ScanningPulse />
            <div className="text-center">
              <p className="text-[12px] font-medium text-slate-300">Sweeping the target surface…</p>
              <p className="mt-1 font-mono text-[9.5px] text-slate-600">
                {scan.stage >= 2 ? "Enumerating discovered hosts" : "Waiting for Nmap host data"}
              </p>
            </div>
          </div>
        ) : null}

        {scan && !hosts.length && !active ? (
          <EmptyState
            icon={<CircleSlash className="h-4 w-4" />}
            title="No hosts were recorded"
            description={
              scan.status === "failed"
                ? scan.error || "The scan failed before Nmap reported a host. Check the live trace."
                : "Nmap returned no hosts in this run. Try a different target, disable host discovery with -Pn, or increase the scan scope."
            }
          />
        ) : null}

        {scan && hosts.length > 0 && filtered.length === 0 ? (
          <EmptyState
            icon={<Search className="h-4 w-4" />}
            title="No matching hosts or ports"
            description="Clear the filter or switch to all port states."
            compact
          />
        ) : null}

        <div className="p-2.5">
          <div className="space-y-2">
            {filtered.map(({ host, ports, hostMatch }) => {
              const isExpanded = expanded.has(host.host_key);
              const openPorts = host.ports.filter((port) => port.state === "open");
              const topOs = host.os[0];
              return (
                <div
                  key={host.id ?? host.host_key}
                  className={cn(
                    "overflow-hidden rounded-lg border transition",
                    selection?.hostKey === host.host_key
                      ? "border-forge-400/25 bg-ink-850"
                      : "border-ink-700/60 bg-ink-850/70 hover:border-ink-700",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => {
                      onSelect({ hostKey: host.host_key });
                      setExpanded((previous) => {
                        const next = new Set(previous);
                        if (next.has(host.host_key)) next.delete(host.host_key);
                        else next.add(host.host_key);
                        return next;
                      });
                    }}
                    className="flex w-full items-start gap-2.5 px-2.5 py-2 text-left"
                  >
                    <span
                      className={cn(
                        "mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border",
                        host.state === "up"
                          ? "border-signal/20 bg-signal/[0.06] text-signal/80"
                          : "border-ink-700 bg-ink-800 text-slate-600",
                      )}
                    >
                      <Server className="h-3.5 w-3.5" />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <span className="font-mono text-[12px] font-semibold text-slate-200">
                          {host.ip_address || host.host_key}
                        </span>
                        {host.hostnames.length ? (
                          <span className="truncate font-mono text-[9px] text-slate-500">
                            {host.hostnames.map((name) => name.name).join(" · ")}
                          </span>
                        ) : null}
                        {host.mac_address ? (
                          <span className="hidden font-mono text-[8.5px] text-slate-600 sm:inline">
                            {host.mac_address}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        <span className="flex items-center gap-1 font-mono text-[8.5px] uppercase tracking-wider text-slate-500">
                          <span className={cn("h-1.5 w-1.5 rounded-full", host.state === "up" ? "bg-signal" : "bg-slate-600")} />
                          {host.state}
                        </span>
                        <span className="text-slate-800">/</span>
                        <span className="font-mono text-[8.5px] text-slate-500">
                          {openPorts.length} open
                        </span>
                        {host.ports.length > openPorts.length ? (
                          <span className="font-mono text-[8.5px] text-slate-700">
                            · {host.ports.length - openPorts.length} filtered
                          </span>
                        ) : null}
                        {host.scripts.length ? (
                          <>
                            <span className="text-slate-800">/</span>
                            <span className="flex items-center gap-1 font-mono text-[8.5px] text-forge-300/70">
                              <Terminal className="h-2.5 w-2.5" />
                              {host.scripts.length} host scripts
                            </span>
                          </>
                        ) : null}
                        {host.latency != null ? (
                          <>
                            <span className="text-slate-800">/</span>
                            <span className="font-mono text-[8.5px] text-slate-600">{host.latency} ms</span>
                          </>
                        ) : null}
                      </div>
                      {topOs ? (
                        <div className="mt-1.5 flex items-center gap-1.5">
                          <Cpu className="h-2.5 w-2.5 shrink-0 text-cyan-400/60" />
                          <span className="truncate font-mono text-[8.5px] text-slate-500">{topOs.name}</span>
                          <span className="shrink-0 rounded bg-cyan-400/10 px-1 font-mono text-[8px] text-cyan-300/80">
                            {topOs.accuracy}%
                          </span>
                        </div>
                      ) : null}
                    </div>
                    <div className="flex shrink-0 items-center gap-1.5">
                      {host.stage === 2 ? (
                        <span className="rounded border border-forge-400/20 bg-forge-400/[0.07] px-1 py-px font-mono text-[7.5px] uppercase tracking-wider text-forge-300">
                          deep
                        </span>
                      ) : null}
                      <ChevronDown
                        className={cn(
                          "h-3.5 w-3.5 text-slate-600 transition-transform",
                          isExpanded && "rotate-180",
                        )}
                      />
                    </div>
                  </button>

                  <div className="flex flex-wrap gap-1 px-2.5 pb-2.5">
                    {ports.length === 0 ? (
                      <span className="rounded border border-dashed border-ink-700/70 px-2 py-1 font-mono text-[8.5px] text-slate-600">
                        {openOnly ? "no open ports recorded" : "no ports recorded"}
                      </span>
                    ) : (
                      ports.slice(0, 28).map((port) => (
                        <button
                          key={`${port.protocol}-${port.port}`}
                          type="button"
                          onClick={() => onSelect({ hostKey: host.host_key, protocol: port.protocol, port: port.port })}
                          className={cn(
                            "group/port min-w-[66px] rounded-md border px-1.5 py-1 text-left transition",
                            portTileStyle(port),
                            selection?.hostKey === host.host_key &&
                              selection?.port === port.port &&
                              selection?.protocol === port.protocol &&
                              "ring-1 ring-forge-400/60",
                          )}
                          title={`${port.port}/${port.protocol} ${port.state} ${port.service.name}`}
                        >
                          <div className="flex items-baseline justify-between gap-1">
                            <span className="font-mono text-[10.5px] font-semibold tabular-nums">
                              {port.port}
                            </span>
                            <span className="font-mono text-[7.5px] uppercase opacity-60">{port.protocol}</span>
                          </div>
                          <div className="truncate font-mono text-[8px] opacity-70">
                            {port.state === "open" ? port.service.name || "unknown" : port.state}
                          </div>
                        </button>
                      ))
                    )}
                    {ports.length > 28 ? (
                      <span className="flex min-w-[60px] items-center justify-center rounded-md border border-ink-700 px-1.5 py-1 font-mono text-[9px] text-slate-500">
                        +{ports.length - 28}
                      </span>
                    ) : null}
                  </div>

                  {isExpanded ? (
                    <div className="border-t border-ink-700/60 bg-ink-900/50 px-2.5 py-2.5 animate-fade-up">
                      <div className="mb-2 flex items-center justify-between">
                        <span className="micro-label">Host detail</span>
                        <span className="font-mono text-[8.5px] text-slate-600">{host.host_key}</span>
                      </div>
                      <PortTable
                        host={host}
                        selection={selection}
                        onSelect={(port) =>
                          onSelect({ hostKey: host.host_key, protocol: port.protocol, port: port.port })
                        }
                      />

                      {host.scripts.length ? (
                        <div className="mt-2.5">
                          <div className="micro-label mb-1.5">Host-level scripts</div>
                          <div className="flex flex-wrap gap-1">
                            {host.scripts.map((script) => (
                              <span
                                key={`${script.id}-${script.stage}`}
                                className="rounded border border-ink-700 bg-ink-800 px-1.5 py-0.5 font-mono text-[8.5px] text-slate-400"
                              >
                                {script.id.replace("custom:", "")}
                                {script.stage === 2 ? (
                                  <span className="ml-1 text-forge-400/60">S2</span>
                                ) : null}
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {host.os.length > 1 ? (
                        <div className="mt-2.5">
                          <div className="micro-label mb-1.5">OS matches</div>
                          <div className="flex flex-wrap gap-1">
                            {host.os.slice(0, 4).map((match) => (
                              <span
                                key={match.name}
                                className="rounded border border-cyan-400/15 bg-cyan-400/[0.04] px-1.5 py-0.5 font-mono text-[8.5px] text-cyan-300/70"
                              >
                                {match.name} · {match.accuracy}%
                              </span>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {host.mac_vendor ? (
                        <div className="mt-2 flex items-center gap-1.5 text-[9px] text-slate-500">
                          <Wifi className="h-2.5 w-2.5" /> {host.mac_address} · {host.mac_vendor}
                        </div>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </div>

          {scan && hosts.length ? (
            <div className="mt-3 flex items-center justify-between rounded-lg border border-ink-700/40 px-2.5 py-2 text-[9px] text-slate-600">
              <span className="font-mono">
                {stats.hosts} host{stats.hosts === 1 ? "" : "s"} · {stats.open} open port
                {stats.open === 1 ? "" : "s"}
              </span>
              <span className="flex items-center gap-1 font-mono">
                <Gauge className="h-2.5 w-2.5" />
                {formatDuration(elapsedSeconds ?? scan.summary?.stage2?.elapsed)}
              </span>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}

function PortTable({
  host,
  selection,
  onSelect,
}: {
  host: HostResult;
  selection: PortSelection | null;
  onSelect: (port: PortResult) => void;
}) {
  const ports = [...host.ports].sort((a, b) => {
    if (a.protocol !== b.protocol) return a.protocol === "tcp" ? -1 : 1;
    return a.port - b.port;
  });
  if (!ports.length) return null;
  return (
    <div className="overflow-hidden rounded-md border border-ink-700/60">
      <table className="w-full text-left">
        <thead>
          <tr className="border-b border-ink-700/60 bg-ink-800/60">
            {["Port", "State", "Service", "Version", "NSE"].map((heading) => (
              <th
                key={heading}
                className="px-2 py-1 font-mono text-[7.5px] font-medium uppercase tracking-[0.14em] text-slate-600"
              >
                {heading}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-ink-700/40">
          {ports.map((port) => {
            const family = serviceFamily(port);
            const selected =
              selection?.port === port.port && selection?.protocol === port.protocol;
            return (
              <tr
                key={`${port.protocol}-${port.port}`}
                onClick={() => onSelect(port)}
                className={cn(
                  "cursor-pointer transition",
                  selected ? "bg-forge-400/[0.06]" : "hover:bg-ink-800/60",
                )}
              >
                <td className="px-2 py-1 font-mono text-[9.5px] tabular-nums text-slate-300">
                  {port.port}
                  <span className="ml-1 text-[7.5px] uppercase text-slate-600">{port.protocol}</span>
                </td>
                <td className="px-2 py-1">
                  <span
                    className={cn(
                      "rounded px-1 py-px font-mono text-[7.5px] uppercase",
                      port.state === "open"
                        ? "bg-signal/10 text-signal"
                        : "bg-ink-800 text-slate-600",
                    )}
                  >
                    {port.state}
                  </span>
                </td>
                <td className="px-2 py-1">
                  <span className={cn("rounded border px-1 py-px font-mono text-[7.5px]", familyStyle(family.id))}>
                    {port.service.name || "unknown"}
                  </span>
                </td>
                <td className="max-w-[160px] truncate px-2 py-1 font-mono text-[8.5px] text-slate-500">
                  {[port.service.product, port.service.version].filter(Boolean).join(" ") || "—"}
                </td>
                <td className="px-2 py-1 font-mono text-[8.5px] text-slate-500">
                  {port.scripts.length ? (
                    <span className="flex items-center gap-1 text-forge-300/70">
                      <Terminal className="h-2.5 w-2.5" />
                      {port.scripts.length}
                    </span>
                  ) : (
                    <span className="text-slate-700">—</span>
                  )}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Metric({
  icon,
  label,
  value,
  tone,
}: {
  icon: ReactNode;
  label: string;
  value: number;
  tone: "slate" | "forge" | "cyan" | "green";
}) {
  const tones = {
    slate: "text-slate-300",
    forge: "text-forge-300",
    cyan: "text-cyan-300",
    green: "text-signal",
  };
  return (
    <div className="rounded-md border border-ink-700/60 bg-ink-800/40 px-2 py-1.5">
      <div className="flex items-center gap-1 font-mono text-[7.5px] uppercase tracking-[0.12em] text-slate-600">
        {icon}
        {label}
      </div>
      <div className={cn("mt-0.5 font-mono text-[13px] font-semibold tabular-nums", tones[tone])}>{value}</div>
    </div>
  );
}

function StageStep({
  label,
  detail,
  state,
  align = "left",
}: {
  label: string;
  detail: string;
  state: "idle" | "active" | "done";
  align?: "left" | "right";
}) {
  return (
    <div className={cn("flex shrink-0 items-center gap-1.5", align === "right" && "flex-row-reverse text-right")}>
      <span
        className={cn(
          "flex h-4 w-4 items-center justify-center rounded-full border",
          state === "done"
            ? "border-signal/30 bg-signal/10 text-signal"
            : state === "active"
              ? "border-forge-400/40 bg-forge-400/10 text-forge-300"
              : "border-ink-700 bg-ink-800 text-slate-600",
        )}
      >
        {state === "done" ? (
          <svg viewBox="0 0 10 10" className="h-2 w-2 fill-none stroke-current" strokeWidth="1.8">
            <path d="M1.5 5.2 4 7.6 8.6 2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        ) : (
          <span className={cn("h-1 w-1 rounded-full", state === "active" ? "animate-pulse bg-forge-300" : "bg-slate-700")} />
        )}
      </span>
      <div>
        <div
          className={cn(
            "font-mono text-[8px] uppercase tracking-wider",
            state === "active" ? "text-forge-200" : state === "done" ? "text-signal/80" : "text-slate-600",
          )}
        >
          {label}
        </div>
        <div className="font-mono text-[8px] text-slate-700">{detail}</div>
      </div>
    </div>
  );
}

function RadarHero() {
  return (
    <div className="relative flex h-28 w-28 items-center justify-center">
      <div className="absolute h-full w-full rounded-full border border-ink-700/60" />
      <div className="absolute h-[72%] w-[72%] rounded-full border border-ink-700/50" />
      <div className="absolute h-[44%] w-[44%] rounded-full border border-ink-700/40" />
      <div className="absolute inset-0 animate-radar">
        <div className="absolute left-1/2 top-1/2 h-px w-1/2 origin-left bg-gradient-to-r from-forge-400/60 to-transparent" />
        <div className="absolute left-1/2 top-1/2 h-1/2 w-px origin-top bg-gradient-to-b from-transparent via-forge-400/10 to-transparent" />
      </div>
      <div className="absolute left-1/2 top-1/2 h-2 w-2 -translate-x-1/2 -translate-y-1/2 rounded-full bg-forge-400 shadow-[0_0_18px_rgba(251,191,36,.6)]" />
      <div className="absolute left-[62%] top-[34%] h-1.5 w-1.5 rounded-full bg-signal shadow-[0_0_10px_rgba(74,222,128,.7)]" />
      <div className="absolute left-[34%] top-[64%] h-1 w-1 rounded-full bg-sky-400/80" />
      <div className="absolute bottom-0 left-1/2 -translate-x-1/2 translate-y-4 font-mono text-[7px] uppercase tracking-[0.3em] text-slate-700">
        standby
      </div>
    </div>
  );
}

function ScanningPulse() {
  return (
    <div className="relative flex h-20 w-20 items-center justify-center">
      <span className="absolute h-full w-full animate-ping rounded-full border border-forge-400/20" />
      <span className="absolute h-2/3 w-2/3 animate-pulse rounded-full border border-forge-400/30" />
      <Radar className="relative h-6 w-6 animate-pulse text-forge-300" />
    </div>
  );
}

function LoadingMatrix() {
  return (
    <div className="space-y-2 p-3">
      {[0, 1, 2].map((index) => (
        <div key={index} className="animate-pulse rounded-lg border border-ink-700/50 bg-ink-850/50 p-3">
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-lg bg-ink-700/60" />
            <div className="space-y-1.5">
              <div className="h-2 w-32 rounded bg-ink-700/60" />
              <div className="h-1.5 w-20 rounded bg-ink-700/40" />
            </div>
          </div>
          <div className="mt-2 flex gap-1">
            {[0, 1, 2, 3, 4].map((chip) => (
              <div key={chip} className="h-8 w-16 rounded-md bg-ink-700/40" />
            ))}
          </div>
        </div>
      ))}
      <div className="flex items-center justify-center gap-2 py-4 font-mono text-[9px] uppercase tracking-wider text-slate-600">
        <Spinner className="h-3 w-3" /> Hydrating scan
      </div>
    </div>
  );
}
