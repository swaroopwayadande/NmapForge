import { Braces, ChevronRight, FileCode2 } from "lucide-react";
import { useMemo } from "react";
import type {
  HostResult,
  PortResult,
  ScanRecord,
  ScriptElement,
  ScriptResult,
} from "../../types";
import type { SidebarFilter } from "../HostSidebar";
import { cn } from "../../lib/utils";

interface NseTabProps {
  scan: ScanRecord | null;
  filter: SidebarFilter;
}

interface Finding {
  host: HostResult;
  port: PortResult | null;
  script: ScriptResult;
}

interface HostGroup {
  host: HostResult;
  groups: { label: string; service: string; findings: Finding[] }[];
  count: number;
}

export function NseTab({ scan, filter }: NseTabProps) {
  const groups = useMemo<HostGroup[]>(() => {
    const result: HostGroup[] = [];
    for (const host of scan?.hosts ?? []) {
      if (filter.kind === "host" && host.host_key !== filter.hostKey) continue;
      const findings: Finding[] = [];
      for (const script of host.scripts) {
        if (filter.kind === "service") continue;
        findings.push({ host, port: null, script });
      }
      for (const port of host.ports) {
        if (filter.kind === "service" && (port.service.name || "unknown") !== filter.service) continue;
        for (const script of port.scripts) {
          findings.push({ host, port, script });
        }
      }
      if (!findings.length) continue;

      const buckets = new Map<string, { label: string; service: string; findings: Finding[] }>();
      for (const finding of findings) {
        const key = finding.port ? `${finding.port.protocol}-${finding.port.port}` : "host";
        const label = finding.port ? `${finding.port.port}/${finding.port.protocol}` : "Host scripts";
        const service = finding.port?.service.name ?? "";
        const bucket = buckets.get(key) ?? { label, service, findings: [] };
        bucket.findings.push(finding);
        buckets.set(key, bucket);
      }

      const ordered = [...buckets.values()].sort((a, b) => {
        if (a.label === "Host scripts") return -1;
        if (b.label === "Host scripts") return 1;
        return a.findings[0].port!.port - b.findings[0].port!.port;
      });
      for (const bucket of ordered) {
        bucket.findings.sort((a, b) => a.script.id.localeCompare(b.script.id));
      }

      result.push({
        host,
        groups: ordered,
        count: findings.length,
      });
    }
    return result.sort((a, b) =>
      (a.host.ip_address ?? a.host.host_key).localeCompare(
        b.host.ip_address ?? b.host.host_key,
        undefined,
        { numeric: true },
      ),
    );
  }, [scan, filter]);

  const total = groups.reduce((sum, group) => sum + group.count, 0);

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ink-700 bg-ink-850 px-3 py-1.5">
        <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-slate-300">
          <Braces className="h-3.5 w-3.5 text-slate-500" />
          NSE Scripts
        </div>
        <span className="font-mono text-[10px] text-slate-500">
          {total} result{total === 1 ? "" : "s"} · {groups.length} host{groups.length === 1 ? "" : "s"}
        </span>
        {filter.kind === "service" ? (
          <span className="rounded border border-forge-500/30 bg-forge-500/10 px-1.5 py-0.5 font-mono text-[9.5px] text-forge-300">
            service: {filter.service}
          </span>
        ) : null}
        <span className="ml-auto font-mono text-[9.5px] text-slate-600">grouped by host / port / script</span>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {groups.length ? (
          groups.map((group) => (
            <section key={group.host.host_key} className="border-b border-ink-800">
              <div className="sticky top-0 z-10 flex items-center gap-2 border-b border-ink-800 bg-ink-800/95 px-3 py-1.5 backdrop-blur">
                <span className="font-mono text-[11.5px] font-medium text-slate-200">
                  {group.host.ip_address ?? group.host.host_key}
                </span>
                {group.host.hostnames[0] ? (
                  <span className="truncate text-[10.5px] text-slate-500">{group.host.hostnames[0].name}</span>
                ) : null}
                <span className="ml-auto font-mono text-[9.5px] text-slate-500">{group.count} scripts</span>
              </div>

              <div className="px-3 py-1.5">
                {group.groups.map((bucket) => (
                  <div key={bucket.label} className="mb-1.5 last:mb-0">
                    <div className="flex items-center gap-2 py-1">
                      <span className="font-mono text-[10px] uppercase tracking-wide text-slate-500">
                        {bucket.label}
                      </span>
                      {bucket.service ? (
                        <span className="font-mono text-[9.5px] text-slate-600">{bucket.service}</span>
                      ) : null}
                      <span className="h-px flex-1 bg-ink-800" />
                    </div>
                    <div className="overflow-hidden rounded border border-ink-700 bg-ink-900/50">
                      {bucket.findings.map((finding) => (
                        <ScriptAccordion
                          key={`${finding.port?.id ?? "host"}-${finding.script.id}`}
                          script={finding.script}
                          port={finding.port}
                        />
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </section>
          ))
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
            <Braces className="h-6 w-6 text-slate-700" />
            <p className="text-[12px] text-slate-500">
              {scan
                ? "No NSE results yet. Enable scripts in Options / NSE and run the scan."
                : "Run a scan with NSE scripts to populate parsed results."}
            </p>
          </div>
        )}
      </div>
    </div>
  );
}

function ScriptAccordion({ script, port }: { script: ScriptResult; port: PortResult | null }) {
  return (
    <details className="group border-b border-ink-800 last:border-b-0">
      <summary className="flex cursor-pointer list-none items-center gap-2 px-2.5 py-1.5 text-[11.5px] hover:bg-ink-800/60">
        <ChevronRight className="h-3 w-3 shrink-0 text-slate-500 transition-transform group-open:rotate-90" />
        <span className="font-mono text-slate-200">{script.id}</span>
        {script.stage ? (
          <span className="rounded bg-ink-750 px-1 font-mono text-[9px] text-slate-500">
            stage {script.stage}
          </span>
        ) : null}
        {port ? (
          <span className="font-mono text-[9.5px] text-slate-500">
            {port.port}/{port.protocol} · {port.state}
          </span>
        ) : (
          <span className="font-mono text-[9.5px] text-slate-500">host</span>
        )}
        <span className="ml-auto hidden truncate pl-3 text-[10px] text-slate-600 sm:block">
          {script.output.replace(/\s+/g, " ").slice(0, 120) || "no output"}
        </span>
      </summary>
      <div className="border-t border-ink-800 bg-[#15181c] px-3 py-2">
        {script.elements.length ? (
          <ElementTree elements={script.elements} />
        ) : script.output ? (
          <pre className="whitespace-pre-wrap break-words font-mono text-[10.5px] leading-relaxed text-slate-300">
            {script.output}
          </pre>
        ) : (
          <p className="flex items-center gap-1.5 font-mono text-[10.5px] text-slate-600">
            <FileCode2 className="h-3 w-3" /> Script returned no structured output.
          </p>
        )}
      </div>
    </details>
  );
}

function ElementTree({ elements, depth = 0 }: { elements: ScriptElement[]; depth?: number }) {
  return (
    <div className={cn("space-y-1", depth > 0 && "border-l border-ink-700/70 pl-2.5")}>
      {elements.map((element, index) => {
        if (element.type === "table") {
          return (
            <div key={`${element.key ?? "table"}-${index}`} className="py-0.5">
              {element.key ? (
                <div className="mb-0.5 font-mono text-[10px] font-medium uppercase tracking-wide text-slate-500">
                  {element.key}
                </div>
              ) : null}
              <ElementTree elements={element.children ?? []} depth={depth + 1} />
            </div>
          );
        }
        return (
          <div
            key={`${element.key ?? "elem"}-${index}`}
            className="grid grid-cols-[minmax(70px,150px)_minmax(0,1fr)] items-baseline gap-2"
          >
            <span className="truncate font-mono text-[10px] text-slate-500" title={element.key}>
              {element.key || "value"}
            </span>
            <span className="whitespace-pre-wrap break-words font-mono text-[10.5px] leading-relaxed text-slate-300">
              {element.value || "—"}
            </span>
          </div>
        );
      })}
    </div>
  );
}
