import {
  Braces,
  ChevronDown,
  CircleDot,
  CopyPlus,
  Globe,
  HardDrive,
  Lock,
  Network,
  Plus,
  RotateCcw,
  Server,
  ShieldCheck,
  TerminalSquare,
  Trash2,
  Waypoints,
  Zap,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import type { PortRule, ScanConfig } from "../types";
import { DEFAULT_RULES } from "../lib/constants";
import { cn, formatPortRange, parsePortList } from "../lib/utils";
import { Toggle } from "./ui/Primitives";

interface RulesPanelProps {
  config: ScanConfig;
  onChange: (patch: Partial<ScanConfig>) => void;
  elevated: boolean;
  elevationAvailable?: boolean;
}

const RULE_ICONS: Record<string, ReactNode> = {
  "web-http": <Globe className="h-4 w-4" />,
  "smb-surface": <HardDrive className="h-4 w-4" />,
  "snmp-surface": <Network className="h-4 w-4" />,
  "ssh-surface": <Server className="h-4 w-4" />,
};

const RULE_ACCENTS: Record<string, string> = {
  "web-http": "text-sky-300 bg-sky-400/10 border-sky-400/20",
  "smb-surface": "text-orange-300 bg-orange-400/10 border-orange-400/20",
  "snmp-surface": "text-lime-300 bg-lime-400/10 border-lime-400/20",
  "ssh-surface": "text-violet-300 bg-violet-400/10 border-violet-400/20",
};

export function RulesPanel({
  config,
  onChange,
  elevated,
  elevationAvailable = false,
}: RulesPanelProps) {
  const canUseRoot = elevated || elevationAvailable;
  const [expanded, setExpanded] = useState<string | null>(null);
  const rules = config.rules;
  const enabled = rules.filter((rule) => rule.enabled);

  const updateRule = (id: string, patch: Partial<PortRule>) => {
    onChange({ rules: rules.map((rule) => (rule.id === id ? { ...rule, ...patch } : rule)) });
  };

  const addRule = () => {
    const id = `rule-${Math.random().toString(36).slice(2, 8)}`;
    onChange({
      rules: [
        ...rules,
        {
          id,
          label: "Custom service trigger",
          protocol: "tcp",
          ports: [],
          scripts: [],
          enabled: true,
          builtin: false,
        },
      ],
    });
    setExpanded(id);
  };

  const duplicateRule = (rule: PortRule) => {
    const id = `${rule.id}-copy-${Math.random().toString(36).slice(2, 5)}`;
    onChange({
      rules: [...rules, { ...rule, id, label: `${rule.label} copy`, builtin: false, enabled: true }],
    });
    setExpanded(id);
  };

  const enabledScriptCount = new Set(enabled.flatMap((rule) => rule.scripts)).size;

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center justify-between border-b border-ink-700/60 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Waypoints className="h-3.5 w-3.5 text-forge-400" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            Conditional rules
          </span>
          <span className="pill">{enabled.length}/{rules.length}</span>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => onChange({ rules: DEFAULT_RULES })}
            className="btn-icon h-7 w-7"
            title="Restore the default rules"
          >
            <RotateCcw className="h-3 w-3" />
          </button>
          <button type="button" onClick={addRule} className="btn-secondary h-7 px-2 text-[10px]">
            <Plus className="h-3 w-3" /> Rule
          </button>
        </div>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3.5 pb-6 pt-3">
        <div
          className={cn(
            "rounded-lg border p-3 transition",
            config.auto_rules
              ? "border-forge-400/25 bg-forge-400/[0.05]"
              : "border-ink-700 bg-ink-800/40",
          )}
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-start gap-2">
              <span
                className={cn(
                  "mt-0.5 flex h-6 w-6 items-center justify-center rounded-md border",
                  config.auto_rules
                    ? "border-forge-400/30 bg-forge-400/10 text-forge-300"
                    : "border-ink-700 bg-ink-800 text-slate-600",
                )}
              >
                <ShieldCheck className="h-3.5 w-3.5" />
              </span>
              <div>
                <div className="text-[11px] font-semibold text-slate-200">Port-triggered enumeration</div>
                <p className="mt-0.5 text-[9.5px] leading-relaxed text-slate-500">
                  During Two-stage Stage 2, matching open ports automatically queue extra NSE scripts for
                  that host.
                </p>
              </div>
            </div>
            <Toggle
              checked={config.auto_rules}
              onChange={(value) => onChange({ auto_rules: value })}
            />
          </div>
          <div className="mt-2.5 grid grid-cols-3 gap-1.5 border-t border-ink-700/50 pt-2.5">
            <Stat label="Triggers" value={enabled.length} />
            <Stat label="Scripts" value={enabledScriptCount} />
            <Stat label="Stage" value={config.mode === "two-stage" ? "2" : "—"} />
          </div>
          {config.mode === "single" ? (
            <p className="mt-2 rounded border border-amber-400/15 bg-amber-400/[0.05] px-2 py-1 text-[9px] leading-relaxed text-amber-200/70">
              Rules only fire in Two-stage mode. Single-stage uses the explicit NSE selection.
            </p>
          ) : null}
        </div>

        <div className="mt-3 space-y-2">
          {rules.map((rule) => {
            const isOpen = expanded === rule.id;
            const isUdp = rule.protocol === "udp";
            const needsRoot = isUdp && !canUseRoot;
            const accent = RULE_ACCENTS[rule.id] ?? "text-slate-300 bg-ink-800 border-ink-700";
            return (
              <div
                key={rule.id}
                className={cn(
                  "overflow-hidden rounded-lg border transition",
                  rule.enabled && config.auto_rules
                    ? "border-ink-700 bg-ink-850"
                    : "border-ink-700/50 bg-ink-850/50 opacity-70",
                )}
              >
                <div className="flex items-start gap-2.5 p-2.5">
                  <span className={cn("mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border", accent)}>
                    {RULE_ICONS[rule.id] ?? <CircleDot className="h-4 w-4" />}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <span className="truncate text-[11px] font-semibold text-slate-200">{rule.label}</span>
                      {rule.builtin ? (
                        <span className="font-mono text-[7.5px] uppercase tracking-wider text-slate-600">
                          default
                        </span>
                      ) : null}
                      {needsRoot ? <Lock className="h-2.5 w-2.5 text-amber-400/70" /> : null}
                    </div>
                    <div className="mt-1 flex flex-wrap items-center gap-1">
                      <span
                        className={cn(
                          "rounded border px-1 py-px font-mono text-[8px] uppercase tracking-wider",
                          isUdp
                            ? "border-lime-400/25 bg-lime-400/10 text-lime-300"
                            : "border-sky-400/25 bg-sky-400/10 text-sky-300",
                        )}
                      >
                        {rule.protocol}
                      </span>
                      <span className="truncate font-mono text-[9px] text-slate-500">
                        {formatPortRange(rule.ports)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {rule.scripts.slice(0, 5).map((script) => (
                        <span
                          key={script}
                          className="rounded bg-ink-900 px-1.5 py-0.5 font-mono text-[8.5px] text-slate-400"
                        >
                          {script.replace("custom:", "")}
                        </span>
                      ))}
                      {rule.scripts.length > 5 ? (
                        <span className="px-1 font-mono text-[8.5px] text-slate-600">
                          +{rule.scripts.length - 5}
                        </span>
                      ) : null}
                      {rule.scripts.length === 0 ? (
                        <span className="font-mono text-[8.5px] italic text-slate-600">no scripts</span>
                      ) : null}
                    </div>
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1.5">
                    <Toggle
                      checked={rule.enabled}
                      size="sm"
                      disabled={!config.auto_rules}
                      onChange={(value) => updateRule(rule.id, { enabled: value })}
                    />
                    <button
                      type="button"
                      onClick={() => setExpanded(isOpen ? null : rule.id)}
                      className="btn-icon h-5 w-5"
                      title="Edit rule"
                    >
                      <ChevronDown className={cn("h-3 w-3 transition-transform", isOpen && "rotate-180")} />
                    </button>
                  </div>
                </div>

                {isOpen ? (
                  <div className="space-y-2 border-t border-ink-700/50 bg-ink-900/40 p-2.5 animate-fade-up">
                    <div>
                      <div className="micro-label mb-1">Label</div>
                      <input
                        value={rule.label}
                        onChange={(event) => updateRule(rule.id, { label: event.target.value })}
                        className="field h-7 text-[10.5px]"
                      />
                    </div>
                    <div className="grid grid-cols-[90px_1fr] gap-2">
                      <div>
                        <div className="micro-label mb-1">Protocol</div>
                        <select
                          value={rule.protocol}
                          onChange={(event) =>
                            updateRule(rule.id, { protocol: event.target.value as "tcp" | "udp" })
                          }
                          className="field h-7 font-mono text-[10px] uppercase"
                        >
                          <option value="tcp">tcp</option>
                          <option value="udp">udp</option>
                        </select>
                      </div>
                      <div>
                        <div className="micro-label mb-1">Trigger ports</div>
                        <input
                          value={rule.ports.join(",")}
                          onChange={(event) =>
                            updateRule(rule.id, { ports: parsePortList(event.target.value) })
                          }
                          placeholder="80,443,8000-8100"
                          className="field-mono h-7 text-[10px]"
                        />
                      </div>
                    </div>
                    <div>
                      <div className="micro-label mb-1">NSE scripts</div>
                      <input
                        value={rule.scripts.join(", ")}
                        onChange={(event) =>
                          updateRule(rule.id, {
                            scripts: event.target.value
                              .split(",")
                              .map((item) => item.trim())
                              .filter(Boolean),
                          })
                        }
                        placeholder="http-title, http-headers, custom:my-script"
                        className="field-mono h-7 text-[10px]"
                      />
                      <p className="mt-1 text-[8.5px] leading-relaxed text-slate-600">
                        Custom scripts use the <span className="font-mono">custom:stem</span> prefix.
                      </p>
                    </div>
                    <div className="flex items-center justify-between border-t border-ink-700/50 pt-2">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => duplicateRule(rule)}
                          className="btn-ghost h-6 px-1.5 text-[9px]"
                        >
                          <CopyPlus className="h-3 w-3" /> Duplicate
                        </button>
                        {isUdp && !canUseRoot ? (
                          <span className="flex items-center gap-1 font-mono text-[8px] uppercase tracking-wider text-amber-300/70">
                            <Lock className="h-2.5 w-2.5" /> needs root
                          </span>
                        ) : null}
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onChange({ rules: rules.filter((item) => item.id !== rule.id) });
                          setExpanded(null);
                        }}
                        className="btn-ghost h-6 px-1.5 text-[9px] text-slate-500 hover:text-rose-300"
                      >
                        <Trash2 className="h-3 w-3" /> Remove
                      </button>
                    </div>
                  </div>
                ) : null}
              </div>
            );
          })}
        </div>

        <button
          type="button"
          onClick={addRule}
          className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-ink-700 py-2 text-[10px] text-slate-500 transition hover:border-forge-400/30 hover:text-forge-300"
        >
          <Plus className="h-3 w-3" /> Add conditional rule
        </button>

        <div className="mt-4 rounded-lg border border-ink-700/60 bg-ink-900/40 p-2.5">
          <div className="flex items-center gap-1.5 text-[9.5px] font-medium text-slate-400">
            <Braces className="h-3 w-3 text-forge-400/70" /> How resolution works
          </div>
          <p className="mt-1.5 text-[9px] leading-relaxed text-slate-600">
            The union of your explicit scripts and every matching rule's scripts is compiled into each
            per-host Stage 2 command. Version detection and the NSE default category are always on for the
            deep pass.
          </p>
          <div className="mt-2 flex items-center gap-1.5 font-mono text-[8.5px] text-slate-600">
            <Zap className="h-2.5 w-2.5 text-forge-400/60" />
            <span>port match</span>
            <span className="text-slate-700">→</span>
            <TerminalSquare className="h-2.5 w-2.5 text-signal/60" />
            <span>per-host --script union</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <div className="rounded-md border border-ink-700/60 bg-ink-900/40 px-2 py-1">
      <div className="font-mono text-[8px] uppercase tracking-widest text-slate-600">{label}</div>
      <div className="font-mono text-[12px] font-semibold tabular-nums text-slate-300">{value}</div>
    </div>
  );
}
