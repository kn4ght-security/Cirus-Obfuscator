import { useRef, useState } from "react";
import { AlertCircle, FileCode2, UploadCloud, X } from "lucide-react";
import { formatBytes, MAX_UPLOAD_BYTES } from "../types/obfuscator";

interface UploadDropzoneProps {
  selectedFile: File | null;
  fileHeadPreview: string;
  fileError: string | null;
  disabled: boolean;
  onSelectFile: (file: File) => void;
  onClearFile: () => void;
}

const ACCEPTED_EXTENSIONS = [".lua", ".luau", ".txt"];

export function UploadDropzone({
  selectedFile,
  fileHeadPreview,
  fileError,
  disabled,
  onSelectFile,
  onClearFile,
}: UploadDropzoneProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleCandidateFile = (file: File | undefined) => {
    if (!file) return;
    onSelectFile(file);
  };

  return (
    <div className="space-y-4">
      <input
        ref={inputRef}
        type="file"
        accept={ACCEPTED_EXTENSIONS.join(",")}
        disabled={disabled}
        className="sr-only"
        aria-label="Upload Luau source file"
        onChange={(e) => {
          handleCandidateFile(e.target.files?.[0]);
          e.target.value = "";
        }}
      />

      {!selectedFile ? (
        <div
          role="button"
          tabIndex={disabled ? -1 : 0}
          aria-disabled={disabled}
          onClick={() => !disabled && inputRef.current?.click()}
          onKeyDown={(e) => {
            if (!disabled && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              inputRef.current?.click();
            }
          }}
          onDragOver={(e) => {
            e.preventDefault();
            if (!disabled) setIsDragging(true);
          }}
          onDragLeave={(e) => {
            e.preventDefault();
            setIsDragging(false);
          }}
          onDrop={(e) => {
            e.preventDefault();
            setIsDragging(false);
            if (!disabled) {
              handleCandidateFile(e.dataTransfer.files?.[0]);
            }
          }}
          className={`flex flex-col items-center justify-center rounded-xl border border-dashed px-6 py-12 text-center transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 ${
            isDragging
              ? "border-blue-500 bg-blue-500/10"
              : "border-slate-700/90 bg-[#0D131F] hover:border-slate-600 hover:bg-[#111929]"
          } ${disabled ? "opacity-60 cursor-not-allowed" : ""}`}
        >
          <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-lg border border-slate-700/80 bg-slate-800/70 text-blue-400">
            <UploadCloud className="h-6 w-6" aria-hidden="true" />
          </div>
          <p className="text-sm font-semibold text-slate-100">
            Drop a Luau or Lua script here, or click to browse
          </p>
          <p className="mt-1.5 text-xs text-slate-400">
            Supports .luau, .lua, and .txt files · Maximum file size 40 MB
          </p>
          <button
            type="button"
            disabled={disabled}
            onClick={(e) => {
              e.stopPropagation();
              if (!disabled) inputRef.current?.click();
            }}
            className="mt-5 min-h-[40px] px-4 py-2 text-xs font-semibold text-slate-100 bg-slate-800 hover:bg-slate-700 border border-slate-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Select Script File
          </button>
        </div>
      ) : (
        <div className="rounded-xl border border-slate-800 bg-[#0D131F] overflow-hidden">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 px-5 py-3.5">
            <div className="flex items-center gap-3 min-w-0 flex-1">
              <FileCode2
                className="h-5 w-5 text-blue-400 shrink-0"
                aria-hidden="true"
              />
              <div className="min-w-0">
                <p className="truncate text-sm font-semibold text-slate-100">
                  {selectedFile.name}
                </p>
                <p className="text-xs text-slate-400 tabular-nums font-mono">
                  {formatBytes(selectedFile.size)} · Limit {formatBytes(MAX_UPLOAD_BYTES)}
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={disabled}
              onClick={onClearFile}
              aria-label="Remove selected file"
              className="inline-flex min-h-[40px] items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
            >
              <X className="h-4 w-4" aria-hidden="true" />
              Remove
            </button>
          </div>
          <div className="p-4">
            <p className="mb-2 text-xs font-medium text-slate-400">
              Source preview (first 4 KB)
            </p>
            <pre className="cirus-scroll max-h-48 overflow-auto rounded-lg bg-[#090D16] p-3.5 text-xs leading-relaxed text-slate-300 font-mono">
              <code>{fileHeadPreview || "Binary or empty preview."}</code>
            </pre>
          </div>
        </div>
      )}

      {fileError && (
        <div
          role="alert"
          className="flex items-start gap-2.5 rounded-lg border border-red-500/40 bg-red-950/30 px-4 py-3 text-xs text-red-200"
        >
          <AlertCircle className="h-4 w-4 text-red-400 shrink-0 mt-0.5" aria-hidden="true" />
          <span>{fileError}</span>
        </div>
      )}
    </div>
  );
}
