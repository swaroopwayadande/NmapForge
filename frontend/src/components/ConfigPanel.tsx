import {
  ChevronDown,
  Gauge,
  Layers,
  Lock,
  Network,
  Radar,
  RotateCcw,
  ScanSearch,
  Shield,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Waypoints,
  Zap,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import type { CommandOptions, ScanConfig } from "../types";
import { TIMING_LABELS } from "../lib/constants";
import { cn } from "../lib/utils";
import { Toggle } from "./ui/Primitives";

interface ConfigPanelProps {
  config: ScanConfig;
  onChange: (patch: Partial<ScanConfig>) => void;
  onReset: () => void;
  options: CommandOptions | null;
  elevated: boolean;
  elevationAvailable?: boolean;
  view?: "flags" | "timing";
}

function toggleArray(values: string[], value: string): string[] {
  return values.includes(value) ? values.filter((item) => item !== value) : [...values, value];
}

export function ConfigPanel({
  config,
  onChange,
  onReset,
  options,
  elevated,
  elevationAvailable = false,
  view = "flags",
}: ConfigPanelProps) {
  const canUseRoot = elevated || elevationAvailable;
  const hasTraceroute = config.extra_args.includes("--traceroute");
  const techniques = options?.scan_techniques ?? [];
  const discoveries = options?.host_discovery ?? [];
  const rootTechniques = new Set(techniques.filter((item) => item.requires_root).map((item) => item.flag));

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center justify-between border-b border-ink-700/60 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          {view === "timing" ? (
            <Timer className="h-3.5 w-3.5 text-forge-400" />
          ) : (
            <SlidersHorizontal className="h-3.5 w-3.5 text-forge-400" />
          )}
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            {view === "timing" ? "Timing & evasion" : "Scan flags"}
          </span>
        </div>
        <button
          type="button"
          onClick={onReset}
          className="btn-icon h-7 w-7"
          title="Reset scan controls to defaults"
        >
          <RotateCcw className="h-3 w-3" />
        </button>
      </div>

      <div className="min-h-0 flex-1 overflow-y-auto px-3.5 pb-6 pt-3">
        {view === "flags" ? (
          <>
        <div
          className={cn(
            "mb-3 flex items-start gap-2 rounded-lg border px-2.5 py-2",
            config.mode === "two-stage"
              ? "border-forge-400/20 bg-forge-400/[0.05]"
              : "border-ink-700 bg-ink-800/50",
          )}
        >
          {config.mode === "two-stage" ? (
            <Layers className="mt-0.5 h-3.5 w-3.5 shrink-0 text-forge-300" />
          ) : (
            <Zap className="mt-0.5 h-3.5 w-3.5 shrink-0 text-slate-500" />
          )}
          <p className="text-[10px] leading-relaxed text-slate-400">
            {config.mode === "two-stage" ? (
              <>
                <span className="font-semibold text-forge-200">Two-stage pipeline.</span> A fast{" "}
                {elevated ? "SYN" : "connect"} sweep finds live ports, then each host is re-enumerated with
                version detection, default NSE, and your conditional rules.
              </>
            ) : (
              <>
                <span className="font-semibold text-slate-200">Single-stage scan.</span> One Nmap invocation
                with your selected scripts and options. Switch to Two-stage for per-host adaptive
                enumeration.
              </>
            )}
          </p>
        </div>

        <Section icon={<ScanSearch className="h-3 w-3" />} title="Scan technique" defaultOpen>
          <div className="flex flex-wrap gap-1.5">
            {techniques.map((technique) => {
              const locked = technique.requires_root && !canUseRoot;
              const selected = config.scan_techniques.includes(technique.flag);
              return (
                <button
                  key={technique.flag}
                  type="button"
                  disabled={locked}
                  title={
                    locked
                      ? `${technique.label} requires root; install pkexec to enable graphical elevation`
                      : technique.requires_root && !elevated
                        ? `${technique.label} — administrator approval will be requested via pkexec`
                        : technique.label
                  }
                  onClick={() => onChange({ scan_techniques: toggleArray(config.scan_techniques, technique.flag) })}
                  className={cn(
                    "chip",
                    selected && "chip-active",
                    locked && "cursor-not-allowed opacity-40 hover:border-ink-700 hover:text-slate-400",
                  )}
                >
                  {locked ? <Lock className="h-2.5 w-2.5" /> : null}
                  {technique.flag}
                  <span className="hidden text-[9px] font-normal normal-case tracking-normal text-slate-500 2xl:inline">
                    {technique.label.split(" ")[0]}
                  </span>
                </button>
              );
            })}
          </div>
          {!elevated ? (
            <p className="mt-2 flex items-center gap-1.5 text-[9px] leading-relaxed text-amber-300/70">
              <Lock className="h-2.5 w-2.5 shrink-0" />
              {elevationAvailable
                ? "Raw-socket techniques unlock root-only Nmap features; pkexec will request administrator approval when you run."
                : "Raw-socket techniques need root and pkexec was not found. NmapForge uses connect() scans instead."}
            </p>
          ) : null}
        </Section>

        <Section icon={<Radar className="h-3 w-3" />} title="Host discovery" defaultOpen>
          <div className="flex flex-wrap gap-1.5">
            {discoveries.map((discovery) => {
              const selected = config.host_discovery.includes(discovery.flag);
              const isPing = discovery.flag === "-Pn";
              return (
                <button
                  key={discovery.flag}
                  type="button"
                  title={discovery.label}
                  onClick={() => {
                    if (isPing && !selected) {
                      onChange({ host_discovery: ["-Pn"] });
                    } else {
                      onChange({ host_discovery: toggleArray(config.host_discovery, discovery.flag) });
                    }
                  }}
                  className={cn("chip", selected && "chip-active")}
                >
                  {discovery.flag}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 text-[9px] leading-relaxed text-slate-600">
            {config.host_discovery.includes("-Pn")
              ? "All hosts treated as online. Fast, but discovery data is synthetic."
              : "Nmap probes each target before port scanning. Combine methods for noisy networks."}
          </p>
        </Section>

        <Section icon={<Network className="h-3 w-3" />} title="Ports & fingerprinting" defaultOpen>
          <div className="grid grid-cols-4 gap-1 rounded-lg border border-ink-700 bg-ink-900 p-0.5">
            {(
              [
                { value: "default", label: "Top 1k" },
                { value: "top", label: "Top N" },
                { value: "all", label: "All" },
                { value: "custom", label: "Custom" },
              ] as const
            ).map((mode) => (
              <button
                key={mode.value}
                type="button"
                onClick={() => onChange({ port_mode: mode.value })}
                className={cn(
                  "rounded-md py-1.5 text-[10px] font-semibold transition",
                  config.port_mode === mode.value
                    ? "bg-ink-700 text-forge-200 shadow-sm"
                    : "text-slate-500 hover:text-slate-300",
                )}
              >
                {mode.label}
              </button>
            ))}
          </div>

          {config.port_mode === "top" ? (
            <div className="mt-2">
              <FieldLabel>Top ports</FieldLabel>
              <input
                type="number"
                min={1}
                max={65535}
                value={config.top_ports}
                onChange={(event) =>
                  onChange({ top_ports: Math.max(1, Math.min(65535, Number(event.target.value) || 1000)) })
                }
                className="field-mono"
              />
            </div>
          ) : null}

          {config.port_mode === "custom" ? (
            <div className="mt-2">
              <FieldLabel>Port specification</FieldLabel>
              <input
                value={config.port_spec}
                onChange={(event) => onChange({ port_spec: event.target.value })}
                placeholder="22,80,443,8000-8100,U:161"
                spellCheck={false}
                className="field-mono"
              />
              <p className="mt-1 text-[9px] text-slate-600">
                Supports ranges, comma lists, and T:/U:/S: protocol prefixes.
              </p>
            </div>
          ) : null}

          {config.mode === "two-stage" ? (
            <div className="mt-3 flex items-start justify-between gap-3 rounded-lg border border-ink-700/70 bg-ink-800/40 px-2.5 py-2">
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-slate-300">
                  UDP discovery
                  {!canUseRoot ? <Lock className="h-2.5 w-2.5 text-amber-400/70" /> : null}
                </div>
                <p className="mt-0.5 text-[9px] leading-relaxed text-slate-600">
                  Scan UDP ports required by enabled UDP rules in Stage 1.
                  {!elevated && elevationAvailable ? " Requires pkexec approval." : ""}
                </p>
              </div>
              <Toggle
                checked={config.udp_discovery}
                disabled={!canUseRoot}
                size="sm"
                onChange={(value) => onChange({ udp_discovery: value })}
              />
            </div>
          ) : null}

          <div className="mt-3 space-y-2.5 border-t border-ink-700/50 pt-3">
            <ToggleRow
              label="Service detection"
              hint="-sV · probe banners and build CPEs"
              checked={config.service_detection}
              onChange={(value) => onChange({ service_detection: value })}
            />
            {config.service_detection ? (
              <div className="rounded-lg border border-ink-700/60 bg-ink-900/40 px-2.5 py-2">
                <div className="flex items-center justify-between">
                  <FieldLabel className="mb-0">Version intensity</FieldLabel>
                  <span className="font-mono text-[10px] tabular-nums text-forge-300">
                    {config.version_intensity}/9
                  </span>
                </div>
                <input
                  type="range"
                  min={0}
                  max={9}
                  step={1}
                  value={config.version_intensity}
                  onChange={(event) => onChange({ version_intensity: Number(event.target.value) })}
                  className="forge-range mt-2"
                />
                <div className="mt-2 flex items-center gap-3">
                  <Checkbox
                    label="Light"
                    checked={config.version_light}
                    onChange={(value) => onChange({ version_light: value, version_all: value ? false : config.version_all })}
                  />
                  <Checkbox
                    label="Try all probes"
                    checked={config.version_all}
                    onChange={(value) => onChange({ version_all: value, version_light: value ? false : config.version_light })}
                  />
                </div>
              </div>
            ) : null}
            <ToggleRow
              label="Default NSE scripts"
              hint="-sC · run the default category"
              checked={config.default_scripts}
              onChange={(value) => onChange({ default_scripts: value })}
            />
            <ToggleRow
              label="OS detection"
              hint="-O · TCP/IP fingerprinting"
              checked={config.os_detection}
              disabled={!canUseRoot}
              lock={!canUseRoot}
              onChange={(value) => onChange({ os_detection: value, osscan_guess: value ? config.osscan_guess : false })}
            />
            {config.os_detection ? (
              <ToggleRow
                label="Aggressive OS guesses"
                hint="--osscan-guess · more matches, lower confidence"
                checked={config.osscan_guess}
                onChange={(value) => onChange({ osscan_guess: value })}
                indent
              />
            ) : null}
          </div>
        </Section>
          </>
        ) : null}

        {view === "timing" ? (
          <>
        <Section icon={<Timer className="h-3 w-3" />} title="Timing & performance" defaultOpen>
          <div className="grid grid-cols-6 gap-1">
            {[0, 1, 2, 3, 4, 5].map((level) => (
              <button
                key={level}
                type="button"
                title={TIMING_LABELS[level]}
                onClick={() => onChange({ timing: level })}
                className={cn(
                  "rounded-md border py-1.5 font-mono text-[10px] font-semibold transition",
                  config.timing === level
                    ? "border-forge-400/40 bg-forge-400/10 text-forge-200"
                    : "border-ink-700 bg-ink-900/60 text-slate-500 hover:border-slate-600 hover:text-slate-300",
                )}
              >
                T{level}
              </button>
            ))}
          </div>
          <p className="mt-1.5 font-mono text-[9px] uppercase tracking-wider text-slate-600">
            T{config.timing} · {TIMING_LABELS[config.timing]}
          </p>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <NumberField
              label="Min rate"
              value={config.min_rate}
              placeholder="packets/s"
              onChange={(value) => onChange({ min_rate: value })}
            />
            <NumberField
              label="Max rate"
              value={config.max_rate}
              placeholder="packets/s"
              onChange={(value) => onChange({ max_rate: value })}
            />
            <NumberField
              label="Max retries"
              value={config.max_retries}
              placeholder="nmap default"
              onChange={(value) => onChange({ max_retries: value })}
            />
            <div>
              <FieldLabel>Host timeout</FieldLabel>
              <input
                value={config.host_timeout}
                onChange={(event) => onChange({ host_timeout: event.target.value })}
                placeholder="30m"
                spellCheck={false}
                className="field-mono"
              />
            </div>
          </div>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <div>
              <FieldLabel>Scan delay</FieldLabel>
              <input
                value={config.scan_delay}
                onChange={(event) => onChange({ scan_delay: event.target.value })}
                placeholder="100ms"
                spellCheck={false}
                className="field-mono"
              />
            </div>
            <div className="flex items-end pb-1">
              <Checkbox
                label="Script trace"
                checked={config.script_trace}
                onChange={(value) => onChange({ script_trace: value })}
              />
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between rounded-lg border border-ink-700/60 bg-ink-900/40 px-2.5 py-2">
            <div>
              <div className="text-[10.5px] font-medium text-slate-300">Traceroute</div>
              <div className="font-mono text-[9px] text-slate-600">--traceroute · capture paths for Host Details</div>
            </div>
            <Toggle
              checked={hasTraceroute}
              size="sm"
              onChange={(value) =>
                onChange({
                  extra_args: value
                    ? [...config.extra_args.filter((arg) => arg !== "--traceroute"), "--traceroute"]
                    : config.extra_args.filter((arg) => arg !== "--traceroute"),
                })
              }
            />
          </div>
        </Section>

        <Section icon={<Shield className="h-3 w-3" />} title="Evasion & packet shaping" defaultOpen={false}>
          <div className="grid grid-cols-2 gap-2">
            <div className="col-span-2 flex items-center justify-between rounded-lg border border-ink-700/60 bg-ink-900/40 px-2.5 py-2">
              <div>
                <div className="text-[10.5px] font-medium text-slate-300">Fragment packets</div>
                <div className="font-mono text-[9px] text-slate-600">-f · split TCP headers</div>
              </div>
              <Toggle
                checked={config.fragment}
                disabled={!canUseRoot}
                size="sm"
                onChange={(value) => onChange({ fragment: value })}
              />
            </div>
            <div>
              <FieldLabel>MTU</FieldLabel>
              <select
                value={config.mtu ?? ""}
                onChange={(event) =>
                  onChange({ mtu: event.target.value ? Number(event.target.value) : null })
                }
                className="field-mono"
              >
                <option value="">default</option>
                <option value="8">8</option>
                <option value="16">16</option>
                <option value="24">24</option>
                <option value="32">32</option>
              </select>
            </div>
            <div>
              <FieldLabel>Data length</FieldLabel>
              <NumberField
                label=""
                value={config.data_length}
                placeholder="bytes"
                onChange={(value) => onChange({ data_length: value })}
              />
            </div>
            <div>
              <FieldLabel>Decoys</FieldLabel>
              <input
                value={config.decoys}
                onChange={(event) => onChange({ decoys: event.target.value })}
                placeholder="RND:5,10.0.0.4"
                spellCheck={false}
                className="field-mono"
              />
            </div>
            <div>
              <FieldLabel>Source port</FieldLabel>
              <input
                value={config.source_port}
                onChange={(event) => onChange({ source_port: event.target.value })}
                placeholder="53"
                spellCheck={false}
                className="field-mono"
              />
            </div>
            <div className="col-span-2">
              <FieldLabel>Spoof MAC</FieldLabel>
              <input
                value={config.spoof_mac}
                onChange={(event) => onChange({ spoof_mac: event.target.value })}
                placeholder="0 · vendor prefix · aa:bb:cc:dd:ee:ff"
                spellCheck={false}
                className="field-mono"
              />
            </div>
          </div>
          <div className="mt-2 flex items-center justify-between rounded-lg border border-ink-700/60 bg-ink-900/40 px-2.5 py-2">
            <div>
              <div className="text-[10.5px] font-medium text-slate-300">Packet trace</div>
              <div className="font-mono text-[9px] text-slate-600">--packet-trace · verbose wire log</div>
            </div>
            <Toggle
              checked={config.packet_trace}
              size="sm"
              onChange={(value) => onChange({ packet_trace: value })}
            />
          </div>
          {!elevated ? (
            <p className="mt-2 flex items-start gap-1.5 text-[9px] leading-relaxed text-amber-300/70">
              <Lock className="mt-0.5 h-2.5 w-2.5 shrink-0" />
              {elevationAvailable
                ? "Fragment, decoy, source-port, and MAC options need root; pkexec will request approval when you run."
                : "Fragment, decoy, source-port, and MAC options require root. Install pkexec to enable them."}
            </p>
          ) : null}
        </Section>
          </>
        ) : null}

        {view === "flags" ? (
          <>
        <Section icon={<Waypoints className="h-3 w-3" />} title="Additional Nmap arguments" defaultOpen={false}>
          <textarea
            value={config.extra_args.join(" ")}
            onChange={(event) => onChange({ extra_args: event.target.value.split(/\s+/).filter(Boolean) })}
            placeholder="--reason --open"
            spellCheck={false}
            rows={3}
            className="field-mono resize-y"
          />
          <p className="mt-1 text-[9px] leading-relaxed text-slate-600">
            Space-separated passthrough flags. Output, input-list, and stylesheet flags are blocked for
            safety.
          </p>
        </Section>
          </>
        ) : null}

        {options?.elevated ? (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-emerald-400/15 bg-emerald-400/[0.04] px-2.5 py-2 text-[9px] text-emerald-300/80">
            <Sparkles className="h-3 w-3 shrink-0" />
            Elevated backend detected — raw scans, OS detection, and UDP are available.
          </div>
        ) : options?.can_elevate ? (
          <div className="mt-4 flex items-center gap-2 rounded-lg border border-sky-400/15 bg-sky-400/[0.04] px-2.5 py-2 text-[9px] text-sky-300/80">
            <Sparkles className="h-3 w-3 shrink-0" />
            pkexec detected — root-only options will request administrator approval per scan.
          </div>
        ) : null}

        <div className="mt-4 flex items-center gap-2 text-[9px] text-slate-700">
          <Gauge className="h-3 w-3" />
          Every control compiles into the command above. Apply CLI edits to sync backwards.
        </div>
      </div>
    </div>
  );
}

function Section({
  icon,
  title,
  children,
  defaultOpen = true,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
  defaultOpen?: boolean;
}) {
  const [open, setOpen] = useState(defaultOpen);
  return (
    <section className="border-b border-ink-700/50 py-2.5 last:border-b-0">
      <button
        type="button"
        onClick={() => setOpen(!open)}
        className="group flex w-full items-center justify-between py-0.5 text-left"
      >
        <span className="flex items-center gap-2">
          <span className="text-forge-400/70">{icon}</span>
          <span className="text-[10.5px] font-semibold uppercase tracking-[0.1em] text-slate-400 group-hover:text-slate-300">
            {title}
          </span>
        </span>
        <ChevronDown
          className={cn("h-3 w-3 text-slate-600 transition-transform", open && "rotate-180")}
        />
      </button>
      {open ? <div className="mt-2.5 animate-fade-up">{children}</div> : null}
    </section>
  );
}

function FieldLabel({ children, className }: { children: ReactNode; className?: string }) {
  return <div className={cn("micro-label mb-1", className)}>{children}</div>;
}

function NumberField({
  label,
  value,
  placeholder,
  onChange,
}: {
  label: string;
  value: number | null;
  placeholder?: string;
  onChange: (value: number | null) => void;
}) {
  return (
    <div>
      {label ? <FieldLabel>{label}</FieldLabel> : null}
      <input
        type="number"
        min={0}
        value={value ?? ""}
        placeholder={placeholder}
        onChange={(event) => {
          const raw = event.target.value;
          onChange(raw === "" ? null : Math.max(0, Number(raw)));
        }}
        className="field-mono"
      />
    </div>
  );
}

function ToggleRow({
  label,
  hint,
  checked,
  onChange,
  disabled = false,
  lock = false,
  indent = false,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: (value: boolean) => void;
  disabled?: boolean;
  lock?: boolean;
  indent?: boolean;
}) {
  return (
    <div className={cn("flex items-center justify-between gap-2", indent && "ml-3 border-l border-ink-700/60 pl-2.5")}>
      <div className="min-w-0">
        <div className="flex items-center gap-1.5 text-[10.5px] font-medium text-slate-300">
          {label}
          {lock ? <Lock className="h-2.5 w-2.5 text-amber-400/60" /> : null}
        </div>
        {hint ? <div className="font-mono text-[9px] text-slate-600">{hint}</div> : null}
      </div>
      <Toggle checked={checked} disabled={disabled} size="sm" onChange={onChange} />
    </div>
  );
}

function Checkbox({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (value: boolean) => void;
}) {
  return (
    <label className="flex cursor-pointer items-center gap-1.5 text-[10px] text-slate-400 hover:text-slate-300">
      <input
        type="checkbox"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
        className="forge-check h-3 w-3 rounded border-ink-700 bg-ink-900"
      />
      {label}
    </label>
  );
}
