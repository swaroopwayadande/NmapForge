import { FolderPlus, Layers, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError } from "../api";
import type { Workspace } from "../types";
import { InlineError, Modal, Spinner } from "./ui/Primitives";

export function WorkspaceModal({
  open,
  onClose,
  onCreated,
  onToast,
}: {
  open: boolean;
  onClose: () => void;
  onCreated: (workspace: Workspace) => void;
  onToast: (title: string, message?: string, kind?: "success" | "error" | "info") => void;
}) {
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName("");
    setDescription("");
    setError(null);
    setBusy(false);
  }, [open]);

  const create = async () => {
    if (!name.trim()) {
      setError("A workspace needs a name.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const workspace = await api.createWorkspace(name.trim(), description.trim());
      onCreated(workspace);
      onToast("Workspace created", `${workspace.name} is ready for scans.`, "success");
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not create the workspace.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="sm"
      title={
        <span className="flex items-center gap-2">
          <FolderPlus className="h-4 w-4 text-forge-400" /> New workspace
        </span>
      }
      description="Group scans by engagement, client, or lab. Results stay scoped to the workspace."
      footer={
        <>
          <button type="button" onClick={onClose} className="btn-secondary">
            Cancel
          </button>
          <button type="button" onClick={() => void create()} disabled={busy} className="btn-primary">
            {busy ? <Spinner className="h-3.5 w-3.5" /> : <Layers className="h-3.5 w-3.5" />}
            Create workspace
          </button>
        </>
      }
    >
      <div className="space-y-3 p-5">
        <div>
          <div className="micro-label mb-1">Name</div>
          <input
            autoFocus
            value={name}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") void create();
            }}
            placeholder="Acme external perimeter"
            maxLength={80}
            className="field"
          />
        </div>
        <div>
          <div className="micro-label mb-1">Description</div>
          <textarea
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            placeholder="Scope notes, authorization references, dates…"
            rows={3}
            maxLength={500}
            className="field resize-none"
          />
        </div>
        {error ? <InlineError>{error}</InlineError> : null}
      </div>
    </Modal>
  );
}
