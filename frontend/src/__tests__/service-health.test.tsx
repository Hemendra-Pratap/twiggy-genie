import { act, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ServiceStatusIndicators } from "@/components/layout/ServiceStatusIndicators";
import { ServiceWakeupToast } from "@/components/layout/ServiceWakeupToast";
import { RestaurantImage } from "@/components/shared/RestaurantImage";
import { apiFetch } from "@/lib/api-client";
import {
  getRestaurantImage,
  RESTAURANT_IMAGE_FALLBACK,
} from "@/lib/restaurant-images";
import {
  serviceHealthManager,
  useServiceHealth,
  type UseServiceHealthOptions,
} from "@/hooks/use-service-health";
import { useUIStore } from "@/stores/ui-store";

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
      <ServiceWakeupToast toastPhase={health.toastPhase} />
    </div>
  );
}

describe("Temporary ServiceWakeupToast & central ServiceHealthManager", () => {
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

  it("1. shows waking toast immediately on start and dismisses when backend is healthy", async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      status: 200,
      json: async () => ({ status: "ok", backend: "live", database: "live" }),
    });
    vi.stubGlobal("fetch", fetchMock);

    const { container, unmount } = mountElement(<ToastHarness />);
    expect(
      container
        .querySelector('[data-testid="service-wakeup-toast"]')
        ?.getAttribute("data-state")
    ).toBe("waking");
    expect(container.textContent).toContain("Cold starts can take around 50 seconds");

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

  it("2. auto-dismisses waking toast after 6.5s while background polling continues without duplicates", async () => {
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
          toastDurationMs: 6_500,
          recoveredDisplayMs: 6_000,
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
    expect(toast?.textContent).toContain("Waking up Genie");
    expect(toast?.textContent).toContain(
      "Cold starts can take around 50 seconds"
    );
    expect(toast?.textContent).not.toContain("Retry");
    expect(toast?.textContent).not.toContain("Dismiss");
    expect(container.querySelector('[role="dialog"]')).toBeNull();

    // At +5s, a background retry runs, but toast is NOT duplicated
    await act(async () => {
      vi.advanceTimersByTime(5_000);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(
      container
        .querySelector('[data-testid="service-wakeup-toast"]')
        ?.getAttribute("data-state")
    ).toBe("waking");

    // At +6.5s total, toast auto-dismisses while background health checks continue
    await act(async () => {
      vi.advanceTimersByTime(1_500);
    });
    expect(
      container.querySelector('[data-testid="service-wakeup-toast"]')
    ).toBeNull();

    // At +10s total, another background retry runs while toast stays hidden
    await act(async () => {
      vi.advanceTimersByTime(3_500);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(
      container.querySelector('[data-testid="service-wakeup-toast"]')
    ).toBeNull();

    // Recover at +15s -> shows "Genie is back online!" then auto-dismisses after 6s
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
      vi.advanceTimersByTime(6_000);
    });
    expect(
      container.querySelector('[data-testid="service-wakeup-toast"]')
    ).toBeNull();
    unmount();
  });

  it("3. shows temporary extended toast after 90s, slows retries to 15s, and recovers", async () => {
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
          toastDurationMs: 6_500,
          recoveredDisplayMs: 6_000,
        }}
      />
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    // Independent statuses: backend live, database down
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

    // Auto-dismisses extended toast after 6.5s
    await act(async () => {
      vi.advanceTimersByTime(6_500);
    });
    expect(
      container.querySelector('[data-testid="service-wakeup-toast"]')
    ).toBeNull();

    // Recovers at +15s from 90s mark
    healthy = true;
    await act(async () => {
      vi.advanceTimersByTime(8_500);
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(
      container
        .querySelector('[data-testid="service-wakeup-toast"]')
        ?.getAttribute("data-state")
    ).toBe("recovered");
    unmount();
  });

  it("4. mounting multiple components shares one polling loop without duplicate checks", async () => {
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

  it("5. normal application API 401/404 errors do not trigger cold-start toast", async () => {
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
    unmount();
  });

  it("6. RestaurantImage renders deterministic local image and falls back gracefully on error", () => {
    const { container, unmount } = mountElement(
      <div className="relative h-32 w-full">
        <RestaurantImage
          restaurantId="R001"
          cuisine="South Indian"
          alt="Sample South Indian kitchen"
        />
      </div>
    );
    const img = container.querySelector("img") as HTMLImageElement | null;
    expect(img).toBeTruthy();
    const expectedSrc = getRestaurantImage("R001", "South Indian");
    expect(img?.getAttribute("src")).toContain(
      encodeURIComponent(expectedSrc)
    );

    act(() => {
      img?.dispatchEvent(new Event("error"));
    });
    expect(img?.getAttribute("src")).toContain(
      encodeURIComponent(RESTAURANT_IMAGE_FALLBACK)
    );
    unmount();
  });

  it("7. UI store cart drawer starts closed and opens on demand", () => {
    useUIStore.setState({ isCartOpen: false });
    expect(useUIStore.getState().isCartOpen).toBe(false);
    useUIStore.getState().openCart();
    expect(useUIStore.getState().isCartOpen).toBe(true);
    useUIStore.getState().closeCart();
    expect(useUIStore.getState().isCartOpen).toBe(false);
  });

  it("8. transitions both header indicators from red/amber to green on exact /health/ready 200 payload", async () => {
    let healthy = false;
    const fetchMock = vi.fn().mockImplementation(async () => {
      if (!healthy) {
        throw new Error("Timeout");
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
      <ToastHarness
        options={{
          retryIntervalMs: 5_000,
          toastDurationMs: 6_500,
          recoveredDisplayMs: 6_000,
        }}
      />
    );

    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
    });

    const backendEl = container.querySelector(
      '[data-testid="backend-status-indicator"]'
    );
    const dbEl = container.querySelector(
      '[data-testid="database-status-indicator"]'
    );
    expect(backendEl?.getAttribute("data-status")).toBe("down");
    expect(dbEl?.getAttribute("data-status")).toBe("unknown");

    healthy = true;
    await act(async () => {
      vi.advanceTimersByTime(5_000);
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(backendEl?.getAttribute("data-status")).toBe("live");
    expect(dbEl?.getAttribute("data-status")).toBe("live");
    expect(backendEl?.innerHTML).toContain("bg-[#287A50]");
    expect(dbEl?.innerHTML).toContain("bg-[#287A50]");
    expect(String(fetchMock.mock.calls[0]?.[0])).toContain("/health/ready");
    unmount();
  });
});
