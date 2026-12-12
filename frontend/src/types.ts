export type ScanMode = "single" | "two-stage";
export type ScanStatus =
  | "queued"
  | "running"
  | "paused"
  | "stopping"
  | "completed"
  | "failed"
  | "stopped"
  | string;

export type PortMode = "default" | "all" | "top" | "custom";
export type Protocol = "tcp" | "udp";

export interface PortRule {
  id: string;
  label: string;
  protocol: Protocol;
  ports: number[];
  scripts: string[];
  enabled: boolean;
  builtin?: boolean;
}

export interface ScanConfig {
  mode: ScanMode;
  target: string;
  scan_techniques: string[];
  host_discovery: string[];
  port_mode: PortMode;
  top_ports: number;
  port_spec: string;
  service_detection: boolean;
  default_scripts: boolean;
  version_intensity: number;
  version_light: boolean;
  version_all: boolean;
  os_detection: boolean;
  osscan_guess: boolean;
  timing: number;
  min_rate: number | null;
  max_rate: number | null;
  max_retries: number | null;
  host_timeout: string;
  scan_delay: string;
  fragment: boolean;
  mtu: number | null;
  decoys: string;
  source_port: string;
  data_length: number | null;
  spoof_mac: string;
  scripts: string[];
  script_args: Record<string, string>;
  script_trace: boolean;
  packet_trace: boolean;
  rules: PortRule[];
  auto_rules: boolean;
  udp_discovery: boolean;
  extra_args: string[];
}

export interface NmapInstallHint {
  platform: "windows" | "linux" | "macos" | string;
  label: string;
  command: string;
}

export interface NmapInfo {
  available: boolean;
  path: string;
  version: string | null;
  full: string;
  install_help: NmapInstallHint[];
  message: string;
}

export interface SystemInfo {
  app: string;
  version: string;
  platform: string;
  platform_key: "windows" | "linux" | "macos" | string;
  platform_release: string;
  python: string;
  frozen: boolean;
  elevated: boolean;
  can_elevate: boolean;
  pkexec: { available: boolean; path: string | null };
  euid: number | null;
  nmap: NmapInfo;
  data_directory: string;
  log_directory: string;
  script_directories: string[];
  custom_script_directory: string;
  script_count: number;
  capabilities: Record<string, boolean>;
}

export interface TechniqueOption {
  flag: string;
  label: string;
  requires_root: boolean;
}

export interface CommandOptions {
  scan_techniques: TechniqueOption[];
  host_discovery: { flag: string; label: string }[];
  categories: string[];
  timing: { value: number; label: string }[];
  default_rules: PortRule[];
  elevated: boolean;
  can_elevate: boolean;
  port_modes: { value: PortMode; label: string }[];
}

export interface CommandPreview {
  command: string;
  stage1: string | null;
  stage2: string | null;
  warnings: string[];
  requires_root: boolean;
  elevated: boolean;
  can_elevate: boolean;
  nmap_found: boolean;
}

export interface CommandParseResult {
  config: ScanConfig;
  preview: CommandPreview;
  normalized_command: string;
}

export interface ScriptArg {
  name: string;
  description: string;
  type: "string" | "number" | "boolean" | "select";
  default: string | null;
  choices: string[];
  secret: boolean;
  placeholder: string | null;
}

export interface NseScriptSummary {
  id: string;
  filename: string;
  categories: string[];
  description: string;
  args_count: number;
  custom: boolean;
}

export interface NseScriptDetail extends NseScriptSummary {
  author: string;
  license: string;
  usage: string;
  args: ScriptArg[];
  source: string;
}

export interface NseSearchResponse {
  scripts: NseScriptSummary[];
  total: number;
  categories: Record<string, number>;
  expression_error: string | null;
}

export interface ScriptElement {
  type: "elem" | "table";
  key?: string;
  value?: string;
  children?: ScriptElement[];
}

export interface ScriptResult {
  id: string;
  output: string;
  elements: ScriptElement[];
  source?: string;
  stage?: number;
}

export interface ServiceInfo {
  name: string;
  product: string;
  version: string;
  extrainfo: string;
  tunnel: string;
  method: string;
  conf: number;
  cpes: string[];
}

export interface PortResult {
  id: number;
  protocol: Protocol;
  port: number;
  state: string;
  reason: string;
  stage: number;
  service: ServiceInfo;
  scripts: ScriptResult[];
}

export interface OsClass {
  type: string;
  vendor: string;
  osfamily: string;
  osgen: string;
  accuracy: number;
  cpes: string[];
}

export interface OsMatch {
  name: string;
  accuracy: number;
  classes: OsClass[];
}

export interface Hostname {
  name: string;
  type: string;
}

export interface HostResult {
  id: number;
  scan_id: string;
  host_key: string;
  state: string;
  ip_address: string | null;
  ipv6_address: string | null;
  mac_address: string | null;
  mac_vendor: string | null;
  hostnames: Hostname[];
  os: OsMatch[];
  uptime: { seconds?: number | null; lastboot?: string | null };
  latency: number | null;
  stage: number;
  ports: PortResult[];
  scripts: ScriptResult[];
}

export interface Stage2Plan {
  host: string;
  ports: string;
  tcp_ports: number[];
  udp_ports: number[];
  scripts: string[];
  auto_scripts: string[];
}

export interface ScanCounts {
  hosts: number;
  ports: number;
  scripts: number;
  services?: number;
}

export interface RunSummary {
  hosts_up?: number;
  hosts_total?: number;
  open_ports?: number;
  scripts?: number;
  os_matches?: number;
  finished_at?: string | null;
  elapsed?: number | null;
  exit?: string;
  started_at?: string;
  args?: string;
  version?: string;
}

export interface ScanSummary {
  stage1?: RunSummary;
  stage2?: RunSummary;
  counts?: ScanCounts;
  stage2_plans?: Stage2Plan[];
  stage2_failures?: number;
  [key: string]: unknown;
}

export interface ScanRecord {
  id: string;
  workspace_id: string;
  workspace_name?: string;
  label: string;
  mode: ScanMode;
  status: ScanStatus;
  target: string;
  config: ScanConfig;
  command: string;
  stage: number;
  progress: number;
  hosts_up: number;
  open_ports: number;
  started_at: string | null;
  finished_at: string | null;
  exit_code: number | null;
  raw_output?: string;
  error: string | null;
  summary: ScanSummary;
  created_at: string;
  has_stage1_xml?: boolean;
  has_stage2_xml?: boolean;
  has_output?: boolean;
  counts?: ScanCounts;
  hosts?: HostResult[];
}

export interface ScanListResponse {
  scans: ScanRecord[];
  total: number;
}

export interface Workspace {
  id: string;
  name: string;
  description: string;
  created_at: string;
  updated_at: string;
  scan_count: number;
}

export interface ScanSocketEvent {
  type: string;
  data: Record<string, unknown>;
  ts: string | null;
}

export interface StageEventData {
  stage: number;
  label?: string;
  command?: string;
  status?: string;
  host?: string;
  index?: number;
  total?: number;
  hosts_with_ports?: number;
  plan?: Stage2Plan;
}

export interface StatsEventData {
  raw?: string;
  stage?: number;
  percent?: number;
  remaining?: string;
  task?: string;
  progress?: number;
  hosts_completed?: number;
  hosts_up?: number;
  elapsed?: number;
  eta?: string;
}

export interface DiffChange {
  field: string;
  before: string;
  after: string;
}

export interface HostDiff {
  host_key: string;
  ip_address: string | null;
  hostnames: Hostname[];
  os: OsMatch[];
  ports?: Record<string, PortResult>;
  scripts?: string[];
  status: "added" | "removed" | "changed" | "unchanged";
  in_base: boolean;
  in_compare: boolean;
  added_ports: string[];
  removed_ports: string[];
  changed_ports: { port: string; changes: DiffChange[] }[];
}

export interface CompareResult {
  base: { id: string; label: string; created_at: string; summary: ScanSummary };
  compare: { id: string; label: string; created_at: string; summary: ScanSummary };
  summary: {
    hosts_added: number;
    hosts_removed: number;
    hosts_changed: number;
    ports_added: number;
    ports_removed: number;
    services_changed: number;
  };
  hosts: HostDiff[];
}

export interface TerminalLine {
  text: string;
  stage?: number | null;
  ts?: string;
}

export interface RawResult {
  xml: string;
  logs: string;
  stage: number | null;
}

export interface ToastMessage {
  id: number;
  title: string;
  message?: string;
  kind: "success" | "error" | "info";
}
