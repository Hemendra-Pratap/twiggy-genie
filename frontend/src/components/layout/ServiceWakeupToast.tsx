"use client";

import { CheckCircle2, Loader2 } from "lucide-react";
import type { WakeupToastPhase } from "@/hooks/use-service-health";

interface ServiceWakeupToastProps {
  toastPhase: WakeupToastPhase;
}

export function ServiceWakeupToast({ toastPhase }: ServiceWakeupToastProps) {
  if (toastPhase === "hidden") return null;

  const isRecovered = toastPhase === "recovered";
  const isExtended = toastPhase === "extended";

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="service-wakeup-toast"
      data-state={toastPhase}
      className="pointer-events-none fixed right-4 top-20 z-50 w-[min(calc(100vw-2rem),22rem)]"
    >
      <div className="pointer-events-auto flex items-start gap-3 rounded-2xl border border-[#F3E9DC] bg-[#FFFFFF]/95 p-3.5 shadow-lg backdrop-blur-sm">
        <div
          className={`mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-xl ${
            isRecovered
              ? "bg-[#287A50]/15 text-[#287A50]"
              : isExtended
                ? "bg-[#D99A38]/15 text-[#B76A17]"
                : "bg-[#F47721]/15 text-[#D85D12]"
          }`}
        >
          {isRecovered ? (
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
          ) : (
            <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
          )}
        </div>

        <div className="min-w-0 flex-1">
          <p className="font-display text-sm font-bold text-[#29231F]">
            {isRecovered
              ? "Genie is back online!"
              : isExtended
                ? "Genie is taking longer than expected"
                : "Waking up Genie"}
          </p>
          {!isRecovered && (
            <p className="mt-0.5 text-xs leading-relaxed text-[#76675B]">
              {isExtended
                ? "Still coaxing the server out of bed — feel free to keep browsing while we reconnect."
                : "Cold starts can take around 50 seconds. Our server is stretching its legs — hang tight!"}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
