import { DEFAULT_CONFIG } from "./constants";
import type { ScanConfig } from "../types";

export interface ScanProfile {
  id: string;
  label: string;
  description: string;
  build: (target: string) => ScanConfig;
}

function base(target: string): ScanConfig {
  return {
    ...(JSON.parse(JSON.stringify(DEFAULT_CONFIG)) as ScanConfig),
    target,
  };
}

function variant(target: string, patch: Partial<ScanConfig>): ScanConfig {
  const config = base(target);
  return {
    ...config,
    ...patch,
    target,
    scan_techniques: patch.scan_techniques ? [...patch.scan_techniques] : config.scan_techniques,
    host_discovery: patch.host_discovery ? [...patch.host_discovery] : config.host_discovery,
    scripts: patch.scripts ? [...patch.scripts] : config.scripts,
    script_args: patch.script_args ? { ...patch.script_args } : config.script_args,
    extra_args: patch.extra_args ? [...patch.extra_args] : config.extra_args,
    rules: patch.rules
      ? patch.rules.map((rule) => ({
          ...rule,
          ports: [...rule.ports],
          scripts: [...rule.scripts],
        }))
      : config.rules,
  };
}

export const SCAN_PROFILES: ScanProfile[] = [
  {
    id: "quick",
    label: "Quick Sweep",
    description: "Fast TCP connect scan of the top 100 ports. No service or NSE probes.",
    build: (target) =>
      variant(target, {
        mode: "single",
        scan_techniques: ["-sT"],
        host_discovery: ["-Pn"],
        port_mode: "top",
        top_ports: 100,
        service_detection: false,
        default_scripts: false,
        auto_rules: false,
        timing: 4,
      }),
  },
  {
    id: "deep",
    label: "Two-Stage Deep Enum",
    description: "Full TCP port sweep, followed by per-host version detection and adaptive NSE rules.",
    build: (target) =>
      variant(target, {
        mode: "two-stage",
        scan_techniques: ["-sT"],
        host_discovery: ["-Pn"],
        port_mode: "all",
        service_detection: true,
        default_scripts: true,
        auto_rules: true,
        version_intensity: 7,
        timing: 4,
      }),
  },
  {
    id: "full",
    label: "Full Port + NSE Discovery",
    description: "Every TCP port with service detection, default NSE scripts, and port-triggered rules.",
    build: (target) =>
      variant(target, {
        mode: "single",
        scan_techniques: ["-sT"],
        host_discovery: ["-Pn"],
        port_mode: "all",
        service_detection: true,
        default_scripts: true,
        auto_rules: true,
        version_intensity: 7,
        timing: 4,
      }),
  },
  {
    id: "smb",
    label: "SMB / AD Enum",
    description: "Domain and SMB ports with enumeration scripts for shares, users, and security mode.",
    build: (target) =>
      variant(target, {
        mode: "single",
        scan_techniques: ["-sT"],
        host_discovery: ["-Pn"],
        port_mode: "custom",
        port_spec: "53,88,139,389,445,464,636,3268,3269,3389",
        service_detection: true,
        default_scripts: false,
        auto_rules: false,
        scripts: [
          "smb-enum-shares",
          "smb-enum-users",
          "smb-security-mode",
          "smb-os-discovery",
          "ldap-rootdse",
        ],
      }),
  },
  {
    id: "web",
    label: "Web Enum",
    description: "HTTP/HTTPS ports with headers, titles, methods, paths, and TLS cipher enumeration.",
    build: (target) =>
      variant(target, {
        mode: "single",
        scan_techniques: ["-sT"],
        host_discovery: ["-Pn"],
        port_mode: "custom",
        port_spec: "80,443,8000,8008,8080,8081,8443,8888",
        service_detection: true,
        default_scripts: false,
        auto_rules: false,
        scripts: ["http-enum", "http-headers", "http-title", "http-methods", "ssl-enum-ciphers"],
      }),
  },
  {
    id: "udp",
    label: "UDP Top 100",
    description: "UDP scan of the top 100 ports with service detection. Requires root or pkexec.",
    build: (target) =>
      variant(target, {
        mode: "single",
        scan_techniques: ["-sU"],
        host_discovery: ["-Pn"],
        port_mode: "top",
        top_ports: 100,
        service_detection: true,
        default_scripts: false,
        auto_rules: false,
        timing: 4,
      }),
  },
];

export const CUSTOM_PROFILE: ScanProfile = {
  id: "custom",
  label: "Custom Configuration",
  description: "Use the flags, scripts, and rules currently open in the options drawer.",
  build: (target) => base(target),
};

export const ALL_PROFILES = [...SCAN_PROFILES, CUSTOM_PROFILE];

export function profileFor(id: string): ScanProfile {
  return ALL_PROFILES.find((profile) => profile.id === id) ?? CUSTOM_PROFILE;
}

export function buildProfileConfig(id: string, current: ScanConfig): ScanConfig {
  const profile = profileFor(id);
  return profile.id === "custom" ? current : profile.build(current.target);
}
