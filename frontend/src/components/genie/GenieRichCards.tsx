"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Flame,
  Loader2,
  Minus,
  Plus,
  ShoppingBag,
  Star,
  Utensils,
  Wrench,
  XCircle,
} from "lucide-react";
import { RestaurantImage } from "@/components/shared/RestaurantImage";
import { useCart, useCartMutations, useCurrentUser } from "@/hooks/use-commerce";
import { restaurantService } from "@/services/restaurants";
import type { Cart, Dish, OrderPreview, Restaurant } from "@/types/api";

export interface ToolCallEntry {
  tool: string;
  result: Record<string, unknown>;
}

interface DishGroup {
  key: string;
  baseName: string;
  restaurantId: string;
  variants: { label: string; dish: Dish }[];
}

function splitDishVariant(name: string): { baseName: string; variantLabel: string } {
  const match = name.match(/^(.*?)\s*\(([^)]+)\)\s*$/);
  if (match && match[1].trim() && match[2].trim()) {
    return { baseName: match[1].trim(), variantLabel: match[2].trim() };
  }
  return { baseName: name.trim(), variantLabel: "Standard" };
}

function groupDishes(dishes: Dish[]): DishGroup[] {
  const map = new Map<string, DishGroup>();
  for (const d of dishes) {
    const { baseName, variantLabel } = splitDishVariant(d.name);
    const key = `${d.restaurant_id}::${baseName.toLowerCase()}`;
    const existing = map.get(key);
    if (existing) {
      const isDuplicate = existing.variants.some(
        (v) =>
          v.dish.id === d.id ||
          (v.label.toLowerCase() === variantLabel.toLowerCase() &&
            v.dish.price === d.price &&
            v.dish.veg_type === d.veg_type &&
            v.dish.spice_level === d.spice_level &&
            v.dish.jain_friendly === d.jain_friendly)
      );
      if (!isDuplicate) {
        existing.variants.push({ label: variantLabel, dish: d });
      }
    } else {
      map.set(key, {
        key,
        baseName,
        restaurantId: d.restaurant_id,
        variants: [{ label: variantLabel, dish: d }],
      });
    }
  }
  return Array.from(map.values());
}

function DishGroupCard({ group }: { group: DishGroup }) {
  const { data: user } = useCurrentUser();
  const { data: cart } = useCart(Boolean(user));
  const { addItem, updateItem } = useCartMutations();

  const [selectedIdx, setSelectedIdx] = useState(0);
  const [qty, setQty] = useState(1);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [justAdded, setJustAdded] = useState(false);

  const safeIdx = Math.min(selectedIdx, group.variants.length - 1);
  const activeDish = group.variants[safeIdx]?.dish;
  if (!activeDish) return null;

  const cartItem = cart?.items.find((i) => i.dish_id === activeDish.id);
  const available = activeDish.eta !== null ? true : true;
  const isAvailable = (activeDish as Dish & { is_available?: boolean }).is_available !== false;

  async function handleAdd() {
    if (busy || !isAvailable) return;
    setBusy(true);
    setFeedback(null);
    try {
      await addItem.mutateAsync({ dishId: activeDish.id, quantity: qty });
      setJustAdded(true);
      setTimeout(() => setJustAdded(false), 1600);
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not add dish");
    } finally {
      setBusy(false);
    }
  }

  async function handleUpdateQty(nextQty: number) {
    if (!cartItem || busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await updateItem.mutateAsync({ itemId: cartItem.id, quantity: nextQty });
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not update quantity");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] p-3.5 transition-colors hover:border-[#F47721]/50">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span
              className={`h-2.5 w-2.5 shrink-0 rounded-full ${activeDish.veg_type === "veg"
                ? "bg-[#287A50]"
                : activeDish.veg_type === "egg"
                  ? "bg-[#D99A38]"
                  : "bg-[#C43D32]"
                }`}
              title={activeDish.veg_type}
            />
            <span className="text-sm font-semibold text-[#29231F]">
              {group.baseName}
            </span>
            {activeDish.jain_friendly && (
              <span className="rounded-full bg-[#F5B544]/25 px-2 py-0.5 text-[10px] font-semibold text-[#B76A17]">
                Jain-friendly (dataset)
              </span>
            )}
            {!isAvailable && (
              <span className="rounded-full bg-[#C43D32]/10 px-2 py-0.5 text-[10px] font-semibold text-[#C43D32]">
                Unavailable
              </span>
            )}
          </div>

          <div className="mt-1 flex flex-wrap items-center gap-2.5 text-xs text-[#76675B]">
            <span className="font-bold text-[#29231F] tabular-nums">
              ₹{activeDish.price}
            </span>
            <span className="inline-flex items-center gap-0.5 tabular-nums">
              <Flame className="h-3 w-3 text-[#F47721]" />
              Spice {activeDish.spice_level}/5
            </span>
            {activeDish.allergens && activeDish.allergens.length > 0 && (
              <span className="text-[11px]">
                Allergens: {activeDish.allergens.join(", ")}
              </span>
            )}
          </div>
        </div>

        <div className="shrink-0">
          {cartItem ? (
            <div className="flex items-center gap-1 rounded-xl border border-[#F47721]/40 bg-white px-1.5 py-1">
              <button
                type="button"
                aria-label={`Decrease quantity of ${activeDish.name}`}
                disabled={busy}
                onClick={() => void handleUpdateQty(cartItem.quantity - 1)}
                className="rounded-lg p-1 text-[#29231F] hover:bg-[#F3E9DC]/60 disabled:opacity-50"
              >
                <Minus className="h-3 w-3" />
              </button>
              <span className="w-5 text-center text-xs font-bold tabular-nums text-[#D85D12]">
                {cartItem.quantity}
              </span>
              <button
                type="button"
                aria-label={`Increase quantity of ${activeDish.name}`}
                disabled={busy}
                onClick={() => void handleUpdateQty(cartItem.quantity + 1)}
                className="rounded-lg p-1 text-[#29231F] hover:bg-[#F3E9DC]/60 disabled:opacity-50"
              >
                <Plus className="h-3 w-3" />
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-1.5">
              <div className="hidden items-center rounded-lg border border-[#F3E9DC] bg-white sm:flex">
                <button
                  type="button"
                  aria-label="Decrease add quantity"
                  disabled={busy || qty <= 1}
                  onClick={() => setQty((q) => Math.max(1, q - 1))}
                  className="px-1.5 py-1 text-xs text-[#76675B] disabled:opacity-40"
                >
                  -
                </button>
                <span className="w-4 text-center text-[11px] font-semibold tabular-nums">
                  {qty}
                </span>
                <button
                  type="button"
                  aria-label="Increase add quantity"
                  disabled={busy || qty >= 10}
                  onClick={() => setQty((q) => Math.min(10, q + 1))}
                  className="px-1.5 py-1 text-xs text-[#76675B] disabled:opacity-40"
                >
                  +
                </button>
              </div>
              <button
                type="button"
                disabled={busy || !isAvailable || !available}
                onClick={() => void handleAdd()}
                className="inline-flex items-center gap-1 rounded-xl bg-[#F47721] px-3 py-1.5 text-xs font-semibold text-white shadow-sm hover:bg-[#D85D12] disabled:opacity-50"
              >
                {busy ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : justAdded ? (
                  <Check className="h-3.5 w-3.5" />
                ) : (
                  <Plus className="h-3.5 w-3.5" />
                )}
                {justAdded ? "Added" : "Add"}
              </button>
            </div>
          )}
        </div>
      </div>

      {group.variants.length > 1 && (
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {group.variants.map((v, idx) => (
            <button
              key={v.dish.id}
              type="button"
              onClick={() => {
                setSelectedIdx(idx);
                setFeedback(null);
              }}
              className={`rounded-lg px-2.5 py-1 text-[11px] font-semibold transition-colors ${idx === safeIdx
                ? "bg-[#F47721] text-white"
                : "border border-[#F3E9DC] bg-white text-[#29231F] hover:border-[#F47721]"
                }`}
            >
              {v.label} · ₹{v.dish.price}
            </button>
          ))}
        </div>
      )}

      {feedback && (
        <p className="mt-2 rounded-lg bg-[#C43D32]/10 px-2.5 py-1 text-[11px] font-medium text-[#C43D32]">
          {feedback}
        </p>
      )}
    </div>
  );
}

function RestaurantRecommendationCard({
  restaurant,
  initialDishes,
}: {
  restaurant: Restaurant;
  initialDishes: Dish[];
}) {
  const [expanded, setExpanded] = useState(initialDishes.length > 0);
  const [fetchedDishes, setFetchedDishes] = useState<Dish[] | null>(null);
  const [loadingMenu, setLoadingMenu] = useState(false);
  const [menuError, setMenuError] = useState<string | null>(null);

  const grouped = useMemo(
    () => groupDishes(initialDishes.length > 0 ? initialDishes : fetchedDishes || []),
    [initialDishes, fetchedDishes]
  );

  async function handleToggleMenu() {
    if (expanded) {
      setExpanded(false);
      return;
    }
    setExpanded(true);
    if (initialDishes.length === 0 && fetchedDishes === null) {
      setLoadingMenu(true);
      setMenuError(null);
      try {
        const res = await restaurantService.getMenu(restaurant.id, { page_size: 12 });
        setFetchedDishes(res.items);
      } catch (err) {
        setMenuError(err instanceof Error ? err.message : "Failed to load menu");
      } finally {
        setLoadingMenu(false);
      }
    }
  }

  return (
    <div className="overflow-hidden rounded-2xl border border-[#F3E9DC] bg-white shadow-sm">
      <div className="flex flex-col sm:flex-row">
        <div className="relative h-32 w-full shrink-0 bg-[#F3E9DC] sm:h-auto sm:w-40">
          <RestaurantImage
            restaurantId={restaurant.id}
            cuisine={restaurant.cuisine}
            alt={`${restaurant.name} food`}
            className="object-cover"
          />
          <span
            className={`absolute left-2.5 top-2.5 rounded-full px-2 py-0.5 text-[10px] font-bold ${restaurant.is_open
              ? "bg-[#287A50] text-white"
              : "bg-[#C43D32] text-white"
              }`}
          >
            {restaurant.is_open ? "Open" : "Closed"}
          </span>
        </div>

        <div className="flex flex-1 flex-col justify-between p-4">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="text-[11px] font-bold uppercase tracking-wider text-[#F47721]">
                {restaurant.cuisine} · {restaurant.city}
              </span>
              <h3 className="mt-0.5 font-display text-base font-bold text-[#29231F]">
                {restaurant.name}
              </h3>
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#F5B544]/20 px-2 py-0.5 text-xs font-bold text-[#B76A17] tabular-nums">
              <Star className="h-3 w-3 fill-[#F5B544] text-[#F5B544]" />
              {restaurant.rating}
            </span>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-[#F3E9DC] pt-2.5 text-xs text-[#76675B]">
            <div className="flex items-center gap-3">
              <span className="tabular-nums font-semibold">
                {"₹".repeat(restaurant.price_band || 1)}
              </span>
              {restaurant.eta && (
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Clock className="h-3.5 w-3.5 text-[#F47721]" />
                  ~{restaurant.eta.total_eta_minutes}m
                </span>
              )}
            </div>

            <div className="flex items-center gap-2">
              <Link
                href={`/discover/${restaurant.id}`}
                className="text-xs font-semibold text-[#76675B] hover:text-[#D85D12]"
              >
                Full page
              </Link>
              <button
                type="button"
                onClick={() => void handleToggleMenu()}
                className="inline-flex items-center gap-1 rounded-xl border border-[#F47721]/40 bg-[#F47721]/5 px-3 py-1 text-xs font-semibold text-[#D85D12] hover:bg-[#F47721]/10"
              >
                <Utensils className="h-3 w-3" />
                {expanded ? "Hide Menu" : "View Menu"}
                {expanded ? (
                  <ChevronUp className="h-3.5 w-3.5" />
                ) : (
                  <ChevronDown className="h-3.5 w-3.5" />
                )}
              </button>
            </div>
          </div>
        </div>
      </div>

      {expanded && (
        <div className="border-t border-[#F3E9DC] bg-white p-3.5 space-y-2.5">
          {loadingMenu && (
            <div className="flex items-center gap-2 text-xs text-[#76675B]">
              <Loader2 className="h-3.5 w-3.5 animate-spin text-[#F47721]" />
              Loading dishes...
            </div>
          )}
          {menuError && (
            <p className="text-xs text-[#C43D32]">{menuError}</p>
          )}
          {!loadingMenu && !menuError && grouped.length === 0 && (
            <p className="text-xs text-[#76675B]">No dishes available.</p>
          )}
          {grouped.slice(0, 6).map((g) => (
            <DishGroupCard key={g.key} group={g} />
          ))}
        </div>
      )}
    </div>
  );
}

export interface PlacedOrderResult {
  order_id: string;
  status: string;
  restaurant_id: string;
  total_amount: number | string;
  estimated_delivery_minutes: number;
  delivery_address?: string;
  placed_at?: string;
}

export function GenieRichCards({
  toolCalls,
  isPreviewSuperseded = false,
}: {
  toolCalls: ToolCallEntry[] | null | undefined;
  isPreviewSuperseded?: boolean;
}) {
  const [traceOpen, setTraceOpen] = useState(false);

  const parsed = useMemo(() => {
    const restaurants = new Map<string, Restaurant>();
    const dishesByRestaurant = new Map<string, Dish[]>();
    const standaloneDishes: Dish[] = [];
    let latestCart: Cart | null = null;
    let latestPreview: OrderPreview | null = null;
    let latestOrder: PlacedOrderResult | null = null;
    let hasJainContent = false;

    for (const tc of toolCalls || []) {
      const res = tc.result || {};
      if ("error" in res) continue;

      if (tc.tool === "search_restaurants") {
        if (Array.isArray(res.matching_dishes) && res.matching_dishes.length > 0) {
          for (const d of res.matching_dishes as (Dish & {
            restaurant_name?: string;
          })[]) {
            if (d.jain_friendly) hasJainContent = true;
            if (!standaloneDishes.some((x) => x.id === d.id)) {
              standaloneDishes.push(d);
            }
          }
        } else if (Array.isArray(res.items)) {
          for (const r of res.items as Restaurant[]) {
            if (r?.id && !restaurants.has(r.id)) {
              restaurants.set(r.id, r);
            }
          }
        }
      } else if (tc.tool === "get_menu" && Array.isArray(res.items)) {
        const rest = res.restaurant as Restaurant | undefined;
        if (rest?.id && !restaurants.has(rest.id)) {
          restaurants.set(rest.id, rest);
        }
        for (const d of res.items as Dish[]) {
          if (d.jain_friendly) hasJainContent = true;
          const rid = d.restaurant_id || rest?.id || "";
          if (rid && restaurants.has(rid)) {
            const list = dishesByRestaurant.get(rid) || [];
            if (!list.some((x) => x.id === d.id)) {
              list.push(d);
              dishesByRestaurant.set(rid, list);
            }
          } else {
            if (!standaloneDishes.some((x) => x.id === d.id)) {
              standaloneDishes.push(d);
            }
          }
        }
      } else if (tc.tool === "view_cart" || tc.tool === "add_to_cart") {
        latestCart = res as unknown as Cart;
      } else if (tc.tool === "preview_order") {
        latestPreview = res as unknown as OrderPreview;
      } else if (tc.tool === "place_order" && typeof res.order_id === "string") {
        latestOrder = res as unknown as PlacedOrderResult;
      }
    }

    return {
      restaurants: Array.from(restaurants.values()),
      dishesByRestaurant,
      standaloneDishGroups: groupDishes(standaloneDishes),
      latestCart,
      latestPreview,
      latestOrder,
      hasJainContent,
    };
  }, [toolCalls]);

  if (!toolCalls || toolCalls.length === 0) return null;

  return (
    <div className="mt-3 space-y-3">
      {parsed.hasJainContent && (
        <div className="flex items-start gap-2 rounded-xl border border-[#F5B544]/40 bg-[#F5B544]/10 px-3 py-2 text-[11px] text-[#76675B]">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-[#B76A17]" />
          <span>
            Jain suitability reflects dataset tags only; kitchen ingredients and
            preparation practices are not independently certified.
          </span>
        </div>
      )}

      {parsed.restaurants.length > 0 && (
        <div className="space-y-2.5">
          {parsed.restaurants.slice(0, 4).map((r) => (
            <RestaurantRecommendationCard
              key={r.id}
              restaurant={r}
              initialDishes={parsed.dishesByRestaurant.get(r.id) || []}
            />
          ))}
        </div>
      )}

      {parsed.standaloneDishGroups.length > 0 && (
        <div className="space-y-2">
          {parsed.standaloneDishGroups.slice(0, 6).map((g) => (
            <DishGroupCard key={g.key} group={g} />
          ))}
        </div>
      )}

      {parsed.latestOrder && (
        <div className="rounded-2xl border border-[#287A50]/40 bg-[#287A50]/10 p-4 text-xs">
          <div className="flex items-center justify-between font-bold text-[#29231F]">
            <span className="text-[#287A50]">
              Order Confirmed · #{parsed.latestOrder.order_id.slice(0, 8)}
            </span>
            <span className="tabular-nums text-sm text-[#29231F]">
              ₹{parsed.latestOrder.total_amount}
            </span>
          </div>
          <div className="mt-2 flex flex-wrap items-center gap-3 text-[#76675B]">
            <span>Status: {parsed.latestOrder.status}</span>
            <span>ETA: ~{parsed.latestOrder.estimated_delivery_minutes} mins</span>
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-[#287A50]/20 pt-2">
            <span className="text-[11px] text-[#287A50]">
              Your order has been placed.
            </span>
            <Link
              href="/orders"
              className="rounded-lg bg-[#287A50] px-3 py-1.5 text-[11px] font-semibold text-white hover:bg-[#1F613F]"
            >
              Track Order →
            </Link>
          </div>
        </div>
      )}

      {!parsed.latestOrder && parsed.latestPreview && (
        <div
          className={`rounded-2xl border p-4 text-xs ${
            isPreviewSuperseded
              ? "border-[#F3E9DC] bg-[#FFFCF7] opacity-75"
              : "border-[#287A50]/30 bg-[#287A50]/5"
          }`}
        >
          <div className="flex items-center justify-between font-bold text-[#29231F]">
            <span>Order Preview · {parsed.latestPreview.restaurant_name}</span>
            <span className="tabular-nums text-sm text-[#D85D12]">
              ₹{parsed.latestPreview.total_amount}
            </span>
          </div>
          <div className="mt-2 space-y-1 text-[#76675B]">
            {parsed.latestPreview.items.map((it) => (
              <div key={it.dish_id} className="flex justify-between">
                <span>
                  {it.quantity} × {it.dish_name}
                </span>
                <span className="tabular-nums">₹{it.subtotal}</span>
              </div>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between border-t border-[#287A50]/20 pt-2">
            {isPreviewSuperseded ? (
              <span className="text-[11px] font-semibold text-[#76675B]">
                Order already placed
              </span>
            ) : (
              <span className="text-[11px] text-[#287A50]">
                Reply &ldquo;Yes, confirm&rdquo; to place order
              </span>
            )}
            <Link
              href={isPreviewSuperseded ? "/orders" : "/checkout"}
              className="font-semibold text-[#D85D12] hover:underline"
            >
              {isPreviewSuperseded ? "View Orders →" : "Open Checkout →"}
            </Link>
          </div>
        </div>
      )}

      {!parsed.latestOrder && !parsed.latestPreview && parsed.latestCart && parsed.latestCart.items?.length > 0 && (
        <div className="rounded-2xl border border-[#F3E9DC] bg-white p-3.5 text-xs">
          <div className="flex items-center justify-between font-bold text-[#29231F]">
            <span className="inline-flex items-center gap-1.5">
              <ShoppingBag className="h-3.5 w-3.5 text-[#F47721]" />
              Cart ({parsed.latestCart.total_items} items)
            </span>
            <span className="tabular-nums text-[#D85D12]">
              ₹{parsed.latestCart.total_amount}
            </span>
          </div>
        </div>
      )}

      <div>
        <button
          type="button"
          onClick={() => setTraceOpen((v) => !v)}
          className="inline-flex items-center gap-1.5 text-[11px] font-medium text-[#76675B] hover:text-[#29231F]"
        >
          <Wrench className="h-3 w-3" />
          {traceOpen ? "Hide tool activity" : `Show tool activity (${toolCalls.length})`}
          {traceOpen ? (
            <ChevronUp className="h-3 w-3" />
          ) : (
            <ChevronDown className="h-3 w-3" />
          )}
        </button>

        {traceOpen && (
          <div className="mt-2 space-y-1 rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] p-2.5 text-[11px]">
            {toolCalls.map((t, idx) => {
              const failed = "error" in (t.result || {});
              return (
                <div key={idx} className="flex items-center gap-2 text-[#29231F]">
                  {failed ? (
                    <XCircle className="h-3.5 w-3.5 shrink-0 text-[#C43D32]" />
                  ) : (
                    <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-[#287A50]" />
                  )}
                  <span className="font-mono">{t.tool}</span>
                  {failed && (
                    <span className="text-[#C43D32]">
                      {String(t.result.error)}
                    </span>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
