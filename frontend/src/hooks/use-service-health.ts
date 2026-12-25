"use client";

import { useEffect, useState } from "react";
import { API_BASE_URL } from "@/lib/api-client";

export type BackendHealthStatus = "checking" | "live" | "down";
export type DatabaseHealthStatus = "checking" | "live" | "down" | "unknown";
export type WakeupToastState = "idle" | "waking" | "extended" | "recovered";

export interface ServiceHealthState {
  backendStatus: BackendHealthStatus;
  databaseStatus: DatabaseHealthStatus;
  lastCheckedAt: Date | null;
  isOffline: boolean;
  toastState: WakeupToastState;
}

export interface UseServiceHealthOptions {
  pollIntervalMs?: number;
  retryIntervalMs?: number;
  slowRetryIntervalMs?: number;
  extendedWindowMs?: number;
  requestTimeoutMs?: number;
  recoveredDisplayMs?: number;
}

interface ReadinessJson {
  status?: string;
  backend?: string;
  database?: string;
}

const DEFAULT_OPTIONS: Required<UseServiceHealthOptions> = {
  pollIntervalMs: 60_000,
  retryIntervalMs: 5_000,
  slowRetryIntervalMs: 15_000,
  extendedWindowMs: 90_000,
  requestTimeoutMs: 4_000,
  recoveredDisplayMs: 3_000,
};

class ServiceHealthManager {
  private state: ServiceHealthState = {
    backendStatus: "checking",
    databaseStatus: "checking",
    lastCheckedAt: null,
    isOffline: typeof navigator !== "undefined" ? !navigator.onLine : false,
    toastState: "idle",
  };

  private listeners = new Set<(state: ServiceHealthState) => void>();
  private options: Required<UseServiceHealthOptions> = { ...DEFAULT_OPTIONS };
  private inFlight = false;
  private requestSeq = 0;
  private abortController: AbortController | null = null;
  private pollTimer: ReturnType<typeof setInterval> | null = null;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private recoveredTimer: ReturnType<typeof setTimeout> | null = null;
  private unavailableSinceMs: number | null = null;
  private started = false;

  subscribe(
    listener: (state: ServiceHealthState) => void,
    opts?: UseServiceHealthOptions
  ): () => void {
    if (opts) {
      this.options = { ...DEFAULT_OPTIONS, ...opts };
    }
    this.listeners.add(listener);
    listener(this.state);

    if (!this.started) {
      this.start();
    }

    return () => {
      this.listeners.delete(listener);
      if (this.listeners.size === 0) {
        this.stop();
      }
    };
  }

  private emit(patch: Partial<ServiceHealthState>) {
    this.state = { ...this.state, ...patch };
    for (const listener of this.listeners) {
      listener(this.state);
    }
  }

  private handleOnline = () => {
    this.emit({ isOffline: false });
    void this.checkNow();
  };

  private handleOffline = () => {
    this.markUnavailable();
    this.emit({ isOffline: true });
  };

  private start() {
    this.started = true;
    void Promise.resolve().then(() => {
      if (this.started) {
        void this.checkNow();
      }
    });

    this.pollTimer = setInterval(() => {
      if (
        typeof document !== "undefined" &&
        document.visibilityState === "hidden"
      ) {
        return;
      }
      if (
        this.state.toastState === "waking" ||
        this.state.toastState === "extended"
      ) {
        return;
      }
      void this.checkNow();
    }, this.options.pollIntervalMs);

    if (typeof window !== "undefined") {
      window.addEventListener("online", this.handleOnline);
      window.addEventListener("offline", this.handleOffline);
    }
  }

  private stop() {
    this.started = false;
    if (this.pollTimer) {
      clearInterval(this.pollTimer);
      this.pollTimer = null;
    }
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
    if (this.recoveredTimer) {
      clearTimeout(this.recoveredTimer);
      this.recoveredTimer = null;
    }
    this.abortController?.abort();
    this.abortController = null;
    this.inFlight = false;
    this.unavailableSinceMs = null;

    if (typeof window !== "undefined") {
      window.removeEventListener("online", this.handleOnline);
      window.removeEventListener("offline", this.handleOffline);
    }
  }

  private clearRetryTimer() {
    if (this.retryTimer) {
      clearTimeout(this.retryTimer);
      this.retryTimer = null;
    }
  }

  private clearRecoveredTimer() {
    if (this.recoveredTimer) {
      clearTimeout(this.recoveredTimer);
      this.recoveredTimer = null;
    }
  }

  private scheduleNextRetry() {
    if (!this.started || this.retryTimer) return;
    const elapsed =
      this.unavailableSinceMs !== null
        ? Date.now() - this.unavailableSinceMs
        : 0;
    const isExtended = elapsed >= this.options.extendedWindowMs;
    const delay = isExtended
      ? this.options.slowRetryIntervalMs
      : this.options.retryIntervalMs;

    if (isExtended && this.state.toastState !== "extended") {
      this.emit({ toastState: "extended" });
    }

    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      if (!this.started) return;
      if (
        this.unavailableSinceMs !== null &&
        Date.now() - this.unavailableSinceMs >= this.options.extendedWindowMs &&
        this.state.toastState !== "extended"
      ) {
        this.emit({ toastState: "extended" });
      }
      void this.checkNow();
    }, delay);
  }

  private markUnavailable(backendLive = false, dbDown = false) {
    this.clearRecoveredTimer();
    if (this.unavailableSinceMs === null) {
      this.unavailableSinceMs = Date.now();
    }
    const elapsed = Date.now() - this.unavailableSinceMs;
    const nextToast: WakeupToastState =
      elapsed >= this.options.extendedWindowMs ? "extended" : "waking";

    this.emit({
      backendStatus: backendLive ? "live" : "down",
      databaseStatus: backendLive ? (dbDown ? "down" : "unknown") : "unknown",
      toastState: nextToast,
    });
    this.scheduleNextRetry();
  }

  async checkNow(): Promise<void> {
    if (!this.started || this.inFlight) return;

    if (typeof navigator !== "undefined" && !navigator.onLine) {
      this.markUnavailable(false, false);
      this.emit({ isOffline: true });
      return;
    }

    const seq = ++this.requestSeq;
    this.inFlight = true;
    this.abortController?.abort();
    const controller = new AbortController();
    this.abortController = controller;
    const timeoutId = setTimeout(
      () => controller.abort(),
      this.options.requestTimeoutMs
    );

    try {
      const resp = await fetch(`${API_BASE_URL}/health/ready`, {
        method: "GET",
        cache: "no-store",
        signal: controller.signal,
      });

      if (!this.started || seq !== this.requestSeq) return;

      let body: ReadinessJson | null = null;
      try {
        body = (await resp.json()) as ReadinessJson;
      } catch {
        body = null;
      }

      if (!this.started || seq !== this.requestSeq) return;

      if (
        resp.ok &&
        body?.backend === "live" &&
        body?.database === "live"
      ) {
        const wasUnavailable =
          this.state.toastState === "waking" ||
          this.state.toastState === "extended";
        this.unavailableSinceMs = null;
        this.clearRetryTimer();

        if (wasUnavailable) {
          this.emit({
            backendStatus: "live",
            databaseStatus: "live",
            lastCheckedAt: new Date(),
            isOffline: false,
            toastState: "recovered",
          });
          this.clearRecoveredTimer();
          this.recoveredTimer = setTimeout(() => {
            this.recoveredTimer = null;
            if (!this.started) return;
            if (this.state.toastState === "recovered") {
              this.emit({ toastState: "idle" });
            }
          }, this.options.recoveredDisplayMs);
        } else {
          this.emit({
            backendStatus: "live",
            databaseStatus: "live",
            lastCheckedAt: new Date(),
            isOffline: false,
            toastState: "idle",
          });
        }
        return;
      }

      if (body?.backend === "live") {
        this.markUnavailable(true, body.database === "down");
      } else {
        this.markUnavailable(false, false);
      }
    } catch {
      if (!this.started || seq !== this.requestSeq) return;
      this.markUnavailable(false, false);
    } finally {
      clearTimeout(timeoutId);
      if (seq === this.requestSeq) {
        this.inFlight = false;
      }
    }
  }

  resetForTests() {
    this.stop();
    this.listeners.clear();
    this.options = { ...DEFAULT_OPTIONS };
    this.requestSeq = 0;
    this.state = {
      backendStatus: "checking",
      databaseStatus: "checking",
      lastCheckedAt: null,
      isOffline: typeof navigator !== "undefined" ? !navigator.onLine : false,
      toastState: "idle",
    };
  }
}

export const serviceHealthManager = new ServiceHealthManager();

export function useServiceHealth(
  options?: UseServiceHealthOptions
): ServiceHealthState {
  const [state, setState] = useState<ServiceHealthState>(() => ({
    backendStatus: "checking",
    databaseStatus: "checking",
    lastCheckedAt: null,
    isOffline: typeof navigator !== "undefined" ? !navigator.onLine : false,
    toastState: "idle",
  }));

  useEffect(() => {
    return serviceHealthManager.subscribe(setState, options);
  }, [options]);

  return state;
}
