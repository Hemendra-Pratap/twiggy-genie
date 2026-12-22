import { create } from "zustand";

interface UIState {
  isCartOpen: boolean;
  isPreviewOpen: boolean;
  selectedCity: string;
  pendingPrompt: string | null;
  openCart: () => void;
  closeCart: () => void;
  toggleCart: () => void;
  openPreview: () => void;
  closePreview: () => void;
  setSelectedCity: (city: string) => void;
  setPendingPrompt: (prompt: string | null) => void;
}

export const useUIStore = create<UIState>((set) => ({
  isCartOpen: false,
  isPreviewOpen: false,
  selectedCity: "Bengaluru",
  pendingPrompt: null,
  openCart: () => set({ isCartOpen: true }),
  closeCart: () => set({ isCartOpen: false }),
  toggleCart: () => set((s) => ({ isCartOpen: !s.isCartOpen })),
  openPreview: () => set({ isPreviewOpen: true }),
  closePreview: () => set({ isPreviewOpen: false }),
  setSelectedCity: (city) => set({ selectedCity: city }),
  setPendingPrompt: (prompt) => set({ pendingPrompt: prompt }),
}));
