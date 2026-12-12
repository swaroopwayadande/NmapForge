import {
  Braces,
  History,
  Monitor,
  Network,
  TerminalSquare,
} from "lucide-react";
import type { ReactNode } from "react";
import type { ScanRecord, TerminalLine } from "../types";
import type { SidebarFilter } from "./HostSidebar";
import { cn } from "../lib/utils";
import { OutputTab } from "./tabs/OutputTab";
import { PortsTab } from "./tabs/PortsTab";
import { NseTab } from "./tabs/NseTab";
import { HostDetailsTab } from "./tabs/HostDetailsTab";
import { HistoryTab } from "./tabs/HistoryTab";

export type WorkspaceTabId = "output" | "ports" | "nse" | "host" | "history";

interface WorkspaceTabsProps {
  scan: ScanRecord | null;
  filter: SidebarFilter;
  terminal: TerminalLine[];
  socketState: string;
  scanning: boolean;
  scriptTrace: boolean;
  onScriptTraceChange: (value: boolean) => void;
  onClearTerminal: () => void;
  onSelectHost: (hostKey: string) => void;
  workspaceId: string;
  workspaceName: string;
  currentScanId: string | null;
  onLoadScan: (scanId: string) => void;
  historyRefresh: number;
  onToast: (title: string, message?: string, kind?: "success" | "error" | "info") => void;
  activeTab: WorkspaceTabId;
  onTabChange: (tab: WorkspaceTabId) => void;
}

export function WorkspaceTabs({
  scan,
  filter,
  terminal,
  socketState,
  scanning,
  scriptTrace,
  onScriptTraceChange,
  onClearTerminal,
  onSelectHost,
  workspaceId,
  workspaceName,
  currentScanId,
  onLoadScan,
  historyRefresh,
  onToast,
  activeTab,
  onTabChange,
}: WorkspaceTabsProps) {
  const openPorts = scan?.hosts?.reduce(
    (total, host) => total + host.ports.filter((port) => port.state === "open").length,
    0,
  ) ?? 0;
  const findings = scan?.hosts?.reduce(
    (total, host) =>
      total +
      host.scripts.length +
      host.ports.reduce((sum, port) => sum + port.scripts.length, 0),
    0,
  ) ?? 0;

  const tabs: { id: WorkspaceTabId; label: string; icon: ReactNode; count?: number }[] = [
    { id: "output", label: "Nmap Output", icon: <TerminalSquare className="h-3.5 w-3.5" /> },
    { id: "ports", label: "Ports / Hosts", icon: <Network className="h-3.5 w-3.5" />, count: openPorts },
    { id: "nse", label: "NSE Scripts", icon: <Braces className="h-3.5 w-3.5" />, count: findings },
    { id: "host", label: "Host Details", icon: <Monitor className="h-3.5 w-3.5" /> },
    { id: "history", label: "Scans & History", icon: <History className="h-3.5 w-3.5" /> },
  ];

  return (
    <section className="flex min-h-0 min-w-0 flex-1 flex-col bg-ink-900">
      <div className="flex h-9 shrink-0 items-stretch border-b border-ink-700 bg-ink-850">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => onTabChange(tab.id)}
              className={cn(
                "flex items-center gap-1.5 border-b-2 px-3 text-[11.5px] font-medium transition-colors",
                active
                  ? "border-forge-500 bg-ink-900 text-slate-100"
                  : "border-transparent text-slate-500 hover:bg-ink-800/70 hover:text-slate-300",
              )}
            >
              <span className={active ? "text-forge-400" : "text-slate-600"}>{tab.icon}</span>
              {tab.label}
              {tab.count ? (
                <span
                  className={cn(
                    "rounded px-1 font-mono text-[8.5px]",
                    active ? "bg-forge-500/15 text-forge-300" : "bg-ink-750 text-slate-500",
                  )}
                >
                  {tab.count}
                </span>
              ) : null}
            </button>
          );
        })}
        <div className="ml-auto flex items-center pr-2 font-mono text-[9px] uppercase tracking-wide text-slate-600">
          {scan ? scan.id.slice(0, 8) : "no scan"}
        </div>
      </div>

      {activeTab === "output" ? (
        <OutputTab
          terminal={terminal}
          socketState={socketState}
          scanning={scanning}
          scriptTrace={scriptTrace}
          onScriptTraceChange={onScriptTraceChange}
          onClear={onClearTerminal}
        />
      ) : null}
      {activeTab === "ports" ? (
        <PortsTab
          scan={scan}
          filter={filter}
          selectedHostKey={filter.kind === "host" ? filter.hostKey : null}
          onSelectHost={onSelectHost}
        />
      ) : null}
      {activeTab === "nse" ? <NseTab scan={scan} filter={filter} /> : null}
      {activeTab === "host" ? (
        <HostDetailsTab
          scan={scan}
          filter={filter}
          terminal={terminal}
          onSelectHost={onSelectHost}
        />
      ) : null}
      {activeTab === "history" ? (
        <HistoryTab
          workspaceId={workspaceId}
          workspaceName={workspaceName}
          currentScanId={currentScanId}
          onLoadScan={onLoadScan}
          refreshToken={historyRefresh}
          onToast={onToast}
        />
      ) : null}
    </section>
  );
}
