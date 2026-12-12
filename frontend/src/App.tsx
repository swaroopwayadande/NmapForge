import { AlertTriangle } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api, ApiError } from "./api";
import { CommandLine } from "./components/CommandLine";
import { CustomScriptEditor } from "./components/CustomScriptEditor";
import { HostSidebar, type SidebarFilter } from "./components/HostSidebar";
import { NmapMissingDialog } from "./components/NmapMissingDialog";
import { OptionsDrawer, type DrawerTab } from "./components/OptionsDrawer";
import { PrivilegeDialog } from "./components/PrivilegeDialog";
import { ScanToolbar } from "./components/ScanToolbar";
import { StatusBar } from "./components/StatusBar";
import { ToastHost } from "./components/Toasts";
import { WorkspaceModal } from "./components/WorkspaceModal";
import { WorkspaceTabs, type WorkspaceTabId } from "./components/WorkspaceTabs";
import { Spinner } from "./components/ui/Primitives";
import { useScanSocket } from "./hooks/useScanSocket";
import { DEFAULT_CONFIG } from "./lib/constants";
import { SCAN_PROFILES } from "./lib/profiles";
import { isActiveStatus, isTerminalStatus } from "./lib/utils";
import type {
  CommandOptions,
  CommandPreview,
  ScanConfig,
  ScanRecord,
  ScanSocketEvent,
  SystemInfo,
  TerminalLine,
  ToastMessage,
  Workspace,
} from "./types";

const CONFIG_KEY = "nmapforge.config.v1";
const WORKSPACE_KEY = "nmapforge.workspace";

function freshDefaults(): ScanConfig {
  return JSON.parse(JSON.stringify(DEFAULT_CONFIG)) as ScanConfig;
}

function normalizeConfig(input: Partial<ScanConfig> | null | undefined): ScanConfig {
  const base = freshDefaults();
  if (!input) return base;
  return {
    ...base,
    ...input,
    scan_techniques: Array.isArray(input.scan_techniques) ? input.scan_techniques : base.scan_techniques,
    host_discovery: Array.isArray(input.host_discovery) ? input.host_discovery : base.host_discovery,
    scripts: Array.isArray(input.scripts) ? input.scripts : [],
    script_args:
      input.script_args && typeof input.script_args === "object" ? { ...input.script_args } : {},
    extra_args: Array.isArray(input.extra_args) ? input.extra_args : [],
    rules: Array.isArray(input.rules)
      ? input.rules.map((rule) => ({
          ...rule,
          ports: Array.isArray(rule.ports) ? [...rule.ports] : [],
          scripts: Array.isArray(rule.scripts) ? [...rule.scripts] : [],
        }))
      : base.rules,
  };
}

function loadSavedConfig(): ScanConfig {
  try {
    const raw = window.localStorage.getItem(CONFIG_KEY);
    if (!raw) return freshDefaults();
    return normalizeConfig(JSON.parse(raw) as Partial<ScanConfig>);
  } catch {
    return freshDefaults();
  }
}

function parseRemoteLogs(text: string): TerminalLine[] {
  const lines: TerminalLine[] = [];
  let stage: number | null = 1;
  for (const raw of text.split(/\r?\n/)) {
    if (!raw.trim()) continue;
    if (/Stage 2\b/i.test(raw)) stage = 2;
    lines.push({ text: raw, stage });
  }
  return lines;
}

function messageFor(error: unknown, fallback: string): string {
  if (error instanceof ApiError) return error.message;
  if (error instanceof Error) return error.message;
  return fallback;
}

export default function App() {
  const [systemInfo, setSystemInfo] = useState<SystemInfo | null>(null);
  const [options, setOptions] = useState<CommandOptions | null>(null);
  const [connectionState, setConnectionState] = useState<"connecting" | "ready" | "offline">("connecting");
  const [booting, setBooting] = useState(true);
  const [nmapDialogDismissed, setNmapDialogDismissed] = useState(false);
  const [nmapChecking, setNmapChecking] = useState(false);
  const [privilegeNotice, setPrivilegeNotice] = useState<string | null>(null);

  const [workspaces, setWorkspaces] = useState<Workspace[]>([]);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState("default");

  const [config, setConfig] = useState<ScanConfig>(loadSavedConfig);
  const [profileId, setProfileId] = useState("custom");
  const [preview, setPreview] = useState<CommandPreview | null>(null);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [cliText, setCliText] = useState("");
  const [cliDirty, setCliDirty] = useState(false);
  const cliDirtyRef = useRef(false);
  const [applying, setApplying] = useState(false);
  const [applyError, setApplyError] = useState<string | null>(null);
  const [runStarting, setRunStarting] = useState(false);

  const [scan, setScan] = useState<ScanRecord | null>(null);
  const [selectedScanId, setSelectedScanId] = useState<string | null>(null);
  const selectedScanRef = useRef<string | null>(null);
  const [scanLoading, setScanLoading] = useState(false);
  const [terminal, setTerminal] = useState<TerminalLine[]>([]);
  const [filter, setFilter] = useState<SidebarFilter>({ kind: "all" });
  const [workspaceTab, setWorkspaceTab] = useState<WorkspaceTabId>("output");
  const [liveStatus, setLiveStatus] = useState("idle");
  const [historyRefresh, setHistoryRefresh] = useState(0);
  const notifiedFailureRef = useRef<string | null>(null);

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerTab, setDrawerTab] = useState<DrawerTab>("flags");
  const [workspaceModalOpen, setWorkspaceModalOpen] = useState(false);
  const [editorOpen, setEditorOpen] = useState(false);
  const [editorInitial, setEditorInitial] = useState<{ filename?: string; content?: string }>({});
  const [nseRefresh, setNseRefresh] = useState(0);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [now, setNow] = useState(() => Date.now());

  const toast = useCallback(
    (title: string, message?: string, kind: "success" | "error" | "info" = "info") => {
      const id = Date.now() + Math.floor(Math.random() * 1000);
      setToasts((previous) => [...previous.slice(-3), { id, title, message, kind }]);
      window.setTimeout(() => {
        setToasts((previous) => previous.filter((item) => item.id !== id));
      }, 5200);
    },
    [],
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((previous) => previous.filter((item) => item.id !== id));
  }, []);

  const recheckNmap = useCallback(async () => {
    setNmapChecking(true);
    try {
      const [info, commandOptions] = await Promise.all([api.systemInfo(), api.commandOptions()]);
      setSystemInfo(info);
      setOptions(commandOptions);
      if (info.nmap.available) {
        setNmapDialogDismissed(true);
        toast(
          "Nmap is ready",
          info.nmap.version ? `Nmap ${info.nmap.version} · ${info.nmap.path}` : info.nmap.path,
          "success",
        );
      } else {
        toast("Nmap is still missing", info.nmap.message, "error");
      }
    } catch (error) {
      toast("Could not recheck Nmap", messageFor(error, "The backend did not respond."), "error");
    } finally {
      setNmapChecking(false);
    }
  }, [toast]);

  useEffect(() => {
    cliDirtyRef.current = cliDirty;
  }, [cliDirty]);

  useEffect(() => {
    selectedScanRef.current = selectedScanId;
  }, [selectedScanId]);

  useEffect(() => {
    void boot();
    async function boot() {
      setBooting(true);
      let ready = false;
      try {
        const [info, commandOptions] = await Promise.all([api.systemInfo(), api.commandOptions()]);
        setSystemInfo(info);
        setOptions(commandOptions);
        setConnectionState("ready");
        ready = true;
        if (!info.nmap.available) {
          setNmapDialogDismissed(false);
          toast("Nmap is not installed", info.nmap.message, "error");
        }
      } catch {
        setConnectionState("offline");
        toast(
          "Backend unreachable",
          "Start the FastAPI server, or launch the desktop app again.",
          "error",
        );
      }
      try {
        const response = await api.workspaces();
        setWorkspaces(response.workspaces);
        const stored = window.localStorage.getItem(WORKSPACE_KEY);
        const chosen =
          response.workspaces.find((workspace) => workspace.id === stored)?.id ??
          response.workspaces[0]?.id ??
          "default";
        setActiveWorkspaceId(chosen);
      } catch {
        if (ready) {
          setWorkspaces([
            {
              id: "default",
              name: "Default workspace",
              description: "",
              created_at: new Date().toISOString(),
              updated_at: new Date().toISOString(),
              scan_count: 0,
            },
          ]);
        }
      } finally {
        setBooting(false);
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (connectionState !== "offline") return;
    const timer = window.setInterval(async () => {
      try {
        const [info, commandOptions] = await Promise.all([api.systemInfo(), api.commandOptions()]);
        setSystemInfo(info);
        setOptions(commandOptions);
        setConnectionState("ready");
        if (!info.nmap.available) {
          setNmapDialogDismissed(false);
          toast("Nmap is still missing", info.nmap.message, "error");
        } else {
          toast("Backend connected", "Nmap engine is ready.", "success");
        }
      } catch {
        // still offline
      }
    }, 8000);
    return () => window.clearInterval(timer);
  }, [connectionState, toast]);

  // Keep the editable command in sync with the structured controls.
  useEffect(() => {
    if (connectionState === "offline") return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const result = await api.previewCommand(config, controller.signal);
        if (controller.signal.aborted) return;
        setPreview(result);
        setPreviewError(null);
        if (!cliDirtyRef.current) setCliText(result.command);
      } catch (error) {
        if (controller.signal.aborted) return;
        setPreviewError(messageFor(error, "The command could not be built."));
      }
    }, 220);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [config, connectionState]);

  useEffect(() => {
    try {
      window.localStorage.setItem(CONFIG_KEY, JSON.stringify(config));
    } catch {
      // localStorage can be unavailable in private windows
    }
  }, [config]);

  const activeStatus = scan?.status ?? liveStatus;
  const scanning = isActiveStatus(activeStatus);

  useEffect(() => {
    if (!scan || !isActiveStatus(scan.status)) return;
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [scan?.id, scan?.status]);

  const elapsedSeconds = useMemo(() => {
    if (!scan?.started_at) return null;
    const start = Date.parse(scan.started_at);
    if (Number.isNaN(start)) return null;
    const end = scan.finished_at ? Date.parse(scan.finished_at) : now;
    return Math.max(0, (end - start) / 1000);
  }, [scan?.started_at, scan?.finished_at, now]);

  const hydrateScan = useCallback(async (id: string, withLogs: boolean) => {
    try {
      const [detail, logResponse] = await Promise.all([
        api.scanDetail(id),
        withLogs ? api.scanLogs(id) : Promise.resolve(null),
      ]);
      if (selectedScanRef.current && selectedScanRef.current !== id) return;
      setScan(detail);
      setLiveStatus(detail.status);
      if (logResponse) {
        const hydrated = parseRemoteLogs(logResponse.logs);
        setTerminal((current) => (hydrated.length >= current.length ? hydrated : current));
      }
    } catch {
      // transient read failures are retried by polling or the next event
    }
  }, []);

  const handleSocketEvent = useCallback(
    (event: ScanSocketEvent) => {
      const scanId = selectedScanRef.current;
      if (!scanId) return;
      const data = event.data ?? {};
      switch (event.type) {
        case "snapshot": {
          setScan((previous) =>
            previous
              ? {
                  ...previous,
                  status: String(data.status ?? previous.status),
                  progress: Number(data.progress ?? previous.progress),
                  stage: Number(data.stage ?? previous.stage),
                  hosts_up: Number(data.hosts_up ?? previous.hosts_up),
                  open_ports: Number(data.open_ports ?? previous.open_ports),
                  error: data.error ? String(data.error) : previous.error,
                }
              : previous,
          );
          void hydrateScan(scanId, true);
          break;
        }
        case "log": {
          const raw = String(data.line ?? "");
          const stageValue = data.stage == null ? null : Number(data.stage);
          const parts = raw.split(/\r?\n/).filter((line) => line.trim().length > 0);
          if (parts.length) {
            setTerminal((previous) =>
              [...previous, ...parts.map((text) => ({ text, stage: stageValue }))].slice(-20000),
            );
          }
          break;
        }
        case "notice": {
          const kind = String(data.kind ?? "info");
          const noticeMessage = String(data.message ?? "");
          if (kind === "privilege") {
            setPrivilegeNotice(
              noticeMessage ||
                "Nmap reported that this scan requires administrator/root privileges. Run NmapForge as Administrator/root, or switch to -sT.",
            );
          } else if (noticeMessage) {
            toast(String(data.title ?? "Nmap notice"), noticeMessage, "info");
          }
          break;
        }
        case "status": {
          const status = String(data.status ?? "");
          setLiveStatus(status);
          setScan((previous) => (previous ? { ...previous, status } : previous));
          if (isTerminalStatus(status)) {
            void hydrateScan(scanId, true);
            setHistoryRefresh((value) => value + 1);
            if (status === "failed" && notifiedFailureRef.current !== scanId) {
              notifiedFailureRef.current = scanId;
              toast("Scan failed", String(data.message ?? "Inspect the live output for details."), "error");
            } else if (status === "completed") {
              toast("Scan completed", "Hosts, services, and NSE findings are ready.", "success");
            }
          } else if (status === "stopping") {
            toast("Stopping scan", "Waiting for Nmap to release the target.", "info");
          }
          break;
        }
        case "stage": {
          const stageValue = Number(data.stage ?? 1);
          setScan((previous) => (previous ? { ...previous, stage: stageValue } : previous));
          break;
        }
        case "progress": {
          const progress = Number(data.progress ?? NaN);
          if (Number.isFinite(progress)) {
            setScan((previous) => (previous ? { ...previous, progress } : previous));
          }
          break;
        }
        case "stats": {
          if (typeof data.progress === "number") {
            setScan((previous) => (previous ? { ...previous, progress: Number(data.progress) } : previous));
          }
          break;
        }
        case "command": {
          setScan((previous) =>
            previous ? { ...previous, command: String(data.command ?? previous.command) } : previous,
          );
          break;
        }
        case "result": {
          void hydrateScan(scanId, false);
          break;
        }
        default:
          break;
      }
    },
    [hydrateScan, toast],
  );

  const socketEnabled = Boolean(
    selectedScanId && scan && isActiveStatus(scan.status) && connectionState === "ready",
  );
  const socketState = useScanSocket(selectedScanId, socketEnabled, handleSocketEvent);

  useEffect(() => {
    if (!selectedScanId || !scan || !isActiveStatus(scan.status) || socketState === "open") return;
    const timer = window.setInterval(() => {
      void hydrateScan(selectedScanId, true);
    }, 5000);
    return () => window.clearInterval(timer);
  }, [selectedScanId, scan?.status, socketState, hydrateScan]);

  const canRun = Boolean(
    config.target.trim() &&
      preview?.nmap_found &&
      !previewError &&
      connectionState === "ready" &&
      !runStarting,
  );

  const changeConfig = useCallback((patch: Partial<ScanConfig>) => {
    setConfig((previous) => ({ ...previous, ...patch }));
    setProfileId("custom");
    setApplyError(null);
  }, []);

  const changeTarget = useCallback((target: string) => {
    setConfig((previous) => ({ ...previous, target }));
    setApplyError(null);
  }, []);

  const selectProfile = useCallback(
    (id: string) => {
      if (id === "__customize__") {
        setDrawerTab("flags");
        setDrawerOpen(true);
        return;
      }
      setProfileId(id);
      if (id === "custom") return;
      const profile = SCAN_PROFILES.find((item) => item.id === id);
      if (!profile) return;
      setConfig(profile.build(config.target));
      setCliDirty(false);
      setApplyError(null);
      toast("Profile applied", `${profile.label} · ${profile.description}`, "info");
    },
    [config.target, toast],
  );

  const resetCli = useCallback(async () => {
    setCliDirty(false);
    setApplyError(null);
    try {
      const result = await api.previewCommand(config);
      setPreview(result);
      setCliText(result.command);
      setPreviewError(null);
    } catch (error) {
      setPreviewError(messageFor(error, "Could not rebuild the command."));
    }
  }, [config]);

  const applyCli = useCallback(async () => {
    if (!cliDirtyRef.current) return;
    setApplying(true);
    setApplyError(null);
    try {
      const result = await api.parseCommand(cliText, config, false);
      const next = normalizeConfig(result.config);
      setConfig(next);
      setProfileId("custom");
      setPreview(result.preview);
      setCliText(result.normalized_command);
      setCliDirty(false);
      toast("Command applied", "Scan controls now mirror the edited command.", "success");
    } catch (error) {
      setApplyError(messageFor(error, "That command could not be parsed back into the scan controls."));
    } finally {
      setApplying(false);
    }
  }, [cliText, config, toast]);

  const startScan = useCallback(async () => {
    if (!config.target.trim()) {
      toast("Target required", "Enter an IP address, CIDR range, hostname, or target list.", "error");
      return;
    }
    setPrivilegeNotice(null);
    setRunStarting(true);
    setApplyError(null);
    try {
      let effective = config;
      if (cliDirtyRef.current) {
        const parsed = await api.parseCommand(cliText, config, false);
        effective = normalizeConfig(parsed.config);
        setConfig(effective);
        setProfileId("custom");
        setPreview(parsed.preview);
        setCliText(parsed.normalized_command);
        setCliDirty(false);
      }
      const workspaceId = activeWorkspaceId || workspaces[0]?.id || "default";
      const record = await api.startScan(effective, workspaceId);
      notifiedFailureRef.current = null;
      setScan(record);
      setSelectedScanId(record.id);
      selectedScanRef.current = record.id;
      setTerminal([]);
      setFilter({ kind: "all" });
      setWorkspaceTab("output");
      setLiveStatus(record.status);
      setNow(Date.now());
      setHistoryRefresh((value) => value + 1);
      toast(
        "Scan launched",
        `${record.mode === "two-stage" ? "Two-stage enumeration" : "Single-stage scan"} started for ${record.target}.`,
        "success",
      );
    } catch (error) {
      toast("Could not start the scan", messageFor(error, "The backend rejected this configuration."), "error");
    } finally {
      setRunStarting(false);
    }
  }, [activeWorkspaceId, cliText, config, toast, workspaces]);

  const pauseScan = useCallback(async () => {
    if (!scan) return;
    try {
      const record = await api.pauseScan(scan.id);
      setScan((previous) => (previous ? { ...previous, status: record.status } : previous));
      setLiveStatus(record.status);
      toast("Scan paused", "Resume when you are ready.", "info");
    } catch (error) {
      toast("Could not pause", messageFor(error, "The scan may have already finished."), "error");
    }
  }, [scan, toast]);

  const resumeScan = useCallback(async () => {
    if (!scan) return;
    try {
      const record = await api.resumeScan(scan.id);
      setScan((previous) => (previous ? { ...previous, status: record.status } : previous));
      setLiveStatus(record.status);
      toast("Scan resumed", "Nmap continues where it left off.", "success");
    } catch (error) {
      toast("Could not resume", messageFor(error, "The scan may have already finished."), "error");
    }
  }, [scan, toast]);

  const stopScan = useCallback(async () => {
    if (!scan) return;
    try {
      const record = await api.stopScan(scan.id);
      setScan((previous) => (previous ? { ...previous, status: record.status } : previous));
      setLiveStatus(record.status);
    } catch (error) {
      toast("Could not stop", messageFor(error, "The scan may have already finished."), "error");
    }
  }, [scan, toast]);

  const loadScan = useCallback(
    async (scanId: string) => {
      setScanLoading(true);
      setSelectedScanId(scanId);
      selectedScanRef.current = scanId;
      setTerminal([]);
      setFilter({ kind: "all" });
      setWorkspaceTab("output");
      try {
        const [detail, logs] = await Promise.all([api.scanDetail(scanId), api.scanLogs(scanId)]);
        setScan(detail);
        setLiveStatus(detail.status);
        setTerminal(parseRemoteLogs(logs.logs));
        const loadedConfig = normalizeConfig(detail.config);
        setConfig({ ...loadedConfig, target: detail.target || loadedConfig.target });
        setProfileId("custom");
        setCliDirty(false);
        setApplyError(null);
        if (detail.workspace_id && detail.workspace_id !== activeWorkspaceId) {
          setActiveWorkspaceId(detail.workspace_id);
          try {
            window.localStorage.setItem(WORKSPACE_KEY, detail.workspace_id);
          } catch {
            // ignore
          }
        }
        toast(
          "Scan loaded",
          `${detail.label} · ${detail.hosts?.length ?? 0} host(s), ${detail.counts?.ports ?? 0} port(s).`,
          "success",
        );
      } catch (error) {
        setSelectedScanId(null);
        selectedScanRef.current = null;
        toast("Could not load scan", messageFor(error, "The scan may have been deleted."), "error");
      } finally {
        setScanLoading(false);
      }
    },
    [activeWorkspaceId, toast],
  );

  const changeWorkspace = useCallback(
    (workspaceId: string) => {
      if (workspaceId === activeWorkspaceId) return;
      setActiveWorkspaceId(workspaceId);
      try {
        window.localStorage.setItem(WORKSPACE_KEY, workspaceId);
      } catch {
        // ignore
      }
      if (scan && scan.workspace_id !== workspaceId) {
        setScan(null);
        setSelectedScanId(null);
        selectedScanRef.current = null;
        setTerminal([]);
        setFilter({ kind: "all" });
        setLiveStatus("idle");
      }
      const workspace = workspaces.find((item) => item.id === workspaceId);
      toast("Workspace switched", workspace?.name ?? workspaceId, "info");
    },
    [activeWorkspaceId, scan, toast, workspaces],
  );

  const createWorkspace = useCallback((workspace: Workspace) => {
    setWorkspaces((previous) => [...previous, workspace]);
    setActiveWorkspaceId(workspace.id);
    try {
      window.localStorage.setItem(WORKSPACE_KEY, workspace.id);
    } catch {
      // ignore
    }
    setScan(null);
    setSelectedScanId(null);
    selectedScanRef.current = null;
    setTerminal([]);
    setFilter({ kind: "all" });
    setLiveStatus("idle");
  }, []);

  const resetControls = useCallback(() => {
    setConfig((previous) => ({ ...freshDefaults(), target: previous.target }));
    setProfileId("custom");
    setCliDirty(false);
    setApplyError(null);
    setCliText("");
    toast("Controls reset", "Defaults restored. Your target was preserved.", "info");
  }, [toast]);

  const openNewCustomScript = useCallback(() => {
    setEditorInitial({});
    setEditorOpen(true);
  }, []);

  const openEditCustomScript = useCallback((filename: string, content: string) => {
    setEditorInitial({ filename, content });
    setEditorOpen(true);
  }, []);

  const selectHost = useCallback((hostKey: string) => {
    setFilter({ kind: "host", hostKey });
  }, []);

  const activeWorkspace = workspaces.find((workspace) => workspace.id === activeWorkspaceId) ?? null;

  return (
    <div className="app-shell flex h-full flex-col overflow-hidden">
      <ScanToolbar
        config={config}
        profileId={profileId}
        onTargetChange={changeTarget}
        onProfileChange={selectProfile}
        scan={scan}
        liveStatus={liveStatus}
        busy={runStarting}
        canRun={canRun}
        preview={preview}
        onScan={() => void startScan()}
        onCancel={() => void stopScan()}
      />

      <CommandLine
        config={config}
        cli={cliText}
        dirty={cliDirty}
        onCliChange={(value) => {
          setCliText(value);
          setCliDirty(true);
          setApplyError(null);
        }}
        onApply={() => void applyCli()}
        onReset={() => void resetCli()}
        applying={applying}
        applyError={applyError}
        preview={preview}
        previewError={previewError}
        onOpenOptions={() => {
          setDrawerTab("flags");
          setDrawerOpen(true);
        }}
      />

      {connectionState === "offline" ? (
        <div className="flex shrink-0 items-center gap-2 border-b border-rose-500/25 bg-rose-500/[0.06] px-3 py-1 text-[10.5px] text-rose-300">
          <AlertTriangle className="h-3 w-3 shrink-0" />
          <span>Backend unreachable. NmapForge will reconnect automatically.</span>
          <Spinner className="ml-auto h-3 w-3" />
        </div>
      ) : null}

      {systemInfo && !systemInfo.nmap.available ? (
        <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-amber-400/25 bg-amber-400/[0.06] px-3 py-1.5 text-[10.5px] text-amber-200">
          <AlertTriangle className="h-3 w-3 shrink-0" />
          <span>Nmap is not installed. Scans are disabled until Nmap is available.</span>
          <button
            type="button"
            onClick={() => setNmapDialogDismissed(false)}
            className="ml-auto rounded border border-amber-400/30 px-2 py-0.5 text-[10px] font-medium text-amber-200 hover:bg-amber-400/10"
          >
            Install steps
          </button>
          <button
            type="button"
            onClick={() => void recheckNmap()}
            disabled={nmapChecking}
            className="rounded border border-amber-400/30 px-2 py-0.5 text-[10px] font-medium text-amber-200 hover:bg-amber-400/10 disabled:opacity-60"
          >
            {nmapChecking ? "Checking…" : "Recheck"}
          </button>
        </div>
      ) : null}

      <div className="flex min-h-0 flex-1">
        <HostSidebar
          scan={scan}
          loading={scanLoading || booting}
          filter={filter}
          onFilterChange={setFilter}
        />
        <WorkspaceTabs
          scan={scan}
          filter={filter}
          terminal={terminal}
          socketState={socketState}
          scanning={scanning}
          scriptTrace={config.script_trace}
          onScriptTraceChange={(value) => changeConfig({ script_trace: value })}
          onClearTerminal={() => setTerminal([])}
          onSelectHost={selectHost}
          workspaceId={activeWorkspaceId}
          workspaceName={activeWorkspace?.name ?? "Workspace"}
          currentScanId={selectedScanId}
          onLoadScan={(scanId) => void loadScan(scanId)}
          historyRefresh={historyRefresh}
          onToast={toast}
          activeTab={workspaceTab}
          onTabChange={setWorkspaceTab}
        />
      </div>

      <StatusBar
        scan={scan}
        liveStatus={liveStatus}
        elapsedSeconds={elapsedSeconds}
        connectionState={connectionState}
        workspaces={workspaces}
        activeWorkspaceId={activeWorkspaceId}
        onWorkspaceChange={changeWorkspace}
        onCreateWorkspace={() => setWorkspaceModalOpen(true)}
        onPause={() => void pauseScan()}
        onResume={() => void resumeScan()}
      />

      <OptionsDrawer
        open={drawerOpen}
        onClose={() => setDrawerOpen(false)}
        tab={drawerTab}
        onTabChange={setDrawerTab}
        config={config}
        onChange={changeConfig}
        onReset={resetControls}
        options={options}
        elevated={Boolean(systemInfo?.elevated)}
        elevationAvailable={Boolean(systemInfo?.can_elevate)}
        preview={preview}
        nseRefresh={nseRefresh}
        onNewCustomScript={openNewCustomScript}
        onEditCustomScript={openEditCustomScript}
        onToast={toast}
      />

      <WorkspaceModal
        open={workspaceModalOpen}
        onClose={() => setWorkspaceModalOpen(false)}
        onCreated={createWorkspace}
        onToast={toast}
      />

      <CustomScriptEditor
        open={editorOpen}
        onClose={() => setEditorOpen(false)}
        initialFilename={editorInitial.filename}
        initialContent={editorInitial.content}
        defaultTarget={config.target}
        onSaved={() => setNseRefresh((value) => value + 1)}
        onToast={toast}
      />

      <NmapMissingDialog
        open={Boolean(systemInfo && !systemInfo.nmap.available && !nmapDialogDismissed)}
        info={systemInfo}
        checking={nmapChecking}
        onRecheck={() => void recheckNmap()}
        onClose={() => setNmapDialogDismissed(true)}
      />

      <PrivilegeDialog
        open={Boolean(privilegeNotice)}
        message={privilegeNotice ?? ""}
        onClose={() => setPrivilegeNotice(null)}
        onUseConnectScan={() => {
          changeConfig({ scan_techniques: ["-sT"] });
          setPrivilegeNotice(null);
          toast("Technique changed", "Scan is set to TCP connect (-sT).", "info");
        }}
      />

      <ToastHost toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
