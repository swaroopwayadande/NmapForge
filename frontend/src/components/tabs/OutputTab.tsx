import { ArrowDownToLine, Eraser, Search, TerminalSquare, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import type { TerminalLine } from "../../types";
import { cn } from "../../lib/utils";
import { Spinner } from "../ui/Primitives";

interface OutputTabProps {
  terminal: TerminalLine[];
  socketState: string;
  scanning: boolean;
  scriptTrace: boolean;
  onScriptTraceChange: (value: boolean) => void;
  onClear: () => void;
}

export function OutputTab({
  terminal,
  socketState,
  scanning,
  scriptTrace,
  onScriptTraceChange,
  onClear,
}: OutputTabProps) {
  const [autoScroll, setAutoScroll] = useState(true);
  const [query, setQuery] = useState("");
  const bottomRef = useRef<HTMLDivElement>(null);

  const lines = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return terminal;
    return terminal.filter((line) => line.text.toLowerCase().includes(needle));
  }, [terminal, query]);

  useEffect(() => {
    if (!autoScroll || query.trim()) return;
    bottomRef.current?.scrollIntoView({ block: "end" });
  }, [lines.length, autoScroll, query]);

  const live = socketState === "open";
  const reconnecting = socketState === "connecting" || socketState === "reconnecting";

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-ink-700 bg-ink-850 px-3 py-1.5">
        <div className="flex items-center gap-1.5 text-[11.5px] font-medium text-slate-300">
          <TerminalSquare className="h-3.5 w-3.5 text-slate-500" />
          Nmap Output
          {scanning ? (
            <span className="ml-1 flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-wide text-signal">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-signal" />
              live
            </span>
          ) : live ? (
            <span className="ml-1 font-mono text-[9.5px] uppercase tracking-wide text-slate-500">connected</span>
          ) : reconnecting ? (
            <span className="ml-1 flex items-center gap-1 font-mono text-[9.5px] uppercase tracking-wide text-amber-400">
              <Spinner className="h-2.5 w-2.5" /> reconnecting
            </span>
          ) : null}
        </div>

        <div className="ml-auto flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute left-2 top-1/2 h-3 w-3 -translate-y-1/2 text-slate-600" />
            <input
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search output"
              spellCheck={false}
              className="field h-7 w-[170px] pl-6 pr-6 text-[11px]"
            />
            {query ? (
              <button
                type="button"
                onClick={() => setQuery("")}
                className="absolute right-1.5 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-200"
                title="Clear search"
              >
                <X className="h-3 w-3" />
              </button>
            ) : null}
          </div>

          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-400">
            <input
              type="checkbox"
              checked={autoScroll}
              onChange={(event) => setAutoScroll(event.target.checked)}
              className="forge-check h-3 w-3"
            />
            <ArrowDownToLine className="h-3 w-3" />
            Auto-scroll
          </label>

          <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-slate-400">
            <input
              type="checkbox"
              checked={scriptTrace}
              onChange={(event) => onScriptTraceChange(event.target.checked)}
              className="forge-check h-3 w-3"
            />
            <span className="font-mono text-[10px]">--script-trace</span>
          </label>

          <button
            type="button"
            onClick={onClear}
            disabled={!terminal.length}
            className="btn-icon h-7 w-7"
            title="Clear the local output view"
          >
            <Eraser className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>

      <div className="relative min-h-0 flex-1 overflow-auto bg-[#121417]">
        {lines.length ? (
          <div className="min-w-full px-3 py-2 font-mono text-[11.5px] leading-[1.55]">
            {lines.map((line, index) => (
              <div
                key={`${index}-${line.stage ?? "x"}`}
                className={cn(
                  "whitespace-pre-wrap break-all",
                  line.stage === 2 ? "text-sky-300/90" : "text-slate-300",
                  /^Nmap scan report|^Nmap done|^PORT\s+STATE|^Host is up/.test(line.text)
                    ? "text-slate-100"
                    : "",
                )}
              >
                {line.text}
              </div>
            ))}
            <div ref={bottomRef} />
          </div>
        ) : (
          <div className="flex h-full flex-col items-center justify-center gap-2 px-6 text-center">
            <TerminalSquare className="h-6 w-6 text-slate-700" />
            <p className="text-[12px] text-slate-500">
              {query ? "No output lines match that search." : "Run a scan to stream Nmap output here."}
            </p>
            {scanning && !query ? (
              <p className="flex items-center gap-1.5 font-mono text-[10px] text-slate-600">
                <Spinner className="h-3 w-3" /> waiting for output…
              </p>
            ) : null}
          </div>
        )}
      </div>

      <div className="flex h-6 shrink-0 items-center justify-between border-t border-ink-800 bg-ink-850 px-3 font-mono text-[9.5px] text-slate-600">
        <span>
          {lines.length}
          {query ? ` / ${terminal.length}` : ""} lines
        </span>
        <span>{query ? "filtered view" : autoScroll ? "following tail" : "manual scroll"}</span>
      </div>
    </div>
  );
}
