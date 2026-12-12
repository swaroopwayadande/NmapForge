import { KeyRound, ShieldAlert } from "lucide-react";
import { Modal } from "./ui/Primitives";

export function PrivilegeDialog({
  open,
  message,
  onClose,
  onUseConnectScan,
}: {
  open: boolean;
  message: string;
  onClose: () => void;
  onUseConnectScan: () => void;
}) {
  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={
        <span className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4 text-amber-300" /> Administrator/root required
        </span>
      }
      description="Nmap rejected this scan because it uses an option that needs elevated privileges."
      footer={
        <>
          <button type="button" onClick={onClose} className="btn-secondary">
            Dismiss
          </button>
          <button type="button" onClick={onUseConnectScan} className="btn-primary">
            <KeyRound className="h-3.5 w-3.5" />
            Use TCP connect (-sT)
          </button>
        </>
      }
    >
      <div className="space-y-3 p-5 text-[11px] leading-relaxed text-slate-400">
        <p className="rounded-lg border border-amber-400/25 bg-amber-400/[0.06] px-3 py-2 text-amber-200">
          {message ||
            "Nmap reported that this scan requires administrator/root privileges. Run NmapForge as Administrator (Windows) or root (Linux/macOS), or switch to a TCP connect scan (-sT)."}
        </p>
        <div>
          <div className="micro-label mb-1">Options</div>
          <ul className="list-disc space-y-1 pl-4">
            <li>Restart NmapForge as Administrator or with <code className="font-mono text-slate-300">sudo</code>.</li>
            <li>
              Switch the scan technique to <code className="font-mono text-slate-300">-sT</code>{" "}
              (TCP connect). Connect scans do not need raw sockets.
            </li>
            <li>On Linux, graphical elevation through pkexec may still be available for supported scans.</li>
          </ul>
        </div>
      </div>
    </Modal>
  );
}
