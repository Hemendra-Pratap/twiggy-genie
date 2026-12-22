"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Clock, Flame, Plus, Star } from "lucide-react";
import { useCartMutations, useCurrentUser } from "@/hooks/use-commerce";
import { restaurantService } from "@/services/restaurants";
import { useUIStore } from "@/stores/ui-store";

export default function RestaurantDetailPage() {
  const params = useParams<{ restaurantId: string }>();
  const router = useRouter();
  const restaurantId = params.restaurantId;

  const { data: user } = useCurrentUser();
  const { addItem } = useCartMutations();
  const { openCart } = useUIStore();

  const [vegType, setVegType] = useState<string>("");
  const [jainFriendly, setJainFriendly] = useState(false);
  const [maxPrice, setMaxPrice] = useState<string>("");
  const [maxSpice, setMaxSpice] = useState<string>("");
  const [excludeAllergens, setExcludeAllergens] = useState<string[]>([]);
  const [cartFeedback, setCartFeedback] = useState<string | null>(null);

  const { data, isLoading, error } = useQuery({
    queryKey: [
      "menu",
      restaurantId,
      { vegType, jainFriendly, maxPrice, maxSpice, excludeAllergens },
    ],
    queryFn: () =>
      restaurantService.getMenu(restaurantId, {
        veg_type: (vegType as "veg" | "egg" | "nonveg") || undefined,
        jain_friendly: jainFriendly ? true : undefined,
        max_price: maxPrice ? Number(maxPrice) : undefined,
        max_spice: maxSpice !== "" ? Number(maxSpice) : undefined,
        exclude_allergens: excludeAllergens.length ? excludeAllergens : undefined,
        page_size: 50,
      }),
  });

  function toggleAllergen(allergen: string) {
    setExcludeAllergens((prev) =>
      prev.includes(allergen) ? prev.filter((a) => a !== allergen) : [...prev, allergen]
    );
  }

  async function handleAdd(dishId: string) {
    setCartFeedback(null);
    if (!user) {
      router.push("/login");
      return;
    }
    try {
      await addItem.mutateAsync({ dishId, quantity: 1 });
      openCart();
    } catch (err) {
      setCartFeedback(err instanceof Error ? err.message : "Could not add item");
    }
  }

  if (isLoading) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10 text-sm text-[#292D29]/60">
        Loading menu...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-10">
        <div className="rounded-xl border border-red-200 bg-red-50 p-6 text-sm text-red-800">
          {error instanceof Error ? error.message : "Restaurant not found."}
        </div>
      </div>
    );
  }

  const { restaurant, items } = data;

  return (
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 lg:px-8">
      <Link
        href="/discover"
        className="inline-flex items-center gap-1.5 text-xs font-medium text-[#246B45] hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Discover
      </Link>

      <div className="mt-4 rounded-xl border border-[#E5E0D5] bg-white p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wider text-[#246B45]">
              {restaurant.cuisine} · {restaurant.city}
            </p>
            <h1 className="mt-1 font-serif-display text-3xl text-[#17452F]">
              {restaurant.name}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-[#292D29]/75">
              {restaurant.description}
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <span
              className={`rounded-full px-3 py-1 text-xs font-semibold ${
                restaurant.is_open
                  ? "bg-[#246B45]/10 text-[#17452F]"
                  : "bg-red-100 text-red-800"
              }`}
            >
              {restaurant.is_open ? "Open for orders" : "Currently Closed"}
            </span>
            <div className="flex items-center gap-3 text-xs font-medium text-[#292D29]">
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Star className="h-3.5 w-3.5 fill-[#D99A38] text-[#D99A38]" />
                {restaurant.rating}
              </span>
              <span>Hours: {restaurant.open_hours}</span>
            </div>
          </div>
        </div>
      </div>

      {!restaurant.is_open && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
          This restaurant is currently closed and cannot accept new orders.
        </div>
      )}

      {cartFeedback && (
        <div className="mt-4 rounded-lg border border-red-200 bg-red-50 px-4 py-3 text-xs font-medium text-red-800">
          {cartFeedback}
        </div>
      )}

      <div className="mt-6 rounded-xl border border-[#E5E0D5] bg-white p-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-4">
          <select
            aria-label="Dietary type"
            value={vegType}
            onChange={(e) => setVegType(e.target.value)}
            className="rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm"
          >
            <option value="">All Types</option>
            <option value="veg">Vegetarian</option>
            <option value="egg">Eggetarian</option>
            <option value="nonveg">Non-Veg</option>
          </select>

          <input
            type="number"
            min={1}
            value={maxPrice}
            onChange={(e) => setMaxPrice(e.target.value)}
            placeholder="Max price (₹)"
            aria-label="Maximum price"
            className="rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm"
          />

          <select
            aria-label="Maximum spice level"
            value={maxSpice}
            onChange={(e) => setMaxSpice(e.target.value)}
            className="rounded-md border border-[#E5E0D5] bg-[#F8F6F0] px-3 py-2 text-sm"
          >
            <option value="">Any Spice (0–5)</option>
            <option value="0">0 (No Spice)</option>
            <option value="1">Max 1 (Mild)</option>
            <option value="2">Max 2 (Medium)</option>
            <option value="3">Max 3 (Spicy)</option>
            <option value="4">Max 4</option>
            <option value="5">Max 5</option>
          </select>

          <label className="flex items-center gap-2 text-xs font-medium text-[#292D29]">
            <input
              type="checkbox"
              checked={jainFriendly}
              onChange={(e) => setJainFriendly(e.target.checked)}
              className="accent-[#246B45]"
            />
            Jain-friendly only
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-medium text-[#292D29]/70">Exclude allergens:</span>
          {["dairy", "gluten", "peanut", "soy", "tree_nut", "egg", "shellfish"].map(
            (al) => (
              <button
                key={al}
                type="button"
                onClick={() => toggleAllergen(al)}
                className={`rounded-full border px-2.5 py-0.5 capitalize transition-colors ${
                  excludeAllergens.includes(al)
                    ? "border-[#246B45] bg-[#246B45] text-white"
                    : "border-[#E5E0D5] bg-[#F8F6F0] text-[#292D29]"
                }`}
              >
                {al.replace("_", " ")}
              </button>
            )
          )}
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-2">
        {items.map((dish) => (
          <div
            key={dish.id}
            className="flex items-start justify-between gap-4 rounded-xl border border-[#E5E0D5] bg-white p-4"
          >
            <div className="space-y-1.5">
              <div className="flex items-center gap-2">
                <span
                  className={`inline-block h-2.5 w-2.5 rounded-full ${
                    dish.veg_type === "veg"
                      ? "bg-[#246B45]"
                      : dish.veg_type === "egg"
                      ? "bg-[#D99A38]"
                      : "bg-red-700"
                  }`}
                  title={dish.veg_type}
                />
                <h3 className="font-medium text-[#292D29]">{dish.name}</h3>
                {dish.jain_friendly && (
                  <span className="rounded bg-[#246B45]/10 px-1.5 py-0.5 text-[10px] font-semibold text-[#17452F]">
                    Jain
                  </span>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-3 text-xs text-[#292D29]/70">
                <span className="tabular-nums font-semibold text-[#17452F]">
                  ₹{dish.price}
                </span>
                <span className="inline-flex items-center gap-1 tabular-nums">
                  <Flame className="h-3 w-3 text-[#D99A38]" />
                  Spice {dish.spice_level}/5
                </span>
                {dish.eta && (
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Clock className="h-3 w-3 text-[#246B45]" />~
                    {dish.eta.total_eta_minutes}m
                  </span>
                )}
              </div>

              {dish.allergens.length > 0 && (
                <p className="text-[11px] text-[#292D29]/60">
                  Allergens: {dish.allergens.join(", ")}
                </p>
              )}
            </div>

            <button
              type="button"
              disabled={!restaurant.is_open || addItem.isPending}
              onClick={() => void handleAdd(dish.id)}
              className="inline-flex shrink-0 items-center gap-1 rounded-md border border-[#246B45] px-3 py-1.5 text-xs font-semibold text-[#246B45] transition-colors hover:bg-[#246B45] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Plus className="h-3.5 w-3.5" />
              Add
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
