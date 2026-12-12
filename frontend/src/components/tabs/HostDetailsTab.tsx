import { ChevronRight, Crosshair, Monitor, Route, Server } from "lucide-react";
import type { ReactNode } from "react";
import type { HostResult, ScanRecord, TerminalLine } from "../../types";
import type { SidebarFilter } from "../HostSidebar";
import { cn, formatDuration } from "../../lib/utils";

interface HostDetailsTabProps {
  scan: ScanRecord | null;
  filter: SidebarFilter;
  terminal: TerminalLine[];
  onSelectHost: (hostKey: string) => void;
}

export function HostDetailsTab({ scan, filter, terminal, onSelectHost }: HostDetailsTabProps) {
  const hosts = scan?.hosts ?? [];
  const host =
    filter.kind === "host" ? hosts.find((item) => item.host_key === filter.hostKey) ?? null : null;

  if (!host) {
    return (
      <div className="flex min-h-0 flex-1 flex-col">
        <div className="flex shrink-0 items-center gap-1.5 border-b border-ink-700 bg-ink-850 px-3 py-1.5 text-[11.5px] font-medium text-slate-300">
          <Monitor className="h-3.5 w-3.5 text-slate-500" />
          Host Details
        </div>
        <div className="flex min-h-0 flex-1 flex-col items-center justify-center gap-3 px-6 text-center">
          <Monitor className="h-6 w-6 text-slate-700" />
          <p className="text-[12px] text-slate-500">
            {hosts.length ? "Select a host in the sidebar to inspect its details." : "Run a scan to inspect host details."}
          </p>
          {hosts.length ? (
            <div className="w-full max-w-sm overflow-hidden rounded border border-ink-700">
              {hosts.slice(0, 8).map((item) => (
                <button
                  key={item.host_key}
                  type="button"
                  onClick={() => onSelectHost(item.host_key)}
                  className="flex w-full items-center gap-2 border-b border-ink-800 px-3 py-1.5 text-left text-[11.5px] last:border-b-0 hover:bg-ink-800"
                >
                  <span
                    className={cn(
                      "h-1.5 w-1.5 rounded-full",
                      item.state === "up" ? "bg-signal" : "bg-slate-600",
                    )}
                  />
                  <span className="font-mono text-slate-200">{item.ip_address ?? item.host_key}</span>
                  <span className="truncate text-[10.5px] text-slate-500">
                    {item.hostnames[0]?.name ?? ""}
                  </span>
                  <ChevronRight className="ml-auto h-3 w-3 text-slate-600" />
                </button>
              ))}
            </div>
          ) : null}
        </div>
      </div>
    );
  }

  const openPorts = host.ports.filter((port) => port.state === "open");
  const traceLines = extractTrace(terminal, host);
  const hostname = host.hostnames.map((item) => item.name).join(", ");

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ink-700 bg-ink-850 px-3 py-1.5">
        <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-slate-300">
          <Monitor className="h-3.5 w-3.5 text-slate-500" />
          Host Details
        </div>
        <span className="font-mono text-[11px] text-slate-200">{host.ip_address ?? host.host_key}</span>
        {hostname ? <span className="truncate text-[10.5px] text-slate-500">{hostname}</span> : null}
        <span
          className={cn(
            "ml-auto inline-flex items-center gap-1 rounded border px-1.5 py-0.5 font-mono text-[9.5px] uppercase tracking-wide",
            host.state === "up"
              ? "border-signal/30 bg-signal/10 text-signal"
              : "border-ink-700 bg-ink-800 text-slate-500",
          )}
        >
          <span className={cn("h-1.5 w-1.5 rounded-full", host.state === "up" ? "bg-signal" : "bg-slate-600")} />
          {host.state}
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        <div className="mx-auto max-w-5xl space-y-4 px-4 py-3">
          <section className="rounded border border-ink-700 bg-ink-900/40">
            <SectionHeader icon={<Server className="h-3.5 w-3.5" />} title="Identity" />
            <dl className="grid grid-cols-1 gap-x-8 gap-y-0 px-3 py-1 sm:grid-cols-2">
              <Row label="State" value={host.state} />
              <Row label="IPv4" value={host.ip_address ?? "—"} mono />
              <Row label="IPv6" value={host.ipv6_address ?? "—"} mono />
              <Row label="MAC" value={host.mac_address ?? "—"} mono />
              <Row label="Vendor" value={host.mac_vendor ?? "—"} />
              <Row label="Hostnames" value={hostname || "—"} />
              <Row label="Open ports" value={String(openPorts.length)} />
              <Row label="Latency" value={host.latency != null ? `${host.latency.toFixed(3)} s` : "—"} mono />
            </dl>
          </section>

          <section className="rounded border border-ink-700 bg-ink-900/40">
            <SectionHeader icon={<Crosshair className="h-3.5 w-3.5" />} title="Operating system" />
            <div className="px-3 py-2">
              {host.os.length ? (
                <div className="space-y-2">
                  {host.os.map((match, index) => (
                    <div key={`${match.name}-${index}`} className="flex items-center gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-[11.5px] text-slate-200">{match.name}</div>
                        {match.classes[0] ? (
                          <div className="truncate font-mono text-[9.5px] text-slate-500">
                            {[match.classes[0].type, match.classes[0].vendor, match.classes[0].osfamily]
                              .filter(Boolean)
                              .join(" · ")}
                          </div>
                        ) : null}
                      </div>
                      <div className="flex w-32 shrink-0 items-center gap-2">
                        <div className="h-1 flex-1 overflow-hidden rounded-full bg-ink-750">
                          <div
                            className="h-full rounded-full bg-forge-500/80"
                            style={{ width: `${Math.max(0, Math.min(100, match.accuracy))}%` }}
                          />
                        </div>
                        <span className="w-9 text-right font-mono text-[9.5px] text-slate-500">
                          {match.accuracy}%
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-[11px] text-slate-500">
                  No OS match. Enable OS detection in Options / NSE → Scan Flags and run as root.
                </p>
              )}
            </div>
          </section>

          <section className="rounded border border-ink-700 bg-ink-900/40">
            <SectionHeader icon={<Route className="h-3.5 w-3.5" />} title="Uptime & traceroute" />
            <dl className="grid grid-cols-1 gap-x-8 px-3 py-1 sm:grid-cols-2">
              <Row label="Uptime" value={uptimeLabel(host)} />
              <Row label="Last boot" value={host.uptime.lastboot ?? "—"} mono />
            </dl>
            <div className="border-t border-ink-800 px-3 py-2">
              {traceLines.length ? (
                <pre className="whitespace-pre-wrap font-mono text-[10.5px] leading-relaxed text-slate-300">
                  {traceLines.join("\n")}
                </pre>
              ) : (
                <p className="text-[11px] text-slate-500">
                  No traceroute captured. Enable <span className="font-mono text-slate-400">--traceroute</span> in
                  Options / NSE → Timing &amp; Evasion and rerun.
                </p>
              )}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}

function SectionHeader({ icon, title }: { icon: ReactNode; title: string }) {
  return (
    <div className="flex items-center gap-1.5 border-b border-ink-800 px-3 py-1.5 text-[10.5px] font-semibold uppercase tracking-wider text-slate-500">
      {icon}
      {title}
    </div>
  );
}

function Row({ label, value, mono = false }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="flex items-baseline gap-2 border-b border-ink-800/60 py-1 last:border-b-0 sm:border-b-0">
      <dt className="w-24 shrink-0 text-[10.5px] uppercase tracking-wide text-slate-500">{label}</dt>
      <dd className={cn("min-w-0 flex-1 break-words text-[11.5px] text-slate-300", mono && "font-mono")}>
        {value}
      </dd>
    </div>
  );
}

function uptimeLabel(host: HostResult): string {
  if (host.uptime.seconds != null) return formatDuration(host.uptime.seconds);
  if (host.uptime.lastboot) return host.uptime.lastboot;
  return "—";
}

function extractTrace(terminal: TerminalLine[], host: HostResult): string[] {
  const ip = host.ip_address ?? "";
  const hostnames = host.hostnames.map((item) => item.name);
  const lines: string[] = [];
  let currentReport = "";
  let collecting = false;

  for (const line of terminal) {
    const text = line.text;
    const report = text.match(/^Nmap scan report for (.+)$/i);
    if (report) {
      currentReport = report[1];
      collecting = false;
      continue;
    }
    const belongs =
      currentReport.length > 0 &&
      ((ip && currentReport.includes(ip)) || hostnames.some((name) => name && currentReport.includes(name)));
    if (!belongs) continue;

    if (/^TRACEROUTE\b/i.test(text)) {
      collecting = true;
      lines.push(text);
      continue;
    }
    if (!collecting) continue;
    if (/^HOP\b/i.test(text) || /^\d+\s/.test(text)) {
      lines.push(text);
      continue;
    }
    if (!text.trim()) continue;
    collecting = false;
  }

  return lines;
}
