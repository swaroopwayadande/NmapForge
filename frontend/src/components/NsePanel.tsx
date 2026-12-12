import {
  Braces,
  Code2,
  Filter,
  Info,
  Loader2,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  Terminal,
  Trash2,
  Wand2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { api, ApiError } from "../api";
import type {
  NseScriptDetail,
  NseScriptSummary,
  NseSearchResponse,
  ScanConfig,
  ScriptArg,
} from "../types";
import { cn, truncate } from "../lib/utils";
import { CategoryBadge, Drawer, EmptyState, InlineError, Spinner, Toggle } from "./ui/Primitives";

interface NsePanelProps {
  config: ScanConfig;
  onChange: (patch: Partial<ScanConfig>) => void;
  elevated: boolean;
  refreshKey: number;
  onNewCustomScript: () => void;
  onEditCustomScript: (filename: string, content: string) => void;
  onToast: (title: string, message?: string, kind?: "success" | "error" | "info") => void;
}

export function NsePanel({
  config,
  onChange,
  elevated,
  refreshKey,
  onNewCustomScript,
  onEditCustomScript,
  onToast,
}: NsePanelProps) {
  const [query, setQuery] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [categories, setCategories] = useState<string[]>([]);
  const [expression, setExpression] = useState("");
  const [expressionOpen, setExpressionOpen] = useState(false);
  const [rows, setRows] = useState<ExpressionRow[]>([]);
  const [scripts, setScripts] = useState<NseScriptSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [categoryCounts, setCategoryCounts] = useState<Record<string, number>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [expressionError, setExpressionError] = useState<string | null>(null);
  const [detail, setDetail] = useState<NseScriptDetail | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailOpen, setDetailOpen] = useState(false);
  const [showSource, setShowSource] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

  const compiledExpression = useMemo(() => compileExpression(rows), [rows]);
  useEffect(() => {
    setExpression(compiledExpression);
  }, [compiledExpression]);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedQuery(query), 240);
    return () => window.clearTimeout(timer);
  }, [query]);

  const abortRef = useRef<AbortController | null>(null);
  const loadScripts = async () => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    setError(null);
    try {
      const response: NseSearchResponse = await api.nseScripts(
        {
          q: debouncedQuery,
          categories,
          expression,
          limit: 400,
        },
        controller.signal,
      );
      setScripts(response.scripts);
      setTotal(response.total);
      setCategoryCounts(response.categories);
      setExpressionError(response.expression_error);
    } catch (err) {
      if ((err as Error).name !== "AbortError") {
        setError(err instanceof ApiError ? err.message : "Could not load the NSE library.");
      }
    } finally {
      if (!controller.signal.aborted) setLoading(false);
    }
  };

  useEffect(() => {
    void loadScripts();
    return () => abortRef.current?.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [debouncedQuery, categories, expression, refreshKey]);

  const selectedSet = useMemo(() => new Set(config.scripts), [config.scripts]);

  const toggleScript = (script: NseScriptSummary) => {
    if (selectedSet.has(script.id)) {
      onChange({ scripts: config.scripts.filter((item) => item !== script.id) });
    } else {
      onChange({ scripts: [...config.scripts, script.id] });
    }
  };

  const openDetail = async (script: NseScriptSummary) => {
    setDetailOpen(true);
    setDetailLoading(true);
    setDetailError(null);
    setShowSource(false);
    try {
      setDetail(await api.nseScript(script.id));
    } catch {
      setDetail(null);
      setDetailError("Could not load this script's metadata.");
    } finally {
      setDetailLoading(false);
    }
  };

  const refresh = async () => {
    setRefreshing(true);
    try {
      const result = await api.refreshNse();
      await loadScripts();
      onToast("NSE library refreshed", `${result.script_count} scripts indexed from disk.`, "success");
    } catch {
      onToast("Refresh failed", "Could not rebuild the NSE index.", "error");
    } finally {
      setRefreshing(false);
    }
  };

  const categoryOrder = useMemo(
    () => Object.entries(categoryCounts).sort((a, b) => b[1] - a[1]).map(([name]) => name),
    [categoryCounts],
  );

  const allCategories = useMemo(
    () => Array.from(new Set([...categoryOrder, ...categories])),
    [categoryOrder, categories],
  );

  return (
    <div className="flex h-full flex-col">
      <div className="flex shrink-0 items-center justify-between border-b border-ink-700/60 px-3.5 py-2.5">
        <div className="flex items-center gap-2">
          <Braces className="h-3.5 w-3.5 text-forge-400" />
          <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
            NSE library
          </span>
          <span className="pill">{total}</span>
        </div>
        <div className="flex items-center gap-0.5">
          <button
            type="button"
            onClick={() => void refresh()}
            disabled={refreshing}
            className="btn-icon h-7 w-7"
            title="Re-index scripts from disk"
          >
            <RefreshCw className={cn("h-3 w-3", refreshing && "animate-spin")} />
          </button>
          <button
            type="button"
            onClick={onNewCustomScript}
            className="btn-secondary h-7 px-2 text-[10px]"
            title="Write a custom NSE script"
          >
            <Plus className="h-3 w-3" />
            Custom
          </button>
        </div>
      </div>

      <div className="shrink-0 space-y-2 border-b border-ink-700/50 px-3.5 py-2.5">
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-600" />
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search scripts, categories, arguments…"
            spellCheck={false}
            className="field h-8 pl-8 pr-8 text-[11px]"
          />
          {query ? (
            <button
              type="button"
              onClick={() => setQuery("")}
              className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-600 hover:text-slate-300"
            >
              <X className="h-3 w-3" />
            </button>
          ) : null}
        </div>

        <div className="flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => setExpressionOpen(!expressionOpen)}
            className={cn(
              "flex items-center gap-1.5 text-[10px] font-medium transition",
              expressionOpen || rows.length ? "text-forge-300" : "text-slate-500 hover:text-slate-300",
            )}
          >
            <Filter className="h-3 w-3" />
            Boolean expression
            {rows.length ? (
              <span className="rounded bg-forge-400/10 px-1 font-mono text-[9px] text-forge-300">
                {rows.length}
              </span>
            ) : null}
          </button>
          {categories.length ? (
            <button
              type="button"
              onClick={() => setCategories([])}
              className="font-mono text-[9px] uppercase tracking-wider text-slate-500 hover:text-slate-300"
            >
              clear {categories.length} filter{categories.length === 1 ? "" : "s"}
            </button>
          ) : null}
        </div>

        {expressionOpen ? (
          <div className="space-y-1.5 rounded-lg border border-ink-700/70 bg-ink-900/60 p-2">
            {rows.length === 0 ? (
              <p className="px-1 py-0.5 text-[9.5px] leading-relaxed text-slate-600">
                Terms match an NSE category or a script id. Wildcards like{" "}
                <span className="font-mono text-slate-500">http-*</span> are supported.
              </p>
            ) : null}
            {rows.map((row, index) => (
              <div key={row.id} className="flex items-center gap-1.5">
                {index > 0 ? (
                  <select
                    value={row.join}
                    onChange={(event) =>
                      updateRow(setRows, row.id, { join: event.target.value as "and" | "or" })
                    }
                    className="h-6 w-[54px] rounded border border-ink-700 bg-ink-800 px-1 font-mono text-[9px] uppercase text-forge-300 outline-none"
                  >
                    <option value="and">and</option>
                    <option value="or">or</option>
                  </select>
                ) : (
                  <span className="w-[54px] shrink-0 font-mono text-[9px] uppercase tracking-wider text-slate-600">
                    where
                  </span>
                )}
                <button
                  type="button"
                  onClick={() => updateRow(setRows, row.id, { not: !row.not })}
                  className={cn(
                    "h-6 w-7 shrink-0 rounded border font-mono text-[9px] uppercase transition",
                    row.not
                      ? "border-rose-400/40 bg-rose-400/10 text-rose-300"
                      : "border-ink-700 bg-ink-800 text-slate-600 hover:text-slate-300",
                  )}
                  title="Negate this term"
                >
                  not
                </button>
                <input
                  value={row.term}
                  onChange={(event) => updateRow(setRows, row.id, { term: event.target.value })}
                  placeholder={index === 0 ? "safe" : "vuln"}
                  spellCheck={false}
                  className="h-6 min-w-0 flex-1 rounded border border-ink-700 bg-ink-900 px-2 font-mono text-[10px] text-slate-300 outline-none placeholder:text-slate-700 focus:border-forge-400/40"
                />
                <button
                  type="button"
                  onClick={() => setRows(rows.filter((item) => item.id !== row.id))}
                  className="btn-icon h-6 w-6 shrink-0"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
            <div className="flex items-center gap-1.5 pt-0.5">
              <button
                type="button"
                onClick={() =>
                  setRows([
                    ...rows,
                    { id: Math.random().toString(36).slice(2), not: false, term: "", join: "and" },
                  ])
                }
                className="btn-ghost h-6 px-1.5 text-[9px]"
              >
                <Plus className="h-3 w-3" /> Add term
              </button>
              {rows.length || expression ? (
                <button
                  type="button"
                  onClick={() => {
                    setRows([]);
                    setExpression("");
                  }}
                  className="btn-ghost h-6 px-1.5 text-[9px] text-slate-600"
                >
                  Clear
                </button>
              ) : null}
            </div>
            {expression ? (
              <div className="rounded border border-ink-700/60 bg-[#070b11] px-2 py-1 font-mono text-[9px] text-forge-200/80">
                {expression}
              </div>
            ) : null}
            {expressionError ? (
              <p className="px-1 font-mono text-[9px] text-rose-400">{expressionError}</p>
            ) : null}
          </div>
        ) : null}

        <div className="flex gap-1 overflow-x-auto pb-0.5 no-scrollbar">
          <CategoryPill
            label="all"
            active={categories.length === 0}
            onClick={() => setCategories([])}
          />
          {allCategories.slice(0, 26).map((category) => (
            <CategoryPill
              key={category}
              label={category}
              count={categoryCounts[category]}
              active={categories.includes(category)}
              onClick={() =>
                setCategories(
                  categories.includes(category)
                    ? categories.filter((item) => item !== category)
                    : [...categories, category],
                )
              }
            />
          ))}
        </div>
      </div>

      {config.scripts.length ? (
        <div className="shrink-0 border-b border-ink-700/50 bg-forge-400/[0.03] px-3 py-2">
          <div className="mb-1.5 flex items-center justify-between">
            <span className="micro-label text-forge-400/70">Selected · {config.scripts.length}</span>
            <button
              type="button"
              onClick={() => onChange({ scripts: [] })}
              className="font-mono text-[9px] uppercase tracking-wider text-slate-500 hover:text-rose-300"
            >
              clear all
            </button>
          </div>
          <div className="flex flex-wrap gap-1">
            {config.scripts.map((script) => (
              <span
                key={script}
                className="inline-flex items-center gap-1 rounded-md border border-forge-400/25 bg-forge-400/10 py-0.5 pl-1.5 pr-0.5 font-mono text-[9px] text-forge-200"
              >
                {script.replace("custom:", "")}
                <button
                  type="button"
                  onClick={() => onChange({ scripts: config.scripts.filter((item) => item !== script) })}
                  className="rounded p-0.5 text-forge-300/60 hover:bg-forge-400/10 hover:text-forge-100"
                >
                  <X className="h-2.5 w-2.5" />
                </button>
              </span>
            ))}
          </div>
        </div>
      ) : null}

      <div className="min-h-0 flex-1 overflow-y-auto">
        {error ? (
          <div className="p-3">
            <InlineError>{error}</InlineError>
          </div>
        ) : null}
        {loading && scripts.length === 0 ? (
          <div className="flex items-center justify-center gap-2 py-10 text-[11px] text-slate-500">
            <Spinner /> Indexing NSE scripts…
          </div>
        ) : null}
        {!loading && !error && scripts.length === 0 ? (
          <EmptyState
            compact
            icon={<Search className="h-4 w-4" />}
            title="No scripts matched"
            description="Try another search, clear category filters, or relax the boolean expression."
          />
        ) : null}
        <div className={cn("divide-y divide-ink-700/40", loading && "opacity-70")}>
          {scripts.map((script) => {
            const selected = selectedSet.has(script.id);
            return (
              <div
                key={script.id}
                className={cn(
                  "group relative px-3 py-2 transition",
                  selected ? "bg-forge-400/[0.04]" : "hover:bg-ink-800/60",
                )}
              >
                <div className="flex items-start gap-2">
                  <button
                    type="button"
                    onClick={() => toggleScript(script)}
                    aria-label={selected ? `Remove ${script.id}` : `Add ${script.id}`}
                    className={cn(
                      "mt-0.5 flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded border transition",
                      selected
                        ? "border-forge-400 bg-forge-400 text-ink-950"
                        : "border-slate-600 bg-ink-900 text-transparent hover:border-slate-400",
                    )}
                  >
                    <svg viewBox="0 0 10 10" className="h-2.5 w-2.5 fill-none stroke-current" strokeWidth="1.8">
                      <path d="M1.5 5.2 4 7.6 8.6 2.4" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => void openDetail(script)}
                        className={cn(
                          "truncate font-mono text-[11px] font-medium hover:underline",
                          selected ? "text-forge-200" : "text-slate-300",
                        )}
                      >
                        {script.id.replace("custom:", "")}
                      </button>
                      {script.custom ? (
                        <span className="rounded border border-violet-400/30 bg-violet-400/10 px-1 py-px font-mono text-[7.5px] uppercase tracking-wider text-violet-300">
                          custom
                        </span>
                      ) : null}
                      {script.args_count > 0 ? (
                        <span className="flex items-center gap-0.5 font-mono text-[8px] text-slate-600">
                          <Terminal className="h-2.5 w-2.5" />
                          {script.args_count}
                        </span>
                      ) : null}
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1">
                      {script.categories.slice(0, 4).map((category) => (
                        <CategoryBadge key={category} category={category} compact />
                      ))}
                    </div>
                    <p className="mt-1 line-clamp-2 text-[10px] leading-relaxed text-slate-500">
                      {truncate(script.description || "No description metadata.", 160)}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void openDetail(script)}
                    className="btn-icon mt-0.5 h-6 w-6 shrink-0 opacity-0 group-hover:opacity-100"
                    title="Script details and arguments"
                  >
                    <Info className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
        {scripts.length > 0 ? (
          <div className="flex items-center justify-center gap-1.5 border-t border-ink-700/40 px-3 py-2 text-[9px] text-slate-600">
            <Sparkles className="h-2.5 w-2.5" />
            {scripts.length === total ? (
              <>All {total} matching scripts</>
            ) : (
              <>Showing {scripts.length} of {total} — refine the search</>
            )}
          </div>
        ) : null}
      </div>

      <ScriptDetailDrawer
        open={detailOpen}
        onClose={() => setDetailOpen(false)}
        detail={detail}
        loading={detailLoading}
        error={detailError}
        config={config}
        onChange={onChange}
        showSource={showSource}
        setShowSource={setShowSource}
        elevated={elevated}
        onEditCustomScript={onEditCustomScript}
        onToast={onToast}
      />
    </div>
  );
}

interface ExpressionRow {
  id: string;
  not: boolean;
  term: string;
  join: "and" | "or";
}

function updateRow(
  setter: Dispatch<SetStateAction<ExpressionRow[]>>,
  id: string,
  patch: Partial<ExpressionRow>,
) {
  setter((rows) => rows.map((row) => (row.id === id ? { ...row, ...patch } : row)));
}

function compileExpression(rows: ExpressionRow[]): string {
  const parts: string[] = [];
  rows.forEach((row, index) => {
    const term = row.term.trim();
    if (!term) return;
    const wrapped = /\s/.test(term) ? `"${term}"` : term;
    const negated = row.not ? `not ${wrapped}` : wrapped;
    if (parts.length === 0) {
      parts.push(negated);
    } else {
      parts.push(row.join, negated);
    }
  });
  return parts.join(" ");
}

function CategoryPill({
  label,
  count,
  active,
  onClick,
}: {
  label: string;
  count?: number;
  active: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "shrink-0 rounded-full border px-2 py-0.5 font-mono text-[8.5px] uppercase tracking-wider transition",
        active
          ? "border-forge-400/50 bg-forge-400/15 text-forge-200"
          : "border-ink-700 bg-ink-850 text-slate-500 hover:border-slate-600 hover:text-slate-300",
      )}
    >
      {label}
      {count != null ? <span className="ml-1 opacity-50">{count}</span> : null}
    </button>
  );
}

function ScriptDetailDrawer({
  open,
  onClose,
  detail,
  loading,
  error,
  config,
  onChange,
  showSource,
  setShowSource,
  elevated,
  onEditCustomScript,
  onToast,
}: {
  open: boolean;
  onClose: () => void;
  detail: NseScriptDetail | null;
  loading: boolean;
  error: string | null;
  config: ScanConfig;
  onChange: (patch: Partial<ScanConfig>) => void;
  showSource: boolean;
  setShowSource: (value: boolean) => void;
  elevated: boolean;
  onEditCustomScript: (filename: string, content: string) => void;
  onToast: (title: string, message?: string, kind?: "success" | "error" | "info") => void;
}) {
  const selected = detail ? config.scripts.includes(detail.id) : false;

  const setArg = (name: string, value: string) => {
    const next = { ...config.script_args };
    if (value === "") delete next[name];
    else next[name] = value;
    onChange({ script_args: next });
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      eyebrow="NSE script"
      title={detail?.id ?? "Script detail"}
      width="max-w-[560px]"
      footer={
        detail ? (
          <>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(
                    `nmap --script ${detail.id.replace("custom:", "")} <target>`,
                  );
                  onToast("Command copied", "Paste it into a terminal or the NmapForge CLI.", "success");
                } catch {
                  onToast("Copy failed", "Your browser blocked clipboard access.", "error");
                }
              }}
              className="btn-secondary"
            >
              <Terminal className="h-3.5 w-3.5" />
              Copy usage
            </button>
            <button
              type="button"
              onClick={() => {
                onChange({
                  scripts: selected
                    ? config.scripts.filter((item) => item !== detail.id)
                    : [...config.scripts, detail.id],
                });
                if (!selected) onToast("Script queued", `${detail.id} will run with the next scan.`, "success");
              }}
              className={selected ? "btn-secondary" : "btn-primary"}
            >
              {selected ? <X className="h-3.5 w-3.5" /> : <Plus className="h-3.5 w-3.5" />}
              {selected ? "Remove script" : "Add to scan"}
            </button>
          </>
        ) : null
      }
    >
      {loading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-xs text-slate-500">
          <Spinner /> Loading metadata…
        </div>
      ) : error ? (
        <div className="p-4">
          <InlineError>{error}</InlineError>
        </div>
      ) : detail ? (
        <div className="space-y-5 p-5">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="pill text-forge-300">{detail.filename}</span>
            {detail.custom ? (
              <span className="pill border-violet-400/30 bg-violet-400/10 text-violet-300">custom</span>
            ) : null}
            {!elevated ? null : <span className="pill">elevated</span>}
            {detail.categories.map((category) => (
              <CategoryBadge key={category} category={category} />
            ))}
          </div>

          <p className="whitespace-pre-line text-[12px] leading-relaxed text-slate-400">
            {detail.description || "This script has no description metadata."}
          </p>

          {detail.usage ? (
            <div>
              <div className="micro-label mb-1.5">Usage</div>
              <pre className="code-block whitespace-pre-wrap p-2.5 text-[10px]">{detail.usage}</pre>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3">
            <div>
              <div className="micro-label mb-1">Author</div>
              <p className="text-[11px] text-slate-400">{detail.author || "—"}</p>
            </div>
            <div>
              <div className="micro-label mb-1">License</div>
              <p className="truncate text-[11px] text-slate-400" title={detail.license}>
                {detail.license || "—"}
              </p>
            </div>
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <div className="micro-label">Arguments · {detail.args.length}</div>
              {detail.args.length ? (
                <span className="font-mono text-[9px] text-slate-600">written to --script-args</span>
              ) : null}
            </div>
            {detail.args.length === 0 ? (
              <div className="rounded-lg border border-dashed border-ink-700 px-3 py-4 text-center text-[10px] text-slate-600">
                No documented `@args` in this script. Use the CLI preview to pass free-form script args.
              </div>
            ) : (
              <div className="space-y-3">
                {detail.args.map((arg) => (
                  <ArgField
                    key={arg.name}
                    arg={arg}
                    value={config.script_args[arg.name] ?? ""}
                    onChange={(value) => setArg(arg.name, value)}
                  />
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="mb-2 flex items-center justify-between">
              <div className="micro-label flex items-center gap-1.5">
                <Code2 className="h-3 w-3" /> Source
              </div>
              <div className="flex items-center gap-2">
                {detail.custom ? (
                  <button
                    type="button"
                    onClick={() => onEditCustomScript(detail.filename, detail.source)}
                    className="btn-ghost h-6 px-1.5 text-[9px]"
                  >
                    <Wand2 className="h-3 w-3" /> Edit
                  </button>
                ) : null}
                <Toggle checked={showSource} size="sm" onChange={setShowSource} />
              </div>
            </div>
            {showSource ? (
              <pre className="code-block max-h-[360px] whitespace-pre p-3 text-[10px]">{detail.source}</pre>
            ) : (
              <p className="text-[9px] text-slate-600">Toggle to inspect the Lua implementation.</p>
            )}
          </div>
        </div>
      ) : null}
    </Drawer>
  );
}

function ArgField({
  arg,
  value,
  onChange,
}: {
  arg: ScriptArg;
  value: string;
  onChange: (value: string) => void;
}) {
  const active = value !== "";
  return (
    <div className="rounded-lg border border-ink-700/70 bg-ink-900/40 p-2.5">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5">
            <code className={cn("font-mono text-[10.5px]", active ? "text-forge-300" : "text-slate-300")}>
              {arg.name}
            </code>
            <span className="rounded border border-ink-700 px-1 font-mono text-[8px] uppercase text-slate-600">
              {arg.type}
            </span>
            {active ? <span className="h-1 w-1 rounded-full bg-signal" /> : null}
          </div>
          {arg.description ? (
            <p className="mt-0.5 text-[9.5px] leading-relaxed text-slate-500">{arg.description}</p>
          ) : null}
        </div>
        {active ? (
          <button
            type="button"
            onClick={() => onChange("")}
            className="text-[9px] uppercase tracking-wider text-slate-600 hover:text-rose-300"
          >
            reset
          </button>
        ) : null}
      </div>

      {arg.type === "boolean" ? (
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            onClick={() => onChange(value === "true" ? "" : "true")}
            className={cn(
              "rounded-md border px-2 py-1 font-mono text-[9px] transition",
              value === "true"
                ? "border-signal/40 bg-signal/10 text-signal"
                : "border-ink-700 text-slate-500 hover:text-slate-300",
            )}
          >
            true
          </button>
          <button
            type="button"
            onClick={() => onChange(value === "false" ? "" : "false")}
            className={cn(
              "rounded-md border px-2 py-1 font-mono text-[9px] transition",
              value === "false"
                ? "border-rose-400/40 bg-rose-400/10 text-rose-300"
                : "border-ink-700 text-slate-500 hover:text-slate-300",
            )}
          >
            false
          </button>
          <span className="text-[9px] text-slate-600">unset uses the script default</span>
        </div>
      ) : arg.type === "select" && arg.choices.length ? (
        <select
          value={value}
          onChange={(event) => onChange(event.target.value)}
          className="field-mono mt-2 h-7 text-[10px]"
        >
          <option value="">script default</option>
          {arg.choices.map((choice) => (
            <option key={choice} value={choice}>
              {choice}
            </option>
          ))}
        </select>
      ) : (
        <input
          type={arg.type === "number" ? "number" : arg.secret ? "password" : "text"}
          value={value}
          placeholder={arg.default ?? arg.placeholder ?? "script default"}
          onChange={(event) => onChange(event.target.value)}
          spellCheck={false}
          className="field-mono mt-2 h-7 text-[10px]"
        />
      )}
    </div>
  );
}
