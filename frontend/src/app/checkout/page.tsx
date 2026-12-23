"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, Clock, ShieldCheck } from "lucide-react";
import { QUERY_KEYS, useCart, useCurrentUser } from "@/hooks/use-commerce";
import { orderService } from "@/services/orders";
import type { OrderPreview } from "@/types/api";

export default function CheckoutPage() {
  const router = useRouter();
  const qc = useQueryClient();
  const { data: user, isLoading: userLoading } = useCurrentUser();
  const { data: cart, isLoading: cartLoading } = useCart(Boolean(user));

  const [preview, setPreview] = useState<OrderPreview | null>(null);
  const [address, setAddress] = useState("");
  const [highValueAck, setHighValueAck] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function handleGeneratePreview() {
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
      await qc.invalidateQueries({ queryKey: QUERY_KEYS.cart });
      await qc.invalidateQueries({ queryKey: QUERY_KEYS.orders });
      router.push("/orders");
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to place order");
    } finally {
      setBusy(false);
    }
  }

  if (userLoading || cartLoading) {
    return <div className="px-6 py-12 text-sm text-[#76675B]">Loading checkout...</div>;
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="font-display text-3xl font-extrabold text-[#29231F]">
          Sign in to checkout
        </h1>
        <Link
          href="/login?returnTo=%2Fcheckout"
          className="mt-5 inline-block rounded-xl bg-[#F47721] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#D85D12]"
        >
          Sign in
        </Link>
      </div>
    );
  }

  if (!cart || cart.items.length === 0) {
    return (
      <div className="mx-auto max-w-lg px-4 py-16 text-center">
        <h1 className="font-display text-2xl font-bold text-[#29231F]">
          Your cart is empty
        </h1>
        <Link
          href="/discover"
          className="mt-4 inline-block rounded-xl bg-[#F47721] px-5 py-2.5 text-sm font-semibold text-white hover:bg-[#D85D12]"
        >
          Explore Restaurants
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <div>
        <h1 className="font-display text-3xl font-extrabold text-[#29231F]">
          Order Preview &amp; Confirmation
        </h1>
        <p className="mt-1 text-sm text-[#76675B]">
          Review your authoritative backend totals and ETA before confirming.
        </p>
      </div>

      <div className="rounded-2xl border border-[#F3E9DC] bg-white p-6 space-y-4">
        <div className="flex items-center justify-between border-b border-[#F3E9DC] pb-3">
          <span className="font-display text-lg font-bold text-[#29231F]">
            {cart.restaurant_name}
          </span>
          <span className="tabular-nums text-sm font-bold text-[#D85D12]">
            ₹{cart.total_amount}
          </span>
        </div>

        <ul className="divide-y divide-[#F3E9DC] text-sm">
          {cart.items.map((item) => (
            <li key={item.id} className="flex items-center justify-between py-2.5">
              <span>
                {item.quantity} × {item.dish_name}
              </span>
              <span className="tabular-nums font-semibold">₹{item.subtotal}</span>
            </li>
          ))}
        </ul>

        <div>
          <label htmlFor="checkout-address" className="block text-xs font-semibold text-[#29231F]">
            Delivery Address
          </label>
          <input
            id="checkout-address"
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder={user.profile?.address || `${user.profile?.city || "Bengaluru"} (default)`}
            className="mt-1 w-full rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3.5 py-2 text-sm focus:border-[#F47721] focus:outline-none"
          />
        </div>

        {preview && (
          <div className="rounded-2xl border border-[#287A50]/30 bg-[#287A50]/5 p-4 space-y-3">
            <div className="flex items-center gap-2 text-sm font-bold text-[#287A50]">
              <CheckCircle2 className="h-4 w-4" />
              Backend Preview Verified
            </div>
            <p className="flex items-center gap-1.5 text-xs text-[#29231F]">
              <Clock className="h-3.5 w-3.5 text-[#F47721]" />
              Estimated delivery: {preview.eta.total_eta_minutes} mins (
              {preview.eta.prep_minutes}m prep + {preview.eta.travel_minutes}m travel)
            </p>
            {preview.requires_high_value_ack && (
              <label className="flex items-start gap-2 rounded-xl border border-[#F5B544] bg-[#F4CB69]/20 p-3 text-xs text-[#29231F]">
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
                  I explicitly authorize placing this order for ₹{preview.total_amount}.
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

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <span className="inline-flex items-center gap-1.5 text-xs text-[#76675B]">
            <ShieldCheck className="h-4 w-4 text-[#287A50]" />
            Single-use confirmation token enforced server-side
          </span>
          {!preview ? (
            <button
              type="button"
              disabled={busy}
              onClick={handleGeneratePreview}
              className="rounded-xl bg-[#F47721] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#D85D12] disabled:opacity-50"
            >
              {busy ? "Validating..." : "Generate Order Preview"}
            </button>
          ) : (
            <button
              type="button"
              disabled={busy || (preview.requires_high_value_ack && !highValueAck)}
              onClick={handlePlaceOrder}
              className="rounded-xl bg-[#F47721] px-6 py-2.5 text-sm font-semibold text-white shadow-sm hover:bg-[#D85D12] disabled:opacity-50"
            >
              {busy ? "Placing Order..." : "Confirm and place order"}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
