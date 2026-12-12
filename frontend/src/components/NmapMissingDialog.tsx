import { AlertTriangle, RefreshCw, ShieldAlert } from "lucide-react";
import type { SystemInfo } from "../types";
import { cn } from "../lib/utils";
import { CopyButton, Modal, Spinner } from "./ui/Primitives";

export function NmapMissingDialog({
  open,
  info,
  checking,
  onRecheck,
  onClose,
}: {
  open: boolean;
  info: SystemInfo | null;
  checking: boolean;
  onRecheck: () => void;
  onClose: () => void;
}) {
  if (!info || info.nmap.available) return null;
  const hints = info.nmap.install_help ?? [];

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={
        <span className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-300" /> Nmap is required
        </span>
      }
      description="NmapForge drives the Nmap binary on this computer. Install it once, then recheck."
      footer={
        <>
          <button type="button" onClick={onClose} className="btn-secondary">
            Continue without scanning
          </button>
          <button
            type="button"
            onClick={onRecheck}
            disabled={checking}
            className="btn-primary"
          >
            {checking ? <Spinner className="h-3.5 w-3.5" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Recheck
          </button>
        </>
      }
    >
      <div className="space-y-4 p-5">
        <div className="flex items-start gap-2 rounded-lg border border-amber-400/25 bg-amber-400/[0.06] px-3 py-2 text-[11px] leading-relaxed text-amber-200">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Nmap was not found in the bundle, on <code className="font-mono">PATH</code>, or in a
            standard install location. Scans stay disabled until it is available.
          </span>
        </div>

        <div className="space-y-2">
          <div className="micro-label">Install Nmap</div>
          {hints.map((hint) => {
            const current = hint.platform === info.platform_key;
            return (
              <div
                key={hint.platform}
                className={cn(
                  "flex items-center gap-2 rounded-lg border px-3 py-2",
                  current ? "border-forge-400/35 bg-forge-400/[0.05]" : "border-ink-700 bg-ink-900/40",
                )}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2 text-[9px] font-medium uppercase tracking-wide text-slate-500">
                    {hint.label}
                    {current ? (
                      <span className="rounded border border-forge-400/30 bg-forge-400/10 px-1.5 py-0.5 text-[8px] text-forge-300">
                        this computer
                      </span>
                    ) : null}
                  </div>
                  <code className="mt-1 block truncate font-mono text-[11px] text-slate-200">
                    {hint.command}
                  </code>
                </div>
                <CopyButton value={hint.command} label={`Copy ${hint.command}`} />
              </div>
            );
          })}
        </div>

        <div className="space-y-1 text-[10px] leading-relaxed text-slate-500">
          <p>
            On Windows, Nmap is also available from{" "}
            <a
              className="text-forge-300 underline decoration-forge-400/40 underline-offset-2"
              href="https://nmap.org/download.html"
              target="_blank"
              rel="noreferrer"
            >
              nmap.org/download
            </a>
            . A portable Nmap tree can be placed in the application&apos;s{" "}
            <code className="font-mono text-slate-400">bin/</code> directory before launch.
          </p>
          <p>Restart NmapForge after installing, then click Recheck.</p>
        </div>
      </div>
    </Modal>
  );
}
