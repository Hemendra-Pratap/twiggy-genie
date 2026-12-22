import { apiFetch } from "@/lib/api-client";
import type { Cart } from "@/types/api";

export const cartService = {
  get: () => apiFetch<Cart>("/api/v1/cart"),

  addItem: (dish_id: string, quantity = 1) =>
    apiFetch<Cart>("/api/v1/cart/items", {
      method: "POST",
      body: JSON.stringify({ dish_id, quantity }),
    }),

  updateItem: (itemId: string, quantity: number) =>
    apiFetch<Cart>(`/api/v1/cart/items/${itemId}`, {
      method: "PATCH",
      body: JSON.stringify({ quantity }),
    }),

  removeItem: (itemId: string) =>
    apiFetch<Cart>(`/api/v1/cart/items/${itemId}`, {
      method: "DELETE",
    }),

  clear: () =>
    apiFetch<Cart>("/api/v1/cart", {
      method: "DELETE",
    }),
};
