import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Check,
  Copy,
  Download,
  Loader2,
  Maximize2,
  Minimize2,
  Play,
  RefreshCw,
  ShieldCheck,
  Terminal,
  WrapText,
} from "lucide-react";
import { Header } from "./components/Header";
import { LogConsole } from "./components/LogConsole";
import { NotificationToast } from "./components/NotificationToast";
import { UploadDropzone } from "./components/UploadDropzone";
import {
  formatBytes,
  MAX_UPLOAD_BYTES,
  NotificationState,
  ObfuscationJobResult,
  ObfuscationLogEntry,
  ProtectionConfig,
} from "./types/obfuscator";

type InputMode = "file" | "editor";

const SAMPLE_LUAU_SCRIPT = `-- Sample Luau Module for Cirus Obfuscator
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")

type SessionData = {
  userId: number,
  joinedAt: number,
  verified: boolean,
}

local activeSessions: { [number]: SessionData } = {}

local function registerPlayer(player: Player): SessionData
  local record: SessionData = {
    userId = player.UserId,
    joinedAt = os.clock(),
    verified = player.AccountAge >= 7,
  }
  activeSessions[player.UserId] = record
  return record
end

local function formatSummary(record: SessionData): string
  local statusLabel = if record.verified then "verified" else "pending"
  return string.format("User %d [%s]", record.userId, statusLabel)
end

Players.PlayerAdded:Connect(function(player: Player)
  local session = registerPlayer(player)
  print("[Session]", formatSummary(session))
end)

Players.PlayerRemoving:Connect(function(player: Player)
  activeSessions[player.UserId] = nil
end)
`;

function parseSeed(rawSeed: string): number {
  const trimmed = rawSeed.trim();
  if (!trimmed) return 0x415a5435;
  if (/^0x[0-9a-f]+$/i.test(trimmed)) {
    return Number.parseInt(trimmed, 16) >>> 0;
  }
  if (/^\d+$/.test(trimmed)) {
    return Number.parseInt(trimmed, 10) >>> 0;
  }
  let hash = 0x811c9dc5;
  for (let i = 0; i < trimmed.length; i++) {
    hash ^= trimmed.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash >>> 0;
}

function formatTimestamp(date: Date): string {
  const hh = String(date.getHours()).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  const ss = String(date.getSeconds()).padStart(2, "0");
  const ms = String(date.getMilliseconds()).padStart(3, "0");
  return `${hh}:${mm}:${ss}.${ms}`;
}

export default function App() {
  const [inputMode, setInputMode] = useState<InputMode>("file");
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileHeadPreview, setFileHeadPreview] = useState<string>("");
  const [fileError, setFileError] = useState<string | null>(null);
  const [editorCode, setEditorCode] = useState<string>(SAMPLE_LUAU_SCRIPT);

  const [protection, setProtection] = useState<ProtectionConfig>({
    enableAntiTamper: true,
    enableAntiHook: true,
    enableAntiDump: true,
    seed: "0x415A5435",
  });

  const [isRunning, setIsRunning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [logs, setLogs] = useState<ObfuscationLogEntry[]>([]);
  const [result, setResult] = useState<ObfuscationJobResult | null>(null);
  const [notification, setNotification] = useState<NotificationState | null>(null);
  const [copiedOutput, setCopiedOutput] = useState(false);
  const [wrapOutput, setWrapOutput] = useState(true);
  const [isOutputExpanded, setIsOutputExpanded] = useState(false);

  const workerRef = useRef<Worker | null>(null);
  const downloadUrlRef = useRef<string | null>(null);
  const resultRef = useRef<ObfuscationJobResult | null>(null);
  const outputSectionRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    resultRef.current = result;
  }, [result]);

  useEffect(() => {
    return () => {
      if (workerRef.current) {
        workerRef.current.terminate();
        workerRef.current = null;
      }
      if (downloadUrlRef.current) {
        URL.revokeObjectURL(downloadUrlRef.current);
        downloadUrlRef.current = null;
      }
    };
  }, []);

  const editorByteSize = useMemo(
    () => new Blob([editorCode]).size,
    [editorCode]
  );

  const activeInputSize = useMemo(() => {
    if (inputMode === "file") {
      return selectedFile ? selectedFile.size : 0;
    }
    return editorByteSize;
  }, [inputMode, selectedFile, editorByteSize]);

  const appendLog = useCallback(
    (entry: Omit<ObfuscationLogEntry, "id" | "timestamp">) => {
      setLogs((prev) => [
        ...prev,
        {
          ...entry,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
          timestamp: formatTimestamp(new Date()),
        },
      ]);
    },
    []
  );

  const handleSelectFile = async (file: File) => {
    setFileError(null);
    const lowerName = file.name.toLowerCase();
    const isAllowedExt =
      lowerName.endsWith(".lua") ||
      lowerName.endsWith(".luau") ||
      lowerName.endsWith(".txt");

    if (!isAllowedExt) {
      setSelectedFile(null);
      setFileHeadPreview("");
      setFileError(
        `Unsupported file type "${file.name}". Please upload a .lua, .luau, or .txt script.`
      );
      return;
    }

    if (file.size === 0) {
      setSelectedFile(null);
      setFileHeadPreview("");
      setFileError("The selected file is empty (0 bytes).");
      return;
    }

    if (file.size > MAX_UPLOAD_BYTES) {
      setSelectedFile(null);
      setFileHeadPreview("");
      setFileError(
        `File "${file.name}" is ${formatBytes(file.size)}, which exceeds the 40 MB maximum limit.`
      );
      return;
    }

    setSelectedFile(file);
    try {
      const headText = await file.slice(0, 4096).text();
      setFileHeadPreview(
        file.size > 4096 ? `${headText}\n... (preview truncated)` : headText
      );
    } catch {
      setFileHeadPreview("Preview unavailable for this file.");
    }
  };

  const handleClearFile = () => {
    setSelectedFile(null);
    setFileHeadPreview("");
    setFileError(null);
  };

  const handleLoadSample = () => {
    setInputMode("editor");
    setEditorCode(SAMPLE_LUAU_SCRIPT);
    setFileError(null);
    const el = document.getElementById("workbench");
    el?.scrollIntoView({ behavior: "smooth" });
  };

  const handleRandomizeSeed = () => {
    const rand = Math.floor(Math.random() * 0xffffffff) >>> 0;
    setProtection((prev) => ({
      ...prev,
      seed: `0x${rand.toString(16).toUpperCase().padStart(8, "0")}`,
    }));
  };

  const triggerDownload = useCallback((_jobId?: string) => {
    const activeResult = resultRef.current;
    if (!activeResult) return;
    const link = document.createElement("a");
    link.href = activeResult.downloadUrl;
    link.download = activeResult.outputFilename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }, []);

  const triggerBrowserNotification = useCallback(
    (title: string, body: string) => {
      if (typeof window === "undefined" || !("Notification" in window)) {
        return;
      }
      if (Notification.permission === "granted") {
        try {
          new Notification(title, { body });
        } catch {
          // Ignore browser notification errors inside restricted iframes
        }
      }
    },
    []
  );

  const handleObfuscate = () => {
    if (isRunning) return;

    if (inputMode === "file" && !selectedFile) {
      setFileError("Select a .lua or .luau file (up to 40 MB) before obfuscating.");
      return;
    }

    if (inputMode === "editor") {
      if (!editorCode.trim()) {
        appendLog({
          stage: "ERROR",
          level: "error",
          progress: 0,
          message: "Editor is empty. Enter Luau code or switch to file upload.",
          elapsedMs: 0,
        });
        return;
      }
      if (editorByteSize > MAX_UPLOAD_BYTES) {
        appendLog({
          stage: "ERROR",
          level: "error",
          progress: 0,
          message: `Script size (${formatBytes(editorByteSize)}) exceeds the 40 MB limit.`,
          elapsedMs: 0,
        });
        return;
      }
    }

    // Request permission on explicit user click if still undecided
    if (
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "default"
    ) {
      Notification.requestPermission().catch(() => {});
    }

    if (workerRef.current) {
      workerRef.current.terminate();
      workerRef.current = null;
    }
    if (downloadUrlRef.current) {
      URL.revokeObjectURL(downloadUrlRef.current);
      downloadUrlRef.current = null;
    }

    const jobId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

    setIsRunning(true);
    setProgress(4);
    setLogs([]);
    setResult(null);
    setNotification(null);
    setFileError(null);

    appendLog({
      stage: "INGEST",
      level: "info",
      progress: 4,
      message:
        inputMode === "file" && selectedFile
          ? `Loading ${selectedFile.name} (${formatBytes(selectedFile.size)}) into Cirus Obfuscator...`
          : `Loading inline Luau script (${formatBytes(editorByteSize)}) into Cirus Obfuscator...`,
      elapsedMs: 0,
    });

    try {
      const worker = new Worker(
        new URL("./workers/obfuscator.worker.ts", import.meta.url),
        { type: "module" }
      );
      workerRef.current = worker;

      worker.onmessage = (evt: MessageEvent) => {
        const msg = evt.data;
        if (!msg || msg.jobId !== jobId) return;

        if (msg.type === "progress" && msg.event) {
          setProgress(msg.event.progress ?? 0);
          appendLog({
            stage: msg.event.stage || "INGEST",
            level: msg.event.level || "info",
            progress: msg.event.progress ?? 0,
            message: msg.event.message || "",
            elapsedMs: msg.event.elapsedMs ?? 0,
          });
          return;
        }

        if (msg.type === "finished") {
          worker.terminate();
          if (workerRef.current === worker) {
            workerRef.current = null;
          }
          setIsRunning(false);

          if (msg.status === "completed" && msg.blob instanceof Blob) {
            const downloadUrl = URL.createObjectURL(msg.blob);
            downloadUrlRef.current = downloadUrl;
            const jobResult: ObfuscationJobResult = {
              jobId,
              outputFilename: msg.outputFilename,
              elapsedMs: msg.elapsedMs,
              stats: msg.stats,
              preview: msg.preview,
              previewTruncated: Boolean(msg.previewTruncated),
              downloadUrl,
              outputBlob: msg.blob,
            };

            setProgress(100);
            setResult(jobResult);

            const summaryMsg = `${jobResult.outputFilename} (${formatBytes(
              jobResult.stats.outputBytes
            )}) is ready in ${jobResult.elapsedMs.toFixed(1)} ms.`;
            setNotification({
              id: `${Date.now()}`,
              type: "success",
              title: "Cirus Obfuscator — Obfuscation Complete",
              message: summaryMsg,
              jobId,
              outputFilename: jobResult.outputFilename,
            });
            triggerBrowserNotification("Cirus Obfuscator Complete", summaryMsg);
            window.requestAnimationFrame(() => {
              outputSectionRef.current?.scrollIntoView({
                behavior: "smooth",
                block: "nearest",
              });
            });
          } else {
            const errMsg = msg.error || "Obfuscation failed.";
            setNotification({
              id: `${Date.now()}`,
              type: "error",
              title: "Cirus Obfuscator — Failed",
              message: errMsg,
            });
            triggerBrowserNotification("Cirus Obfuscator Failed", errMsg);
          }
        }
      };

      worker.onerror = (errEvent: ErrorEvent) => {
        worker.terminate();
        if (workerRef.current === worker) {
          workerRef.current = null;
        }
        setIsRunning(false);
        setProgress(100);
        const errMsg = errEvent.message || "Obfuscation worker encountered an error.";
        appendLog({
          stage: "ERROR",
          level: "error",
          progress: 100,
          message: errMsg,
          elapsedMs: 0,
        });
        setNotification({
          id: `${Date.now()}`,
          type: "error",
          title: "Cirus Obfuscator — Worker Error",
          message: errMsg,
        });
      };

      worker.postMessage({
        jobId,
        file: inputMode === "file" && selectedFile ? selectedFile : undefined,
        source: inputMode === "editor" ? editorCode : undefined,
        filename:
          inputMode === "file" && selectedFile
            ? selectedFile.name
            : "cirus_script.luau",
        enableAntiTamper: protection.enableAntiTamper,
        enableAntiHook: protection.enableAntiHook,
        enableAntiDump: protection.enableAntiDump,
        seed: parseSeed(protection.seed),
      });
    } catch (err) {
      const errMsg =
        err instanceof Error ? err.message : "Failed to start obfuscation.";
      setIsRunning(false);
      setProgress(100);
      appendLog({
        stage: "ERROR",
        level: "error",
        progress: 100,
        message: errMsg,
        elapsedMs: 0,
      });
      setNotification({
        id: `${Date.now()}`,
        type: "error",
        title: "Cirus Obfuscator — Failed",
        message: errMsg,
      });
    }
  };

  const handleCopyPreview = async () => {
    if (!result) return;
    try {
      let textToCopy = result.preview;
      if (result.previewTruncated && result.stats.outputBytes <= 5 * 1024 * 1024) {
        textToCopy = await result.outputBlob.text();
      }
      await navigator.clipboard.writeText(textToCopy);
      setCopiedOutput(true);
      window.setTimeout(() => setCopiedOutput(false), 1800);
    } catch {
      // Clipboard blocked
    }
  };

  const canObfuscate =
    !isRunning &&
    (inputMode === "file"
      ? Boolean(selectedFile)
      : editorCode.trim().length > 0 && editorByteSize <= MAX_UPLOAD_BYTES);

  return (
    <div className="min-h-screen bg-[#090D16] text-slate-100 flex flex-col">
      <Header onLoadSample={handleLoadSample} />

      <NotificationToast
        notification={notification}
        onDismiss={() => setNotification(null)}
        onDownload={triggerDownload}
      />

      <main className="mx-auto w-full max-w-7xl flex-1 px-6 py-8 space-y-8">
        {/* Hero Intro + Summary Strip */}
        <section className="space-y-6">
          <div className="max-w-3xl space-y-2.5">
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight text-slate-50 text-balance">
              Luau Bytecode &amp; VM Obfuscator
            </h1>
            <p className="text-sm sm:text-base leading-relaxed text-slate-400">
              Compile Luau scripts up to 40 MB into an RC4-encrypted AST,
              40-opcode intermediate representation, and a polymorphic virtual
              machine with 512-bit integrity verification.
            </p>
          </div>

          {/* 4-Column Tabular Metrics Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-4 border border-slate-800/90 rounded-xl bg-[#101622] divide-y lg:divide-y-0 lg:divide-x divide-slate-800/90">
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-400">Input Size</p>
              <p className="mt-1 text-lg font-semibold text-slate-50 font-mono tabular-nums">
                {result
                  ? formatBytes(result.stats.inputBytes)
                  : activeInputSize > 0
                    ? formatBytes(activeInputSize)
                    : "—"}
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-400">Output Size</p>
              <p className="mt-1 text-lg font-semibold text-slate-50 font-mono tabular-nums">
                {result ? formatBytes(result.stats.outputBytes) : "—"}
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-400">
                Compiled IR Opcodes
              </p>
              <p className="mt-1 text-lg font-semibold text-slate-50 font-mono tabular-nums">
                {result
                  ? `${result.stats.irInstructionCount.toLocaleString()} ops`
                  : "—"}
              </p>
            </div>
            <div className="px-5 py-4">
              <p className="text-xs font-medium text-slate-400">
                Execution Time
              </p>
              <p className="mt-1 text-lg font-semibold text-slate-50 font-mono tabular-nums">
                {result ? `${result.elapsedMs.toFixed(1)} ms` : "—"}
              </p>
            </div>
          </div>
        </section>

        {/* Main 2-Column Workbench */}
        <section
          id="workbench"
          className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch"
        >
          {/* Left Column: Input + Protection + Obfuscate CTA */}
          <div className="lg:col-span-7 flex flex-col rounded-xl border border-slate-800/90 bg-[#101622]">
            {/* Input Toolbar */}
            <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-4">
              <div
                role="tablist"
                aria-label="Source input mode"
                className="flex flex-wrap items-center gap-1 rounded-lg bg-[#090D16] p-1 border border-slate-800"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "file"}
                  onClick={() => setInputMode("file")}
                  className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    inputMode === "file"
                      ? "bg-slate-800 text-slate-50"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Upload File
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={inputMode === "editor"}
                  onClick={() => setInputMode("editor")}
                  className={`min-h-[36px] px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    inputMode === "editor"
                      ? "bg-slate-800 text-slate-50"
                      : "text-slate-400 hover:text-slate-200"
                  }`}
                >
                  Luau Editor
                </button>
              </div>

              <span className="text-xs text-slate-400 font-mono tabular-nums">
                {inputMode === "file"
                  ? selectedFile
                    ? `${formatBytes(selectedFile.size)} selected`
                    : "40 MB max limit"
                  : `${formatBytes(editorByteSize)} · ${editorCode.split(/\r?\n/).length.toLocaleString()} lines`}
              </span>
            </div>

            {/* Source Input Body */}
            <div className="p-5 flex-1">
              {inputMode === "file" ? (
                <UploadDropzone
                  selectedFile={selectedFile}
                  fileHeadPreview={fileHeadPreview}
                  fileError={fileError}
                  disabled={isRunning}
                  onSelectFile={handleSelectFile}
                  onClearFile={handleClearFile}
                />
              ) : (
                <div className="space-y-3">
                  <textarea
                    value={editorCode}
                    onChange={(e) => setEditorCode(e.target.value)}
                    disabled={isRunning}
                    spellCheck={false}
                    aria-label="Luau source code editor"
                    placeholder="Paste or write your Luau script here..."
                    className="cirus-scroll h-72 w-full rounded-xl border border-slate-800 bg-[#090D16] p-4 font-mono text-xs leading-relaxed text-slate-200 placeholder:text-slate-500 focus:border-blue-500 focus:outline-none resize-y"
                  />
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400">
                    <span>
                      Direct editor input supports up to 40 MB; use Upload File
                      for multi-megabyte files.
                    </span>
                    <button
                      type="button"
                      disabled={isRunning || !editorCode}
                      onClick={() => setEditorCode("")}
                      className="text-slate-400 hover:text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
                    >
                      Clear Editor
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Protection Layers Configuration */}
            <div
              id="protection"
              className="border-t border-slate-800 px-5 py-4 space-y-4"
            >
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-2">
                  <ShieldCheck
                    className="h-4 w-4 text-blue-400"
                    aria-hidden="true"
                  />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-slate-300">
                    Runtime Protection Layers
                  </h2>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <label
                    htmlFor="cirus-seed-input"
                    className="text-xs text-slate-400"
                  >
                    Seed
                  </label>
                  <input
                    id="cirus-seed-input"
                    type="text"
                    value={protection.seed}
                    disabled={isRunning}
                    onChange={(e) =>
                      setProtection((prev) => ({
                        ...prev,
                        seed: e.target.value,
                      }))
                    }
                    className="w-28 rounded-md border border-slate-800 bg-[#090D16] px-2.5 py-1.5 font-mono text-xs text-slate-200 focus:border-blue-500 focus:outline-none"
                  />
                  <button
                    type="button"
                    disabled={isRunning}
                    onClick={handleRandomizeSeed}
                    aria-label="Randomize seed"
                    className="inline-flex min-h-[34px] items-center gap-1 rounded-md border border-slate-800 bg-[#090D16] px-2.5 py-1 text-xs text-slate-300 hover:text-white hover:bg-slate-800 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className="h-3 w-3" aria-hidden="true" />
                    Randomize
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {[
                  {
                    key: "enableAntiTamper" as const,
                    label: "Anti-Tamper",
                    desc: "Byte-sum & XOR payload integrity",
                  },
                  {
                    key: "enableAntiHook" as const,
                    label: "Anti-Hook",
                    desc: "Executor hook-bridge detection",
                  },
                  {
                    key: "enableAntiDump" as const,
                    label: "Anti-Dump",
                    desc: "Blocks string.dump & debug.info",
                  },
                ].map((layer) => {
                  const active = protection[layer.key];
                  return (
                    <button
                      key={layer.key}
                      type="button"
                      disabled={isRunning}
                      aria-pressed={active}
                      onClick={() =>
                        setProtection((prev) => ({
                          ...prev,
                          [layer.key]: !prev[layer.key],
                        }))
                      }
                      className={`flex flex-col items-start rounded-lg border px-3.5 py-2.5 text-left transition-colors cursor-pointer disabled:opacity-60 ${
                        active
                          ? "border-blue-500/60 bg-blue-500/10 text-slate-100"
                          : "border-slate-800 bg-[#090D16] text-slate-400 hover:border-slate-700 hover:text-slate-200"
                      }`}
                    >
                      <span className="flex w-full items-center justify-between gap-2 text-xs font-semibold">
                        <span>{layer.label}</span>
                        <span
                          className={
                            active ? "text-blue-400" : "text-slate-500"
                          }
                        >
                          {active ? "Enabled" : "Disabled"}
                        </span>
                      </span>
                      <span className="mt-1 text-[11px] text-slate-400">
                        {layer.desc}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Action Footer */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-t border-slate-800 px-5 py-4 bg-[#0D131F] rounded-b-xl">
              <p className="min-w-0 text-xs text-slate-400">
                {isRunning
                  ? "Running Cirus Obfuscator pipeline..."
                  : result
                    ? `Ready: ${result.outputFilename}`
                    : "Select a file or enter code to begin."}
              </p>

              <div className="flex flex-wrap items-center gap-3">
                {result && (
                  <button
                    type="button"
                    onClick={() => triggerDownload(result.jobId)}
                    className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-4 py-2 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-400"
                  >
                    <Download className="h-4 w-4" aria-hidden="true" />
                    Download .lua
                  </button>
                )}

                <button
                  type="button"
                  disabled={!canObfuscate}
                  onClick={handleObfuscate}
                  className="inline-flex min-h-[42px] items-center gap-2 rounded-lg bg-blue-600 hover:bg-blue-500 disabled:bg-slate-800 disabled:text-slate-500 px-5 py-2 text-sm font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-400"
                >
                  {isRunning ? (
                    <>
                      <Loader2
                        className="h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      Obfuscating...
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4" aria-hidden="true" />
                      Obfuscate
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>

          {/* Right Column: Real-Time Obfuscation Logs */}
          <div className="lg:col-span-5">
            <LogConsole
              logs={logs}
              isRunning={isRunning}
              progress={progress}
              onClearLogs={() => {
                setLogs([]);
                setProgress(0);
              }}
            />
          </div>
        </section>

        {/* Full-Width Obfuscated Output Section */}
        <section
          id="output"
          ref={outputSectionRef}
          className="rounded-xl border border-slate-800/90 bg-[#101622]"
        >
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-800 px-5 py-4">
            <div className="flex items-center gap-3 min-w-0">
              <Terminal
                className="h-5 w-5 text-blue-400 shrink-0"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <h2 className="text-base font-semibold text-slate-50">
                  Obfuscated Output (.lua)
                </h2>
                {result ? (
                  <p className="mt-0.5 truncate text-xs text-slate-400 font-mono tabular-nums">
                    {result.outputFilename} ·{" "}
                    {formatBytes(result.stats.outputBytes)} ·{" "}
                    {result.stats.constantPoolSize.toLocaleString()} constants ·{" "}
                    SHA-256 {result.stats.sha256Preview}
                  </p>
                ) : (
                  <p className="mt-0.5 text-xs text-slate-400">
                    Protected Luau VM output will appear here once obfuscation
                    completes.
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                aria-pressed={wrapOutput}
                onClick={() => setWrapOutput((prev) => !prev)}
                className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  wrapOutput
                    ? "border-blue-500/50 bg-blue-500/10 text-blue-200"
                    : "border-slate-800 bg-[#090D16] text-slate-300 hover:bg-slate-800"
                }`}
              >
                <WrapText className="h-3.5 w-3.5" aria-hidden="true" />
                Wrap Lines
              </button>

              <button
                type="button"
                aria-pressed={isOutputExpanded}
                onClick={() => setIsOutputExpanded((prev) => !prev)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-800 bg-[#090D16] hover:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isOutputExpanded ? (
                  <>
                    <Minimize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Compact
                  </>
                ) : (
                  <>
                    <Maximize2 className="h-3.5 w-3.5" aria-hidden="true" />
                    Expand
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={!result}
                onClick={handleCopyPreview}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg border border-slate-800 bg-[#090D16] hover:bg-slate-800 px-3.5 py-2 text-xs font-medium text-slate-200 transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
              >
                {copiedOutput ? (
                  <>
                    <Check
                      className="h-3.5 w-3.5 text-emerald-400"
                      aria-hidden="true"
                    />
                    Copied
                  </>
                ) : (
                  <>
                    <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                    Copy Output
                  </>
                )}
              </button>

              <button
                type="button"
                disabled={!result}
                onClick={() => result && triggerDownload(result.jobId)}
                className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:bg-slate-800 disabled:text-slate-500 px-4 py-2 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:cursor-not-allowed"
              >
                <Download className="h-3.5 w-3.5" aria-hidden="true" />
                Download Output (.lua)
              </button>
            </div>
          </div>

          <div className="p-5">
            {result ? (
              <div className="space-y-3">
                {result.previewTruncated && (
                  <p className="text-xs text-amber-300">
                    Preview displays the first 512 KB of{" "}
                    {formatBytes(result.stats.outputBytes)} to keep the browser
                    responsive. Use Download Output (.lua) to save the complete
                    obfuscated script.
                  </p>
                )}
                <pre
                  className={`cirus-scroll overflow-auto resize-y rounded-xl border border-slate-800 bg-[#090D16] p-5 font-mono text-xs sm:text-[13px] leading-relaxed text-slate-200 ${
                    isOutputExpanded ? "h-[78vh] min-h-[540px]" : "h-[520px] min-h-[420px]"
                  } ${wrapOutput ? "whitespace-pre-wrap break-all" : "whitespace-pre"}`}
                >
                  <code>{result.preview}</code>
                </pre>
              </div>
            ) : (
              <div className="flex min-h-[320px] flex-col items-center justify-center rounded-xl border border-dashed border-slate-800 bg-[#090D16] py-12 text-center px-6">
                <p className="text-sm font-medium text-slate-300">
                  No obfuscated output generated yet
                </p>
                <p className="mt-1.5 max-w-md text-xs leading-relaxed text-slate-400">
                  Upload a script or enter Luau code above and click Obfuscate
                  to inspect the full protected VM output here and download the
                  .lua file.
                </p>
              </div>
            )}
          </div>
        </section>
      </main>

      <footer className="border-t border-slate-800/80 py-5 px-6">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-4 text-xs text-slate-500">
          <span>Cirus Obfuscator · Luau VM &amp; Bytecode Protection</span>
          <span>40 MB max upload · .lua / .luau output</span>
        </div>
      </footer>
    </div>
  );
}
