import type { PortResult } from "../types";

export interface ServiceFamily {
  id: string;
  label: string;
}

export function serviceFamily(port: Pick<PortResult, "port" | "protocol" | "service">): ServiceFamily {
  const name = `${port.service.name} ${port.service.product}`.toLowerCase();
  const extrainfo = port.service.extrainfo.toLowerCase();

  if (/https|ssl|tls|cert/.test(name) || port.service.tunnel === "ssl" || /ssl|tls/.test(extrainfo)) {
    return { id: "ssl", label: "SSL/TLS" };
  }
  if (/http|nginx|apache|tomcat|jetty|iis|web/.test(name)) {
    return { id: "http", label: "HTTP" };
  }
  if (/smb|netbios|microsoft-ds|samba/.test(name) || [139, 445].includes(port.port)) {
    return { id: "smb", label: "SMB" };
  }
  if (/ssh|openssh/.test(name) || port.port === 22) {
    return { id: "ssh", label: "SSH" };
  }
  if (/domain|dns/.test(name) || port.port === 53) {
    return { id: "dns", label: "DNS" };
  }
  if (/snmp/.test(name) || port.port === 161) {
    return { id: "snmp", label: "SNMP" };
  }
  if (/mysql|postgres|mssql|oracle|mongodb|redis|memcached|couchdb|elastic/.test(name)) {
    return { id: "db", label: "Database" };
  }
  if (/smtp|imap|pop3|mail/.test(name)) {
    return { id: "mail", label: "Mail" };
  }
  if (/rdp|vnc|telnet|rlogin|rsh|x11/.test(name) || [3389, 5900, 23].includes(port.port)) {
    return { id: "remote", label: "Remote" };
  }
  return { id: "other", label: "Other" };
}

export function familyStyle(family: string): string {
  switch (family) {
    case "http":
      return "border-sky-400/30 bg-sky-400/10 text-sky-300";
    case "ssl":
      return "border-teal-400/30 bg-teal-400/10 text-teal-300";
    case "smb":
      return "border-orange-400/30 bg-orange-400/10 text-orange-300";
    case "ssh":
      return "border-violet-400/30 bg-violet-400/10 text-violet-300";
    case "dns":
      return "border-cyan-400/30 bg-cyan-400/10 text-cyan-300";
    case "snmp":
      return "border-lime-400/30 bg-lime-400/10 text-lime-300";
    case "db":
      return "border-rose-400/30 bg-rose-400/10 text-rose-300";
    case "mail":
      return "border-amber-400/30 bg-amber-400/10 text-amber-300";
    case "remote":
      return "border-indigo-400/30 bg-indigo-400/10 text-indigo-300";
    default:
      return "border-slate-400/20 bg-slate-400/10 text-slate-300";
  }
}

export function portTileStyle(port: PortResult): string {
  if (port.state !== "open") {
    return "border-ink-700/60 bg-ink-900/40 text-slate-600";
  }
  const family = serviceFamily(port).id;
  switch (family) {
    case "http":
      return "border-sky-400/25 bg-sky-400/[0.07] text-sky-200 hover:border-sky-400/50";
    case "ssl":
      return "border-teal-400/25 bg-teal-400/[0.07] text-teal-200 hover:border-teal-400/50";
    case "smb":
      return "border-orange-400/25 bg-orange-400/[0.07] text-orange-200 hover:border-orange-400/50";
    case "ssh":
      return "border-violet-400/25 bg-violet-400/[0.07] text-violet-200 hover:border-violet-400/50";
    case "dns":
      return "border-cyan-400/25 bg-cyan-400/[0.07] text-cyan-200 hover:border-cyan-400/50";
    case "snmp":
      return "border-lime-400/25 bg-lime-400/[0.07] text-lime-200 hover:border-lime-400/50";
    case "db":
      return "border-rose-400/25 bg-rose-400/[0.07] text-rose-200 hover:border-rose-400/50";
    case "mail":
      return "border-amber-400/25 bg-amber-400/[0.07] text-amber-200 hover:border-amber-400/50";
    case "remote":
      return "border-indigo-400/25 bg-indigo-400/[0.07] text-indigo-200 hover:border-indigo-400/50";
    default:
      return "border-slate-400/20 bg-slate-400/[0.05] text-slate-200 hover:border-slate-400/40";
  }
}
