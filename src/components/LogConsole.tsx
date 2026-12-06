import { useEffect, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Info,
  Trash2,
} from "lucide-react";
import { ObfuscationLogEntry } from "../types/obfuscator";

interface LogConsoleProps {
  logs: ObfuscationLogEntry[];
  isRunning: boolean;
  progress: number;
  onClearLogs: () => void;
}

export function LogConsole({
  logs,
  isRunning,
  progress,
  onClearLogs,
}: LogConsoleProps) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [logs]);

  const handleCopyLogs = async () => {
    if (logs.length === 0) return;
    const text = logs
      .map(
        (entry) =>
          `[${entry.timestamp}] [${entry.stage}] ${entry.message} (${entry.elapsedMs.toFixed(1)} ms)`
      )
      .join("\n");
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked in some restricted iframes
    }
  };

  const renderLevelIcon = (level: ObfuscationLogEntry["level"]) => {
    if (level === "success") {
      return <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />;
    }
    if (level === "error") {
      return <AlertCircle className="h-3.5 w-3.5 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />;
    }
    if (level === "warn") {
      return <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />;
    }
    return <Info className="h-3.5 w-3.5 text-blue-400 shrink-0 mt-0.5" aria-hidden="true" />;
  };

  return (
    <section
      id="logs"
      aria-label="Obfuscation execution logs"
      className="flex h-full flex-col rounded-xl border border-slate-800/90 bg-[#101622]"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-slate-100">
            Obfuscation Logs
          </h2>
          <p className="mt-0.5 text-xs text-slate-400 tabular-nums">
            {isRunning
              ? `Processing pipeline · ${progress}%`
              : logs.length > 0
                ? `${logs.length} pipeline event${logs.length === 1 ? "" : "s"} recorded`
                : "Awaiting obfuscation job"}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyLogs}
            disabled={logs.length === 0}
            className="inline-flex min-h-[40px] items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-emerald-400" aria-hidden="true" />
                Copied
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                Copy Logs
              </>
            )}
          </button>
          <button
            type="button"
            onClick={onClearLogs}
            disabled={logs.length === 0 || isRunning}
            className="inline-flex min-h-[40px] items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 border border-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
          >
            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
            Clear
          </button>
        </div>
      </div>

      {/* Progress Track */}
      <div className="h-1 w-full bg-slate-800/80 overflow-hidden">
        <div
          className={`h-full transition-[width] duration-200 ease-out ${
            logs.some((l) => l.level === "error")
              ? "bg-red-500"
              : progress === 100
                ? "bg-emerald-500"
                : "bg-blue-500"
          }`}
          style={{ width: `${progress}%` }}
        />
      </div>

      <div
        ref={scrollRef}
        className="cirus-scroll flex-1 overflow-y-auto p-4 font-mono text-xs min-h-[320px] max-h-[460px]"
      >
        {logs.length === 0 ? (
          <div className="flex h-full min-h-[280px] flex-col items-center justify-center text-center px-6">
            <p className="text-sm font-sans font-medium text-slate-300">
              No pipeline events yet
            </p>
            <p className="mt-1.5 max-w-sm font-sans text-xs leading-relaxed text-slate-400">
              Upload a Luau script (up to 40 MB) or enter source code, then click
              Obfuscate to stream real-time lexer, AST, IR, and VM assembly logs.
            </p>
          </div>
        ) : (
          <ul className="space-y-2.5">
            {logs.map((entry) => (
              <li
                key={entry.id}
                className="flex items-start gap-2.5 border-b border-slate-800/60 pb-2.5 last:border-b-0 last:pb-0"
              >
                {renderLevelIcon(entry.level)}
                <div className="min-w-0 flex-1 space-y-0.5">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-0.5 text-[11px] text-slate-400 tabular-nums">
                    <span>
                      {entry.timestamp} ·{" "}
                      <span
                        className={
                          entry.level === "error"
                            ? "text-red-400 font-semibold"
                            : entry.level === "success"
                              ? "text-emerald-400 font-semibold"
                              : "text-slate-300 font-semibold"
                        }
                      >
                        {entry.stage}
                      </span>
                    </span>
                    <span>{entry.elapsedMs.toFixed(1)} ms</span>
                  </div>
                  <p
                    className={`leading-relaxed break-words ${
                      entry.level === "error"
                        ? "text-red-200"
                        : entry.level === "success"
                          ? "text-emerald-200"
                          : "text-slate-200"
                    }`}
                  >
                    {entry.message}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
