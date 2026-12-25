import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServiceStatusIndicators } from "@/components/layout/ServiceStatusIndicators";
import { ServiceWakeupModal } from "@/components/layout/ServiceWakeupModal";
import { useServiceHealth } from "@/hooks/use-service-health";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT =
  true;

function mountElement(element: ReactElement) {
  const container = document.createElement("div");
  document.body.appendChild(container);
  const root: Root = createRoot(container);
  act(() => {
    root.render(element);
  });
  return {
    container,
    rerender(next: ReactElement) {
      act(() => {
        root.render(next);
      });
    },
    unmount() {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function HealthHarness({
  pollIntervalMs = 60_000,
  recoveryPollIntervalMs = 5_000,
  wakeupCountdownSeconds = 47,
  autoCloseDelayMs = 1_500,
}: {
  pollIntervalMs?: number;
  recoveryPollIntervalMs?: number;
  wakeupCountdownSeconds?: number;
  autoCloseDelayMs?: number;
}) {
  const health = useServiceHealth({
    pollIntervalMs,
    recoveryPollIntervalMs,
    wakeupCountdownSeconds,
    autoCloseDelayMs,
    requestTimeoutMs: 2_000,
  });

  return (
    <div>
      <ServiceStatusIndicators
        backendStatus={health.backendStatus}
        databaseStatus={health.databaseStatus}
        lastCheckedAt={health.lastCheckedAt}
        onStatusClick={() => void health.checkNow({ restartCountdown: true })}
      />
      <ServiceWakeupModal
        open={health.wakeupOpen}
        backendStatus={health.backendStatus}
        databaseStatus={health.databaseStatus}
        secondsLeft={health.secondsLeft}
        recoveryPhase={health.recoveryPhase}
        onRetry={() => void health.checkNow({ restartCountdown: true })}
        onDismiss={health.dismissWakeup}
      />
    </div>
  );
}

describe("ServiceStatusIndicators & ServiceWakeupModal", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("renders amber, green, and red states independently for backend and database", () => {
    const { container, rerender, unmount } = mountElement(
      <ServiceStatusIndicators
        backendStatus="checking"
        databaseStatus="checking"
        lastCheckedAt={null}
      />
    );
    expect(
      container
        .querySelector('[data-testid="backend-status-indicator"]')
        ?.getAttribute("data-status")
    ).toBe("checking");
    expect(
      container
        .querySelector('[data-testid="database-status-indicator"]')
        ?.getAttribute("data-status")
    ).toBe("checking");

    rerender(
      <ServiceStatusIndicators
        backendStatus="live"
        databaseStatus="down"
        lastCheckedAt={new Date("2026-12-24T10:00:00Z")}
      />
    );
    expect(
      container
        .querySelector('[data-testid="backend-status-indicator"]')
        ?.getAttribute("data-status")
    ).toBe("live");
    expect(
      container
        .querySelector('[data-testid="database-status-indicator"]')
        ?.getAttribute("data-status")
    ).toBe("down");

    rerender(
      <ServiceStatusIndicators
        backendStatus="down"
        databaseStatus="unknown"
        lastCheckedAt={null}
      />
    );
    expect(
      container
        .querySelector('[data-testid="backend-status-indicator"]')
        ?.getAttribute("data-status")
    ).toBe("down");
    expect(
      container
        .querySelector('[data-testid="database-status-indicator"]')
        ?.getAttribute("data-status")
    ).toBe("unknown");

    unmount();
  });

  it("uses compact non-overlapping mobile labels (API / DB) alongside desktop labels", () => {
    const { container, unmount } = mountElement(
      <ServiceStatusIndicators
        backendStatus="live"
        databaseStatus="live"
        lastCheckedAt={null}
      />
    );
    const wrapper = container.querySelector(
      '[data-testid="service-status-indicators"]'
    );
    expect(wrapper).toBeTruthy();
    expect(wrapper?.className).toContain("shrink-0");
    expect(wrapper?.textContent).toContain("API");
    expect(wrapper?.textContent).toContain("DB");
    expect(wrapper?.textContent).toContain("Backend");
    expect(wrapper?.textContent).toContain("Database");
    unmount();
  });

  it("does not falsely mark services healthy when 47s countdown reaches zero and shows timeout message", async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error("Network error"));
    vi.stubGlobal("fetch", fetchMock);

    const { container, unmount } = mountElement(
      <HealthHarness
        pollIntervalMs={60_000}
        recoveryPollIntervalMs={20_000}
        wakeupCountdownSeconds={3}
      />
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      container.querySelector('[data-testid="service-wakeup-modal"]')
    ).toBeTruthy();
    expect(container.textContent).toContain("Trying to wake the Genie: 3s");

    await act(async () => {
      vi.advanceTimersByTime(3_000);
      await Promise.resolve();
    });

    expect(container.textContent).toContain(
      "Well, that nap was longer than expected"
    );
    expect(
      container
        .querySelector('[data-testid="backend-status-indicator"]')
        ?.getAttribute("data-status")
    ).toBe("down");
    expect(
      container
        .querySelector('[data-testid="database-status-indicator"]')
        ?.getAttribute("data-status")
    ).toBe("unknown");
    unmount();
  });

  it("closes the wakeup popup automatically when services recover", async () => {
    let healthy = false;
    const fetchMock = vi.fn().mockImplementation(async () => {
      if (!healthy) {
        return {
          ok: false,
          status: 503,
          json: async () => ({
            status: "degraded",
            backend: "live",
            database: "down",
          }),
        };
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({
          status: "ok",
          backend: "live",
          database: "live",
        }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container, unmount } = mountElement(
      <HealthHarness
        pollIntervalMs={60_000}
        recoveryPollIntervalMs={2_000}
        wakeupCountdownSeconds={47}
        autoCloseDelayMs={500}
      />
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      container.querySelector('[data-testid="service-wakeup-modal"]')
    ).toBeTruthy();
    expect(container.textContent).toContain("Database is waking up");
    expect(
      container
        .querySelector('[data-testid="backend-status-indicator"]')
        ?.getAttribute("data-status")
    ).toBe("live");
    expect(
      container
        .querySelector('[data-testid="database-status-indicator"]')
        ?.getAttribute("data-status")
    ).toBe("down");

    healthy = true;
    await act(async () => {
      vi.advanceTimersByTime(2_000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(container.textContent).toContain("Both services are live");
    expect(
      container
        .querySelector('[data-testid="database-status-indicator"]')
        ?.getAttribute("data-status")
    ).toBe("live");

    await act(async () => {
      vi.advanceTimersByTime(500);
    });

    expect(
      container.querySelector('[data-testid="service-wakeup-modal"]')
    ).toBeNull();
    unmount();
  });

  it("triggers a real health check on manual Retry, avoids duplicate in-flight requests, and cleans up on unmount", async () => {
    let resolvePending: ((value: unknown) => void) | null = null;
    const fetchMock = vi.fn().mockImplementation(
      () =>
        new Promise((resolve) => {
          resolvePending = resolve;
        })
    );
    vi.stubGlobal("fetch", fetchMock);

    const { container, unmount } = mountElement(
      <HealthHarness pollIntervalMs={1_000} wakeupCountdownSeconds={47} />
    );

    await act(async () => {
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolvePending?.({
        ok: false,
        status: 503,
        json: async () => ({
          status: "degraded",
          backend: "live",
          database: "down",
        }),
      });
      await Promise.resolve();
    });

    fetchMock.mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({
        status: "ok",
        backend: "live",
        database: "live",
      }),
    });

    const retryBtn = (
      Array.from(container.querySelectorAll("button")) as HTMLButtonElement[]
    ).find((b) => b.textContent?.includes("Retry"));
    expect(retryBtn).toBeTruthy();

    await act(async () => {
      retryBtn?.click();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledTimes(2);
    const callCountBeforeUnmount = fetchMock.mock.calls.length;

    unmount();
    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(callCountBeforeUnmount);
  });
});
