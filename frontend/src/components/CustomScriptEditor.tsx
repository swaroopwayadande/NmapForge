import {
  AlertTriangle,
  CheckCircle2,
  Code2,
  Eraser,
  FileCode2,
  FlaskConical,
  Play,
  Save,
  Sparkles,
  Wand2,
} from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError } from "../api";
import { CUSTOM_NSE_TEMPLATE } from "../lib/constants";
import { cn } from "../lib/utils";
import { Modal, Spinner } from "./ui/Primitives";

interface CustomScriptEditorProps {
  open: boolean;
  onClose: () => void;
  initialFilename?: string;
  initialContent?: string;
  defaultTarget?: string;
  onSaved: (filename: string) => void;
  onToast: (title: string, message?: string, kind?: "success" | "error" | "info") => void;
}

interface ValidationState {
  ok: boolean;
  output: string;
  warnings: string[];
  exit_code: number;
}

export function CustomScriptEditor({
  open,
  onClose,
  initialFilename,
  initialContent,
  defaultTarget,
  onSaved,
  onToast,
}: CustomScriptEditorProps) {
  const [filename, setFilename] = useState("my-script.nse");
  const [content, setContent] = useState(CUSTOM_NSE_TEMPLATE);
  const [savedName, setSavedName] = useState<string | null>(null);
  const [savedContent, setSavedContent] = useState<string | null>(null);
  const [validation, setValidation] = useState<ValidationState | null>(null);
  const [probeOutput, setProbeOutput] = useState<string | null>(null);
  const [busy, setBusy] = useState<"validate" | "save" | "probe" | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [probeTarget, setProbeTarget] = useState("");
  const [probePorts, setProbePorts] = useState("80");
  const [probeArgs, setProbeArgs] = useState("");

  useEffect(() => {
    if (!open) return;
    setFilename(initialFilename ?? "nmapforge-script.nse");
    setContent(initialContent ?? CUSTOM_NSE_TEMPLATE);
    setSavedName(initialFilename ?? null);
    setSavedContent(initialFilename ? initialContent ?? null : null);
    setValidation(null);
    setProbeOutput(null);
    setError(null);
    setProbeTarget(defaultTarget?.split(/\s+/)[0] ?? "");
    setProbePorts("80");
    setProbeArgs("");
  }, [open, initialFilename, initialContent, defaultTarget]);

  const normalizedFilename = (() => {
    const trimmed = filename.trim();
    if (!trimmed) return "";
    return trimmed.endsWith(".nse") ? trimmed : `${trimmed}.nse`;
  })();

  const validate = async () => {
    setBusy("validate");
    setError(null);
    setValidation(null);
    try {
      const result = await api.validateCustomScript(normalizedFilename || "nmapforge-script.nse", content);
      setValidation({
        ok: result.ok,
        output: result.output,
        warnings: result.warnings,
        exit_code: result.exit_code,
      });
      onToast(
        result.ok ? "Lua syntax looks valid" : "Validation reported a problem",
        result.ok ? "Nmap accepted the script metadata." : "Review the validator output below.",
        result.ok ? "success" : "error",
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Validation request failed.");
    } finally {
      setBusy(null);
    }
  };

  const save = async (silent = false): Promise<string | null> => {
    if (!normalizedFilename) {
      setError("Enter a filename ending in .nse.");
      return null;
    }
    setBusy(silent ? "probe" : "save");
    setError(null);
    try {
      const result = await api.saveCustomScript(normalizedFilename, content);
      setSavedName(result.filename);
      setSavedContent(content);
      setFilename(result.filename);
      onSaved(result.filename);
      if (!silent) {
        onToast("Custom script saved", `${result.filename} is now in the NSE library.`, "success");
      }
      return result.filename;
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not save the script.");
      return null;
    } finally {
      if (!silent) setBusy(null);
    }
  };

  const probe = async () => {
    if (!probeTarget.trim()) {
      setError("Enter a probe target.");
      return;
    }
    setError(null);
    setProbeOutput(null);
    setBusy("probe");
    try {
      const saved = await save(true);
      if (!saved) return;
      const args: Record<string, string> = {};
      for (const piece of probeArgs.split(",")) {
        const [key, ...rest] = piece.split("=");
        if (key.trim() && rest.length) args[key.trim()] = rest.join("=").trim();
      }
      const result = await api.probeCustomScript(saved, probeTarget.trim(), probePorts.trim() || "80", args);
      setProbeOutput(result.output);
      onToast(
        result.ok ? "Probe completed" : "Probe exited with errors",
        result.ok ? "Nmap executed the script against the probe target." : "Inspect the probe output below.",
        result.ok ? "success" : "error",
      );
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Probe request failed.");
    } finally {
      setBusy(null);
    }
  };

  const isDirty = savedContent !== null && content !== savedContent;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="xl"
      title={
        <span className="flex items-center gap-2">
          <FileCode2 className="h-4 w-4 text-forge-400" />
          {initialFilename ? "Edit custom NSE script" : "New custom NSE script"}
        </span>
      }
      description="Author Lua, validate metadata, then probe it against a live target. Scripts are stored under backend/data/custom-scripts."
      footer={
        <>
          <button type="button" onClick={onClose} className="btn-secondary">
            Close
          </button>
          <button type="button" onClick={() => void validate()} disabled={busy !== null} className="btn-secondary">
            {busy === "validate" ? <Spinner className="h-3.5 w-3.5" /> : <FlaskConical className="h-3.5 w-3.5" />}
            Validate
          </button>
          <button type="button" onClick={() => void save()} disabled={busy !== null} className="btn-primary">
            {busy === "save" ? <Spinner className="h-3.5 w-3.5" /> : <Save className="h-3.5 w-3.5" />}
            Save script
          </button>
        </>
      }
    >
      <div className="grid gap-0 lg:grid-cols-[1.55fr_1fr]">
        <div className="flex min-h-0 flex-col border-b border-ink-700/70 lg:border-b-0 lg:border-r">
          <div className="flex items-center gap-2 border-b border-ink-700/60 px-4 py-2.5">
            <Code2 className="h-3.5 w-3.5 text-slate-500" />
            <input
              value={filename}
              onChange={(event) => setFilename(event.target.value)}
              placeholder="my-script.nse"
              spellCheck={false}
              className="field-mono h-7 flex-1 text-[11px]"
            />
            {isDirty ? (
              <span className="shrink-0 rounded border border-forge-400/25 bg-forge-400/10 px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wider text-forge-300">
                unsaved
              </span>
            ) : null}
          </div>
          <div className="relative">
            <textarea
              value={content}
              onChange={(event) => setContent(event.target.value)}
              spellCheck={false}
              wrap="off"
              className="code-editor h-[430px] w-full resize-none bg-[#05080d] p-3 font-mono text-[10.5px] text-slate-300 outline-none placeholder:text-slate-700"
              placeholder="-- Lua NSE script"
            />
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-ink-700/60 bg-ink-900/50 px-3 py-2">
            <div className="flex items-center gap-1.5 font-mono text-[8.5px] uppercase tracking-wider text-slate-600">
              <span>{content.split("\n").length} lines</span>
              <span className="text-slate-800">·</span>
              <span>{(new Blob([content]).size / 1024).toFixed(1)} KiB</span>
              {savedName ? (
                <>
                  <span className="text-slate-800">·</span>
                  <span className="text-signal/70">saved as {savedName}</span>
                </>
              ) : null}
            </div>
            <button
              type="button"
              onClick={() => {
                setContent(CUSTOM_NSE_TEMPLATE);
                onToast("Template restored", "The custom script template replaced the editor content.", "info");
              }}
              className="btn-ghost h-6 px-1.5 text-[9px]"
            >
              <Eraser className="h-3 w-3" /> Template
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-col">
          <div className="border-b border-ink-700/60 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Sparkles className="h-3.5 w-3.5 text-forge-400" />
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                Validation
              </span>
              {validation ? (
                <span
                  className={cn(
                    "ml-auto flex items-center gap-1 rounded-full px-1.5 py-0.5 font-mono text-[8px] uppercase tracking-wider",
                    validation.ok
                      ? "bg-signal/10 text-signal"
                      : "bg-rose-500/10 text-rose-300",
                  )}
                >
                  {validation.ok ? <CheckCircle2 className="h-2.5 w-2.5" /> : <AlertTriangle className="h-2.5 w-2.5" />}
                  {validation.ok ? "ok" : `exit ${validation.exit_code}`}
                </span>
              ) : null}
            </div>
            {error ? (
              <p className="mt-2 rounded border border-rose-500/20 bg-rose-500/[0.06] px-2 py-1.5 text-[10px] text-rose-300">
                {error}
              </p>
            ) : null}
            {!validation && !error ? (
              <p className="mt-1.5 text-[9.5px] leading-relaxed text-slate-600">
                Run <code className="font-mono text-slate-500">nmap --script-help</code> against the editor
                content. Syntax, metadata, and load errors appear here.
              </p>
            ) : null}
            {validation ? (
              <div className="mt-2 space-y-1.5">
                {validation.warnings.map((warning) => (
                  <p
                    key={warning}
                    className="flex items-start gap-1.5 rounded border border-amber-400/15 bg-amber-400/[0.04] px-2 py-1 text-[9px] leading-relaxed text-amber-200/80"
                  >
                    <AlertTriangle className="mt-0.5 h-2.5 w-2.5 shrink-0" />
                    {warning}
                  </p>
                ))}
                <pre className="code-block max-h-[130px] whitespace-pre-wrap p-2 text-[9px]">
                  {validation.output || "(validator returned no output)"}
                </pre>
              </div>
            ) : null}
          </div>

          <div className="border-b border-ink-700/60 px-4 py-2.5">
            <div className="flex items-center gap-2">
              <Wand2 className="h-3.5 w-3.5 text-forge-400" />
              <span className="text-[10.5px] font-semibold uppercase tracking-[0.12em] text-slate-400">
                Live probe
              </span>
            </div>
            <p className="mt-1 text-[9px] leading-relaxed text-slate-600">
              Saves the script, then runs it with <span className="font-mono text-slate-500">-sT -Pn -sV</span>{" "}
              against one target.
            </p>
            <div className="mt-2 grid grid-cols-2 gap-2">
              <div>
                <div className="micro-label mb-1">Target</div>
                <input
                  value={probeTarget}
                  onChange={(event) => setProbeTarget(event.target.value)}
                  placeholder="127.0.0.1"
                  spellCheck={false}
                  className="field-mono h-7 text-[10px]"
                />
              </div>
              <div>
                <div className="micro-label mb-1">Ports</div>
                <input
                  value={probePorts}
                  onChange={(event) => setProbePorts(event.target.value)}
                  placeholder="80"
                  spellCheck={false}
                  className="field-mono h-7 text-[10px]"
                />
              </div>
              <div className="col-span-2">
                <div className="micro-label mb-1">Script args</div>
                <input
                  value={probeArgs}
                  onChange={(event) => setProbeArgs(event.target.value)}
                  placeholder="path=/, verbose=true"
                  spellCheck={false}
                  className="field-mono h-7 text-[10px]"
                />
              </div>
            </div>
            <button
              type="button"
              onClick={() => void probe()}
              disabled={busy !== null}
              className="btn-secondary mt-2 h-7 w-full text-[10px]"
            >
              {busy === "probe" ? <Spinner className="h-3 w-3" /> : <Play className="h-3 w-3" />}
              Save &amp; probe
            </button>
          </div>

          <div className="min-h-0 flex-1 px-4 py-2.5">
            <div className="micro-label mb-1.5">Probe output</div>
            <pre className="code-block h-[120px] whitespace-pre-wrap p-2 text-[9px]">
              {probeOutput ?? "No probe has run yet."}
            </pre>
          </div>
        </div>
      </div>
    </Modal>
  );
}
