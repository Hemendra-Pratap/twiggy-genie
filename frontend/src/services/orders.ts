import { apiFetch } from "@/lib/api-client";
import type { Order, OrderPreview } from "@/types/api";

export const orderService = {
  preview: (delivery_address?: string) =>
    apiFetch<OrderPreview>("/api/v1/orders/preview", {
      method: "POST",
      body: JSON.stringify({ delivery_address }),
    }),

  place: (payload: {
    confirmation_token: string;
    delivery_address?: string;
    confirm_high_value?: boolean;
  }) =>
    apiFetch<Order>("/api/v1/orders", {
      method: "POST",
      body: JSON.stringify(payload),
    }),

  list: () => apiFetch<Order[]>("/api/v1/orders"),

  getById: (id: string) => apiFetch<Order>(`/api/v1/orders/${id}`),

  cancel: (id: string, reason: string) =>
    apiFetch<Order>(`/api/v1/orders/${id}/cancel`, {
      method: "POST",
      body: JSON.stringify({ reason }),
    }),

  advance: (id: string) =>
    apiFetch<Order>(`/api/v1/orders/${id}/advance`, {
      method: "POST",
    }),
};
