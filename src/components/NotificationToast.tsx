import { AnimatePresence, motion } from "motion/react";
import { AlertCircle, CheckCircle2, Download, X } from "lucide-react";
import { NotificationState } from "../types/obfuscator";

interface NotificationToastProps {
  notification: NotificationState | null;
  onDismiss: () => void;
  onDownload: (jobId: string) => void;
}

export function NotificationToast({
  notification,
  onDismiss,
  onDownload,
}: NotificationToastProps) {
  return (
    <div
      aria-live="polite"
      className="pointer-events-none fixed bottom-4 right-4 left-4 sm:left-auto sm:bottom-6 sm:right-6 z-50 sm:w-full sm:max-w-sm"
    >
      <AnimatePresence>
        {notification && (
          <motion.div
            key={notification.id}
            initial={{ opacity: 0, y: 12, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.98 }}
            transition={{ duration: 0.18, ease: [0.16, 1, 0.3, 1] }}
            role="status"
            className={`pointer-events-auto rounded-xl border bg-[#111827] p-4 shadow-2xl ${
              notification.type === "success"
                ? "border-emerald-500/50"
                : "border-red-500/50"
            }`}
          >
            <div className="flex items-start gap-3">
              {notification.type === "success" ? (
                <CheckCircle2
                  className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              ) : (
                <AlertCircle
                  className="h-5 w-5 text-red-400 shrink-0 mt-0.5"
                  aria-hidden="true"
                />
              )}

              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-slate-50">
                  {notification.title}
                </p>
                <p className="mt-1 text-xs leading-relaxed text-slate-300">
                  {notification.message}
                </p>

                {notification.type === "success" && notification.jobId && (
                  <div className="mt-3 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => onDownload(notification.jobId!)}
                      className="inline-flex min-h-[36px] items-center gap-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <Download className="h-3.5 w-3.5" aria-hidden="true" />
                      Download .lua
                    </button>
                    <button
                      type="button"
                      onClick={onDismiss}
                      className="min-h-[36px] px-3 py-1.5 text-xs font-medium text-slate-300 hover:text-white rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Dismiss
                    </button>
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={onDismiss}
                aria-label="Close notification"
                className="rounded-md p-1 text-slate-400 hover:text-slate-100 hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}
