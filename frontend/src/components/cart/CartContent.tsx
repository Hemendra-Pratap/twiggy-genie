"use client";

import Link from "next/link";
import { useState } from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  QUERY_KEYS,
  useCart,
  useCartMutations,
  useCurrentUser,
} from "@/hooks/use-commerce";
import { orderService } from "@/services/orders";
import { buildLoginUrl } from "@/lib/auth-redirect";
import type { OrderPreview } from "@/types/api";

export function CartContent({ onNavigate }: { onNavigate?: () => void }) {
  const pathname = usePathname();
  const router = useRouter();
  const qc = useQueryClient();
  const { data: user } = useCurrentUser();
  const { data: cart, isLoading, error } = useCart(Boolean(user));
  const { updateItem, removeItem, clearCart } = useCartMutations();

  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [address, setAddress] = useState("");
  const [highValueAck, setHighValueAck] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handlePreview() {
    setErrorMsg(null);
    setBusy(true);
    try {
      const p = await orderService.preview(address.trim() || undefined);
      setPreview(p);
      setHighValueAck(false);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to preview order");
    } finally {
      setBusy(false);
    }
  }

  async function handlePlaceOrder() {
    if (!preview) return;
    setErrorMsg(null);
    setBusy(true);
    try {
      await orderService.place({
        confirmation_token: preview.confirmation_token,
        delivery_address: address.trim() || user?.profile?.address || undefined,
        confirm_high_value: highValueAck,
      });
      setPreview(null);
      await qc.invalidateQueries({ queryKey: QUERY_KEYS.cart });
      await qc.invalidateQueries({ queryKey: QUERY_KEYS.orders });
      onNavigate?.();
      router.push("/orders");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to place order");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1 overflow-y-auto px-5 py-4">
        {!user ? (
          <div className="rounded-2xl border border-[#F3E9DC] bg-[#FFFCF7] p-5 text-center">
            <ShoppingBag className="mx-auto h-8 w-8 text-[#F47721]/60" />
            <p className="mt-2.5 text-sm font-medium text-[#29231F]">
              Sign in to start ordering
            </p>
            <p className="mt-1 text-xs text-[#76675B]">
              Use a demo session or your account to sync your cart across Discover and Genie.
            </p>
            <button
              type="button"
              onClick={() => {
                onNavigate?.();
                router.push(buildLoginUrl(pathname));
              }}
              className="mt-4 w-full rounded-xl bg-[#F47721] px-4 py-2 text-sm font-semibold text-white hover:bg-[#D85D12]"
            >
              Sign in
            </button>
          </div>
        ) : isLoading ? (
          <p className="text-sm text-[#76675B]">Loading cart...</p>
        ) : error ? (
          <div className="rounded-xl border border-[#C43D32]/25 bg-[#C43D32]/5 p-3 text-xs text-[#C43D32]">
            {error instanceof Error ? error.message : "Failed to load cart."}
          </div>
        ) : !cart || cart.items.length === 0 ? (
          <div className="py-12 text-center">
            <ShoppingBag className="mx-auto h-10 w-10 text-[#76675B]/35" />
            <p className="mt-3 text-sm font-semibold text-[#29231F]">
              Your cart is empty
            </p>
            <p className="mt-1 text-xs text-[#76675B]">
              Add dishes from Discover or ask Genie to build your meal.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            {cart.restaurant_name && (
              <div className="flex items-center justify-between border-b border-[#F3E9DC] pb-2.5">
                <span className="text-sm font-bold text-[#29231F]">
                  {cart.restaurant_name}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPreview(null);
                    clearCart.mutate();
                  }}
                  className="text-xs font-medium text-[#76675B] hover:text-[#C43D32]"
                >
                  Clear
                </button>
              </div>
            )}

            <ul className="divide-y divide-[#F3E9DC]">
              {cart.items.map((item) => (
                <li key={item.id} className="flex items-center justify-between py-3">
                  <div className="min-w-0 flex-1 pr-2">
                    <p className="truncate text-sm font-semibold text-[#29231F]">
                      {item.dish_name}
                    </p>
                    <p className="tabular-nums text-xs text-[#76675B]">
                      ₹{item.unit_price} each
                    </p>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <div className="flex items-center rounded-xl border border-[#F3E9DC] bg-[#FFFCF7]">
                      <button
                        type="button"
                        aria-label={`Decrease ${item.dish_name}`}
                        onClick={() => {
                          setPreview(null);
                          if (item.quantity <= 1) {
                            removeItem.mutate(item.id);
                          } else {
                            updateItem.mutate({
                              itemId: item.id,
                              quantity: item.quantity - 1,
                            });
                          }
                        }}
                        className="p-1.5 text-[#76675B] hover:text-[#D85D12]"
                      >
                        <Minus className="h-3.5 w-3.5" />
                      </button>
                      <span className="tabular-nums px-1.5 text-xs font-bold">
                        {item.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`Increase ${item.dish_name}`}
                        onClick={() => {
                          setPreview(null);
                          updateItem.mutate({
                            itemId: item.id,
                            quantity: item.quantity + 1,
                          });
                        }}
                        className="p-1.5 text-[#76675B] hover:text-[#D85D12]"
                      >
                        <Plus className="h-3.5 w-3.5" />
                      </button>
                    </div>
                    <span className="tabular-nums w-12 text-right text-xs font-bold text-[#29231F]">
                      ₹{item.subtotal}
                    </span>
                    <button
                      type="button"
                      aria-label={`Remove ${item.dish_name}`}
                      onClick={() => {
                        setPreview(null);
                        removeItem.mutate(item.id);
                      }}
                      className="p-1 text-[#76675B]/60 hover:text-[#C43D32]"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </li>
              ))}
            </ul>

            {preview && (
              <div className="space-y-3 rounded-2xl border border-[#F47721]/30 bg-[#FFFCF7] p-4">
                <div className="flex items-center gap-2 text-sm font-bold text-[#287A50]">
                  <CheckCircle2 className="h-4 w-4" />
                  Order Preview Ready
                </div>
                <p className="text-xs text-[#76675B]">
                  Simulated ETA: {preview.eta.total_eta_minutes} mins (
                  {preview.eta.prep_minutes}m prep + {preview.eta.travel_minutes}m
                  travel)
                </p>
                <div>
                  <label
                    htmlFor="cart-delivery-address"
                    className="block text-xs font-semibold text-[#29231F]"
                  >
                    Delivery Address
                  </label>
                  <input
                    id="cart-delivery-address"
                    type="text"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                    placeholder={
                      user.profile?.address ||
                      `${user.profile?.city || "Bengaluru"} (default)`
                    }
                    className="mt-1 w-full rounded-xl border border-[#F3E9DC] bg-white px-3 py-1.5 text-sm focus:border-[#F47721] focus:outline-none"
                  />
                </div>

                {preview.requires_high_value_ack && (
                  <label className="flex items-start gap-2 rounded-xl border border-[#F5B544]/50 bg-[#F4CB69]/20 p-2.5 text-xs text-[#29231F]">
                    <input
                      type="checkbox"
                      checked={highValueAck}
                      onChange={(e) => setHighValueAck(e.target.checked)}
                      className="mt-0.5 accent-[#F47721]"
                    />
                    <span>
                      <strong className="inline-flex items-center gap-1 text-[#B76A17]">
                        <AlertTriangle className="h-3.5 w-3.5" />
                        High-value order (&gt; ₹2,000):
                      </strong>{" "}
                      I explicitly confirm placing this order for ₹
                      {preview.total_amount}.
                    </span>
                  </label>
                )}
              </div>
            )}

            {errorMsg && (
              <div className="rounded-xl border border-[#C43D32]/25 bg-[#C43D32]/5 p-3 text-xs text-[#C43D32]">
                {errorMsg}
              </div>
            )}
          </div>
        )}
      </div>

      {user && cart && cart.items.length > 0 && (
        <div className="space-y-3 border-t border-[#F3E9DC] bg-[#FFFCF7] px-5 py-4">
          <div className="flex items-center justify-between text-xs text-[#76675B]">
            <span>Subtotal</span>
            <span className="tabular-nums font-medium">₹{cart.total_amount}</span>
          </div>
          <div className="flex items-center justify-between text-sm font-bold text-[#29231F]">
            <span>Total</span>
            <span className="tabular-nums text-lg text-[#D85D12]">
              ₹{cart.total_amount}
            </span>
          </div>
          {!preview ? (
            <div className="space-y-2">
              <button
                type="button"
                disabled={busy}
                onClick={handlePreview}
                className="w-full rounded-xl bg-[#F47721] py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#D85D12] disabled:opacity-50"
              >
                {busy ? "Validating..." : "Preview Order"}
              </button>
              <Link
                href="/checkout"
                onClick={onNavigate}
                className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[#F3E9DC] bg-white py-2 text-xs font-semibold text-[#29231F] hover:border-[#F47721]"
              >
                Full Checkout Page
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            </div>
          ) : (
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="rounded-xl border border-[#F3E9DC] bg-white px-4 py-2.5 text-sm font-semibold text-[#29231F]"
              >
                Back
              </button>
              <button
                type="button"
                disabled={
                  busy || (preview.requires_high_value_ack && !highValueAck)
                }
                onClick={handlePlaceOrder}
                className="flex-1 rounded-xl bg-[#F47721] py-2.5 text-sm font-semibold text-white shadow-sm transition-colors hover:bg-[#D85D12] disabled:opacity-50"
              >
                {busy ? "Placing..." : "Confirm & Place"}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
