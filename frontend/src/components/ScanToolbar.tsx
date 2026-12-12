import { FileUp, Play, Square } from "lucide-react";
import { useRef, useState } from "react";
import type { CommandPreview, ScanConfig, ScanRecord } from "../types";
import { SCAN_PROFILES } from "../lib/profiles";
import { isActiveStatus } from "../lib/utils";
import { Spinner } from "./ui/Primitives";

interface ScanToolbarProps {
  config: ScanConfig;
  profileId: string;
  onTargetChange: (target: string) => void;
  onProfileChange: (profileId: string) => void;
  scan: ScanRecord | null;
  liveStatus: string;
  busy: boolean;
  canRun: boolean;
  preview: CommandPreview | null;
  onScan: () => void;
  onCancel: () => void;
}

export function ScanToolbar({
  config,
  profileId,
  onTargetChange,
  onProfileChange,
  scan,
  liveStatus,
  busy,
  canRun,
  preview,
  onScan,
  onCancel,
}: ScanToolbarProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState<string | null>(null);
  const status = liveStatus || scan?.status || "idle";
  const scanning = isActiveStatus(status) || busy;
  const stopping = status === "stopping";

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    setFileError(null);
    try {
      const text = await file.text();
      const values = text
        .split(/[\r\n,;]+/)
        .map((line) => line.replace(/#.*$/, "").trim())
        .filter(Boolean);
      if (!values.length) {
        setFileError("That file did not contain any targets.");
        return;
      }
      if (values.length > 4096) {
        setFileError("Target files are limited to 4096 entries.");
        return;
      }
      onTargetChange(values.join(" "));
    } catch {
      setFileError("Could not read that file.");
    } finally {
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  return (
    <div className="shrink-0 border-b border-ink-700 bg-ink-850">
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1.5 px-3 py-2">
        <label htmlFor="scan-target" className="shrink-0 text-[12px] text-slate-400">
          Target:
        </label>
        <div className="relative min-w-[220px] flex-1">
          <input
            id="scan-target"
            value={config.target}
            onChange={(event) => onTargetChange(event.target.value)}
            placeholder="10.10.0.0/24, scanme.nmap.org, 192.168.1.10"
            spellCheck={false}
            className="field-mono h-8 w-full pr-8 text-[12px]"
          />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            className="absolute right-1 top-1/2 flex h-6 w-6 -translate-y-1/2 items-center justify-center rounded text-slate-500 hover:bg-ink-750 hover:text-slate-200"
            title="Load targets from a file"
          >
            <FileUp className="h-3.5 w-3.5" />
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".txt,.list,.csv,text/plain"
            className="hidden"
            onChange={(event) => void handleFile(event.target.files?.[0])}
          />
        </div>

        <label htmlFor="scan-profile" className="shrink-0 pl-1 text-[12px] text-slate-400">
          Profile / Mode:
        </label>
        <select
          id="scan-profile"
          value={profileId}
          onChange={(event) => onProfileChange(event.target.value)}
          className="h-8 w-[210px] max-w-full rounded border border-ink-700 bg-ink-800 px-2 text-[12px] text-slate-200 outline-none hover:border-ink-600 focus:border-forge-500"
          title={SCAN_PROFILES.find((profile) => profile.id === profileId)?.description}
        >
          {SCAN_PROFILES.map((profile) => (
            <option key={profile.id} value={profile.id}>
              {profile.label}
            </option>
          ))}
          <option value="custom">Custom Configuration</option>
          <option value="__customize__">Customize Flags &amp; Scripts...</option>
        </select>

        <button
          type="button"
          onClick={onScan}
          disabled={!canRun || scanning || stopping}
          className="btn-primary h-8 min-w-[86px] px-3"
          title={
            scanning
              ? "A scan is already running"
              : !config.target.trim()
                ? "Enter at least one target"
                : !preview?.nmap_found
                  ? "Nmap is not available on the backend"
                  : "Start this scan"
          }
        >
          {busy ? <Spinner className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5 fill-current" />}
          Scan
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={!scanning || stopping}
          className="btn-secondary h-8 min-w-[78px] px-3"
          title={scanning ? "Stop the running scan" : "Cancel is available while a scan is running"}
        >
          <Square className="h-3 w-3 fill-current" />
          Cancel
        </button>
      </div>
      {fileError ? (
        <p className="px-3 pb-1.5 font-mono text-[10px] text-rose-400">{fileError}</p>
      ) : null}
    </div>
  );
}
