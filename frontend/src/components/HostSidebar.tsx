import { Boxes, Monitor, Network } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import type { ScanRecord } from "../types";
import { cn } from "../lib/utils";
import { Spinner } from "./ui/Primitives";

export type SidebarFilter =
  | { kind: "all" }
  | { kind: "host"; hostKey: string }
  | { kind: "service"; service: string };

interface HostSidebarProps {
  scan: ScanRecord | null;
  loading: boolean;
  filter: SidebarFilter;
  onFilterChange: (filter: SidebarFilter) => void;
}

interface ServiceRow {
  name: string;
  ports: number;
  hosts: number;
}

const MIN_WIDTH = 204;
const MAX_WIDTH = 400;

export function HostSidebar({ scan, loading, filter, onFilterChange }: HostSidebarProps) {
  const [tab, setTab] = useState<"hosts" | "services">("hosts");
  const [width, setWidth] = useState(248);
  const [dragging, setDragging] = useState(false);
  const dragStart = useRef({ x: 0, width: 248 });

  useEffect(() => {
    if (!dragging) return;
    const move = (event: PointerEvent) => {
      const next = dragStart.current.width + (event.clientX - dragStart.current.x);
      setWidth(Math.max(MIN_WIDTH, Math.min(MAX_WIDTH, next)));
    };
    const up = () => setDragging(false);
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    document.body.style.cursor = "col-resize";
    document.body.style.userSelect = "none";
    return () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      document.body.style.cursor = "";
      document.body.style.userSelect = "";
    };
  }, [dragging]);

  const hosts = scan?.hosts ?? [];

  const services = (() => {
    const map = new Map<string, { ports: number; hosts: Set<string> }>();
    for (const host of hosts) {
      for (const port of host.ports) {
        if (port.state !== "open") continue;
        const name = port.service.name || "unknown";
        const entry = map.get(name) ?? { ports: 0, hosts: new Set<string>() };
        entry.ports += 1;
        entry.hosts.add(host.host_key);
        map.set(name, entry);
      }
    }
    const rows: ServiceRow[] = [...map.entries()]
      .map(([name, entry]) => ({ name, ports: entry.ports, hosts: entry.hosts.size }))
      .sort((a, b) => b.ports - a.ports || a.name.localeCompare(b.name));
    return rows;
  })();

  return (
    <aside
      className="relative flex min-h-0 shrink-0 flex-col border-r border-ink-700 bg-ink-850"
      style={{ width }}
    >
      <div className="flex h-9 shrink-0 items-stretch border-b border-ink-700">
        <button
          type="button"
          onClick={() => setTab("hosts")}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 border-b-2 text-[11.5px] font-medium transition-colors",
            tab === "hosts"
              ? "border-forge-500 bg-ink-800 text-slate-200"
              : "border-transparent text-slate-500 hover:bg-ink-800/60 hover:text-slate-300",
          )}
        >
          <Monitor className="h-3.5 w-3.5" />
          Hosts
          <span className="font-mono text-[9.5px] text-slate-500">{hosts.length}</span>
        </button>
        <button
          type="button"
          onClick={() => setTab("services")}
          className={cn(
            "flex flex-1 items-center justify-center gap-1.5 border-b-2 text-[11.5px] font-medium transition-colors",
            tab === "services"
              ? "border-forge-500 bg-ink-800 text-slate-200"
              : "border-transparent text-slate-500 hover:bg-ink-800/60 hover:text-slate-300",
          )}
        >
          <Boxes className="h-3.5 w-3.5" />
          Services
          <span className="font-mono text-[9.5px] text-slate-500">{services.length}</span>
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {tab === "hosts" ? (
          <div className="py-1">
            <button
              type="button"
              onClick={() => onFilterChange({ kind: "all" })}
              className={cn(
                "flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] transition-colors",
                filter.kind === "all"
                  ? "bg-forge-500/10 text-forge-200"
                  : "text-slate-300 hover:bg-ink-800",
              )}
            >
              <Network className="h-3.5 w-3.5 shrink-0 text-slate-500" />
              <span className="font-medium">All Hosts</span>
              <span className="ml-auto font-mono text-[10px] text-slate-500">{hosts.length}</span>
            </button>

            {loading && !hosts.length ? (
              <div className="flex items-center gap-2 px-3 py-6 text-[11px] text-slate-500">
                <Spinner className="h-3.5 w-3.5" /> Loading hosts…
              </div>
            ) : null}

            {!loading && !hosts.length ? (
              <p className="px-3 py-6 text-[11px] leading-relaxed text-slate-500">
                No hosts yet. Run a scan to populate this list.
              </p>
            ) : null}

            {hosts.map((host) => {
              const active = filter.kind === "host" && filter.hostKey === host.host_key;
              const hostname = host.hostnames[0]?.name;
              const osName = host.os[0]?.name;
              const openPorts = host.ports.filter((port) => port.state === "open").length;
              const up = host.state === "up";
              return (
                <button
                  key={host.host_key}
                  type="button"
                  onClick={() => onFilterChange({ kind: "host", hostKey: host.host_key })}
                  className={cn(
                    "group w-full border-l-2 px-3 py-1.5 text-left transition-colors",
                    active
                      ? "border-forge-500 bg-forge-500/10"
                      : "border-transparent hover:bg-ink-800",
                  )}
                  title={`${host.ip_address ?? host.host_key}${hostname ? ` · ${hostname}` : ""}`}
                >
                  <div className="flex items-center gap-1.5">
                    <span
                      className={cn(
                        "h-1.5 w-1.5 shrink-0 rounded-full",
                        up ? "bg-signal" : "bg-slate-600",
                      )}
                    />
                    <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-slate-200">
                      {host.ip_address ?? host.host_key}
                    </span>
                    <span className="shrink-0 rounded bg-ink-750 px-1 font-mono text-[9px] text-slate-400">
                      {openPorts}
                    </span>
                  </div>
                  <div className="mt-0.5 flex items-baseline gap-1 pl-3">
                    <span className="min-w-0 flex-1 truncate text-[10.5px] text-slate-500">
                      {hostname ?? "no hostname"}
                    </span>
                  </div>
                  <div className="mt-0.5 truncate pl-3 text-[10px] text-slate-600">
                    {osName ?? "OS not detected"}
                    <span className="text-slate-700"> · </span>
                    <span className="font-mono">{openPorts} open</span>
                  </div>
                </button>
              );
            })}
          </div>
        ) : (
          <div className="py-1">
            {services.length ? (
              <button
                type="button"
                onClick={() => onFilterChange({ kind: "all" })}
                className={cn(
                  "flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] transition-colors",
                  filter.kind === "all"
                    ? "bg-forge-500/10 text-forge-200"
                    : "text-slate-300 hover:bg-ink-800",
                )}
              >
                <Boxes className="h-3.5 w-3.5 shrink-0 text-slate-500" />
                <span className="font-medium">All Services</span>
                <span className="ml-auto font-mono text-[10px] text-slate-500">{services.length}</span>
              </button>
            ) : null}

            {!services.length ? (
              <p className="px-3 py-6 text-[11px] leading-relaxed text-slate-500">
                No open services discovered yet.
              </p>
            ) : null}

            {services.map((service) => {
              const active = filter.kind === "service" && filter.service === service.name;
              return (
                <button
                  key={service.name}
                  type="button"
                  onClick={() => onFilterChange({ kind: "service", service: service.name })}
                  className={cn(
                    "flex w-full items-center gap-2 border-l-2 px-3 py-1.5 text-left transition-colors",
                    active
                      ? "border-forge-500 bg-forge-500/10"
                      : "border-transparent hover:bg-ink-800",
                  )}
                >
                  <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-slate-200">
                    {service.name}
                  </span>
                  <span className="shrink-0 font-mono text-[9.5px] text-slate-500">
                    {service.hosts}h
                  </span>
                  <span className="shrink-0 rounded bg-ink-750 px-1 font-mono text-[9px] text-slate-400">
                    {service.ports}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex h-6 shrink-0 items-center justify-between border-t border-ink-800 px-3 font-mono text-[9px] text-slate-600">
        <span>{scan ? `${scan.hosts_up} up` : "no scan"}</span>
        <span>{scan ? `${scan.open_ports} ports` : "idle"}</span>
      </div>

      <div
        role="separator"
        aria-orientation="vertical"
        onPointerDown={(event) => {
          dragStart.current = { x: event.clientX, width };
          setDragging(true);
        }}
        className={cn(
          "absolute -right-1 top-0 z-20 h-full w-2 cursor-col-resize",
          dragging ? "bg-forge-500/40" : "hover:bg-forge-500/25",
        )}
        title="Drag to resize the sidebar"
      />
    </aside>
  );
}
