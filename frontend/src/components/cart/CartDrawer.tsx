"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { AnimatePresence, motion } from "framer-motion";
import {
  AlertTriangle,
  CheckCircle2,
  Minus,
  Plus,
  ShoppingBag,
  Trash2,
  X,
} from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import {
  QUERY_KEYS,
  useCart,
  useCartMutations,
  useCurrentUser,
} from "@/hooks/use-commerce";
import { orderService } from "@/services/orders";
import { useUIStore } from "@/stores/ui-store";
import type { OrderPreview } from "@/types/api";

export function CartDrawer() {
  const router = useRouter();
  const qc = useQueryClient();
  const { isCartOpen, closeCart } = useUIStore();
  const { data: user } = useCurrentUser();
  const { data: cart, isLoading } = useCart(Boolean(user) && isCartOpen);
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
      closeCart();
      router.push("/orders");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to place order");
    } finally {
      setBusy(false);
    }
  }

  return (
    <AnimatePresence>
      {isCartOpen && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={closeCart}
            className="fixed inset-0 z-50 bg-[#292D29]/40 backdrop-blur-[1px]"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 28, stiffness: 280 }}
            aria-label="Shopping cart"
            className="fixed inset-y-0 right-0 z-50 flex w-full max-w-md flex-col border-l border-[#E5E0D5] bg-[#FFFFFF] shadow-xl"
          >
            <div className="flex items-center justify-between border-b border-[#E5E0D5] px-5 py-4">
              <div className="flex items-center gap-2">
                <ShoppingBag className="h-5 w-5 text-[#246B45]" />
                <h2 className="font-serif-display text-xl text-[#17452F]">
                  Your Cart
                </h2>
              </div>
              <button
                type="button"
                onClick={closeCart}
                aria-label="Close cart"
                className="rounded-md p-1.5 text-[#292D29]/70 hover:bg-[#F8F6F0]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {!user ? (
                <div className="rounded-lg border border-[#E5E0D5] bg-[#F8F6F0] p-5 text-center">
                  <p className="text-sm text-[#292D29]">
                    Sign in or start a demo session to manage your cart and place orders.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      closeCart();
                      router.push("/login");
                    }}
                    className="mt-3 rounded-md bg-[#246B45] px-4 py-2 text-sm font-medium text-white hover:bg-[#17452F]"
                  >
                    Sign in
                  </button>
                </div>
              ) : isLoading ? (
                <p className="text-sm text-[#292D29]/60">Loading cart...</p>
              ) : !cart || cart.items.length === 0 ? (
                <div className="py-12 text-center">
                  <ShoppingBag className="mx-auto h-10 w-10 text-[#292D29]/25" />
                  <p className="mt-3 text-sm font-medium text-[#292D29]">
                    Your cart is empty
                  </p>
                  <p className="mt-1 text-xs text-[#292D29]/60">
                    Explore restaurants or ask Genie to find something delicious.
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {cart.restaurant_name && (
                    <div className="flex items-center justify-between border-b border-[#E5E0D5] pb-2">
                      <span className="text-sm font-semibold text-[#17452F]">
                        {cart.restaurant_name}
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setPreview(null);
                          clearCart.mutate();
                        }}
                        className="text-xs text-[#292D29]/60 hover:text-red-700"
                      >
                        Clear cart
                      </button>
                    </div>
                  )}

                  <ul className="divide-y divide-[#E5E0D5]">
                    {cart.items.map((item) => (
                      <li key={item.id} className="flex items-center justify-between py-3">
                        <div className="pr-3">
                          <p className="text-sm font-medium text-[#292D29]">
                            {item.dish_name}
                          </p>
                          <p className="tabular-nums text-xs text-[#292D29]/65">
                            ₹{item.unit_price} each
                          </p>
                        </div>
                        <div className="flex items-center gap-2">
                          <div className="flex items-center rounded-md border border-[#E5E0D5] bg-[#F8F6F0]">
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
                              className="p-1.5 hover:text-[#17452F]"
                            >
                              <Minus className="h-3.5 w-3.5" />
                            </button>
                            <span className="tabular-nums px-2 text-xs font-medium">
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
                              className="p-1.5 hover:text-[#17452F]"
                            >
                              <Plus className="h-3.5 w-3.5" />
                            </button>
                          </div>
                          <span className="tabular-nums w-14 text-right text-sm font-medium">
                            ₹{item.subtotal}
                          </span>
                          <button
                            type="button"
                            aria-label={`Remove ${item.dish_name}`}
                            onClick={() => {
                              setPreview(null);
                              removeItem.mutate(item.id);
                            }}
                            className="p-1 text-[#292D29]/45 hover:text-red-700"
                          >
                            <Trash2 className="h-4 w-4" />
                          </button>
                        </div>
                      </li>
                    ))}
                  </ul>

                  {preview && (
                    <div className="rounded-lg border border-[#246B45]/30 bg-[#F8F6F0] p-4 space-y-3">
                      <div className="flex items-center gap-2 text-sm font-semibold text-[#17452F]">
                        <CheckCircle2 className="h-4 w-4 text-[#246B45]" />
                        Order Preview Ready
                      </div>
                      <p className="text-xs text-[#292D29]/75">
                        Estimated delivery: {preview.eta.total_eta_minutes} mins (
                        {preview.eta.prep_minutes}m prep + {preview.eta.travel_minutes}m travel)
                      </p>
                      <div>
                        <label
                          htmlFor="cart-delivery-address"
                          className="block text-xs font-medium text-[#292D29]"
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
                          className="mt-1 w-full rounded-md border border-[#E5E0D5] bg-white px-3 py-1.5 text-sm focus:border-[#246B45] focus:outline-none"
                        />
                      </div>

                      {preview.requires_high_value_ack && (
                        <label className="flex items-start gap-2 rounded-md border border-[#D99A38]/40 bg-[#D99A38]/10 p-2.5 text-xs text-[#292D29]">
                          <input
                            type="checkbox"
                            checked={highValueAck}
                            onChange={(e) => setHighValueAck(e.target.checked)}
                            className="mt-0.5 accent-[#246B45]"
                          />
                          <span>
                            <strong className="inline-flex items-center gap-1">
                              <AlertTriangle className="h-3.5 w-3.5 text-[#D99A38]" />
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
                    <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-800">
                      {errorMsg}
                    </div>
                  )}
                </div>
              )}
            </div>

            {user && cart && cart.items.length > 0 && (
              <div className="border-t border-[#E5E0D5] bg-[#F8F6F0] px-5 py-4 space-y-3">
                <div className="flex items-center justify-between text-sm font-semibold">
                  <span>Total</span>
                  <span className="tabular-nums text-lg text-[#17452F]">
                    ₹{cart.total_amount}
                  </span>
                </div>
                {!preview ? (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handlePreview}
                    className="w-full rounded-md bg-[#246B45] py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#17452F] disabled:opacity-50"
                  >
                    {busy ? "Validating..." : "Preview Order"}
                  </button>
                ) : (
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => setPreview(null)}
                      className="rounded-md border border-[#E5E0D5] bg-white px-4 py-2.5 text-sm font-medium text-[#292D29]"
                    >
                      Back
                    </button>
                    <button
                      type="button"
                      disabled={
                        busy || (preview.requires_high_value_ack && !highValueAck)
                      }
                      onClick={handlePlaceOrder}
                      className="flex-1 rounded-md bg-[#246B45] py-2.5 text-sm font-medium text-white transition-colors hover:bg-[#17452F] disabled:opacity-50"
                    >
                      {busy ? "Placing Order..." : "Confirm & Place Order"}
                    </button>
                  </div>
                )}
              </div>
            )}
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
