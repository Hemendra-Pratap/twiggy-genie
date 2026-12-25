import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServiceStatusIndicators } from "@/components/layout/ServiceStatusIndicators";
import { ServiceWakeupToast } from "@/components/layout/ServiceWakeupToast";
import { apiFetch } from "@/lib/api-client";
import {
  serviceHealthManager,
  useServiceHealth,
  type UseServiceHealthOptions,
} from "@/hooks/use-service-health";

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
    unmount() {
      act(() => {
        root.unmount();
      });
      container.remove();
    },
  };
}

function ToastHarness({ options }: { options?: UseServiceHealthOptions }) {
  const health = useServiceHealth(options);
  return (
    <div>
      <ServiceStatusIndicators
        backendStatus={health.backendStatus}
        databaseStatus={health.databaseStatus}
        lastCheckedAt={health.lastCheckedAt}
      />
      <ServiceWakeupToast toastState={health.toastState} />
    </div>
  );
}

describe("Non-blocking ServiceWakeupToast & central ServiceHealthManager", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    serviceHealthManager.resetForTests();
  });

  afterEach(() => {
    serviceHealthManager.resetForTests();
    vi.useRealTimers();
    vi.restoreAllMocks();
    document.body.innerHTML = "";
  });

  it("1. renders no wake-up toast when backend is already healthy on page load", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "ok", backend: "live", database: "live" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container, unmount } = mountElement(<ToastHarness />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      container.querySelector('[data-testid="service-wakeup-toast"]')
    ).toBeNull();
    expect(
      container
        .querySelector('[data-testid="backend-status-indicator"]')
        ?.getAttribute("data-status")
    ).toBe("live");
    expect(
      container
        .querySelector('[data-testid="database-status-indicator"]')
        ?.getAttribute("data-status")
    ).toBe("live");
    unmount();
  });

  it("2 & 3. shows non-blocking top-right toast when sleeping and auto-closes on recovery", async () => {
    let healthy = false;
    const fetchMock = vi.fn().mockImplementation(async () => {
      if (!healthy) {
        throw new Error("Connection refused");
      }
      return {
        ok: true,
        status: 200,
        json: async () => ({ status: "ok", backend: "live", database: "live" }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container, unmount } = mountElement(
      <ToastHarness
        options={{
          retryIntervalMs: 5_000,
          slowRetryIntervalMs: 15_000,
          extendedWindowMs: 90_000,
          recoveredDisplayMs: 1_000,
        }}
      />
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const toast = container.querySelector(
      '[data-testid="service-wakeup-toast"]'
    );
    expect(toast).toBeTruthy();
    expect(toast?.getAttribute("data-state")).toBe("waking");
    expect(toast?.className).toContain("fixed right-4 top-20");
    expect(toast?.className).toContain("pointer-events-none");
    expect(toast?.textContent).toContain("Waking up Genie");
    expect(toast?.textContent).not.toContain("Retry");
    expect(toast?.textContent).not.toContain("Dismiss");
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    healthy = true;
    await act(async () => {
      vi.advanceTimersByTime(5_000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(
      container
        .querySelector('[data-testid="service-wakeup-toast"]')
        ?.getAttribute("data-state")
    ).toBe("recovered");
    expect(container.textContent).toContain("Genie is back online!");

    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });

    expect(
      container.querySelector('[data-testid="service-wakeup-toast"]')
    ).toBeNull();
    unmount();
  });

  it("4 & 5. transitions to extended message after 90s, slows retries to 15s, and recovers afterward", async () => {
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
        json: async () => ({ status: "ok", backend: "live", database: "live" }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container, unmount } = mountElement(
      <ToastHarness
        options={{
          retryIntervalMs: 5_000,
          slowRetryIntervalMs: 15_000,
          extendedWindowMs: 90_000,
          recoveredDisplayMs: 1_000,
        }}
      />
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Advance 90 seconds in 5s increments
    for (let i = 0; i < 18; i += 1) {
      await act(async () => {
        vi.advanceTimersByTime(5_000);
        await Promise.resolve();
        await Promise.resolve();
      });
    }

    const toast = container.querySelector(
      '[data-testid="service-wakeup-toast"]'
    );
    expect(toast?.getAttribute("data-state")).toBe("extended");
    expect(toast?.textContent).toContain("Genie is taking longer than expected");
    expect(toast?.textContent).toContain(
      "You can continue exploring while we restore the connection."
    );
    expect(toast?.textContent).not.toContain("Retry");

    // Verify slower 15s interval: at +5s no new call, at +15s a new call fires
    const callsAt90s = fetchMock.mock.calls.length;
    await act(async () => {
      vi.advanceTimersByTime(5_000);
    });
    expect(fetchMock).toHaveBeenCalledTimes(callsAt90s);

    healthy = true;
    await act(async () => {
      vi.advanceTimersByTime(10_000);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(callsAt90s + 1);
    expect(
      container
        .querySelector('[data-testid="service-wakeup-toast"]')
        ?.getAttribute("data-state")
    ).toBe("recovered");

    await act(async () => {
      vi.advanceTimersByTime(1_000);
    });
    expect(
      container.querySelector('[data-testid="service-wakeup-toast"]')
    ).toBeNull();
    unmount();
  });

  it("6. mounting multiple components shares one polling loop without duplicate health checks", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "ok", backend: "live", database: "live" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const a = mountElement(<ToastHarness />);
    const b = mountElement(<ToastHarness />);

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(fetchMock).toHaveBeenCalledTimes(1);
    a.unmount();
    b.unmount();
  });

  it("7. normal application API 401/404 errors do not trigger a false cold-start toast", async () => {
    const fetchMock = vi.fn().mockImplementation(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("/health/ready")) {
        return {
          ok: true,
          status: 200,
          json: async () => ({ status: "ok", backend: "live", database: "live" }),
        };
      }
      return {
        ok: false,
        status: 401,
        json: async () => ({ detail: "Not authenticated" }),
      };
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container, unmount } = mountElement(<ToastHarness />);
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    await expect(apiFetch("/api/v1/users/me")).rejects.toThrow(
      "Not authenticated"
    );

    expect(
      container.querySelector('[data-testid="service-wakeup-toast"]')
    ).toBeNull();
    expect(
      container
        .querySelector('[data-testid="backend-status-indicator"]')
        ?.getAttribute("data-status")
    ).toBe("live");
    unmount();
  });
});
