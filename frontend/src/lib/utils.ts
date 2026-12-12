export function cn(...values: Array<string | false | null | undefined>): string {
  return values.filter(Boolean).join(" ");
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(date);
}

export function formatFullDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return date.toLocaleString();
}

export function timeAgo(value: string | null | undefined): string {
  if (!value) return "never";
  const date = new Date(value).getTime();
  if (Number.isNaN(date)) return "unknown";
  const seconds = Math.max(0, Math.floor((Date.now() - date) / 1000));
  if (seconds < 45) return "just now";
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`;
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`;
  if (seconds < 604800) return `${Math.floor(seconds / 86400)}d ago`;
  return formatDate(value);
}

export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || Number.isNaN(seconds)) return "—";
  const value = Math.max(0, Math.round(seconds));
  if (value < 60) return `${value}s`;
  const minutes = Math.floor(value / 60);
  const rest = value % 60;
  if (minutes < 60) return `${minutes}m ${rest}s`;
  const hours = Math.floor(minutes / 60);
  return `${hours}h ${minutes % 60}m`;
}

export function formatPortRange(ports: number[]): string {
  if (!ports.length) return "—";
  const sorted = [...ports].sort((a, b) => a - b);
  const ranges: string[] = [];
  let start = sorted[0];
  let previous = sorted[0];
  for (let i = 1; i <= sorted.length; i += 1) {
    const current = sorted[i];
    if (current !== previous + 1) {
      ranges.push(start === previous ? `${start}` : `${start}-${previous}`);
      start = current;
    }
    previous = current;
  }
  return ranges.join(", ");
}

export function parsePortList(value: string): number[] {
  const ports = new Set<number>();
  for (const part of value.split(/[,\s]+/)) {
    if (!part) continue;
    if (part.includes("-")) {
      const [startRaw, endRaw] = part.split("-", 2);
      const start = Number.parseInt(startRaw, 10);
      const end = Number.parseInt(endRaw, 10);
      if (!Number.isFinite(start) || !Number.isFinite(end)) continue;
      for (let port = Math.max(1, start); port <= Math.min(65535, end); port += 1) {
        ports.add(port);
      }
    } else {
      const port = Number.parseInt(part, 10);
      if (Number.isFinite(port) && port >= 1 && port <= 65535) ports.add(port);
    }
  }
  return [...ports].sort((a, b) => a - b);
}

export function quoteScriptArg(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
}

export function compileScriptArgs(args: Record<string, string>): string {
  return Object.entries(args)
    .map(([key, value]) => `${key}=${quoteScriptArg(value)}`)
    .join(",");
}

export function categoryLabel(category: string): string {
  return category.replace(/_/g, " ");
}

export function truncate(value: string, length = 120): string {
  if (value.length <= length) return value;
  return `${value.slice(0, length - 1).trimEnd()}…`;
}

export function downloadUrl(url: string): void {
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export function splitLogLines(logs: string): { text: string; stage?: number | null }[] {
  return logs
    .split(/\r?\n/)
    .filter((line, index, array) => line.length > 0 || index < array.length - 1)
    .map((text) => ({ text }));
}

export function countMatches(text: string, query: string): boolean {
  return text.toLocaleLowerCase().includes(query.toLocaleLowerCase());
}

export function csv(value: string): string[] {
  return value
    .split(",")
    .map((part) => part.trim())
    .filter(Boolean);
}

export function statusColor(status: string): string {
  switch (status) {
    case "running":
      return "text-signal";
    case "paused":
      return "text-amber-300";
    case "queued":
      return "text-cyan-300";
    case "stopping":
      return "text-orange-300";
    case "completed":
      return "text-emerald-300";
    case "failed":
      return "text-rose-400";
    case "stopped":
      return "text-slate-400";
    default:
      return "text-slate-400";
  }
}

export function statusDot(status: string): string {
  switch (status) {
    case "running":
      return "bg-signal shadow-[0_0_8px_rgba(74,222,128,.65)]";
    case "paused":
      return "bg-amber-300";
    case "queued":
      return "bg-cyan-300";
    case "stopping":
      return "bg-orange-300";
    case "completed":
      return "bg-emerald-400";
    case "failed":
      return "bg-rose-500";
    default:
      return "bg-slate-600";
  }
}

export function isActiveStatus(status: string | undefined): boolean {
  return Boolean(status && ["queued", "running", "paused", "stopping"].includes(status));
}

export function isTerminalStatus(status: string | undefined): boolean {
  return Boolean(status && ["completed", "failed", "stopped"].includes(status));
}

export function clockTime(date = new Date()): string {
  return date.toLocaleTimeString(undefined, { hour12: false });
}
