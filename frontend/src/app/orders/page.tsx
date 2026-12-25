"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Package, XCircle } from "lucide-react";
import { QUERY_KEYS, useCurrentUser, useOrders } from "@/hooks/use-commerce";
import { API_BASE_URL } from "@/lib/api-client";
import { SSEParser } from "@/lib/sse-parser";
import { orderService } from "@/services/orders";
import type { Order, OrderStatus } from "@/types/api";

const LIFECYCLE_STEPS: OrderStatus[] = [
  "PLACED",
  "ACCEPTED",
  "PREPARING",
  "OUT_FOR_DELIVERY",
  "DELIVERED",
];

export default function OrdersPage() {
  const qc = useQueryClient();
  const { data: user, isLoading: userLoading } = useCurrentUser();
  const { data: orders, isLoading } = useOrders(Boolean(user));
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const activeOrderId =
    orders?.find((o) => o.status !== "DELIVERED" && o.status !== "CANCELLED")
      ?.id ?? null;

  useEffect(() => {
    if (!user || !activeOrderId) return;
    const controller = new AbortController();
    let active = true;

    async function subscribe() {
      while (active && !controller.signal.aborted) {
        try {
          const resp = await fetch(
            `${API_BASE_URL}/api/v1/orders/${activeOrderId}/stream`,
            {
              method: "GET",
              credentials: "include",
              signal: controller.signal,
            }
          );
          if (!resp.ok || !resp.body) break;
          const reader = resp.body.getReader();
          const decoder = new TextDecoder();
          const parser = new SSEParser();
          while (active) {
            const { value, done } = await reader.read();
            if (done) break;
            const events = parser.feed(
              decoder.decode(value, { stream: true })
            );
            for (const ev of events) {
              if (ev.event === "order_status") {
                const nextStatus = ev.data.status as OrderStatus | undefined;
                if (!nextStatus) continue;
                qc.setQueryData<Order[]>(QUERY_KEYS.orders, (prev) =>
                  (prev || []).map((o) =>
                    o.id === activeOrderId ? { ...o, status: nextStatus } : o
                  )
                );
                if (nextStatus === "DELIVERED" || nextStatus === "CANCELLED") {
                  return;
                }
              }
            }
          }
        } catch {
          if (!active || controller.signal.aborted) break;
        }
        await new Promise((r) => setTimeout(r, 2000));
      }
    }

    void subscribe();
    return () => {
      active = false;
      controller.abort();
    };
  }, [activeOrderId, qc, user]);

  async function handleAdvance(orderId: string) {
    setErrorMsg(null);
    setBusyId(orderId);
    try {
      const updated = await orderService.advance(orderId);
      qc.setQueryData<Order[]>(QUERY_KEYS.orders, (prev) =>
        (prev || []).map((o) => (o.id === orderId ? updated : o))
      );
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : "Failed to advance order"
      );
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancel(orderId: string) {
    setErrorMsg(null);
    setBusyId(orderId);
    try {
      await orderService.cancel(orderId, "Cancelled by user");
      await qc.invalidateQueries({ queryKey: QUERY_KEYS.orders });
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to cancel order");
    } finally {
      setBusyId(null);
    }
  }

  if (userLoading) {
    return <div className="px-6 py-12 text-sm text-[#76675B]">Loading...</div>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <Package className="mx-auto h-10 w-10 text-[#F47721]" />
        <h1 className="mt-4 font-display text-3xl font-extrabold text-[#29231F]">
          Sign in to view your orders
        </h1>
        <Link
          href="/login?returnTo=%2Forders"
          className="mt-5 inline-block rounded-xl bg-[#F47721] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#D85D12]"
        >
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div>
        <h1 className="font-display text-3xl font-extrabold text-[#29231F]">
          Your Orders
        </h1>
        <p className="mt-1 text-sm text-[#76675B]">
          Track active deliveries and review past order snapshots.
        </p>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-[#C43D32]/25 bg-[#C43D32]/5 px-4 py-3 text-xs text-[#C43D32]">
          {errorMsg}
        </div>
      )}

      {isLoading ? (
        <p className="text-sm text-[#76675B]">Loading orders...</p>
      ) : !orders || orders.length === 0 ? (
        <div className="rounded-2xl border border-[#F3E9DC] bg-white p-10 text-center">
          <Package className="mx-auto h-10 w-10 text-[#76675B]/35" />
          <p className="mt-3 text-sm font-semibold text-[#29231F]">No orders yet</p>
          <Link
            href="/discover"
            className="mt-3 inline-block text-xs font-semibold text-[#D85D12] hover:underline"
          >
            Browse restaurants
          </Link>
        </div>
      ) : (
        <div className="space-y-5">
          {orders.map((order) => {
            const currentIdx = LIFECYCLE_STEPS.indexOf(order.status);
            const canCancel =
              order.status === "PLACED" || order.status === "ACCEPTED";

            return (
              <div
                key={order.id}
                className="rounded-2xl border border-[#F3E9DC] bg-white p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#F3E9DC] pb-3">
                  <div>
                    <p className="text-xs font-semibold text-[#76675B]">
                      Order #{order.id.slice(0, 8)} · Restaurant{" "}
                      {order.restaurant_id || "N/A"}
                    </p>
                    <p className="mt-0.5 text-sm font-semibold text-[#29231F]">
                      Deliver to: {order.delivery_address}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="tabular-nums text-lg font-bold text-[#D85D12]">
                      ₹{order.total_amount}
                    </span>
                    {order.estimated_delivery_minutes && (
                      <p className="flex items-center justify-end gap-1 text-xs text-[#76675B]">
                        <Clock className="h-3 w-3 text-[#F47721]" />~
                        {order.estimated_delivery_minutes} mins
                      </p>
                    )}
                  </div>
                </div>

                {order.status === "CANCELLED" ? (
                  <div className="flex items-center gap-2 rounded-xl bg-[#C43D32]/10 px-3 py-2 text-xs font-semibold text-[#C43D32]">
                    <XCircle className="h-4 w-4" />
                    Cancelled: {order.cancellation_reason || "Cancelled"}
                  </div>
                ) : (
                  <div className="grid grid-cols-5 gap-2 text-center text-[11px]">
                    {LIFECYCLE_STEPS.map((step, idx) => {
                      const reached = currentIdx >= idx;
                      return (
                        <div key={step} className="space-y-1">
                          <div
                            className={`mx-auto flex h-6 w-6 items-center justify-center rounded-full ${
                              reached
                                ? "bg-[#F47721] text-white"
                                : "border border-[#F3E9DC] bg-[#FFFCF7] text-[#76675B]/45"
                            }`}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </div>
                          <p
                            className={`truncate font-semibold ${
                              reached ? "text-[#29231F]" : "text-[#76675B]/55"
                            }`}
                          >
                            {step.replace(/_/g, " ")}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                <ul className="divide-y divide-[#F3E9DC] text-xs">
                  {order.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between py-2"
                    >
                      <span className="font-medium text-[#29231F]">
                        {item.quantity} × {item.dish_name_snapshot}
                      </span>
                      <span className="tabular-nums font-bold text-[#29231F]">
                        ₹{item.unit_price * item.quantity}
                      </span>
                    </li>
                  ))}
                </ul>

                {(canCancel || (order.status !== "DELIVERED" && order.status !== "CANCELLED")) && (
                  <div className="flex justify-end gap-2">
                    {order.status !== "DELIVERED" && order.status !== "CANCELLED" && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void handleAdvance(order.id)}
                        className="rounded-xl border border-[#F47721]/40 px-3.5 py-1.5 text-xs font-semibold text-[#D85D12] hover:bg-[#F47721]/5 disabled:opacity-50"
                      >
                        {busyId === order.id ? "Updating..." : "Simulate Next Stage"}
                      </button>
                    )}
                    {canCancel && (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void handleCancel(order.id)}
                        className="rounded-xl border border-[#C43D32]/40 px-3.5 py-1.5 text-xs font-semibold text-[#C43D32] hover:bg-[#C43D32]/5 disabled:opacity-50"
                      >
                        {busyId === order.id ? "Cancelling..." : "Cancel Order"}
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
