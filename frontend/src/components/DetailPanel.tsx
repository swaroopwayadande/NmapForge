import {
  AlertTriangle,
  ChevronDown,
  ChevronRight,
  CircleDot,
  Clock3,
  Code2,
  Copy,
  Download,
  FileCode2,
  FileText,
  Filter,
  Fingerprint,
  Layers,
  ListTree,
  Loader2,
  Network,
  RefreshCw,
  Search,
  Server,
  ShieldAlert,
  Terminal,
  Trash2,
  WrapText,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { api, ApiError } from "../api";
import type {
  HostResult,
  PortResult,
  RawResult,
  ScanRecord,
  ScriptElement,
  ScriptResult,
  TerminalLine,
} from "../types";
import { categoryLabel, cn, downloadUrl, formatDuration, isActiveStatus } from "../lib/utils";
import { familyStyle, serviceFamily } from "../lib/service";
import type { PortSelection } from "./HostMatrix";
import { EmptyState, Spinner } from "./ui/Primitives";

type RightTab = "nse" | "services" | "trace" | "raw";

interface DetailPanelProps {
  scan: ScanRecord | null;
  selection: PortSelection | null;
  onClearSelection: () => void;
  onSelect: (selection: PortSelection) => void;
  terminal: TerminalLine[];
  socketState: string;
  stageLabel: string | null;
  onRefresh: () => void;
  refreshing: boolean;
  onClearTerminal: () => void;
  onToast: (title: string, message?: string, kind?: "success" | "error" | "info") => void;
}

interface Finding {
  host: HostResult;
  port: PortResult | null;
  script: ScriptResult;
}

export function DetailPanel({
  scan,
  selection,
  onClearSelection,
  onSelect,
  terminal,
  socketState,
  stageLabel,
  onRefresh,
  refreshing,
  onClearTerminal,
  onToast,
}: DetailPanelProps) {
  const [tab, setTab] = useState<RightTab>("nse");

  const findings = useMemo(() => aggregateFindings(scan, selection), [scan, selection]);
  const openPorts = useMemo(
    () =>
      (scan?.hosts ?? []).flatMap((host) =>
        host.ports.filter((port) => port.state === "open").map((port) => ({ host, port })),
      ),
    [scan],
  );

  const selectionLabel = useMemo(() => {
    if (!selection || !scan) return null;
    const host = scan.hosts?.find((item) => item.host_key === selection.hostKey);
    if (!host) return selection.hostKey;
    if (selection.port) {
      return `${host.ip_address || host.host_key}:${selection.port}/${selection.protocol}`;
    }
    return host.ip_address || host.host_key;
  }, [scan, selection]);

  return (
    <div className="flex h-full min-h-0 flex-col border-l border-ink-700/70 bg-ink-850/50">
      <div className="flex shrink-0 items-center gap-1 border-b border-ink-700/70 px-2 pt-2">
        <TabButton
          active={tab === "nse"}
          onClick={() => setTab("nse")}
          icon={<Terminal className="h-3 w-3" />}
          label="NSE output"
          count={findings.length}
        />
        <TabButton
          active={tab === "services"}
          onClick={() => setTab("services")}
          icon={<Fingerprint className="h-3 w-3" />}
          label="Services"
          count={openPorts.length}
        />
        <TabButton
          active={tab === "trace"}
          onClick={() => setTab("trace")}
          icon={<ListTree className="h-3 w-3" />}
          label="Trace"
          live={isActiveStatus(scan?.status) && socketState === "open"}
        />
        <TabButton
          active={tab === "raw"}
          onClick={() => setTab("raw")}
          icon={<FileCode2 className="h-3 w-3" />}
          label="Raw"
        />
        <div className="ml-auto flex items-center gap-0.5 pb-2">
          <button
            type="button"
            onClick={onRefresh}
            disabled={!scan || refreshing}
            className="btn-icon h-7 w-7"
            title="Refresh results from SQLite"
          >
            <RefreshCw className={cn("h-3 w-3", refreshing && "animate-spin")} />
          </button>
          {scan ? <ExportMenu scan={scan} onToast={onToast} /> : null}
        </div>
      </div>

      {selection && tab !== "trace" ? (
        <div className="flex shrink-0 items-center gap-2 border-b border-ink-700/50 bg-forge-400/[0.03] px-3 py-1.5">
          <CircleDot className="h-2.5 w-2.5 text-forge-400" />
          <span className="truncate font-mono text-[9.5px] text-forge-200/80">{selectionLabel}</span>
          <span className="font-mono text-[8px] uppercase tracking-wider text-slate-600">
            {selection.port ? "port focus" : "host focus"}
          </span>
          <button
            type="button"
            onClick={onClearSelection}
            className="ml-auto flex items-center gap-1 rounded px-1 py-0.5 font-mono text-[8.5px] uppercase tracking-wider text-slate-500 hover:bg-ink-800 hover:text-slate-300"
          >
            <X className="h-2.5 w-2.5" /> all findings
          </button>
        </div>
      ) : null}

      <div className="min-h-0 flex-1">
        {tab === "nse" ? (
          <NseOutput
            scan={scan}
            findings={findings}
            selection={selection}
            onSelect={onSelect}
            stageLabel={stageLabel}
            onToast={onToast}
          />
        ) : null}
        {tab === "services" ? (
          <ServicesTable
            scan={scan}
            selection={selection}
            onSelect={(selectionValue) => {
              onSelect(selectionValue);
              setTab("nse");
            }}
          />
        ) : null}
        {tab === "trace" ? (
          <TraceView terminal={terminal} socketState={socketState} onClear={onClearTerminal} />
        ) : null}
        {tab === "raw" ? <RawView scan={scan} onToast={onToast} /> : null}
      </div>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  icon,
  label,
  count,
  live,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
  count?: number;
  live?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "relative flex items-center gap-1.5 rounded-t-md border-b-2 px-2.5 py-2 text-[10px] font-medium transition",
        active
          ? "border-forge-400 bg-ink-850 text-slate-200"
          : "border-transparent text-slate-500 hover:bg-ink-800/50 hover:text-slate-300",
      )}
    >
      {icon}
      <span className="hidden lg:inline">{label}</span>
      {count != null && count > 0 ? (
        <span
          className={cn(
            "rounded px-1 font-mono text-[8px]",
            active ? "bg-forge-400/10 text-forge-300" : "bg-ink-800 text-slate-600",
          )}
        >
          {count}
        </span>
      ) : null}
      {live ? (
        <span className="absolute right-1 top-1 h-1 w-1 animate-pulse rounded-full bg-signal shadow-[0_0_5px_rgba(74,222,128,.8)]" />
      ) : null}
    </button>
  );
}

function aggregateFindings(scan: ScanRecord | null, selection: PortSelection | null): Finding[] {
  if (!scan?.hosts) return [];
  const output: Finding[] = [];
  for (const host of scan.hosts) {
    if (selection && host.host_key !== selection.hostKey) continue;
    if (selection?.port) {
      const port = host.ports.find(
        (item) => item.port === selection.port && item.protocol === selection.protocol,
      );
      if (port) {
        for (const script of port.scripts) output.push({ host, port, script });
      }
      continue;
    }
    for (const script of host.scripts) output.push({ host, port: null, script });
    for (const port of host.ports) {
      for (const script of port.scripts) output.push({ host, port, script });
    }
  }
  return output;
}

function NseOutput({
  scan,
  findings,
  selection,
  onSelect,
  stageLabel,
  onToast,
}: {
  scan: ScanRecord | null;
  findings: Finding[];
  selection: PortSelection | null;
  onSelect: (selection: PortSelection) => void;
  stageLabel: string | null;
  onToast: (title: string, message?: string, kind?: "success" | "error" | "info") => void;
}) {
  const [query, setQuery] = useState("");
  const [stageFilter, setStageFilter] = useState<number | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [structured, setStructured] = useState<Set<string>>(new Set());

  const filtered = findings.filter((finding) => {
    if (stageFilter != null && finding.script.stage !== stageFilter) return false;
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    return (
      finding.script.id.toLowerCase().includes(needle) ||
      finding.script.output.toLowerCase().includes(needle) ||
      finding.host.host_key.toLowerCase().includes(needle) ||
      (finding.port ? String(finding.port.port).includes(needle) : false)
    );
  });

  if (!scan) {
    return (
      <EmptyState
        icon={<Terminal className="h-4 w-4" />}
        title="NSE output will land here"
        description="Run a scan with NSE scripts or switch to Two-stage mode so default scripts and conditional rules execute."
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-ink-700/50 px-3 py-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-600" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Filter script output…"
            className="field h-7 pl-7 text-[10.5px]"
          />
        </div>
        <div className="flex shrink-0 items-center gap-0.5 rounded-md border border-ink-700 bg-ink-900 p-0.5">
          {[
            { value: null, label: "All" },
            { value: 1, label: "S1" },
            { value: 2, label: "S2" },
          ].map((option) => (
            <button
              key={option.label}
              type="button"
              onClick={() => setStageFilter(option.value)}
              className={cn(
                "rounded px-1.5 py-1 font-mono text-[8.5px] uppercase tracking-wider transition",
                stageFilter === option.value
                  ? "bg-ink-700 text-forge-200"
                  : "text-slate-600 hover:text-slate-300",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto">
        {findings.length === 0 ? (
          isActiveStatus(scan.status) ? (
            <div className="flex flex-col items-center justify-center gap-3 px-6 py-14 text-center">
              <div className="relative flex h-12 w-12 items-center justify-center">
                <span className="absolute inset-0 animate-ping rounded-full border border-forge-400/20" />
                <Loader2 className="h-5 w-5 animate-spin text-forge-300/70" />
              </div>
              <p className="text-[11px] font-medium text-slate-300">Collecting script output…</p>
              <p className="max-w-[240px] text-[9.5px] leading-relaxed text-slate-600">
                {stageLabel ?? "Nmap is probing services"}. Findings are parsed from the live XML as soon as
                the run completes.
              </p>
            </div>
          ) : (
            <EmptyState
              icon={<ShieldAlert className="h-4 w-4" />}
              title="No NSE output recorded"
              description={
                scan.mode === "single"
                  ? "Add scripts from the NSE tab or enable default scripts to collect structured findings."
                  : "The deep stage ran but Nmap returned no script output. Some services expose nothing to the selected scripts."
              }
            />
          )
        ) : filtered.length === 0 ? (
          <EmptyState
            compact
            icon={<Search className="h-4 w-4" />}
            title="No findings match this filter"
            description="Clear the search or choose another stage."
          />
        ) : (
          <div className="space-y-2 p-2.5">
            {filtered.map((finding, index) => {
              const key = `${finding.host.host_key}-${finding.port?.protocol ?? "host"}-${finding.port?.port ?? 0}-${finding.script.id}-${index}`;
              const isOpen = expanded.has(key);
              const isStructured = structured.has(key);
              const family = finding.port ? serviceFamily(finding.port) : null;
              return (
                <article
                  key={key}
                  className="overflow-hidden rounded-lg border border-ink-700/60 bg-ink-900/40 transition hover:border-ink-700"
                >
                  <button
                    type="button"
                    onClick={() => {
                      setExpanded((previous) => {
                        const next = new Set(previous);
                        if (next.has(key)) next.delete(key);
                        else next.add(key);
                        return next;
                      });
                    }}
                    className="flex w-full items-start gap-2 px-2.5 py-2 text-left"
                  >
                    <Terminal className="mt-0.5 h-3 w-3 shrink-0 text-forge-400/70" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="font-mono text-[10.5px] font-semibold text-slate-200">
                          {finding.script.id.replace("custom:", "")}
                        </span>
                        {finding.script.stage === 2 ? (
                          <span className="rounded bg-forge-400/10 px-1 font-mono text-[7.5px] uppercase tracking-wider text-forge-300/90">
                            stage 2
                          </span>
                        ) : null}
                        {finding.port && family ? (
                          <span className={cn("rounded border px-1 font-mono text-[7.5px]", familyStyle(family.id))}>
                            {finding.port.port}/{finding.port.protocol}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex items-center gap-1.5 font-mono text-[8.5px] text-slate-600">
                        <span className="truncate">{finding.host.ip_address || finding.host.host_key}</span>
                        {finding.port?.service.name ? (
                          <>
                            <span className="text-slate-800">·</span>
                            <span className="truncate">{finding.port.service.name}</span>
                          </>
                        ) : (
                          <>
                            <span className="text-slate-800">·</span>
                            <span>host script</span>
                          </>
                        )}
                      </div>
                    </div>
                    <ChevronDown
                      className={cn(
                        "mt-0.5 h-3 w-3 shrink-0 text-slate-600 transition-transform",
                        isOpen && "rotate-180",
                      )}
                    />
                  </button>

                  {isOpen ? (
                    <div className="border-t border-ink-700/50 animate-fade-up">
                      <div className="flex items-center justify-between border-b border-ink-700/40 px-2.5 py-1">
                        <button
                          type="button"
                          onClick={() =>
                            setStructured((previous) => {
                              const next = new Set(previous);
                              if (next.has(key)) next.delete(key);
                              else next.add(key);
                              return next;
                            })
                          }
                          disabled={!finding.script.elements?.length}
                          className={cn(
                            "flex items-center gap-1 font-mono text-[8px] uppercase tracking-wider transition",
                            isStructured ? "text-forge-300" : "text-slate-600 hover:text-slate-300",
                            !finding.script.elements?.length && "cursor-not-allowed opacity-40",
                          )}
                        >
                          <Layers className="h-2.5 w-2.5" />
                          {isStructured ? "text output" : "structured view"}
                          {finding.script.elements?.length ? (
                            <span className="text-slate-700">({finding.script.elements.length})</span>
                          ) : null}
                        </button>
                        <div className="flex items-center gap-0.5">
                          {finding.port ? (
                            <button
                              type="button"
                              onClick={() =>
                                onSelect({
                                  hostKey: finding.host.host_key,
                                  protocol: finding.port?.protocol,
                                  port: finding.port?.port,
                                })
                              }
                              className="rounded px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wider text-slate-600 hover:bg-ink-800 hover:text-forge-300"
                            >
                              focus port
                            </button>
                          ) : null}
                          <button
                            type="button"
                            onClick={async () => {
                              try {
                                await navigator.clipboard.writeText(finding.script.output);
                                onToast("Output copied", `${finding.script.id} copied to clipboard.`, "success");
                              } catch {
                                onToast("Copy failed", "Clipboard access was blocked.", "error");
                              }
                            }}
                            className="btn-icon h-5 w-5"
                            title="Copy raw output"
                          >
                            <Copy className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      </div>
                      <div className="p-2.5">
                        {isStructured && finding.script.elements?.length ? (
                          <ElementTree elements={finding.script.elements} depth={0} />
                        ) : (
                          <pre className="script-output max-h-[300px] overflow-auto whitespace-pre-wrap break-words rounded border border-ink-700/50 bg-[#070b11] p-2.5 font-mono text-[10px] leading-relaxed text-slate-400">
                            {finding.script.output || "(no output)"}
                          </pre>
                        )}
                      </div>
                    </div>
                  ) : null}
                </article>
              );
            })}
          </div>
        )}
      </div>
      {findings.length ? (
        <div className="flex shrink-0 items-center justify-between border-t border-ink-700/50 px-3 py-1.5 font-mono text-[8.5px] text-slate-600">
          <span>
            {filtered.length} / {findings.length} findings
          </span>
          <span className="flex items-center gap-1">
            <CircleDot className="h-2 w-2 text-signal/60" />
            parsed XML
          </span>
        </div>
      ) : null}
    </div>
  );
}

function ElementTree({ elements, depth }: { elements: ScriptElement[]; depth: number }) {
  return (
    <div className={cn("space-y-1.5", depth > 0 && "mt-1")}>
      {elements.map((element, index) => {
        if (element.type === "table") {
          return (
            <div
              key={`${element.key ?? "table"}-${index}`}
              className="rounded-md border border-ink-700/50 bg-ink-900/50 p-2"
            >
              {element.key ? (
                <div className="mb-1 font-mono text-[9px] font-semibold text-forge-300/70">{element.key}</div>
              ) : null}
              {element.children?.length ? (
                <ElementTree elements={element.children} depth={depth + 1} />
              ) : (
                <span className="font-mono text-[9px] text-slate-700">empty table</span>
              )}
            </div>
          );
        }
        return (
          <div
            key={`${element.key ?? "elem"}-${index}`}
            className="flex items-start gap-2 rounded border border-ink-700/40 bg-ink-900/30 px-2 py-1"
          >
            <span className="w-1/3 shrink-0 break-all font-mono text-[9px] text-slate-500">
              {element.key || "value"}
            </span>
            <span className="min-w-0 flex-1 break-words font-mono text-[9.5px] text-slate-300">
              {element.value ?? ""}
            </span>
          </div>
        );
      })}
    </div>
  );
}

function ServicesTable({
  scan,
  selection,
  onSelect,
}: {
  scan: ScanRecord | null;
  selection: PortSelection | null;
  onSelect: (selection: PortSelection) => void;
}) {
  const [query, setQuery] = useState("");
  const [family, setFamily] = useState<string>("All");

  const rows = useMemo(() => {
    if (!scan?.hosts) return [];
    return scan.hosts
      .flatMap((host) => host.ports.filter((port) => port.state === "open").map((port) => ({ host, port })))
      .map((row) => ({ ...row, family: serviceFamily(row.port) }))
      .sort((a, b) => b.port.port - a.port.port);
  }, [scan]);

  const families = useMemo(() => {
    const counts = new Map<string, number>();
    for (const row of rows) counts.set(row.family.label, (counts.get(row.family.label) ?? 0) + 1);
    return Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
  }, [rows]);

  const filtered = rows.filter((row) => {
    if (family !== "All" && row.family.label !== family) return false;
    const needle = query.trim().toLowerCase();
    if (!needle) return true;
    return (
      String(row.port.port).includes(needle) ||
      row.host.host_key.toLowerCase().includes(needle) ||
      (row.host.ip_address ?? "").toLowerCase().includes(needle) ||
      row.port.service.name.toLowerCase().includes(needle) ||
      row.port.service.product.toLowerCase().includes(needle) ||
      row.port.service.version.toLowerCase().includes(needle) ||
      row.port.service.cpes.some((cpe) => cpe.toLowerCase().includes(needle))
    );
  });

  if (!scan) {
    return (
      <EmptyState
        icon={<Fingerprint className="h-4 w-4" />}
        title="Service intelligence"
        description="Run a scan to build a consolidated service and CPE matrix across every host."
      />
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 items-center gap-2 border-b border-ink-700/50 px-3 py-2">
        <div className="relative min-w-0 flex-1">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-600" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search services, products, CPEs…"
            className="field h-7 pl-7 text-[10.5px]"
          />
        </div>
        <span className="pill shrink-0">{filtered.length} open</span>
      </div>

      <div className="flex shrink-0 gap-1 overflow-x-auto border-b border-ink-700/40 px-3 py-1.5 no-scrollbar">
        {["All", ...families.map(([label]) => label)].map((label) => (
          <button
            key={label}
            type="button"
            onClick={() => setFamily(label)}
            className={cn(
              "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[8px] uppercase tracking-wider transition",
              family === label
                ? "border-forge-400/40 bg-forge-400/10 text-forge-200"
                : "border-ink-700 text-slate-500 hover:text-slate-300",
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="min-h-0 flex-1 overflow-auto">
        {filtered.length === 0 ? (
          <EmptyState
            compact
            icon={<Network className="h-4 w-4" />}
            title={rows.length ? "No services match" : "No open services"}
            description={
              rows.length
                ? "Clear the search or family filter."
                : "Nmap did not report open TCP/UDP ports for this scan."
            }
          />
        ) : (
          <table className="w-full border-collapse text-left">
            <thead className="sticky top-0 z-10 bg-ink-850">
              <tr className="border-b border-ink-700/60">
                {["Host", "Port", "Service", "Version / product", "CPE", "NSE"].map((heading) => (
                  <th
                    key={heading}
                    className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[7.5px] font-medium uppercase tracking-[0.12em] text-slate-600"
                  >
                    {heading}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-y divide-ink-700/40">
              {filtered.map((row) => {
                const selected =
                  selection?.hostKey === row.host.host_key &&
                  selection?.port === row.port.port &&
                  selection?.protocol === row.port.protocol;
                return (
                  <tr
                    key={`${row.host.host_key}-${row.port.protocol}-${row.port.port}`}
                    onClick={() =>
                      onSelect({
                        hostKey: row.host.host_key,
                        protocol: row.port.protocol,
                        port: row.port.port,
                      })
                    }
                    className={cn(
                      "cursor-pointer align-top transition",
                      selected ? "bg-forge-400/[0.06]" : "hover:bg-ink-800/60",
                    )}
                  >
                    <td className="max-w-[120px] px-2.5 py-1.5">
                      <div className="truncate font-mono text-[9.5px] text-slate-300">
                        {row.host.ip_address || row.host.host_key}
                      </div>
                      {row.host.hostnames[0] ? (
                        <div className="truncate font-mono text-[8px] text-slate-600">
                          {row.host.hostnames[0].name}
                        </div>
                      ) : null}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-1.5 font-mono text-[10px] tabular-nums text-slate-300">
                      {row.port.port}
                      <span className="ml-1 text-[7.5px] uppercase text-slate-600">{row.port.protocol}</span>
                    </td>
                    <td className="px-2.5 py-1.5">
                      <span className={cn("rounded border px-1 py-px font-mono text-[8px]", familyStyle(row.family.id))}>
                        {row.port.service.name || "unknown"}
                      </span>
                    </td>
                    <td className="max-w-[180px] px-2.5 py-1.5">
                      <div className="truncate font-mono text-[9px] text-slate-400">
                        {row.port.service.product || "—"}
                      </div>
                      {row.port.service.version ? (
                        <div className="truncate font-mono text-[8px] text-slate-600">
                          {row.port.service.version}
                          {row.port.service.extrainfo ? ` · ${row.port.service.extrainfo}` : ""}
                        </div>
                      ) : null}
                    </td>
                    <td className="max-w-[150px] px-2.5 py-1.5">
                      {row.port.service.cpes.length ? (
                        <div className="flex flex-wrap gap-0.5">
                          {row.port.service.cpes.slice(0, 2).map((cpe) => (
                            <span
                              key={cpe}
                              className="max-w-[130px] truncate rounded bg-ink-800 px-1 py-px font-mono text-[7.5px] text-slate-500"
                              title={cpe}
                            >
                              {cpe.replace("cpe:/", "")}
                            </span>
                          ))}
                          {row.port.service.cpes.length > 2 ? (
                            <span className="font-mono text-[7.5px] text-slate-700">
                              +{row.port.service.cpes.length - 2}
                            </span>
                          ) : null}
                        </div>
                      ) : (
                        <span className="font-mono text-[8px] text-slate-700">—</span>
                      )}
                    </td>
                    <td className="whitespace-nowrap px-2.5 py-1.5">
                      {row.port.scripts.length ? (
                        <span className="flex items-center gap-1 font-mono text-[8.5px] text-forge-300/70">
                          <Terminal className="h-2.5 w-2.5" />
                          {row.port.scripts.length}
                        </span>
                      ) : (
                        <span className="font-mono text-[8px] text-slate-700">—</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
      <div className="flex shrink-0 items-center justify-between border-t border-ink-700/50 px-3 py-1.5 font-mono text-[8.5px] text-slate-600">
        <span>
          {rows.length} open service{rows.length === 1 ? "" : "s"} · {scan.hosts?.length ?? 0} host
          {(scan.hosts?.length ?? 0) === 1 ? "" : "s"}
        </span>
        <span className="flex items-center gap-1">
          <Fingerprint className="h-2.5 w-2.5" /> -sV matrix
        </span>
      </div>
    </div>
  );
}

function TraceView({
  terminal,
  socketState,
  onClear,
}: {
  terminal: TerminalLine[];
  socketState: string;
  onClear: () => void;
}) {
  const [stage, setStage] = useState<number | null>(null);
  const [wrap, setWrap] = useState(true);
  const [autoScroll, setAutoScroll] = useState(true);
  const scrollRef = useRef<HTMLDivElement>(null);

  const lines = useMemo(
    () => terminal.filter((line) => (stage == null ? true : line.stage === stage || line.stage == null)),
    [terminal, stage],
  );

  useEffect(() => {
    if (!autoScroll) return;
    const element = scrollRef.current;
    if (element) element.scrollTop = element.scrollHeight;
  }, [lines.length, autoScroll]);

  const downloadLogs = () => {
    const blob = new Blob([terminal.map((line) => line.text).join("\n")], { type: "text/plain" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `nmapforge-trace-${new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-")}.log`;
    anchor.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ink-700/50 px-3 py-2">
        <div className="flex items-center gap-0.5 rounded-md border border-ink-700 bg-ink-900 p-0.5">
          {[
            { value: null, label: "All" },
            { value: 1, label: "Stage 1" },
            { value: 2, label: "Stage 2" },
          ].map((option) => (
            <button
              key={option.label}
              type="button"
              onClick={() => setStage(option.value)}
              className={cn(
                "rounded px-1.5 py-1 font-mono text-[8.5px] uppercase tracking-wider transition",
                stage === option.value
                  ? "bg-ink-700 text-forge-200"
                  : "text-slate-600 hover:text-slate-300",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-wider text-slate-600">
          <span
            className={cn(
              "h-1.5 w-1.5 rounded-full",
              socketState === "open"
                ? "bg-signal shadow-[0_0_5px_rgba(74,222,128,.8)]"
                : socketState === "connecting" || socketState === "reconnecting"
                  ? "animate-pulse bg-amber-400"
                  : "bg-slate-700",
            )}
          />
          {socketState === "open" ? "live stream" : socketState === "idle" ? "offline" : socketState}
        </div>
        <div className="ml-auto flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setAutoScroll(!autoScroll)}
            className={cn("btn-icon h-6 w-6", autoScroll && "text-forge-300")}
            title="Toggle auto-scroll"
          >
            <ChevronDown className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={() => setWrap(!wrap)}
            className={cn("btn-icon h-6 w-6", wrap && "text-forge-300")}
            title="Toggle line wrapping"
          >
            <WrapText className="h-3 w-3" />
          </button>
          <button type="button" onClick={downloadLogs} className="btn-icon h-6 w-6" title="Download trace">
            <Download className="h-3 w-3" />
          </button>
          <button type="button" onClick={onClear} className="btn-icon h-6 w-6" title="Clear local view">
            <Trash2 className="h-3 w-3" />
          </button>
        </div>
      </div>

      <div
        ref={scrollRef}
        className="min-h-0 flex-1 overflow-auto bg-[#05080d] px-2 py-2 font-mono text-[10px] leading-[1.65]"
      >
        {lines.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center gap-2 text-center">
            <Terminal className="h-5 w-5 text-slate-700" />
            <p className="text-[10px] text-slate-600">
              The live Nmap trace will stream here.
              <br />
              Command echo, stats, host discoveries, and errors appear in real time.
            </p>
          </div>
        ) : (
          <div className="space-y-[1px]">
            {lines.map((line, index) => {
              const previousStage = index > 0 ? lines[index - 1].stage : null;
              const showStageMark = line.stage != null && line.stage !== previousStage;
              return (
                <div key={index}>
                  {showStageMark ? (
                    <div className="my-1.5 flex items-center gap-2 text-[8px] uppercase tracking-[0.16em] text-forge-400/50">
                      <span className="h-px flex-1 bg-forge-400/15" />
                      stage {line.stage}
                      <span className="h-px flex-1 bg-forge-400/15" />
                    </div>
                  ) : null}
                  <pre
                    className={cn(
                      "font-mono",
                      wrap ? "whitespace-pre-wrap break-all" : "whitespace-pre",
                      lineColor(line.text),
                    )}
                  >
                    {line.text}
                  </pre>
                </div>
              );
            })}
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-ink-700/50 bg-ink-900/60 px-3 py-1 font-mono text-[8px] uppercase tracking-wider text-slate-600">
        <span>{lines.length} lines</span>
        <span className="flex items-center gap-3">
          <span className="flex items-center gap-1">
            <span className="h-1 w-1 rounded-full bg-forge-400/70" /> command
          </span>
          <span className="flex items-center gap-1">
            <span className="h-1 w-1 rounded-full bg-signal/70" /> forge
          </span>
          <span className="flex items-center gap-1">
            <span className="h-1 w-1 rounded-full bg-cyan-400/70" /> stats
          </span>
        </span>
      </div>
    </div>
  );
}

function lineColor(text: string): string {
  if (/ERROR|failed|could not|no such/i.test(text)) return "text-rose-400";
  if (text.trimStart().startsWith("$")) return "text-forge-300";
  if (text.startsWith("[stats]")) return "text-cyan-300/80";
  if (text.startsWith("[NmapForge]")) return "text-signal/80";
  if (/^NSOCK|^nmap:|^Warning|^QUITTING/i.test(text)) return "text-slate-500";
  if (/^Stats:|timing|remaining/i.test(text)) return "text-cyan-300/60";
  if (/^Starting Nmap|^Nmap done|^Nmap scan report/i.test(text)) return "text-slate-400";
  return "text-slate-400/80";
}

function RawView({
  scan,
  onToast,
}: {
  scan: ScanRecord | null;
  onToast: (title: string, message?: string, kind?: "success" | "error" | "info") => void;
}) {
  const [raw, setRaw] = useState<RawResult | null>(null);
  const [stage, setStage] = useState<number | null>(null);
  const [mode, setMode] = useState<"xml" | "logs">("xml");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [wrap, setWrap] = useState(false);

  useEffect(() => {
    setRaw(null);
    setStage(null);
    setError(null);
  }, [scan?.id]);

  useEffect(() => {
    if (!scan?.id) return;
    if (!scan.has_stage1_xml && !scan.has_stage2_xml && !isActiveStatus(scan.status)) {
      setRaw(null);
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    api
      .scanRaw(scan.id, stage ?? undefined)
      .then((result) => {
        if (!cancelled) setRaw(result);
      })
      .catch((err) => {
        if (!cancelled) {
          setRaw(null);
          setError(err instanceof ApiError ? err.message : "Raw output is not available yet.");
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [scan?.id, scan?.status, scan?.has_stage1_xml, scan?.has_stage2_xml, stage]);

  if (!scan) {
    return (
      <EmptyState
        icon={<FileCode2 className="h-4 w-4" />}
        title="Raw Nmap XML"
        description="Every run persists the original Nmap XML. Inspect it, copy it, or download the exact artifact."
      />
    );
  }

  const content = mode === "xml" ? raw?.xml ?? "" : raw?.logs ?? "";

  const download = () => {
    if (mode === "xml" && raw?.stage) {
      downloadUrl(api.exportUrl(scan.id, "xml", raw.stage));
    } else if (mode === "xml") {
      downloadUrl(api.exportUrl(scan.id, "xml"));
    } else {
      const blob = new Blob([content], { type: "text/plain" });
      const url = URL.createObjectURL(blob);
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = `${scan.id}-trace.log`;
      anchor.click();
      URL.revokeObjectURL(url);
    }
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ink-700/50 px-3 py-2">
        <div className="flex items-center gap-0.5 rounded-md border border-ink-700 bg-ink-900 p-0.5">
          {[
            { value: null, label: "Auto" },
            { value: 1, label: "Stage 1" },
            { value: 2, label: "Stage 2" },
          ].map((option) => (
            <button
              key={option.label}
              type="button"
              onClick={() => setStage(option.value)}
              className={cn(
                "rounded px-1.5 py-1 font-mono text-[8.5px] uppercase tracking-wider transition",
                stage === option.value
                  ? "bg-ink-700 text-forge-200"
                  : "text-slate-600 hover:text-slate-300",
              )}
            >
              {option.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-0.5 rounded-md border border-ink-700 bg-ink-900 p-0.5">
          <button
            type="button"
            onClick={() => setMode("xml")}
            className={cn(
              "flex items-center gap-1 rounded px-1.5 py-1 font-mono text-[8.5px] uppercase tracking-wider transition",
              mode === "xml" ? "bg-ink-700 text-forge-200" : "text-slate-600 hover:text-slate-300",
            )}
          >
            <FileCode2 className="h-2.5 w-2.5" /> XML
          </button>
          <button
            type="button"
            onClick={() => setMode("logs")}
            className={cn(
              "flex items-center gap-1 rounded px-1.5 py-1 font-mono text-[8.5px] uppercase tracking-wider transition",
              mode === "logs" ? "bg-ink-700 text-forge-200" : "text-slate-600 hover:text-slate-300",
            )}
          >
            <FileText className="h-2.5 w-2.5" /> Logs
          </button>
        </div>
        <div className="ml-auto flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => setWrap(!wrap)}
            className={cn("btn-icon h-6 w-6", wrap && "text-forge-300")}
            title="Toggle wrapping"
          >
            <WrapText className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(content);
                onToast("Copied", `${mode === "xml" ? "XML" : "Log trace"} copied to clipboard.`, "success");
              } catch {
                onToast("Copy failed", "Clipboard access was blocked.", "error");
              }
            }}
            disabled={!content}
            className="btn-icon h-6 w-6"
            title="Copy content"
          >
            <Copy className="h-3 w-3" />
          </button>
          <button
            type="button"
            onClick={download}
            disabled={!content}
            className="btn-icon h-6 w-6"
            title="Download"
          >
            <Download className="h-3 w-3" />
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-auto bg-[#05080d] p-3">
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-12 font-mono text-[10px] text-slate-500">
            <Spinner className="h-3.5 w-3.5" /> Loading raw artifact…
          </div>
        ) : error ? (
          <div className="mx-auto flex max-w-[300px] flex-col items-center gap-2 py-12 text-center">
            <AlertTriangle className="h-5 w-5 text-amber-400/70" />
            <p className="text-[10px] text-slate-500">{error}</p>
          </div>
        ) : content ? (
          <pre
            className={cn(
              "whitespace-pre font-mono text-[9.5px] leading-[1.6] text-slate-400",
              wrap ? "whitespace-pre-wrap break-words" : "min-w-full",
            )}
          >
            {content}
          </pre>
        ) : (
          <div className="flex flex-col items-center justify-center gap-2 py-12 text-center">
            <FileCode2 className="h-5 w-5 text-slate-700" />
            <p className="text-[10px] text-slate-600">
              {isActiveStatus(scan.status)
                ? "XML is buffered by Nmap and persisted when the run completes."
                : "This scan has no XML artifact."}
            </p>
          </div>
        )}
      </div>

      <div className="flex shrink-0 items-center justify-between border-t border-ink-700/50 bg-ink-900/60 px-3 py-1 font-mono text-[8px] uppercase tracking-wider text-slate-600">
        <span>
          {content ? `${(new Blob([content]).size / 1024).toFixed(1)} KiB` : "0 B"} ·{" "}
          {mode === "xml" ? `stage ${raw?.stage ?? "—"}` : "terminal log"}
        </span>
        <span className="flex items-center gap-1">
          <Code2 className="h-2.5 w-2.5" /> raw artifact
        </span>
      </div>
    </div>
  );
}

function ExportMenu({
  scan,
  onToast,
}: {
  scan: ScanRecord;
  onToast: (title: string, message?: string, kind?: "success" | "error" | "info") => void;
}) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const handler = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", handler);
    return () => document.removeEventListener("mousedown", handler);
  }, [open]);

  const items = [
    { format: "json" as const, label: "JSON report", icon: <Code2 className="h-3 w-3" /> },
    { format: "markdown" as const, label: "Markdown report", icon: <FileText className="h-3 w-3" /> },
    { format: "xml" as const, label: "Nmap XML", icon: <FileCode2 className="h-3 w-3" /> },
  ];

  return (
    <div className="relative" ref={ref}>
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="btn-icon h-7 w-7"
        title="Export results"
      >
        <Download className="h-3 w-3" />
      </button>
      {open ? (
        <div className="absolute right-0 top-8 z-50 w-44 overflow-hidden rounded-lg border border-ink-700 bg-ink-800 py-1 shadow-2xl animate-fade-up">
          <div className="px-2.5 py-1 font-mono text-[7.5px] uppercase tracking-[0.16em] text-slate-600">
            Export {scan.label.slice(0, 22)}
          </div>
          {items.map((item) => (
            <button
              key={item.format}
              type="button"
              onClick={() => {
                downloadUrl(api.exportUrl(scan.id, item.format));
                setOpen(false);
                onToast("Export queued", `${item.label} download started.`, "success");
              }}
              className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-[10px] text-slate-400 transition hover:bg-ink-750 hover:text-slate-100"
            >
              {item.icon}
              {item.label}
            </button>
          ))}
        </div>
      ) : null}
    </div>
  );
}
