export type ObfuscationStage =
  | "INGEST"
  | "LEXER"
  | "PARSER"
  | "CHECKSUM"
  | "AST_RC4"
  | "IR_CFG"
  | "PAYLOAD"
  | "VM_BUILD"
  | "COMPLETE"
  | "ERROR";

export type LogLevel = "info" | "success" | "warn" | "error";

export interface ObfuscationLogEntry {
  id: string;
  timestamp: string;
  stage: ObfuscationStage;
  level: LogLevel;
  progress: number;
  message: string;
  elapsedMs: number;
}

export interface ObfuscationStats {
  inputBytes: number;
  outputBytes: number;
  tokenCount: number;
  statementCount: number;
  constantPoolSize: number;
  irInstructionCount: number;
  protoCount: number;
  payloadLength: number;
  sha256Preview: string;
  checksum512Words: number[];
}

export interface ProtectionConfig {
  enableAntiTamper: boolean;
  enableAntiHook: boolean;
  enableAntiDump: boolean;
  seed: string;
}

export interface ObfuscationJobResult {
  jobId: string;
  outputFilename: string;
  elapsedMs: number;
  stats: ObfuscationStats;
  preview: string;
  previewTruncated: boolean;
  downloadUrl: string;
  outputBlob: Blob;
}

export interface NotificationState {
  id: string;
  type: "success" | "error";
  title: string;
  message: string;
  jobId?: string;
  outputFilename?: string;
}

export const MAX_UPLOAD_BYTES = 40 * 1024 * 1024; // 40 MB

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  let idx = 0;
  let value = bytes;
  while (value >= 1024 && idx < units.length - 1) {
    value /= 1024;
    idx++;
  }
  return `${value.toFixed(idx === 0 ? 0 : 2)} ${units[idx]}`;
}
