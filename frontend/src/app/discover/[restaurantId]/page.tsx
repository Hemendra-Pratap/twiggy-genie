"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { ArrowLeft, Check, Clock, Flame, Plus, Star } from "lucide-react";
import { RestaurantImage } from "@/components/shared/RestaurantImage";
import { useCartMutations, useCurrentUser } from "@/hooks/use-commerce";
import { buildLoginUrl } from "@/lib/auth-redirect";
import { restaurantService } from "@/services/restaurants";

export default function RestaurantDetailPage() {
  const params = useParams<{ restaurantId: string }>();
  const router = useRouter();
  const restaurantId = params.restaurantId;

  const { data: user } = useCurrentUser();
  const { addItem } = useCartMutations();

  const [vegType, setVegType] = useState<string>("");
  const [jainFriendly, setJainFriendly] = useState(false);
  const [maxPrice, setMaxPrice] = useState<string>("");
  const [maxSpice, setMaxSpice] = useState<string>("");
  const [excludeAllergens, setExcludeAllergens] = useState<string[] | null>(null);
  const [cartFeedback, setCartFeedback] = useState<string | null>(null);
  const [addedDishId, setAddedDishId] = useState<string | null>(null);

  const effectiveExcludeAllergens =
    excludeAllergens ?? user?.profile?.allergens ?? [];

  const { data, isLoading, error } = useQuery({
    queryKey: [
      "menu",
      restaurantId,
      {
        vegType,
        jainFriendly,
        maxPrice,
        maxSpice,
        excludeAllergens: effectiveExcludeAllergens,
      },
    ],
    queryFn: () =>
      restaurantService.getMenu(restaurantId, {
        veg_type: (vegType as "veg" | "egg" | "nonveg") || undefined,
        jain_friendly: jainFriendly ? true : undefined,
        max_price: maxPrice ? Number(maxPrice) : undefined,
        max_spice: maxSpice !== "" ? Number(maxSpice) : undefined,
        exclude_allergens: effectiveExcludeAllergens.length
          ? effectiveExcludeAllergens
          : undefined,
        page_size: 50,
      }),
  });

  function toggleAllergen(allergen: string) {
    setExcludeAllergens(
      effectiveExcludeAllergens.includes(allergen)
        ? effectiveExcludeAllergens.filter((a) => a !== allergen)
        : [...effectiveExcludeAllergens, allergen]
    );
  }

  async function handleAdd(dishId: string) {
    setCartFeedback(null);
    if (!user) {
      router.push(buildLoginUrl(`/discover/${restaurantId}`));
      return;
    }
    try {
      await addItem.mutateAsync({ dishId, quantity: 1 });
      setAddedDishId(dishId);
      setTimeout(() => setAddedDishId((cur) => (cur === dishId ? null : cur)), 1500);
    } catch (err) {
      setCartFeedback(err instanceof Error ? err.message : "Could not add item");
    }
  }

  if (isLoading) {
    return (
      <div className="w-full px-4 py-10 text-sm text-[#76675B] sm:px-6 lg:px-8">
        Loading menu...
      </div>
    );
  }

  if (error || !data) {
    return (
      <div className="w-full px-4 py-10 sm:px-6 lg:px-8">
        <div className="rounded-2xl border border-[#C43D32]/25 bg-[#C43D32]/5 p-6 text-sm text-[#C43D32]">
          {error instanceof Error ? error.message : "Restaurant not found."}
        </div>
      </div>
    );
  }

  const { restaurant, items } = data;

  return (
    <div className="w-full px-4 py-8 sm:px-6 lg:px-8 space-y-6">
      <Link
        href="/discover"
        className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#D85D12] hover:underline"
      >
        <ArrowLeft className="h-3.5 w-3.5" />
        Back to Discover
      </Link>

      <div className="overflow-hidden rounded-2xl border border-[#F3E9DC] bg-white">
        <div className="relative h-44 w-full bg-[#F3E9DC] sm:h-52">
          <RestaurantImage
            restaurantId={restaurant.id}
            cuisine={restaurant.cuisine}
            alt={`Representative imagery for ${restaurant.name}`}
            className="object-cover"
            sizes="100vw"
          />
        </div>
        <div className="flex flex-wrap items-start justify-between gap-4 p-6">
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-[#F47721]">
              {restaurant.cuisine} · {restaurant.city} · Sample Kitchen
            </p>
            <h1 className="mt-1 font-display text-3xl font-extrabold text-[#29231F]">
              {restaurant.name}
            </h1>
            <p className="mt-2 max-w-2xl text-sm text-[#76675B]">
              {restaurant.description}
            </p>
          </div>
          <div className="flex flex-col items-end gap-2">
            <span
              className={`rounded-full px-3 py-1 text-xs font-bold ${
                restaurant.is_open
                  ? "bg-[#287A50]/10 text-[#287A50]"
                  : "bg-[#C43D32]/10 text-[#C43D32]"
              }`}
            >
              {restaurant.is_open ? "Open for orders" : "Currently Closed"}
            </span>
            <div className="flex items-center gap-3 text-xs font-semibold text-[#29231F]">
              <span className="inline-flex items-center gap-1 tabular-nums">
                <Star className="h-3.5 w-3.5 fill-[#F5B544] text-[#F5B544]" />
                {restaurant.rating}
              </span>
              <span className="text-[#76675B]">Hours: {restaurant.open_hours}</span>
            </div>
          </div>
        </div>
      </div>

      {!restaurant.is_open && (
        <div className="rounded-xl border border-[#C43D32]/25 bg-[#C43D32]/5 px-4 py-3 text-xs font-semibold text-[#C43D32]">
          This restaurant is currently closed and cannot accept new orders.
        </div>
      )}

      {cartFeedback && (
        <div className="rounded-xl border border-[#C43D32]/25 bg-[#C43D32]/5 px-4 py-3 text-xs font-semibold text-[#C43D32]">
          {cartFeedback}
        </div>
      )}

      <div className="rounded-2xl border border-[#F3E9DC] bg-white p-4 space-y-3">
        <div className="grid gap-3 sm:grid-cols-4">
          <select
            aria-label="Dietary type"
            value={vegType}
            onChange={(e) => setVegType(e.target.value)}
            className="rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3 py-2 text-sm focus:border-[#F47721] focus:outline-none"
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
            className="rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3 py-2 text-sm focus:border-[#F47721] focus:outline-none"
          />

          <select
            aria-label="Maximum spice level"
            value={maxSpice}
            onChange={(e) => setMaxSpice(e.target.value)}
            className="rounded-xl border border-[#F3E9DC] bg-[#FFFCF7] px-3 py-2 text-sm focus:border-[#F47721] focus:outline-none"
          >
            <option value="">Any Spice (0–5)</option>
            <option value="0">0 (No Spice)</option>
            <option value="1">Max 1 (Mild)</option>
            <option value="2">Max 2 (Medium)</option>
            <option value="3">Max 3 (Spicy)</option>
            <option value="4">Max 4</option>
            <option value="5">Max 5</option>
          </select>

          <label className="flex items-center gap-2 text-xs font-semibold text-[#29231F]">
            <input
              type="checkbox"
              checked={jainFriendly}
              onChange={(e) => setJainFriendly(e.target.checked)}
              className="accent-[#F47721]"
            />
            Jain-friendly only
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-semibold text-[#76675B]">Exclude allergens:</span>
          {["dairy", "gluten", "peanut", "soy", "tree_nut", "egg", "shellfish"].map(
            (al) => (
              <button
                key={al}
                type="button"
                onClick={() => toggleAllergen(al)}
                className={`rounded-full border px-3 py-0.5 capitalize font-medium transition-colors ${
                  effectiveExcludeAllergens.includes(al)
                    ? "border-[#F47721] bg-[#F47721] text-white"
                    : "border-[#F3E9DC] bg-[#FFFCF7] text-[#29231F] hover:border-[#F47721]"
                }`}
              >
                {al.replace("_", " ")}
              </button>
            )
          )}
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {items.map((dish) => {
          const justAdded = addedDishId === dish.id;
          return (
            <div
              key={dish.id}
              className="flex items-start justify-between gap-4 rounded-2xl border border-[#F3E9DC] bg-white p-4 transition-colors hover:border-[#F47721]/50"
            >
              <div className="space-y-1.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`inline-block h-2.5 w-2.5 rounded-full ${
                      dish.veg_type === "veg"
                        ? "bg-[#287A50]"
                        : dish.veg_type === "egg"
                        ? "bg-[#F5B544]"
                        : "bg-[#C43D32]"
                    }`}
                    title={dish.veg_type}
                  />
                  <h3 className="font-semibold text-[#29231F]">{dish.name}</h3>
                  {dish.jain_friendly && (
                    <span className="rounded-md bg-[#F4CB69]/35 px-1.5 py-0.5 text-[10px] font-bold text-[#B76A17]">
                      Jain
                    </span>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-3 text-xs text-[#76675B]">
                  <span className="tabular-nums font-bold text-[#D85D12]">
                    ₹{dish.price}
                  </span>
                  <span className="inline-flex items-center gap-1 tabular-nums">
                    <Flame className="h-3 w-3 text-[#F47721]" />
                    Spice {dish.spice_level}/5
                  </span>
                  {dish.eta && (
                    <span className="inline-flex items-center gap-1 tabular-nums">
                      <Clock className="h-3 w-3 text-[#F47721]" />~
                      {dish.eta.total_eta_minutes}m
                    </span>
                  )}
                </div>

                {dish.allergens.length > 0 && (
                  <p className="text-[11px] text-[#76675B]">
                    Allergens: {dish.allergens.join(", ")}
                  </p>
                )}
              </div>

              <button
                type="button"
                disabled={!restaurant.is_open || addItem.isPending}
                onClick={() => void handleAdd(dish.id)}
                className={`inline-flex shrink-0 items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-semibold transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
                  justAdded
                    ? "bg-[#287A50] text-white"
                    : "border border-[#F47721] text-[#D85D12] hover:bg-[#F47721] hover:text-white"
                }`}
              >
                {justAdded ? (
                  <>
                    <Check className="h-3.5 w-3.5" />
                    Added
                  </>
                ) : (
                  <>
                    <Plus className="h-3.5 w-3.5" />
                    Add
                  </>
                )}
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
}
