"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { authService } from "@/services/auth";
import { cartService } from "@/services/cart";
import { orderService } from "@/services/orders";
import { agentService } from "@/services/agent";
import { useUIStore } from "@/stores/ui-store";

export const QUERY_KEYS = {
  me: ["auth", "me"] as const,
  cart: ["cart"] as const,
  orders: ["orders"] as const,
  conversations: ["agent", "conversations"] as const,
  conversation: (id: string) => ["agent", "conversations", id] as const,
};

export function useCurrentUser() {
  return useQuery({
    queryKey: QUERY_KEYS.me,
    queryFn: authService.getMe,
    retry: false,
    staleTime: 60_000,
  });
}

export function useCart(enabled: boolean) {
  return useQuery({
    queryKey: QUERY_KEYS.cart,
    queryFn: cartService.get,
    enabled,
    retry: false,
  });
}

export function useCartMutations() {
  const qc = useQueryClient();

  const invalidateCart = () =>
    qc.invalidateQueries({ queryKey: QUERY_KEYS.cart });

  const addItem = useMutation({
    mutationFn: ({ dishId, quantity }: { dishId: string; quantity?: number }) =>
      cartService.addItem(dishId, quantity ?? 1),
    onSuccess: async () => {
      await invalidateCart();
      useUIStore.getState().openCart();
    },
  });

  const updateItem = useMutation({
    mutationFn: ({ itemId, quantity }: { itemId: string; quantity: number }) =>
      cartService.updateItem(itemId, quantity),
    onSuccess: invalidateCart,
  });

  const removeItem = useMutation({
    mutationFn: (itemId: string) => cartService.removeItem(itemId),
    onSuccess: invalidateCart,
  });

  const clearCart = useMutation({
    mutationFn: () => cartService.clear(),
    onSuccess: invalidateCart,
  });

  return { addItem, updateItem, removeItem, clearCart };
}

export function useOrders(enabled: boolean) {
  return useQuery({
    queryKey: QUERY_KEYS.orders,
    queryFn: orderService.list,
    enabled,
    refetchInterval: 15_000,
  });
}

export function useConversations(enabled: boolean) {
  return useQuery({
    queryKey: QUERY_KEYS.conversations,
    queryFn: agentService.listConversations,
    enabled,
  });
}
