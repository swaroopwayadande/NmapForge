import { Braces, SlidersHorizontal, Timer, Waypoints, X } from "lucide-react";
import { useEffect } from "react";
import type { CommandOptions, CommandPreview, ScanConfig } from "../types";
import { cn } from "../lib/utils";
import { ConfigPanel } from "./ConfigPanel";
import { NsePanel } from "./NsePanel";
import { RulesPanel } from "./RulesPanel";

export type DrawerTab = "flags" | "nse" | "timing" | "rules";

interface OptionsDrawerProps {
  open: boolean;
  onClose: () => void;
  tab: DrawerTab;
  onTabChange: (tab: DrawerTab) => void;
  config: ScanConfig;
  onChange: (patch: Partial<ScanConfig>) => void;
  onReset: () => void;
  options: CommandOptions | null;
  elevated: boolean;
  elevationAvailable: boolean;
  preview: CommandPreview | null;
  nseRefresh: number;
  onNewCustomScript: () => void;
  onEditCustomScript: (filename: string, content: string) => void;
  onToast: (title: string, message?: string, kind?: "success" | "error" | "info") => void;
}

const TABS: { id: DrawerTab; label: string; icon: React.ReactNode }[] = [
  { id: "flags", label: "Scan Flags", icon: <SlidersHorizontal className="h-3.5 w-3.5" /> },
  { id: "nse", label: "NSE Scripts", icon: <Braces className="h-3.5 w-3.5" /> },
  { id: "timing", label: "Timing & Evasion", icon: <Timer className="h-3.5 w-3.5" /> },
  { id: "rules", label: "Auto-Enum Rules", icon: <Waypoints className="h-3.5 w-3.5" /> },
];

export function OptionsDrawer({
  open,
  onClose,
  tab,
  onTabChange,
  config,
  onChange,
  onReset,
  options,
  elevated,
  elevationAvailable,
  preview,
  nseRefresh,
  onNewCustomScript,
  onEditCustomScript,
  onToast,
}: OptionsDrawerProps) {
  useEffect(() => {
    if (!open) return;
    const handler = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-[60]">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <aside className="absolute bottom-0 right-0 top-0 flex w-full max-w-[660px] flex-col border-l border-ink-700 bg-ink-850 shadow-[-12px_0_40px_-20px_rgba(0,0,0,.8)] animate-slide-in">
        <div className="flex h-10 shrink-0 items-center gap-2 border-b border-ink-700 px-3">
          <span className="text-[12.5px] font-semibold text-slate-200">Scan Options &amp; NSE Builder</span>
          <span className="font-mono text-[9px] uppercase tracking-wide text-slate-600">live command sync</span>
          <button type="button" onClick={onClose} className="btn-icon ml-auto h-7 w-7" title="Close">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex h-9 shrink-0 items-stretch border-b border-ink-700 bg-ink-900">
          {TABS.map((item) => {
            const active = item.id === tab;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onTabChange(item.id)}
                className={cn(
                  "flex items-center gap-1.5 border-b-2 px-2.5 text-[11px] font-medium transition-colors",
                  active
                    ? "border-forge-500 bg-ink-850 text-slate-100"
                    : "border-transparent text-slate-500 hover:bg-ink-850/60 hover:text-slate-300",
                )}
              >
                <span className={active ? "text-forge-400" : "text-slate-600"}>{item.icon}</span>
                {item.label}
              </button>
            );
          })}
        </div>

        <div className="min-h-0 flex-1">
          {tab === "flags" ? (
            <ConfigPanel
              view="flags"
              config={config}
              onChange={onChange}
              onReset={onReset}
              options={options}
              elevated={elevated}
              elevationAvailable={elevationAvailable}
            />
          ) : null}
          {tab === "nse" ? (
            <NsePanel
              config={config}
              onChange={onChange}
              elevated={elevated}
              refreshKey={nseRefresh}
              onNewCustomScript={onNewCustomScript}
              onEditCustomScript={onEditCustomScript}
              onToast={onToast}
            />
          ) : null}
          {tab === "timing" ? (
            <ConfigPanel
              view="timing"
              config={config}
              onChange={onChange}
              onReset={onReset}
              options={options}
              elevated={elevated}
              elevationAvailable={elevationAvailable}
            />
          ) : null}
          {tab === "rules" ? (
            <RulesPanel
              config={config}
              onChange={onChange}
              elevated={elevated}
              elevationAvailable={elevationAvailable}
            />
          ) : null}
        </div>

        <div className="flex h-9 shrink-0 items-center gap-2 border-t border-ink-700 bg-ink-900 px-3">
          <span className="shrink-0 font-mono text-[9px] uppercase tracking-wide text-slate-600">command</span>
          <code className="min-w-0 flex-1 truncate font-mono text-[10px] text-slate-400" title={preview?.command}>
            {preview?.command ?? "—"}
          </code>
          <button type="button" onClick={onClose} className="btn-primary h-6 px-2.5 text-[10.5px]">
            Done
          </button>
        </div>
      </aside>
    </div>
  );
}
