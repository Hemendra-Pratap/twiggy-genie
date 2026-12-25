"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { API_BASE_URL } from "@/lib/api-client";

export type BackendHealthStatus = "checking" | "live" | "down";
export type DatabaseHealthStatus = "checking" | "live" | "down" | "unknown";
export type RecoveryPhase = "idle" | "waking" | "recovered" | "timeout";

export interface ServiceHealthState {
  backendStatus: BackendHealthStatus;
  databaseStatus: DatabaseHealthStatus;
  lastCheckedAt: Date | null;
  isOffline: boolean;
  wakeupOpen: boolean;
  secondsLeft: number;
  recoveryPhase: RecoveryPhase;
  checkNow: (opts?: { restartCountdown?: boolean }) => Promise<void>;
  dismissWakeup: () => void;
  openWakeup: () => void;
}

interface UseServiceHealthOptions {
  pollIntervalMs?: number;
  recoveryPollIntervalMs?: number;
  wakeupCountdownSeconds?: number;
  requestTimeoutMs?: number;
  autoCloseDelayMs?: number;
}

interface ReadinessJson {
  status?: string;
  backend?: string;
  database?: string;
}

export function useServiceHealth(
  options: UseServiceHealthOptions = {}
): ServiceHealthState {
  const {
    pollIntervalMs = 60_000,
    recoveryPollIntervalMs = 5_000,
    wakeupCountdownSeconds = 47,
    requestTimeoutMs = 5_000,
    autoCloseDelayMs = 1_500,
  } = options;

  const [backendStatus, setBackendStatus] =
    useState<BackendHealthStatus>("checking");
  const [databaseStatus, setDatabaseStatus] =
    useState<DatabaseHealthStatus>("checking");
  const [lastCheckedAt, setLastCheckedAt] = useState<Date | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== "undefined" ? !navigator.onLine : false
  );
  const [wakeupOpen, setWakeupOpen] = useState(false);
  const [secondsLeft, setSecondsLeft] = useState(wakeupCountdownSeconds);
  const [recoveryPhase, setRecoveryPhase] = useState<RecoveryPhase>("idle");

  const mountedRef = useRef(true);
  const inFlightRef = useRef(false);
  const requestSeqRef = useRef(0);
  const abortRef = useRef<AbortController | null>(null);
  const dismissedRef = useRef(false);
  const recoveryPhaseRef = useRef<RecoveryPhase>("idle");
  const wakeupOpenRef = useRef(false);
  const autoCloseTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    recoveryPhaseRef.current = recoveryPhase;
  }, [recoveryPhase]);

  useEffect(() => {
    wakeupOpenRef.current = wakeupOpen;
  }, [wakeupOpen]);

  const clearAutoCloseTimer = useCallback(() => {
    if (autoCloseTimerRef.current) {
      clearTimeout(autoCloseTimerRef.current);
      autoCloseTimerRef.current = null;
    }
  }, []);

  const performCheck = useCallback(
    async (opts?: { restartCountdown?: boolean; force?: boolean }) => {
      if (!mountedRef.current) return;
      if (inFlightRef.current && !opts?.force) return;

      if (typeof navigator !== "undefined" && !navigator.onLine) {
        setIsOffline(true);
        setBackendStatus("down");
        setDatabaseStatus("unknown");
        return;
      }

      if (opts?.restartCountdown) {
        dismissedRef.current = false;
        clearAutoCloseTimer();
        setSecondsLeft(wakeupCountdownSeconds);
        setRecoveryPhase("waking");
        setWakeupOpen(true);
      }

      const seq = ++requestSeqRef.current;
      inFlightRef.current = true;
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;
      const timeoutId = setTimeout(() => controller.abort(), requestTimeoutMs);

      try {
        const resp = await fetch(`${API_BASE_URL}/health/ready`, {
          method: "GET",
          cache: "no-store",
          signal: controller.signal,
        });

        if (!mountedRef.current || seq !== requestSeqRef.current) return;

        let body: ReadinessJson | null = null;
        try {
          body = (await resp.json()) as ReadinessJson;
        } catch {
          body = null;
        }

        if (!mountedRef.current || seq !== requestSeqRef.current) return;

        if (
          resp.ok &&
          body?.backend === "live" &&
          body?.database === "live"
        ) {
          setBackendStatus("live");
          setDatabaseStatus("live");
          setLastCheckedAt(new Date());
          setIsOffline(false);

          if (wakeupOpenRef.current || recoveryPhaseRef.current !== "idle") {
            setRecoveryPhase("recovered");
            clearAutoCloseTimer();
            autoCloseTimerRef.current = setTimeout(() => {
              if (!mountedRef.current) return;
              setWakeupOpen(false);
              setRecoveryPhase("idle");
              dismissedRef.current = false;
            }, autoCloseDelayMs);
          }
          return;
        }

        if (body?.backend === "live") {
          setBackendStatus("live");
          setDatabaseStatus(body.database === "down" ? "down" : "unknown");
        } else {
          setBackendStatus("down");
          setDatabaseStatus("unknown");
        }

        if (!dismissedRef.current) {
          setWakeupOpen(true);
          if (recoveryPhaseRef.current === "idle" || opts?.restartCountdown) {
            setSecondsLeft(wakeupCountdownSeconds);
            setRecoveryPhase("waking");
          }
        }
      } catch {
        if (!mountedRef.current || seq !== requestSeqRef.current) return;
        setBackendStatus("down");
        setDatabaseStatus("unknown");

        if (!dismissedRef.current) {
          setWakeupOpen(true);
          if (recoveryPhaseRef.current === "idle" || opts?.restartCountdown) {
            setSecondsLeft(wakeupCountdownSeconds);
            setRecoveryPhase("waking");
          }
        }
      } finally {
        clearTimeout(timeoutId);
        if (seq === requestSeqRef.current) {
          inFlightRef.current = false;
        }
      }
    },
    [
      autoCloseDelayMs,
      clearAutoCloseTimer,
      requestTimeoutMs,
      wakeupCountdownSeconds,
    ]
  );

  // Initial check + periodic background polling + online/offline listeners
  useEffect(() => {
    mountedRef.current = true;
    void Promise.resolve().then(() => {
      if (mountedRef.current) {
        void performCheck();
      }
    });

    const pollId = setInterval(() => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }
      if (recoveryPhaseRef.current === "waking") {
        return;
      }
      void performCheck();
    }, pollIntervalMs);

    const handleOnline = () => {
      if (!mountedRef.current) return;
      setIsOffline(false);
      void performCheck({ force: true });
    };

    const handleOffline = () => {
      if (!mountedRef.current) return;
      setIsOffline(true);
      setBackendStatus("down");
      setDatabaseStatus("unknown");
    };

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      mountedRef.current = false;
      clearInterval(pollId);
      clearAutoCloseTimer();
      abortRef.current?.abort();
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, [clearAutoCloseTimer, performCheck, pollIntervalMs]);

  // 47-second countdown + recovery retry loop when waking
  useEffect(() => {
    if (!wakeupOpen || recoveryPhase !== "waking") return;

    const countdownId = setInterval(() => {
      setSecondsLeft((prev) => (prev <= 1 ? 0 : prev - 1));
    }, 1_000);

    const retryId = setInterval(() => {
      void performCheck();
    }, recoveryPollIntervalMs);

    return () => {
      clearInterval(countdownId);
      clearInterval(retryId);
    };
  }, [performCheck, recoveryPhase, recoveryPollIntervalMs, wakeupOpen]);

  const effectiveRecoveryPhase: RecoveryPhase =
    recoveryPhase === "waking" && secondsLeft === 0
      ? "timeout"
      : recoveryPhase;

  const checkNow = useCallback(
    async (opts?: { restartCountdown?: boolean }) => {
      await performCheck({
        restartCountdown: opts?.restartCountdown,
        force: true,
      });
    },
    [performCheck]
  );

  const dismissWakeup = useCallback(() => {
    dismissedRef.current = true;
    clearAutoCloseTimer();
    setWakeupOpen(false);
    setRecoveryPhase("idle");
  }, [clearAutoCloseTimer]);

  const openWakeup = useCallback(() => {
    dismissedRef.current = false;
    setWakeupOpen(true);
    if (backendStatus !== "live" || databaseStatus !== "live") {
      setSecondsLeft(wakeupCountdownSeconds);
      setRecoveryPhase("waking");
      void performCheck({ force: true });
    }
  }, [backendStatus, databaseStatus, performCheck, wakeupCountdownSeconds]);

  return {
    backendStatus,
    databaseStatus,
    lastCheckedAt,
    isOffline,
    wakeupOpen,
    secondsLeft,
    recoveryPhase: effectiveRecoveryPhase,
    checkNow,
    dismissWakeup,
    openWakeup,
  };
}
