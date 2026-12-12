import type {
  CommandOptions,
  CommandParseResult,
  CommandPreview,
  CompareResult,
  NseScriptDetail,
  NseScriptSummary,
  NseSearchResponse,
  RawResult,
  ScanConfig,
  ScanListResponse,
  ScanRecord,
  SystemInfo,
  Workspace,
} from "./types";

const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, "") ?? "/api";

export class ApiError extends Error {
  status: number;
  detail: unknown;

  constructor(message: string, status: number, detail: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.detail = detail;
  }
}

function errorMessage(detail: unknown): string {
  if (typeof detail === "string") return detail;
  if (Array.isArray(detail)) {
    return detail
      .map((item) => {
        if (typeof item === "string") return item;
        if (item && typeof item === "object" && "msg" in item) return String(item.msg);
        return JSON.stringify(item);
      })
      .join(" · ");
  }
  if (detail && typeof detail === "object" && "detail" in detail) {
    return errorMessage((detail as { detail: unknown }).detail);
  }
  return "Request failed.";
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const headers = new Headers(init?.headers);
  if (init?.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");
  const response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  if (!response.ok) {
    let payload: unknown = null;
    try {
      payload = await response.json();
    } catch {
      payload = await response.text();
    }
    const detail =
      payload && typeof payload === "object" && "detail" in payload
        ? (payload as { detail: unknown }).detail
        : payload;
    throw new ApiError(errorMessage(detail), response.status, detail);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export function websocketUrl(scanId: string): string {
  const base = API_BASE.startsWith("http")
    ? API_BASE
    : `${window.location.protocol}//${window.location.host}${API_BASE}`;
  const url = new URL(`${base}/ws/scans/${scanId}`);
  url.protocol = url.protocol === "https:" ? "wss:" : "ws:";
  return url.toString();
}

export const api = {
  systemInfo: () => request<SystemInfo>("/system/info"),
  commandOptions: () => request<CommandOptions>("/command/options"),
  previewCommand: (config: ScanConfig, signal?: AbortSignal) =>
    request<CommandPreview>("/command/preview", {
      method: "POST",
      body: JSON.stringify({ config }),
      signal,
    }),
  parseCommand: (command: string, config: ScanConfig, preserveTarget: boolean) =>
    request<CommandParseResult>("/command/parse", {
      method: "POST",
      body: JSON.stringify({ command, config, preserve_target: preserveTarget }),
    }),

  workspaces: () => request<{ workspaces: Workspace[] }>("/workspaces"),
  createWorkspace: (name: string, description = "") =>
    request<Workspace>("/workspaces", {
      method: "POST",
      body: JSON.stringify({ name, description }),
    }),
  deleteWorkspace: (id: string) =>
    request<{ ok: boolean }>(`/workspaces/${encodeURIComponent(id)}`, { method: "DELETE" }),

  nseScripts: (
    params: {
      q?: string;
      categories?: string[];
      expression?: string;
      limit?: number;
      offset?: number;
    },
    signal?: AbortSignal,
  ) => {
    const search = new URLSearchParams();
    if (params.q) search.set("q", params.q);
    if (params.categories?.length) search.set("categories", params.categories.join(","));
    if (params.expression) search.set("expression", params.expression);
    search.set("limit", String(params.limit ?? 1000));
    search.set("offset", String(params.offset ?? 0));
    return request<NseSearchResponse>(`/nse/scripts?${search.toString()}`, { signal });
  },
  nseScript: (id: string) => request<NseScriptDetail>(`/nse/scripts/${encodeURIComponent(id)}`),
  refreshNse: () =>
    request<{ ok: boolean; script_count: number; directories: string[] }>("/nse/refresh", {
      method: "POST",
    }),
  customScripts: () =>
    request<{ scripts: NseScriptSummary[] }>("/nse/custom"),
  saveCustomScript: (filename: string, content: string) =>
    request<{ ok: boolean; script: NseScriptDetail; filename: string }>("/nse/custom", {
      method: "POST",
      body: JSON.stringify({ filename, content }),
    }),
  deleteCustomScript: (filename: string) =>
    request<{ ok: boolean }>(`/nse/custom/${encodeURIComponent(filename)}`, { method: "DELETE" }),
  validateCustomScript: (filename: string, content: string) =>
    request<{
      ok: boolean;
      exit_code: number;
      output: string;
      metadata: Record<string, unknown> | null;
      warnings: string[];
    }>("/nse/custom/validate", {
      method: "POST",
      body: JSON.stringify({ filename, content }),
    }),
  probeCustomScript: (filename: string, target: string, ports: string, scriptArgs: Record<string, string>) =>
    request<{ ok: boolean; exit_code: number; command: string; output: string }>(
      "/nse/custom/probe",
      {
        method: "POST",
        body: JSON.stringify({ filename, target, ports, script_args: scriptArgs }),
      },
    ),

  startScan: (config: ScanConfig, workspaceId: string, label?: string) =>
    request<ScanRecord>("/scans", {
      method: "POST",
      body: JSON.stringify({ config, workspace_id: workspaceId, label: label || null }),
    }),
  scans: (workspaceId?: string, limit = 100, offset = 0) => {
    const search = new URLSearchParams({ limit: String(limit), offset: String(offset) });
    if (workspaceId) search.set("workspace_id", workspaceId);
    return request<ScanListResponse>(`/scans?${search.toString()}`);
  },
  scanDetail: (id: string) => request<ScanRecord>(`/scans/${id}`),
  scanLogs: (id: string) => request<{ logs: string }>(`/scans/${id}/logs`),
  scanRaw: (id: string, stage?: number) =>
    request<RawResult>(`/scans/${id}/raw${stage ? `?stage=${stage}` : ""}`),
  pauseScan: (id: string) => request<ScanRecord>(`/scans/${id}/pause`, { method: "POST" }),
  resumeScan: (id: string) => request<ScanRecord>(`/scans/${id}/resume`, { method: "POST" }),
  stopScan: (id: string) => request<ScanRecord>(`/scans/${id}/stop`, { method: "POST" }),
  deleteScan: (id: string) => request<{ ok: boolean }>(`/scans/${id}`, { method: "DELETE" }),
  compareScans: (baseId: string, compareId: string) =>
    request<CompareResult>(
      `/scans/compare?base_id=${encodeURIComponent(baseId)}&compare_id=${encodeURIComponent(compareId)}`,
    ),
  exportUrl: (id: string, format: "json" | "markdown" | "xml", stage?: number) =>
    `${API_BASE}/scans/${id}/export?format=${format}${stage ? `&stage=${stage}` : ""}`,
  xmlUrl: (id: string, stage?: number) =>
    `${API_BASE}/scans/${id}/xml${stage ? `?stage=${stage}` : ""}`,
};
