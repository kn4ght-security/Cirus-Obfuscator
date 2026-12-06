import {
  CirusObfuscatorEngine,
  type ObfuscationProgressEvent,
} from "../obfuscator/cirus_engine.ts";

const MAX_FILE_BYTES = 40 * 1024 * 1024;
const PREVIEW_CHAR_LIMIT = 512_000;

interface WorkerRequest {
  jobId: string;
  file?: File;
  source?: string;
  filename: string;
  enableAntiTamper: boolean;
  enableAntiHook: boolean;
  enableAntiDump: boolean;
  seed: number;
}

function sanitizeOutputFilename(rawName: string): string {
  const cleaned = rawName
    .trim()
    .replace(/^.*[\\/]/, "")
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/^\.+/, "");
  const stem = cleaned.replace(/\.(luau|lua|txt)$/i, "") || "cirus_script";
  return `${stem}.obf.lua`;
}

self.onmessage = async (e: MessageEvent<WorkerRequest>) => {
  const {
    jobId,
    file,
    source,
    filename,
    enableAntiTamper,
    enableAntiHook,
    enableAntiDump,
    seed,
  } = e.data;

  const outputFilename = sanitizeOutputFilename(filename || "cirus_script.luau");

  try {
    let sourceCode = source ?? "";

    if (file) {
      if (file.size > MAX_FILE_BYTES) {
        throw new Error("Uploaded file exceeds the 40 MB maximum limit.");
      }
      sourceCode = await file.text();
    }

    if (!sourceCode || sourceCode.trim().length === 0) {
      throw new Error(
        "No Luau script content provided. Upload a .lua/.luau file or enter code."
      );
    }

    if (new TextEncoder().encode(sourceCode).length > MAX_FILE_BYTES) {
      throw new Error("Script content exceeds the 40 MB maximum limit.");
    }

    const result = await CirusObfuscatorEngine.obfuscateWithProgress(
      sourceCode,
      {
        fileName: filename,
        seed,
        enableAntiTamper,
        enableAntiHook,
        enableAntiDump,
      },
      (event: ObfuscationProgressEvent) => {
        self.postMessage({ type: "progress", jobId, event });
      }
    );

    const blob = new Blob([result.code], {
      type: "text/x-lua;charset=utf-8",
    });

    self.postMessage({
      type: "finished",
      jobId,
      status: "completed",
      outputFilename,
      elapsedMs: result.elapsedMs,
      stats: result.stats,
      preview: result.code.slice(0, PREVIEW_CHAR_LIMIT),
      previewTruncated: result.code.length > PREVIEW_CHAR_LIMIT,
      blob,
    });
  } catch (err) {
    const message =
      err instanceof Error ? err.message : "Unknown obfuscation error.";
    self.postMessage({
      type: "progress",
      jobId,
      event: {
        stage: "ERROR",
        level: "error",
        progress: 100,
        message: `Obfuscation failed: ${message}`,
        elapsedMs: 0,
      } satisfies ObfuscationProgressEvent,
    });
    self.postMessage({
      type: "finished",
      jobId,
      status: "failed",
      error: message,
    });
  }
};
