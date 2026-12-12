import type { PortRule, ScanConfig } from "../types";

export const CATEGORY_STYLES: Record<string, string> = {
  safe: "border-emerald-400/25 bg-emerald-400/10 text-emerald-300",
  discovery: "border-sky-400/25 bg-sky-400/10 text-sky-300",
  vuln: "border-rose-400/25 bg-rose-400/10 text-rose-300",
  intrusive: "border-amber-400/25 bg-amber-400/10 text-amber-300",
  auth: "border-violet-400/25 bg-violet-400/10 text-violet-300",
  brute: "border-orange-400/25 bg-orange-400/10 text-orange-300",
  default: "border-slate-400/20 bg-slate-400/10 text-slate-300",
  version: "border-cyan-400/25 bg-cyan-400/10 text-cyan-300",
  exploit: "border-red-400/25 bg-red-400/10 text-red-300",
  dos: "border-red-500/25 bg-red-500/10 text-red-300",
  fuzzer: "border-fuchsia-400/25 bg-fuchsia-400/10 text-fuchsia-300",
  external: "border-blue-400/25 bg-blue-400/10 text-blue-300",
  broadcast: "border-indigo-400/25 bg-indigo-400/10 text-indigo-300",
  malware: "border-red-500/25 bg-red-500/10 text-red-300",
  uncategorized: "border-slate-500/20 bg-slate-500/10 text-slate-400",
};

export const SERVICE_STYLES: Record<string, string> = {
  HTTP: "border-sky-400/25 bg-sky-400/10 text-sky-300",
  "SSL/TLS": "border-teal-400/25 bg-teal-400/10 text-teal-300",
  SMB: "border-orange-400/25 bg-orange-400/10 text-orange-300",
  SSH: "border-violet-400/25 bg-violet-400/10 text-violet-300",
  DNS: "border-cyan-400/25 bg-cyan-400/10 text-cyan-300",
  SNMP: "border-lime-400/25 bg-lime-400/10 text-lime-300",
  Database: "border-rose-400/25 bg-rose-400/10 text-rose-300",
  Mail: "border-amber-400/25 bg-amber-400/10 text-amber-300",
  Remote: "border-indigo-400/25 bg-indigo-400/10 text-indigo-300",
  Host: "border-slate-400/20 bg-slate-400/10 text-slate-300",
  Other: "border-slate-400/20 bg-slate-400/10 text-slate-300",
};

export const DEFAULT_RULES: PortRule[] = [
  {
    id: "web-http",
    label: "HTTP / HTTPS surface",
    protocol: "tcp",
    ports: [80, 443, 8080, 8443],
    scripts: ["http-enum", "http-headers", "http-title", "ssl-enum-ciphers"],
    enabled: true,
    builtin: true,
  },
  {
    id: "smb-surface",
    label: "SMB enumeration",
    protocol: "tcp",
    ports: [139, 445],
    scripts: ["smb-enum-shares", "smb-enum-users", "smb-security-mode"],
    enabled: true,
    builtin: true,
  },
  {
    id: "snmp-surface",
    label: "SNMP enumeration",
    protocol: "udp",
    ports: [161],
    scripts: ["snmp-info", "snmp-interfaces"],
    enabled: true,
    builtin: true,
  },
  {
    id: "ssh-surface",
    label: "SSH fingerprint",
    protocol: "tcp",
    ports: [22],
    scripts: ["ssh-auth-methods", "ssh-hostkey"],
    enabled: false,
    builtin: true,
  },
];

export const DEFAULT_CONFIG: ScanConfig = {
  mode: "single",
  target: "",
  scan_techniques: ["-sT"],
  host_discovery: ["-Pn"],
  port_mode: "default",
  top_ports: 1000,
  port_spec: "",
  service_detection: true,
  default_scripts: false,
  version_intensity: 7,
  version_light: false,
  version_all: false,
  os_detection: false,
  osscan_guess: false,
  timing: 4,
  min_rate: null,
  max_rate: null,
  max_retries: null,
  host_timeout: "",
  scan_delay: "",
  fragment: false,
  mtu: null,
  decoys: "",
  source_port: "",
  data_length: null,
  spoof_mac: "",
  scripts: [],
  script_args: {},
  script_trace: false,
  packet_trace: false,
  rules: DEFAULT_RULES,
  auto_rules: true,
  udp_discovery: false,
  extra_args: [],
};

export const TIMING_LABELS: Record<number, string> = {
  0: "Paranoid",
  1: "Sneaky",
  2: "Polite",
  3: "Normal",
  4: "Aggressive",
  5: "Insane",
};

export const RAW_TECHNIQUES = new Set(["-sS", "-sU", "-sA", "-sN", "-sF", "-sX", "-sO"]);

export const SERVICE_FAMILIES = [
  "All",
  "HTTP",
  "SSL/TLS",
  "SMB",
  "SSH",
  "DNS",
  "SNMP",
  "Database",
  "Mail",
  "Remote",
  "Host",
  "Other",
] as const;

export const NSE_CATEGORY_ORDER = [
  "safe",
  "default",
  "discovery",
  "version",
  "auth",
  "vuln",
  "intrusive",
  "brute",
  "exploit",
  "fuzzer",
  "dos",
  "broadcast",
  "external",
  "malware",
];

export const CUSTOM_NSE_TEMPLATE = `local shortport = require "shortport"
local stdnse = require "stdnse"

description = [[
NmapForge custom script.

Replace this description with what the script enumerates.
]]

author = "NmapForge"
license = "Same as Nmap--See https://nmap.org/book/man-legal.html"
categories = {"safe", "discovery"}

-- @args nmapforge-custom.path Request path to inspect. Default: /
-- @output
-- PORT   STATE SERVICE
-- 80/tcp open  http
-- |_http-nmapforge: discovered something useful

portrule = shortport.http

action = function(host, port)
  local path = stdnse.get_script_args(SCRIPT_NAME .. ".path") or "/"
  local response = http.get(host, port, path)
  if response and response.status then
    return ("HTTP %d on %s"):format(response.status, path)
  end
  return nil
end
`;
