"use client";

import Link from "next/link";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, Package, XCircle } from "lucide-react";
import { QUERY_KEYS, useCurrentUser, useOrders } from "@/hooks/use-commerce";
import { orderService } from "@/services/orders";
import type { OrderStatus } from "@/types/api";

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
    return (
      <div className="mx-auto max-w-5xl px-4 py-12 text-sm text-[#292D29]/60">
        Loading...
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-xl px-4 py-16 text-center">
        <Package className="mx-auto h-10 w-10 text-[#246B45]" />
        <h1 className="mt-4 font-serif-display text-3xl text-[#17452F]">
          Sign in to view your orders
        </h1>
        <Link
          href="/login"
          className="mt-5 inline-block rounded-md bg-[#246B45] px-5 py-2 text-sm font-medium text-white hover:bg-[#17452F]"
        >
          Sign in
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
      <h1 className="font-serif-display text-3xl text-[#17452F]">Your Orders</h1>
      <p className="mt-1 text-sm text-[#292D29]/75">
        Track active deliveries and review past order snapshots.
      </p>

      {errorMsg && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-800">
          {errorMsg}
        </div>
      )}

      {isLoading ? (
        <p className="mt-8 text-sm text-[#292D29]/60">Loading orders...</p>
      ) : !orders || orders.length === 0 ? (
        <div className="mt-8 rounded-xl border border-[#E5E0D5] bg-white p-10 text-center">
          <Package className="mx-auto h-10 w-10 text-[#292D29]/25" />
          <p className="mt-3 text-sm font-medium text-[#292D29]">No orders yet</p>
          <Link
            href="/discover"
            className="mt-3 inline-block text-xs font-semibold text-[#246B45] hover:underline"
          >
            Browse restaurants
          </Link>
        </div>
      ) : (
        <div className="mt-6 space-y-5">
          {orders.map((order) => {
            const currentIdx = LIFECYCLE_STEPS.indexOf(order.status);
            const canCancel =
              order.status === "PLACED" || order.status === "ACCEPTED";

            return (
              <div
                key={order.id}
                className="rounded-xl border border-[#E5E0D5] bg-white p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-3 border-b border-[#E5E0D5] pb-3">
                  <div>
                    <p className="text-xs font-medium text-[#292D29]/60">
                      Order #{order.id.slice(0, 8)} · Restaurant{" "}
                      {order.restaurant_id || "N/A"}
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-[#292D29]">
                      Deliver to: {order.delivery_address}
                    </p>
                  </div>
                  <div className="text-right">
                    <span className="tabular-nums text-lg font-semibold text-[#17452F]">
                      ₹{order.total_amount}
                    </span>
                    {order.estimated_delivery_minutes && (
                      <p className="flex items-center justify-end gap-1 text-xs text-[#292D29]/65">
                        <Clock className="h-3 w-3 text-[#246B45]" />~
                        {order.estimated_delivery_minutes} mins
                      </p>
                    )}
                  </div>
                </div>

                {order.status === "CANCELLED" ? (
                  <div className="flex items-center gap-2 rounded-md bg-red-50 px-3 py-2 text-xs font-medium text-red-800">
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
                                ? "bg-[#246B45] text-white"
                                : "border border-[#E5E0D5] bg-[#F8F6F0] text-[#292D29]/40"
                            }`}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                          </div>
                          <p
                            className={`truncate font-medium ${
                              reached ? "text-[#17452F]" : "text-[#292D29]/45"
                            }`}
                          >
                            {step.replace(/_/g, " ")}
                          </p>
                        </div>
                      );
                    })}
                  </div>
                )}

                <ul className="divide-y divide-[#E5E0D5] text-xs">
                  {order.items.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between py-1.5"
                    >
                      <span>
                        {item.quantity} × {item.dish_name_snapshot}
                      </span>
                      <span className="tabular-nums font-medium">
                        ₹{item.unit_price * item.quantity}
                      </span>
                    </li>
                  ))}
                </ul>

                {canCancel && (
                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => void handleCancel(order.id)}
                      className="rounded-md border border-red-300 px-3 py-1.5 text-xs font-medium text-red-700 hover:bg-red-50 disabled:opacity-50"
                    >
                      {busyId === order.id ? "Cancelling..." : "Cancel Order"}
                    </button>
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
