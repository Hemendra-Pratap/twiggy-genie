import { describe, expect, it } from "vitest";
import { useUIStore } from "@/stores/ui-store";

describe("useUIStore", () => {
  it("toggles cart drawer and updates city and pending prompt", () => {
    const state = useUIStore.getState();
    expect(state.isCartOpen).toBe(false);

    state.openCart();
    expect(useUIStore.getState().isCartOpen).toBe(true);

    state.closeCart();
    expect(useUIStore.getState().isCartOpen).toBe(false);

    state.setSelectedCity("Mumbai");
    expect(useUIStore.getState().selectedCity).toBe("Mumbai");

    state.setPendingPrompt("Find Jain dinner");
    expect(useUIStore.getState().pendingPrompt).toBe("Find Jain dinner");
  });
});
