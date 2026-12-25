"use client";

import { CheckCircle2, Coffee, RefreshCw, X } from "lucide-react";
import type {
  BackendHealthStatus,
  DatabaseHealthStatus,
  RecoveryPhase,
} from "@/hooks/use-service-health";

interface ServiceWakeupModalProps {
  open: boolean;
  backendStatus: BackendHealthStatus;
  databaseStatus: DatabaseHealthStatus;
  secondsLeft: number;
  recoveryPhase: RecoveryPhase;
  onRetry: () => void;
  onDismiss: () => void;
}

const TOTAL_COUNTDOWN_SECONDS = 47;

export function ServiceWakeupModal({
  open,
  backendStatus,
  databaseStatus,
  secondsLeft,
  recoveryPhase,
  onRetry,
  onDismiss,
}: ServiceWakeupModalProps) {
  if (!open) return null;

  const isRecovered = recoveryPhase === "recovered";
  const isTimeout = recoveryPhase === "timeout";
  const isDatabaseOnlyDown =
    backendStatus === "live" && databaseStatus === "down";

  const progressPercent = isRecovered
    ? 100
    : Math.min(
        100,
        Math.max(
          0,
          Math.round(
            ((TOTAL_COUNTDOWN_SECONDS - secondsLeft) / TOTAL_COUNTDOWN_SECONDS) *
              100
          )
        )
      );

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#29231F]/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="wakeup-modal-title"
      data-testid="service-wakeup-modal"
    >
      <div className="relative w-full max-w-md rounded-2xl border border-[#F3E9DC] bg-[#FFFFFF] p-6 shadow-xl">
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss service status dialog"
          className="absolute right-4 top-4 rounded-lg p-1.5 text-[#76675B] transition-colors hover:bg-[#F3E9DC]/60 hover:text-[#29231F]"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="flex items-start gap-3.5">
          <div
            className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-xl ${
              isRecovered
                ? "bg-[#287A50]/15 text-[#287A50]"
                : "bg-[#F47721]/15 text-[#D85D12]"
            }`}
          >
            {isRecovered ? (
              <CheckCircle2 className="h-6 w-6" />
            ) : (
              <Coffee className="h-6 w-6" />
            )}
          </div>

          <div className="min-w-0 flex-1 pr-6">
            <h2
              id="wakeup-modal-title"
              className="font-display text-lg font-bold text-[#29231F]"
            >
              {isRecovered
                ? "Genie is ready!"
                : isDatabaseOnlyDown
                  ? "Database is waking up"
                  : "Genie is waking up ☕"}
            </h2>
            <p className="mt-1.5 text-sm leading-relaxed text-[#76675B]">
              {isRecovered
                ? "Both services are live. The Genie is ready. Let's continue!"
                : isTimeout
                  ? "Well, that nap was longer than expected. The services are still recovering. Please try again."
                  : isDatabaseOnlyDown
                    ? "The backend is live, but PostgreSQL is currently unavailable. Give it up to 47 seconds to recover. We're checking the actual database status, not just guessing."
                    : "Our backend and database are stretching after a little Render free-tier nap. Give them up to 47 seconds to wake up. We're checking their actual status, not just guessing."}
            </p>
          </div>
        </div>

        <div className="mt-5 rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] p-3.5">
          <div className="flex items-center justify-between text-xs font-semibold">
            <span className="text-[#29231F]">
              {isRecovered
                ? "All systems operational"
                : isTimeout
                  ? "Still waiting for recovery"
                  : `Trying to wake the Genie: ${secondsLeft}s`}
            </span>
            <span className="tabular-nums text-[#76675B]">
              {progressPercent}%
            </span>
          </div>

          <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-[#F3E9DC]">
            <div
              className={`h-full rounded-full transition-all duration-500 ${
                isRecovered
                  ? "bg-[#287A50]"
                  : isTimeout
                    ? "bg-[#C43D32]"
                    : "bg-[#F47721]"
              }`}
              style={{ width: `${progressPercent}%` }}
            />
          </div>

          <div className="mt-3 flex items-center justify-between text-xs">
            <span className="flex items-center gap-1.5 text-[#29231F]">
              <span
                className={`h-2 w-2 rounded-full ${
                  backendStatus === "live"
                    ? "bg-[#287A50]"
                    : backendStatus === "down"
                      ? "bg-[#C43D32]"
                      : "bg-[#D99A38]"
                }`}
              />
              Backend:{" "}
              <strong className="font-semibold capitalize">{backendStatus}</strong>
            </span>
            <span className="flex items-center gap-1.5 text-[#29231F]">
              <span
                className={`h-2 w-2 rounded-full ${
                  databaseStatus === "live"
                    ? "bg-[#287A50]"
                    : databaseStatus === "down"
                      ? "bg-[#C43D32]"
                      : "bg-[#D99A38]"
                }`}
              />
              Database:{" "}
              <strong className="font-semibold capitalize">
                {databaseStatus}
              </strong>
            </span>
          </div>
        </div>

        <div className="mt-5 flex items-center justify-end gap-2.5">
          <button
            type="button"
            onClick={onDismiss}
            className="rounded-xl border border-[#F3E9DC] bg-white px-4 py-2 text-xs font-semibold text-[#76675B] transition-colors hover:bg-[#F3E9DC]/50 hover:text-[#29231F]"
          >
            Dismiss
          </button>
          {!isRecovered && (
            <button
              type="button"
              onClick={onRetry}
              className="inline-flex items-center gap-1.5 rounded-xl bg-[#F47721] px-4 py-2 text-xs font-semibold text-white shadow-sm transition-colors hover:bg-[#D85D12]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Retry
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
